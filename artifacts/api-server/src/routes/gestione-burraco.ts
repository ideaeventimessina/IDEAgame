/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Modalità Gestione — BURRACO (backend) ───────────────────────────────────
   Serate a coppie fisse con tavoli a rotazione. Isolato dai party game.
   Rotte pubbliche (nessun login): l'accesso è governato da masterCode/joinCode.
──────────────────────────────────────────────────────────────────────────── */

import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, asc, sql, inArray } from "drizzle-orm";
import {
  db,
  burracoSessionsTable,
  burracoPairsTable,
  burracoAssignmentsTable,
  burracoIscrizioniTable,
  burracoProposteTable,
  burracoEsitiTable,
  burracoInviiTable,
  type BurracoPair,
  type BurracoAssignment,
} from "@workspace/db";
import { emitToRoom } from "../socket.js";
import { submitScoreOnce, type ScoreTx } from "./gestione-burraco-atomic-lib.js";
import { calcolaVp, vpEffettivi, regoleDa, type VpRegole } from "./gestione-burraco-vp.js";
import { convalidaOnce, type EsitoStore, type StoredEsito, type ConvInput, type EsitoStato } from "./gestione-burraco-esiti-lib.js";

const router = Router();

/* ── Helper iscrizioni/token (conferma email = azione side-effectful: solo stub) ── */
const normEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const newToken = () => randomBytes(32).toString("base64url");
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
/** Regole VP della serata: default onesto, sovrascrivibile da session.config.vpRegole. */
const regoleDiSessione = (config: unknown): VpRegole =>
  regoleDa((config as { vpRegole?: Partial<VpRegole> } | null)?.vpRegole ?? null);

/* Tipo della transazione Drizzle (parametro del callback di db.transaction). */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/* Adapter ScoreTx sopra una transazione: il claim è un UPDATE CONDIZIONALE
   (`WHERE submitted=false RETURNING`) e l'incremento dei totali è un UPDATE atomico
   (`total_score = total_score + delta`), entrambi nella STESSA transazione. */
const scoreTxOf = (tx: Tx): ScoreTx => ({
  claim: async (aid, sA, sB) => {
    const rows = await tx.update(burracoAssignmentsTable)
      .set({ scoreA: sA, scoreB: sB, submitted: true })
      .where(and(eq(burracoAssignmentsTable.id, aid), eq(burracoAssignmentsTable.submitted, false)))
      .returning({ id: burracoAssignmentsTable.id });
    return rows.length > 0;
  },
  addToPair: async (pairId, delta) => {
    await tx.update(burracoPairsTable)
      .set({ totalScore: sql`${burracoPairsTable.totalScore} + ${delta}` })
      .where(eq(burracoPairsTable.id, pairId));
  },
});

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = (n = 6) => Array.from({ length: n }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join("");
const isUUID = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const room = (id: string) => `burraco:${id}`;
const shuffle = <T,>(a: T[]): T[] => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; };

async function loadState(id: string) {
  const [session] = await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.id, id));
  if (!session) return null;
  const pairs = await db.select().from(burracoPairsTable).where(eq(burracoPairsTable.sessionId, id)).orderBy(asc(burracoPairsTable.createdAt));
  const assignments = session.currentRound > 0
    ? await db.select().from(burracoAssignmentsTable).where(and(eq(burracoAssignmentsTable.sessionId, id), eq(burracoAssignmentsTable.roundNumber, session.currentRound))).orderBy(asc(burracoAssignmentsTable.tableNumber))
    : [];
  const iscrizioni = await db.select().from(burracoIscrizioniTable).where(eq(burracoIscrizioniTable.sessionId, id)).orderBy(asc(burracoIscrizioniTable.createdAt));
  // Esiti ATTUALI del turno corrente (uno per manche): ciò che muove la classifica.
  const esitiAttuali = session.currentRound > 0 && assignments.length
    ? await db.select().from(burracoEsitiTable).where(and(
        eq(burracoEsitiTable.attuale, true),
        inArray(burracoEsitiTable.assignmentId, assignments.map(a => a.id)),
      ))
    : [];
  // Classifica: nel torneo (o quando usaVp) VP decrescenti poi punti; altrimenti punti.
  const standings = [...pairs].sort((a, b) =>
    (session.usaVp ? (b.totalVp - a.totalVp) : 0) || (b.totalScore - a.totalScore) || a.name.localeCompare(b.name, "it"));
  return { session, pairs, assignments, iscrizioni, esitiAttuali, standings };
}

async function broadcast(id: string) {
  const state = await loadState(id);
  if (state) emitToRoom(room(id), "burraco:state", state);
  return state;
}

// ── Crea serata ───────────────────────────────────────────────────────────────
router.post("/gestione/burraco/sessions", async (req, res): Promise<void> => {
  const name = String(req.body?.name ?? "Serata Burraco").slice(0, 80);
  let masterCode = makeCode(), joinCode = makeCode();
  for (let i = 0; i < 6; i++) {
    const [m] = await db.select({ id: burracoSessionsTable.id }).from(burracoSessionsTable).where(eq(burracoSessionsTable.masterCode, masterCode));
    const [j] = await db.select({ id: burracoSessionsTable.id }).from(burracoSessionsTable).where(eq(burracoSessionsTable.joinCode, joinCode));
    if (!m && !j) break;
    masterCode = makeCode(); joinCode = makeCode();
  }
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000); // 12h
  const [session] = await db.insert(burracoSessionsTable).values({ name, masterCode, joinCode, expiresAt }).returning();
  res.status(201).json(session);
});

// ── Risolvi per codice (join O master) ─────────────────────────────────────────
router.get("/gestione/burraco/resolve/:code", async (req, res): Promise<void> => {
  const code = String(req.params["code"]).toUpperCase().trim();
  const [byMaster] = await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.masterCode, code));
  const [byJoin] = byMaster ? [undefined] : await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.joinCode, code));
  const session = byMaster ?? byJoin;
  if (!session) { res.status(404).json({ error: "Serata non trovata" }); return; }
  res.json({ sessionId: session.id, isMaster: !!byMaster, name: session.name, status: session.status });
});

// ── Stato completo ──────────────────────────────────────────────────────────────
router.get("/gestione/burraco/sessions/:id", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const state = await loadState(id);
  if (!state) { res.status(404).json({ error: "Non trovata" }); return; }
  res.json(state);
});

// Risolvi il tavolo dal suo codice (telefono al tavolo).
router.get("/gestione/burraco/table/:tableCode", async (req, res): Promise<void> => {
  const code = String(req.params["tableCode"]).toUpperCase().trim();
  const [a] = await db.select().from(burracoAssignmentsTable).where(eq(burracoAssignmentsTable.tableCode, code));
  if (!a) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const [session] = await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.id, a.sessionId));
  if (!session || a.roundNumber !== session.currentRound) { res.status(409).json({ error: "Manche non più attiva" }); return; }
  const pairIds = [a.pairAId, a.pairBId].filter(Boolean) as string[];
  const pairs = await db.select().from(burracoPairsTable).where(eq(burracoPairsTable.sessionId, a.sessionId));
  const pairOf = (pid: string | null) => pairs.find(p => p.id === pid) ?? null;
  res.json({ assignment: a, pairA: pairOf(a.pairAId), pairB: pairOf(a.pairBId), sessionName: session.name, round: a.roundNumber });
});

// ── Coppie (master) ─────────────────────────────────────────────────────────────
router.post("/gestione/burraco/sessions/:id/pairs", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const { name, player1, player2 } = req.body as { name?: string; player1?: string; player2?: string };
  const label = (name?.trim()) || [player1?.trim(), player2?.trim()].filter(Boolean).join(" & ") || "Coppia";
  const [pair] = await db.insert(burracoPairsTable).values({
    sessionId: id, name: label.slice(0, 60), player1: String(player1 ?? "").slice(0, 40), player2: String(player2 ?? "").slice(0, 40),
  }).returning();
  await broadcast(id);
  res.status(201).json(pair);
});

router.delete("/gestione/burraco/sessions/:id/pairs/:pairId", async (req, res): Promise<void> => {
  const id = String(req.params["id"]), pairId = String(req.params["pairId"]);
  await db.delete(burracoPairsTable).where(and(eq(burracoPairsTable.id, pairId), eq(burracoPairsTable.sessionId, id)));
  await broadcast(id);
  res.json({ ok: true });
});

// ── Genera la manche successiva (abbina coppie a tavoli, evitando ripetizioni) ──
router.post("/gestione/burraco/sessions/:id/generate-round", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [session] = await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.id, id));
  if (!session) { res.status(404).json({ error: "Non trovata" }); return; }
  const pairs = await db.select().from(burracoPairsTable).where(eq(burracoPairsTable.sessionId, id));
  if (pairs.length < 2) { res.status(400).json({ error: "Servono almeno 2 coppie" }); return; }

  // Storico avversari (per evitare di ri-abbinare le stesse coppie).
  const past = await db.select().from(burracoAssignmentsTable).where(eq(burracoAssignmentsTable.sessionId, id));
  const met = new Set<string>();
  for (const a of past) if (a.pairAId && a.pairBId) { met.add(`${a.pairAId}|${a.pairBId}`); met.add(`${a.pairBId}|${a.pairAId}`); }

  // Accoppiamento greedy su ordine casuale, preferendo avversari mai incontrati.
  const pool = shuffle(pairs);
  const bye = pool.length % 2 === 1 ? pool.pop()! : null; // coppia in riposo
  const tables: Array<{ a: string; b: string }> = [];
  const used = new Set<string>();
  for (const p of pool) {
    if (used.has(p.id)) continue;
    used.add(p.id);
    let opp = pool.find(q => !used.has(q.id) && !met.has(`${p.id}|${q.id}`)) ?? pool.find(q => !used.has(q.id));
    if (!opp) continue;
    used.add(opp.id);
    tables.push({ a: p.id, b: opp.id });
  }

  const nextRound = session.currentRound + 1;
  const rows = tables.map((t, i) => ({
    sessionId: id, roundNumber: nextRound, tableNumber: i + 1, tableCode: makeCode(6),
    pairAId: t.a, pairBId: t.b,
  }));
  if (bye) rows.push({ sessionId: id, roundNumber: nextRound, tableNumber: rows.length + 1, tableCode: makeCode(6), pairAId: bye.id, pairBId: null as unknown as string });
  // ATOMICO: inserimento assegnazioni + avanzamento sessione nella stessa transazione
  // (niente round generato senza sessione avanzata, o viceversa — report §7c).
  const cfg = (session.config ?? {}) as Record<string, unknown>;
  await db.transaction(async (tx) => {
    if (rows.length) await tx.insert(burracoAssignmentsTable).values(rows);
    await tx.update(burracoSessionsTable).set({ status: "playing", currentRound: nextRound, config: { ...cfg, roundStartedAt: new Date().toISOString(), paused: false }, updatedAt: new Date() }).where(eq(burracoSessionsTable.id, id));
  });
  const state = await broadcast(id);
  res.status(201).json({ ok: true, round: nextRound, tables: rows.length, byePair: bye?.id ?? null, state });
});

// ── Invio punteggio manche (dal tavolo) ────────────────────────────────────────
router.post("/gestione/burraco/assignments/:assignmentId/score", async (req, res): Promise<void> => {
  const aid = String(req.params["assignmentId"]);
  const scoreA = Number(req.body?.scoreA), scoreB = Number(req.body?.scoreB);
  if (!Number.isFinite(scoreA) || !Number.isFinite(scoreB)) { res.status(400).json({ error: "Punteggi non validi" }); return; }
  const [a] = await db.select().from(burracoAssignmentsTable).where(eq(burracoAssignmentsTable.id, aid));
  if (!a) { res.status(404).json({ error: "Tavolo non trovato" }); return; }

  // ATOMICO + IDEMPOTENTE in UNA transazione: il claim `WHERE submitted=false
  // RETURNING` marca la manche UNA sola volta (niente TOCTOU) e, solo se ha marcato,
  // applica i delta ai totali con UPDATE atomici. Due invii concorrenti → un solo
  // conteggio; crash fra claim e addToPair → rollback, la manche NON resta marcata
  // senza punteggi (report §7a).
  const outcome = await db.transaction((tx) =>
    submitScoreOnce(scoreTxOf(tx), { id: a.id, pairAId: a.pairAId, pairBId: a.pairBId }, scoreA, scoreB));
  if (outcome === "already") { res.status(409).json({ error: "Punteggio già inviato per questa manche" }); return; }
  const state = await broadcast(a.sessionId);
  res.json({ ok: true, state });
});

// ── Impostazioni serata (turni totali, premi, pausa) — merge nel config jsonb ───
router.post("/gestione/burraco/sessions/:id/config", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [session] = await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.id, id));
  if (!session) { res.status(404).json({ error: "Non trovata" }); return; }
  const cur = (session.config ?? {}) as Record<string, unknown>;
  const patch = (req.body?.config ?? req.body ?? {}) as Record<string, unknown>;
  await db.update(burracoSessionsTable).set({ config: { ...cur, ...patch }, updatedAt: new Date() }).where(eq(burracoSessionsTable.id, id));
  const state = await broadcast(id);
  res.json({ ok: true, state });
});

// ── Fine serata ─────────────────────────────────────────────────────────────────
router.post("/gestione/burraco/sessions/:id/end", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  await db.update(burracoSessionsTable).set({ status: "ended", updatedAt: new Date() }).where(eq(burracoSessionsTable.id, id));
  await broadcast(id);
  res.json({ ok: true });
});

/* ════════════════ MODELLO RICCO (import dallo standalone) ════════════════════════
   iscrizioni con email+token, proposta ≠ convalida, esiti versionati, VP automatici
   con override, pubblicazione + coda invii (stub). ───────────────────────────── */

// ── Iscrizione giocatore: nome + email, token di conferma PREDISPOSTO (email NON spedita) ──
router.post("/gestione/burraco/sessions/:id/iscrizioni", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [session] = await db.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.id, id));
  if (!session) { res.status(404).json({ error: "Serata non trovata" }); return; }
  const nome = String(req.body?.nome ?? "").trim().replace(/\s+/g, " ");
  const email = normEmail(req.body?.email);
  if (nome.length < 2 || nome.length > 40) { res.status(422).json({ error: "Scrivi il nome (2–40 caratteri)." }); return; }
  if (!EMAIL_OK.test(email) || email.length > 120) { res.status(422).json({ error: "Controlla l'indirizzo email." }); return; }

  // Stessa email (già normalizzata) = stessa iscrizione nella serata: si rientra, non si duplica.
  const [esistente] = await db.select().from(burracoIscrizioniTable)
    .where(and(eq(burracoIscrizioniTable.sessionId, id), eq(burracoIscrizioniTable.email, email)));
  // Il token di conferma viaggerebbe in un'email: qui lo PREDISPONIAMO soltanto (stub, niente invio).
  const token = newToken();
  const tokenPatch = { confermaTokenHash: hashToken(token), confermaTokenScadeAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) };

  let iscrizione;
  if (esistente) {
    [iscrizione] = await db.update(burracoIscrizioniTable).set(tokenPatch).where(eq(burracoIscrizioniTable.id, esistente.id)).returning();
  } else {
    [iscrizione] = await db.insert(burracoIscrizioniTable).values({ sessionId: id, nome, email, ...tokenPatch }).returning();
  }
  await broadcast(id);
  // emailPredisposta=false è ONESTO: nessuna email parte da qui (vedi report §email).
  res.status(esistente ? 200 : 201).json({ ok: true, iscrizione, emailPredisposta: false, confermaStub: true });
});

// ── Conferma iscrizione (equivale al clic sul link ricevuto). Il token dimostra il possesso. ──
router.post("/gestione/burraco/iscrizioni/:iscrizioneId/conferma", async (req, res): Promise<void> => {
  const iid = String(req.params["iscrizioneId"]);
  if (!isUUID(iid)) { res.status(400).json({ error: "id non valido" }); return; }
  const [i] = await db.select().from(burracoIscrizioniTable).where(eq(burracoIscrizioniTable.id, iid));
  if (!i) { res.status(404).json({ error: "Iscrizione non trovata" }); return; }
  const token = String(req.body?.token ?? "");
  // Se c'è un token lo verifichiamo; la regia può anche confermare a mano senza token.
  const manuale = req.body?.manuale === true;
  if (!manuale) {
    if (!token || !i.confermaTokenHash || hashToken(token) !== i.confermaTokenHash
        || !i.confermaTokenScadeAt || i.confermaTokenScadeAt.getTime() < Date.now()) {
      res.status(410).json({ error: "Collegamento non più valido. Richiedi una nuova conferma." }); return;
    }
  }
  if (!i.emailConfermataAt) {
    await db.update(burracoIscrizioniTable).set({ emailConfermataAt: new Date(), confermaTokenHash: null, confermaTokenScadeAt: null }).where(eq(burracoIscrizioniTable.id, iid));
  }
  await broadcast(i.sessionId);
  res.json({ ok: true });
});

// ── Lega/slega un'iscritto a una coppia — traduzione del trigger SQLite `coppia_max_due` ──
router.post("/gestione/burraco/iscrizioni/:iscrizioneId/coppia", async (req, res): Promise<void> => {
  const iid = String(req.params["iscrizioneId"]);
  if (!isUUID(iid)) { res.status(400).json({ error: "id non valido" }); return; }
  const [i] = await db.select().from(burracoIscrizioniTable).where(eq(burracoIscrizioniTable.id, iid));
  if (!i) { res.status(404).json({ error: "Iscrizione non trovata" }); return; }
  const pairId = req.body?.pairId == null ? null : String(req.body.pairId);
  if (pairId !== null) {
    if (!isUUID(pairId)) { res.status(400).json({ error: "pairId non valido" }); return; }
    const [pair] = await db.select().from(burracoPairsTable).where(and(eq(burracoPairsTable.id, pairId), eq(burracoPairsTable.sessionId, i.sessionId)));
    if (!pair) { res.status(422).json({ error: "Coppia non trovata in questa serata." }); return; }
    // Controllo applicativo (ex-trigger): al massimo DUE iscritti per coppia.
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(burracoIscrizioniTable)
      .where(and(eq(burracoIscrizioniTable.pairId, pairId), sql`${burracoIscrizioniTable.id} <> ${iid}`));
    if (n >= 2) { res.status(409).json({ error: "La coppia ha già due giocatori." }); return; }
  }
  await db.update(burracoIscrizioniTable).set({ pairId }).where(eq(burracoIscrizioniTable.id, iid));
  await broadcast(i.sessionId);
  res.json({ ok: true });
});

// ── Proposta del giocatore (dal tavolo): NON fa punteggio. Una per iscritto+manche. ──
router.post("/gestione/burraco/assignments/:assignmentId/proposta", async (req, res): Promise<void> => {
  const aid = String(req.params["assignmentId"]);
  if (!isUUID(aid)) { res.status(400).json({ error: "id non valido" }); return; }
  const puntiA = Number(req.body?.puntiA), puntiB = Number(req.body?.puntiB);
  const iscrizioneId = String(req.body?.iscrizioneId ?? "");
  if (!Number.isFinite(puntiA) || !Number.isFinite(puntiB)) { res.status(422).json({ error: "Punti non validi" }); return; }
  if (!isUUID(iscrizioneId)) { res.status(400).json({ error: "iscrizioneId non valido" }); return; }
  const [a] = await db.select().from(burracoAssignmentsTable).where(eq(burracoAssignmentsTable.id, aid));
  if (!a) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const [i] = await db.select().from(burracoIscrizioniTable).where(and(eq(burracoIscrizioniTable.id, iscrizioneId), eq(burracoIscrizioniTable.sessionId, a.sessionId)));
  if (!i) { res.status(403).json({ error: "Iscritto non in questa serata." }); return; }
  // Se la manche ha già un esito ufficiale, la proposta non ha più senso.
  const [esito] = await db.select().from(burracoEsitiTable).where(and(eq(burracoEsitiTable.assignmentId, aid), eq(burracoEsitiTable.attuale, true)));
  if (esito) { res.status(409).json({ error: "Il risultato è già stato convalidato dalla regia." }); return; }
  const pa = Math.round(puntiA), pb = Math.round(puntiB);
  await db.insert(burracoProposteTable).values({ assignmentId: aid, iscrizioneId, puntiA: pa, puntiB: pb })
    .onConflictDoUpdate({
      target: [burracoProposteTable.assignmentId, burracoProposteTable.iscrizioneId],
      set: { puntiA: pa, puntiB: pb, updatedAt: new Date() },
    });
  const state = await broadcast(a.sessionId);
  res.json({ ok: true, state });
});

/* Adapter EsitoStore sopra una transazione Drizzle. Tutte le letture passano dal `tx`
   (riga assignment già lockata FOR UPDATE dal chiamante): niente `await db.<query>`
   dentro la tx mutante (memoria `reference_casino_pool_deadlock`). */
type Tx2 = Parameters<Parameters<typeof db.transaction>[0]>[0];
const esitoStoreOf = (tx: Tx2, assignmentId: string): EsitoStore => ({
  loadAttuale: async (): Promise<StoredEsito | null> => {
    const [e] = await tx.select().from(burracoEsitiTable)
      .where(and(eq(burracoEsitiTable.assignmentId, assignmentId), eq(burracoEsitiTable.attuale, true)));
    if (!e) return null;
    return {
      versione: e.versione, stato: e.stato as EsitoStato,
      puntiA: e.puntiA, puntiB: e.puntiB,
      vpCalcolatoA: e.vpCalcolatoA, vpCalcolatoB: e.vpCalcolatoB,
      vpOverrideA: e.vpOverrideA, vpOverrideB: e.vpOverrideB,
      vpEffettivoA: e.vpEffettivoA, vpEffettivoB: e.vpEffettivoB,
      vpMotivoOverride: e.vpMotivoOverride, motivo: e.motivo,
    };
  },
  insertVersione: async (dati, versione) => {
    await tx.update(burracoEsitiTable).set({ attuale: false })
      .where(and(eq(burracoEsitiTable.assignmentId, assignmentId), eq(burracoEsitiTable.attuale, true)));
    await tx.insert(burracoEsitiTable).values({ assignmentId, versione, attuale: true, ...dati });
  },
  addToPair: async (pairId, deltaPunti, deltaVp) => {
    await tx.update(burracoPairsTable).set({
      totalScore: sql`${burracoPairsTable.totalScore} + ${deltaPunti}`,
      totalVp: sql`${burracoPairsTable.totalVp} + ${deltaVp}`,
    }).where(eq(burracoPairsTable.id, pairId));
  },
});

// Risolve una convalida/non-disputato condividendo lock, VP e idempotenza.
async function eseguiEsito(aid: string, build: (session: typeof burracoSessionsTable.$inferSelect, pairAId: string | null, pairBId: string | null) => ConvInput) {
  return db.transaction(async (tx) => {
    // Lock della riga manche: serializza convalide concorrenti (doppio tocco → invariato).
    const [a] = await tx.select().from(burracoAssignmentsTable).where(eq(burracoAssignmentsTable.id, aid)).for("update");
    if (!a) return { http: 404 as const, body: { error: "Tavolo non trovato" } };
    const [session] = await tx.select().from(burracoSessionsTable).where(eq(burracoSessionsTable.id, a.sessionId));
    if (!session) return { http: 404 as const, body: { error: "Serata non trovata" } };
    const input = build(session, a.pairAId, a.pairBId);
    const r = await convalidaOnce(esitoStoreOf(tx, aid), { pairAId: a.pairAId, pairBId: a.pairBId }, input);
    if (r.tipo === "serve_correzione") return { http: 409 as const, body: { error: "C'è già un esito ufficiale. Conferma la correzione e indica il motivo.", serveCorrezione: true } };
    // Specchio sui campi "legacy" della manche così la UI esistente (TableCard) continua a
    // mostrare l'esito; i punti/VP ricchi vivono in burraco_esiti, qui solo la vista rapida.
    await tx.update(burracoAssignmentsTable)
      .set({ scoreA: input.puntiA, scoreB: input.puntiB, submitted: true })
      .where(eq(burracoAssignmentsTable.id, aid));
    return { http: 200 as const, body: { ok: true, esito: r }, sessionId: a.sessionId };
  });
}

// ── Convalida della regia: UNICO evento che fa punteggio. VP AUTOMATICI + override. ──
router.post("/gestione/burraco/assignments/:assignmentId/convalida", async (req, res): Promise<void> => {
  const aid = String(req.params["assignmentId"]);
  if (!isUUID(aid)) { res.status(400).json({ error: "id non valido" }); return; }
  const puntiA = Number(req.body?.puntiA), puntiB = Number(req.body?.puntiB);
  if (!Number.isFinite(puntiA) || !Number.isFinite(puntiB)) { res.status(422).json({ error: "Punti di gioco non validi" }); return; }
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const vpOverrideA = num(req.body?.vpOverrideA), vpOverrideB = num(req.body?.vpOverrideB);
  if ((vpOverrideA !== null && !Number.isFinite(vpOverrideA)) || (vpOverrideB !== null && !Number.isFinite(vpOverrideB))) {
    res.status(422).json({ error: "Override VP non valido" }); return;
  }
  const out = await eseguiEsito(aid, (session): ConvInput => {
    const pa = Math.round(puntiA), pb = Math.round(puntiB);
    // VP AUTOMATICI dal motore (se la serata usa i VP); altrimenti 0.
    const calc = session.usaVp ? calcolaVp(pa, pb, regoleDiSessione(session.config)) : { vpA: 0, vpB: 0 };
    // Override manuale del regista: se impostato, PREVALE (lato per lato).
    const eff = session.usaVp ? vpEffettivi({ vpCalcolatoA: calc.vpA, vpCalcolatoB: calc.vpB, vpOverrideA, vpOverrideB }) : { vpA: 0, vpB: 0 };
    const haOverride = session.usaVp && (vpOverrideA !== null || vpOverrideB !== null);
    return {
      stato: "convalidato", puntiA: pa, puntiB: pb,
      vpCalcolatoA: calc.vpA, vpCalcolatoB: calc.vpB,
      vpOverrideA: session.usaVp ? vpOverrideA : null, vpOverrideB: session.usaVp ? vpOverrideB : null,
      vpEffettivoA: eff.vpA, vpEffettivoB: eff.vpB,
      vpMotivoOverride: haOverride ? (String(req.body?.vpMotivo ?? "").trim() || null) : null,
      motivo: String(req.body?.motivo ?? "").trim() || null,
      correzione: req.body?.correzione === true,
    };
  });
  if (out.http !== 200) { res.status(out.http).json(out.body); return; }
  const state = await broadcast(out.sessionId!);
  res.json({ ...out.body, state });
});

// ── Non disputato (con motivo): esito ufficiale che NON assegna punti né VP. ──
router.post("/gestione/burraco/assignments/:assignmentId/non-disputato", async (req, res): Promise<void> => {
  const aid = String(req.params["assignmentId"]);
  if (!isUUID(aid)) { res.status(400).json({ error: "id non valido" }); return; }
  const motivo = String(req.body?.motivo ?? "").trim();
  if (!motivo) { res.status(422).json({ error: "Scrivi il motivo per cui il tavolo non è stato disputato." }); return; }
  const out = await eseguiEsito(aid, (): ConvInput => ({
    stato: "non_disputato", puntiA: null, puntiB: null,
    vpCalcolatoA: null, vpCalcolatoB: null, vpOverrideA: null, vpOverrideB: null,
    vpEffettivoA: null, vpEffettivoB: null, vpMotivoOverride: null,
    motivo, correzione: req.body?.correzione === true,
  }));
  if (out.http !== 200) { res.status(out.http).json(out.body); return; }
  const state = await broadcast(out.sessionId!);
  res.json({ ...out.body, state });
});

// ── Pubblicazione: istantanea definitiva + accoda un invio per iscritto confermato (STUB). ──
router.post("/gestione/burraco/sessions/:id/pubblica", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const state = await loadState(id);
  if (!state) { res.status(404).json({ error: "Serata non trovata" }); return; }
  const snapshot = {
    quando: new Date().toISOString(),
    classifica: state.standings.map((p, i) => ({ pos: i + 1, pairId: p.id, nome: p.name || `${p.player1} & ${p.player2}`, punti: p.totalScore, vp: p.totalVp })),
  };
  // Accoda un invio per ogni iscritto con email CONFERMATA (chiave unica serata+email → niente doppioni).
  const destinatari = state.iscrizioni.filter(i => i.emailConfermataAt);
  await db.transaction(async (tx) => {
    const cur = (state.session.config ?? {}) as Record<string, unknown>;
    await tx.update(burracoSessionsTable).set({ config: { ...cur, pubblicazione: snapshot }, updatedAt: new Date() }).where(eq(burracoSessionsTable.id, id));
    for (const i of destinatari) {
      await tx.insert(burracoInviiTable).values({ sessionId: id, iscrizioneId: i.id, email: i.email })
        .onConflictDoNothing({ target: [burracoInviiTable.sessionId, burracoInviiTable.iscrizioneId] });
    }
  });
  // NOTA ONESTA: la SPEDIZIONE è uno stub — le righe restano 'in_coda', non parte nessuna email.
  await broadcast(id);
  res.json({ ok: true, pubblicazione: snapshot, accodati: destinatari.length, inviateDavvero: 0, nota: "Coda predisposta: nessuna email spedita (stub)." });
});

export type { BurracoPair, BurracoAssignment };
export default router;
