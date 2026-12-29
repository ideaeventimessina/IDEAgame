/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Modalità Gestione — CASINO (backend) ────────────────────────────────────
   Fish virtuali. Il dealer inquadra il QR del giocatore e paga/preleva fish.
   Cassa fish + classifiche per tavolo e serata (Master). Ledger completo.
   Rotte pubbliche: l'accesso è governato da masterCode / dealerCode / playerCode.
──────────────────────────────────────────────────────────────────────────── */

import { Router } from "express";
import { randomInt } from "node:crypto";
import { and, eq, desc, asc, sql, inArray } from "drizzle-orm";
import {
  db,
  casinoSessionsTable,
  casinoTablesTable,
  casinoPlayersTable,
  casinoTransactionsTable,
} from "@workspace/db";
import { emitToRoom } from "../socket.js";
import {
  PAYOUT, bjOutcome, creditFor,
  rouletteWinMoves, alreadySettled, rouletteCanSpin,
  payAll, iscriviConDotazione, type FishTx, type FishMove,
  type SmSuit, type SmCard, smHandTotal, smBust, smOutcome, smCreditFor,
} from "./gestione-casino-atomic-lib.js";
import {
  HORSES as SPRINT_HORSES, RULES as SPRINT_RULES, projectRace, snapToGrid,
  action as sprintEngineAction,
  type RaceInput as SprintInput, type Pilot as SprintPilot,
} from "./gestione-sprint-engine.js";
import { ripulisci, accessoRichiesto, codiceRegiaValido, accreditoDealerAmmesso, tettoDealer } from "../lib/casino-regia.js";

const router = Router();
const DEFAULT_START_FISH = 500;

/* ── Regia della serata: codice nell'header x-master-code ────────────────────
   Tutte le rotte /gestione/casino/sessions/:id/... passano di qui (vedi
   lib/casino-regia.ts): l'iscrizione dal QR resta pubblica, le letture senza
   codice regia ricevono lo stato ripulito (niente codici, mazzi, config), tutto
   il resto (setup, tavoli, dealer, fine serata) vuole il codice regia. */
router.use("/gestione/casino/sessions/:id", async (req, res, next): Promise<void> => {
  const id = String(req.params["id"] ?? "");
  const accesso = accessoRichiesto(req.method, req.path);
  if (accesso === "pubblico") { next(); return; }
  let regia = false;
  const fornito = req.header("x-master-code");
  if (fornito && /^[0-9a-f-]{36}$/i.test(id)) {
    const [s] = await db.select({ masterCode: casinoSessionsTable.masterCode }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
    regia = codiceRegiaValido(fornito, s?.masterCode);
  }
  if (accesso === "regia" && !regia) {
    res.status(403).json({ error: "Serve il codice regia della serata." });
    return;
  }
  res.locals["regia"] = regia;
  if (!regia) {
    const json = res.json.bind(res);
    res.json = ((corpo: unknown) => json(ripulisci(corpo))) as typeof res.json;
  }
  next();
});

/* Tetto di un accredito manuale del dealer (fiche "coniate" a mano). */
async function dentroTettoDealer(sessionId: string, delta: number): Promise<boolean> {
  if (delta <= 0) return true;
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  const start = ((s?.config ?? {}) as { startFish?: number }).startFish;
  return accreditoDealerAmmesso(delta, start);
}
const erroreTetto = (sessionStart?: number) => ({ error: `Accredito oltre il tetto per singolo movimento (${tettoDealer(sessionStart)} fiche).` });

/* ── Atomicità dei soldi ──────────────────────────────────────────────────────
   Tipo della transazione Drizzle (parametro del callback di db.transaction). */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/* Esito di un endpoint eseguito dentro mutateSession: status HTTP + corpo JSON. */
type EpResult = { status: number; body: unknown };

/* Movimento ATOMICO di fiche dentro una transazione: UPDATE condizionale in SQL
   (`fish_balance = fish_balance + delta`, niente read-modify-write JS) + riga di
   ledger nella STESSA transazione. Per le USCITE (`requireFunds`) l'UPDATE ha un
   WHERE che impedisce lo scoperto in modo atomico: se non tocca righe ritorna null
   e NON scrive ledger. Elimina lost-update e ledger disallineato (report §0a/§0b). */
export async function moveFish(tx: Tx, sessionId: string, move: FishMove): Promise<number | null> {
  const guard = move.requireFunds
    ? and(eq(casinoPlayersTable.id, move.playerId), sql`${casinoPlayersTable.fishBalance} + ${move.delta} >= 0`)
    : eq(casinoPlayersTable.id, move.playerId);
  const rows = await tx.update(casinoPlayersTable)
    .set({ fishBalance: sql`${casinoPlayersTable.fishBalance} + ${move.delta}` })
    .where(guard)
    .returning({ balance: casinoPlayersTable.fishBalance });
  const balanceAfter = rows[0]?.balance;
  if (balanceAfter == null) return null;
  await tx.insert(casinoTransactionsTable).values({
    sessionId, tableId: move.tableId ?? null, dealerCode: move.dealerCode ?? "",
    playerId: move.playerId, delta: move.delta, kind: move.kind, balanceAfter,
  });
  return balanceAfter;
}
/* Adapter FishTx (per i pagamenti in blocco della lib) legato a una tx + serata. */
export const fishTxOf = (tx: Tx, sessionId: string): FishTx => ({ pay: (m) => moveFish(tx, sessionId, m) });

/* Esegue una mutazione della serata in modo ATOMICO e SERIALIZZATO:
   db.transaction → SELECT … FOR UPDATE sulla riga della serata (lock) → rilettura
   del config FRESCO → callback (muove saldi/ledger via `tx`, muta `cfg`) →
   riscrittura del config nella STESSA transazione (solo se `save`). Il lock di riga
   serializza le operazioni concorrenti sulla stessa serata: il read-modify-write
   dell'intero jsonb non può più sovrascrivere tavoli diversi (fix report §5/§0c). */
export async function mutateSession<T>(
  sessionId: string,
  fn: (tx: Tx, cfg: CasinoConfig) => Promise<{ save: boolean; result: T }>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ config: casinoSessionsTable.config })
      .from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cfg = (row?.config ? JSON.parse(JSON.stringify(row.config)) : {}) as CasinoConfig;
    const { save, result } = await fn(tx, cfg);
    if (save) await tx.update(casinoSessionsTable).set({ config: cfg }).where(eq(casinoSessionsTable.id, sessionId));
    return result;
  });
}

/* Config della serata (jsonb, niente migrazioni):
   { startFish, tvCode, playerAvatars:{playerId:url}, pendingBets:{playerId:{amount,tableId,at}} } */
/* Tavoli da gioco interattivi (80" touch). Vista dall'alto. Pilota: roulette.
   Ogni postazione ha un codice (QR) che il giocatore scansiona per sedersi e
   puntare dal telefono sul tappeto condiviso, scalando dal suo saldo fiche. */
export type RouletteBet = { id: string; seatNo: number; playerId: string; kind: string; numbers: number[]; amount: number };
type GameSeat = { code: string; playerId: string | null };
export type GameTable = {
  id: string; type: "roulette"; name: string; displayCode: string;
  phase: "betting" | "spinning" | "result"; round: number;
  seats: Record<string, GameSeat>;      // seatNo → { code, playerId }
  bets: RouletteBet[];
  result: { number: number; at: string } | null;
  history: number[];
  dealerCode?: string | null;           // se valorizzato: un dealer comanda questo tavolo dal suo telefono (null = gioco autonomo/80")
};
export type CasinoConfig = {
  startFish?: number;
  tvCode?: string;
  playerAvatars?: Record<string, string>;
  pendingBets?: Record<string, { amount: number; tableId: string | null; at: string }>;
  gameTables?: Record<string, GameTable>;
  bjTables?: Record<string, BjTable>;
  siciliaTables?: Record<string, SiciliaTable>;
  sprintTables?: Record<string, SprintTable>;
  poolTables?: Record<string, PoolTable>;
  smTables?: Record<string, SmTable>;
  /** Partita di roulette veloce aperta dal ponte Jarvis (vedi routes/ponte-jarvis.ts). */
  jarvis?: { tableId: string; playerId: string; giri: number; ultimi: number[]; creata: string };
};
const cfgOf = (session: { config?: unknown }): CasinoConfig => (session?.config ?? {}) as CasinoConfig;
async function patchConfig(id: string, patch: Partial<CasinoConfig>): Promise<void> {
  // Merge sotto lock di riga (rilettura fresca): non sovrascrive chiavi scritte in
  // parallelo da un altro tavolo/dealer della stessa serata (report §5).
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, ...patch } }).where(eq(casinoSessionsTable.id, id));
  });
}
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/* Codici master/dealer/giocatore/tavolo/TV: sono le CHIAVI d'accesso del casinò, quindi
   RNG crittografico (node:crypto randomInt, uniforme sull'alfabeto) — non Math.random,
   che è prevedibile. Stesso alfabeto, stessa lunghezza di prima. */
export const makeCode = (n = 6) => Array.from({ length: n }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const isUUID = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const room = (id: string) => `casino:${id}`;

async function loadState(id: string) {
  const [session] = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  if (!session) return null;
  const tables = await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.sessionId, id)).orderBy(asc(casinoTablesTable.tableNumber));
  const players = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.sessionId, id)).orderBy(desc(casinoPlayersTable.fishBalance));
  const cassaTotale = players.reduce((s, p) => s + p.fishBalance, 0);
  const perTable = tables.map(t => ({ tableId: t.id, tableNumber: t.tableNumber, name: t.name, total: players.filter(p => p.tableId === t.id).reduce((s, p) => s + p.fishBalance, 0), players: players.filter(p => p.tableId === t.id).length }));
  const cfg = cfgOf(session);
  // Giocatori arricchiti con la foto (dal config) + la puntata in sospeso.
  const avatars = cfg.playerAvatars ?? {};
  const bets = cfg.pendingBets ?? {};
  const playersRich = players.map(p => ({ ...p, avatarUrl: avatars[p.id] ?? null, pendingBet: bets[p.id]?.amount ?? 0 }));
  return {
    session, tables,
    players: playersRich, standings: playersRich,
    cassaTotale, perTable,
    startFish: cfg.startFish ?? DEFAULT_START_FISH,
    tvCode: cfg.tvCode ?? null,
  };
}
async function broadcast(id: string) { const s = await loadState(id); if (s) emitToRoom(room(id), "casino:state", ripulisci(s)); return s; }

// ── Crea serata ───────────────────────────────────────────────────────────────
router.post("/gestione/casino/sessions", async (req, res): Promise<void> => {
  const name = String(req.body?.name ?? "IDEACASINO").slice(0, 80);
  // Setup primo ingresso: quanti dealer/tavoli + fiche iniziali (default 500).
  const dealers = Math.min(12, Math.max(0, Math.round(Number(req.body?.dealers ?? 0)) || 0));
  const startFish = Math.min(100000, Math.max(0, Math.round(Number(req.body?.startFish ?? DEFAULT_START_FISH)) || DEFAULT_START_FISH));
  // Tavolo STANDALONE (lanciato da fuori, dal planetario): niente registrazione centrale
  // "Entra & gioca", il giocatore si registra (nome+selfie) direttamente dal QR della sedia.
  const standalone = req.body?.standalone === true;
  let masterCode = makeCode(), joinCode = makeCode();
  for (let i = 0; i < 6; i++) {
    const [m] = await db.select({ id: casinoSessionsTable.id }).from(casinoSessionsTable).where(eq(casinoSessionsTable.masterCode, masterCode));
    const [j] = await db.select({ id: casinoSessionsTable.id }).from(casinoSessionsTable).where(eq(casinoSessionsTable.joinCode, joinCode));
    if (!m && !j) break;
    masterCode = makeCode(); joinCode = makeCode();
  }
  const tvCode = makeCode();
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
  const [session] = await db.insert(casinoSessionsTable).values({
    name, masterCode, joinCode, expiresAt, config: { startFish, tvCode, ...(standalone ? { standalone: true } : {}) },
  }).returning();
  // Crea i tavoli richiesti, ognuno col suo dealerCode.
  for (let n = 1; n <= dealers; n++) {
    let dealerCode = makeCode();
    for (let i = 0; i < 6; i++) { const [d] = await db.select({ id: casinoTablesTable.id }).from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, dealerCode)); if (!d) break; dealerCode = makeCode(); }
    await db.insert(casinoTablesTable).values({ sessionId: session!.id, tableNumber: n, name: `Tavolo ${n}`, dealerCode });
  }
  const full = await loadState(session!.id);
  res.status(201).json(full?.session ?? session);
});

// ── Risolvi codice (master | dealer | join) ─────────────────────────────────────
router.get("/gestione/casino/resolve/:code", async (req, res): Promise<void> => {
  const code = String(req.params["code"]).toUpperCase().trim();
  const [master] = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.masterCode, code));
  if (master) { res.json({ role: "master", sessionId: master.id, name: master.name }); return; }
  const [dealer] = await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, code));
  if (dealer) { res.json({ role: "dealer", sessionId: dealer.sessionId, tableId: dealer.id }); return; }
  const [join] = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.joinCode, code));
  if (join) { res.json({ role: "join", sessionId: join.id, name: join.name }); return; }
  // Codice TV (pubblico, nessun segreto esposto): vive nel config jsonb.
  const [tv] = await db.select().from(casinoSessionsTable).where(sql`${casinoSessionsTable.config}->>'tvCode' = ${code}`);
  if (tv) { res.json({ role: "tv", sessionId: tv.id, name: tv.name }); return; }
  res.status(404).json({ error: "Codice non trovato" });
});

// ── Stato completo (Master / TV) ────────────────────────────────────────────────
router.get("/gestione/casino/sessions/:id", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const state = await loadState(id);
  if (!state) { res.status(404).json({ error: "Non trovata" }); return; }
  res.json(state);
});

// ── Setup primo ingresso (Master): quanti dealer + fiche iniziali ──────────────
router.post("/gestione/casino/sessions/:id/setup", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const dealers = Math.min(12, Math.max(0, Math.round(Number(req.body?.dealers ?? 0)) || 0));
  const startFish = Math.min(100000, Math.max(0, Math.round(Number(req.body?.startFish ?? DEFAULT_START_FISH)) || DEFAULT_START_FISH));
  await patchConfig(id, { startFish });
  // Crea i tavoli mancanti per arrivare a 'dealers' totali.
  const existing = await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.sessionId, id));
  for (let n = existing.length + 1; n <= dealers; n++) {
    let dealerCode = makeCode();
    for (let i = 0; i < 6; i++) { const [d] = await db.select({ id: casinoTablesTable.id }).from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, dealerCode)); if (!d) break; dealerCode = makeCode(); }
    await db.insert(casinoTablesTable).values({ sessionId: id, tableNumber: n, name: `Tavolo ${n}`, dealerCode });
  }
  const state = await broadcast(id);
  res.json(state ?? { ok: true });
});

// ── Tavoli (master) ───────────────────────────────────────────────────────────
router.post("/gestione/casino/sessions/:id/tables", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const existing = await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.sessionId, id));
  const tableNumber = existing.length + 1;
  let dealerCode = makeCode();
  for (let i = 0; i < 6; i++) { const [d] = await db.select({ id: casinoTablesTable.id }).from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, dealerCode)); if (!d) break; dealerCode = makeCode(); }
  const name = String(req.body?.name ?? `Tavolo ${tableNumber}`).slice(0, 40);
  const [t] = await db.insert(casinoTablesTable).values({ sessionId: id, tableNumber, name, dealerCode }).returning();
  await broadcast(id);
  res.status(201).json(t);
});

router.delete("/gestione/casino/sessions/:id/tables/:tableId", async (req, res): Promise<void> => {
  const id = String(req.params["id"]), tid = String(req.params["tableId"]);
  await db.delete(casinoTablesTable).where(and(eq(casinoTablesTable.id, tid), eq(casinoTablesTable.sessionId, id)));
  await broadcast(id);
  res.json({ ok: true });
});

// ── Iscrizione giocatore (dal QR serata) ────────────────────────────────────────
router.post("/gestione/casino/sessions/:id/players", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const nickname = String(req.body?.nickname ?? "").trim().slice(0, 30);
  if (!nickname) { res.status(400).json({ error: "Nome obbligatorio" }); return; }
  // SELFIE OBBLIGATORIO: il casinò è un segnapunti, il dealer riconosce l'ospite dalla FACCIA.
  // Senza una foto valida non si entra (regola richiesta da Andrea, 2026-11-12).
  const photo = typeof req.body?.photo === "string" ? String(req.body.photo) : "";
  if (!photo.startsWith("data:image/")) { res.status(400).json({ error: "Serve la foto: scatta un selfie per entrare" }); return; }
  if (photo.length > 400_000) { res.status(400).json({ error: "Foto troppo grande, riprova" }); return; }
  const tableId = req.body?.tableId && isUUID(String(req.body.tableId)) ? String(req.body.tableId) : null;
  let playerCode = makeCode(7);
  for (let i = 0; i < 6; i++) { const [p] = await db.select({ id: casinoPlayersTable.id }).from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, playerCode)); if (!p) break; playerCode = makeCode(7); }
  // Ogni giocatore parte con le fiche iniziali della serata (default 500).
  const [session] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  const startFish = (cfgOf(session ?? {}).startFish) ?? DEFAULT_START_FISH;
  // Le fiche iniziali entrano dal LIBRO MASTRO (riga "buyin"), non scritte a mano nel
  // saldo: così somma dei movimenti = saldo, anche nei totali della serata.
  const player = await db.transaction(async (tx) => {
    const { playerId } = await iscriviConDotazione({
      pay: (m) => moveFish(tx, id, m),
      creaGiocatore: async () => (await tx.insert(casinoPlayersTable).values({ sessionId: id, nickname, playerCode, tableId, fishBalance: 0 }).returning({ id: casinoPlayersTable.id }))[0]!.id,
    }, startFish);
    return (await tx.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId)))[0];
  });
  // Selfie al login (riconoscibile al tavolo): dataURL ~256px salvato in config (come la Home).
  {
    const cur = cfgOf(session ?? {});
    await patchConfig(id, { playerAvatars: { ...(cur.playerAvatars ?? {}), [player!.id]: photo } });
  }
  const full = await broadcast(id);
  const rich = full?.players.find(p => p.id === player!.id) ?? player;
  res.status(201).json(rich);
});

// ── Risolvi giocatore dal suo codice (scan dealer + vista giocatore) ────────────
router.get("/gestione/casino/player/:playerCode", async (req, res): Promise<void> => {
  const code = String(req.params["playerCode"]).toUpperCase().trim();
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, code));
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const [session] = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.id, player.sessionId));
  const avatarUrl = (cfgOf(session ?? {}).playerAvatars ?? {})[player.id] ?? null;
  res.json({ player: { ...player, avatarUrl }, sessionName: session?.name ?? "", sessionId: player.sessionId });
});

// ── FALLBACK selfie: il giocatore aggiunge/rifà la sua foto dal wallet (per chi è
//    entrato senza, es. ospiti di serate vecchie). Salva in config.playerAvatars. ──
router.post("/gestione/casino/player/:playerCode/selfie", async (req, res): Promise<void> => {
  const code = String(req.params["playerCode"]).toUpperCase().trim();
  const photo = typeof req.body?.["photo"] === "string" ? String(req.body["photo"]) : "";
  if (!photo.startsWith("data:image/")) { res.status(400).json({ error: "Serve la foto: scatta un selfie" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, code));
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const [session] = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.id, player.sessionId));
  await patchConfig(player.sessionId, { playerAvatars: { ...(cfgOf(session ?? {}).playerAvatars ?? {}), [player.id]: photo } });
  res.json({ ok: true });
});

// ── Vista Dealer (il suo tavolo) ────────────────────────────────────────────────
router.get("/gestione/casino/dealer/:dealerCode", async (req, res): Promise<void> => {
  const code = String(req.params["dealerCode"]).toUpperCase().trim();
  const [table] = await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, code));
  if (!table) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const players = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.sessionId, table.sessionId)).orderBy(desc(casinoPlayersTable.fishBalance));
  const [session] = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.id, table.sessionId));
  res.json({ table, sessionName: session?.name ?? "", sessionId: table.sessionId, tablePlayers: players.filter(p => p.tableId === table.id), allPlayers: players });
});

// ── Dealer lega un giocatore al proprio tavolo (tap sulla foto) ─────────────────
router.post("/gestione/casino/seat", async (req, res): Promise<void> => {
  const { dealerCode, playerId, playerCode, seat } = req.body as { dealerCode?: string; playerId?: string; playerCode?: string; seat?: boolean };
  const [table] = dealerCode ? await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, String(dealerCode).toUpperCase().trim())) : [undefined];
  if (!table) { res.status(403).json({ error: "Dealer non autorizzato" }); return; }
  const [player] = playerId && isUUID(String(playerId))
    ? await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, String(playerId)))
    : await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(playerCode ?? "").toUpperCase().trim()));
  if (!player || player.sessionId !== table.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  // seat=false stacca il giocatore dal tavolo; altrimenti lo lega a questo tavolo.
  const newTableId = seat === false ? null : table.id;
  await db.update(casinoPlayersTable).set({ tableId: newTableId }).where(eq(casinoPlayersTable.id, player.id));
  await broadcast(table.sessionId);
  res.json({ ok: true, tableId: newTableId });
});

// ── Giocatore piazza una puntata (si instrada sul suo tavolo) ───────────────────
router.post("/gestione/casino/bet", async (req, res): Promise<void> => {
  const { playerCode, playerId, amount } = req.body as { playerCode?: string; playerId?: string; amount?: number };
  const amt = Math.round(Number(amount));
  const [player] = playerId && isUUID(String(playerId))
    ? await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, String(playerId)))
    : await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(playerCode ?? "").toUpperCase().trim()));
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const [session] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, player.sessionId));
  const cur = cfgOf(session ?? {});
  const bets = { ...(cur.pendingBets ?? {}) };
  if (!Number.isFinite(amt) || amt <= 0) {
    // amount 0/assente = annulla la puntata in sospeso.
    delete bets[player.id];
  } else {
    if (amt > player.fishBalance) { res.status(409).json({ error: "Fiche insufficienti", balance: player.fishBalance }); return; }
    bets[player.id] = { amount: amt, tableId: player.tableId ?? null, at: new Date().toISOString() };
  }
  await patchConfig(player.sessionId, { pendingBets: bets });
  await broadcast(player.sessionId);
  res.json({ ok: true, pendingBet: bets[player.id]?.amount ?? 0 });
});

// ── Transazione fish (dealer paga/preleva) ──────────────────────────────────────
router.post("/gestione/casino/tx", async (req, res): Promise<void> => {
  const { dealerCode, playerCode, playerId, delta, kind } = req.body as { dealerCode?: string; playerCode?: string; playerId?: string; delta?: number; kind?: string };
  const amt = Number(delta);
  if (!Number.isFinite(amt) || amt === 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  const [table] = dealerCode ? await db.select().from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, String(dealerCode).toUpperCase().trim())) : [undefined];
  if (!table) { res.status(403).json({ error: "Dealer non autorizzato" }); return; }
  const [player] = playerId && isUUID(String(playerId))
    ? await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, String(playerId)))
    : await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(playerCode ?? "").toUpperCase().trim()));
  if (!player || player.sessionId !== table.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  // ATOMICO: UPDATE saldo (con guard anti-scoperto) + INSERT ledger nella stessa tx.
  const amtDelta = Math.round(amt);
  if (!(await dentroTettoDealer(table.sessionId, amtDelta))) { res.status(403).json(erroreTetto()); return; }
  const newBalance = await db.transaction((tx) => moveFish(tx, table.sessionId, {
    playerId: player.id, delta: amtDelta, kind: String(kind ?? (amt > 0 ? "pay" : "take")),
    tableId: table.id, dealerCode: table.dealerCode, requireFunds: true,
  }));
  if (newBalance == null) { res.status(409).json({ error: "Fish insufficienti", balance: player.fishBalance }); return; }
  // Risolta la giocata: azzero l'eventuale puntata in sospeso del giocatore.
  const [sCfg] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, table.sessionId));
  const curBets = cfgOf(sCfg ?? {}).pendingBets ?? {};
  if (curBets[player.id]) { const nb = { ...curBets }; delete nb[player.id]; await patchConfig(table.sessionId, { pendingBets: nb }); }
  await broadcast(table.sessionId);
  res.json({ ok: true, player: { ...player, fishBalance: newBalance }, balance: newBalance });
});

// ── Storico movimenti (Master) ──────────────────────────────────────────────────
router.get("/gestione/casino/sessions/:id/transactions", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  const tx = await db.select().from(casinoTransactionsTable).where(eq(casinoTransactionsTable.sessionId, id)).orderBy(desc(casinoTransactionsTable.createdAt)).limit(100);
  res.json({ transactions: tx });
});

router.post("/gestione/casino/sessions/:id/end", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  await db.update(casinoSessionsTable).set({ status: "ended", updatedAt: new Date() }).where(eq(casinoSessionsTable.id, id));
  await broadcast(id);
  res.json({ ok: true });
});

/** Cavallo: due numeri diversi vicini sul panno (stessa riga o stessa colonna), oppure 0 con 1, 2 o 3. */
function cavalloValido(n: number[]): boolean {
  if (n.length !== 2) return false;
  const [a, b] = [Math.min(n[0]!, n[1]!), Math.max(n[0]!, n[1]!)];
  if (a === b) return false;
  if (a === 0) return b >= 1 && b <= 3;
  return b - a === 3 || (b - a === 1 && a % 3 !== 0);
}

// ══════════════════ TAVOLI INTERATTIVI — ROULETTE ══════════════════════════════
// RED / PAYOUT / betWins / creditFor / HORSE_MULT: quote e esito INVARIATI, spostati
// in gestione-casino-atomic-lib (testabili). Qui restano solo le rotte.
// Trova il tavolo (e la sessione) a partire dal codice display o dal codice di una sedia.
// Le partite aperte da Jarvis (config.jarvis) si giocano SOLO dal ponte con la sua
// chiave: dal codice del tavolo pubblico si possono guardare (GET), non manovrare.
async function findGameTable(code: string, opts: { soloLettura?: boolean } = {}): Promise<{ sessionId: string; table: GameTable; seatNo?: string; isDealer?: boolean } | null> {
  const c = code.toUpperCase().trim();
  const sessions = await db.select({ id: casinoSessionsTable.id, config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.status, "active"));
  for (const s of sessions) {
    if (!opts.soloLettura && (s.config as { jarvis?: unknown } | null)?.jarvis) continue;
    const tables = ((s.config ?? {}) as CasinoConfig).gameTables ?? {};
    for (const t of Object.values(tables)) {
      if (t.displayCode === c) return { sessionId: s.id, table: t };
      if (t.dealerCode && t.dealerCode === c) return { sessionId: s.id, table: t, isDealer: true };
      const seatNo = Object.keys(t.seats).find(n => t.seats[n]!.code === c);
      if (seatNo) return { sessionId: s.id, table: t, seatNo };
    }
  }
  return null;
}
async function saveGameTable(sessionId: string, table: GameTable): Promise<void> {
  // Scrittura mirata del SINGOLO tavolo sotto lock di riga (rilettura fresca dentro
  // la transazione): due operazioni concorrenti su tavoli diversi della stessa
  // serata non si sovrascrivono più (report §5).
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, gameTables: { ...(cur.gameTables ?? {}), [table.id]: table } } }).where(eq(casinoSessionsTable.id, sessionId));
  });
}
// Stato arricchito del tavolo per display e controller (nomi/foto/saldi delle sedie).
async function tableState(sessionId: string, table: GameTable) {
  const players = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.sessionId, sessionId));
  const cfg = cfgOf({ config: (await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)))[0]?.config });
  const avatars = cfg.playerAvatars ?? {};
  const seats = Object.fromEntries(Object.entries(table.seats).map(([no, s]) => {
    const p = s.playerId ? players.find(x => x.id === s.playerId) : null;
    return [no, { ...s, nickname: p?.nickname ?? null, avatarUrl: p ? (avatars[p.id] ?? null) : null, balance: p?.fishBalance ?? null }];
  }));
  const betsBySeat: Record<string, number> = {};
  for (const b of table.bets) betsBySeat[b.seatNo] = (betsBySeat[b.seatNo] ?? 0) + b.amount;
  // Il codice di comando del dealer NON si espone mai a display/sedie: solo il flag "c'è un dealer".
  const { dealerCode, ...pub } = table;
  return { table: { ...pub, seats }, betsBySeat, hasDealer: !!dealerCode };
}
function tableRoom(code: string) { return `casino:table:${code}`; }
export async function broadcastTable(sessionId: string, table: GameTable) {
  const st = await tableState(sessionId, table);
  emitToRoom(tableRoom(table.displayCode), "casino:table", st);
  return st;
}

// ── Crea un tavolo roulette (Master) ────────────────────────────────────────────
router.post("/gestione/casino/sessions/:id/game-tables", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const seatsN = Math.min(12, Math.max(1, Math.round(Number(req.body?.seats ?? 10)) || 10));
  const name = String(req.body?.name ?? "Roulette").slice(0, 40);
  const tableId = makeCode(8);
  const seats: Record<string, GameSeat> = {};
  for (let i = 1; i <= seatsN; i++) seats[String(i)] = { code: makeCode(6), playerId: null };
  const table: GameTable = { id: tableId, type: "roulette", name, displayCode: makeCode(6), phase: "betting", round: 1, seats, bets: [], result: null, history: [] };
  await saveGameTable(id, table);
  await broadcastTable(id, table);
  res.status(201).json({ table });
});

// ── Lista tavoli di gioco della serata (Master) ─────────────────────────────────
router.get("/gestione/casino/sessions/:id/game-tables", async (req, res): Promise<void> => {
  const id = String(req.params["id"]);
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  const tables = Object.values(((s?.config ?? {}) as CasinoConfig).gameTables ?? {});
  res.json({ tables });
});

// ── Stato tavolo (display 80" + controller sedia) ───────────────────────────────
router.get("/gestione/casino/table/:code", async (req, res): Promise<void> => {
  const found = await findGameTable(String(req.params["code"]), { soloLettura: true });
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const st = await tableState(found.sessionId, found.table);
  // standalone: il giocatore può registrarsi (nome+selfie) direttamente dal QR della sedia.
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, found.sessionId));
  const standalone = ((sess?.config ?? {}) as { standalone?: boolean }).standalone === true;
  res.json({ ...st, sessionId: found.sessionId, seatNo: found.seatNo ?? null, isDealer: !!found.isDealer, standalone });
});

// ── Il giocatore si siede a una postazione (scan QR sedia) ──────────────────────
router.post("/gestione/casino/table/seat", async (req, res): Promise<void> => {
  const seatCode = String(req.body?.seatCode ?? "").toUpperCase().trim();
  const playerCode = String(req.body?.playerCode ?? "").toUpperCase().trim();
  const found = await findGameTable(seatCode);
  if (!found || !found.seatNo) { res.status(404).json({ error: "Postazione non trovata" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, playerCode));
  if (!player || player.sessionId !== found.sessionId) { res.status(404).json({ error: "Accedi prima come giocatore della serata" }); return; }
  const table = found.table;
  // Se il giocatore era già su un'altra sedia di questo tavolo, liberala.
  for (const k of Object.keys(table.seats)) if (table.seats[k]!.playerId === player.id) table.seats[k]!.playerId = null;
  if (table.seats[found.seatNo]!.playerId && table.seats[found.seatNo]!.playerId !== player.id) { res.status(409).json({ error: "Postazione occupata" }); return; }
  table.seats[found.seatNo]!.playerId = player.id;
  await saveGameTable(found.sessionId, table);
  await broadcastTable(found.sessionId, table);
  res.json({ ok: true, seatNo: found.seatNo, tableDisplayCode: table.displayCode, player: { id: player.id, nickname: player.nickname, fishBalance: player.fishBalance } });
});

// ── Piazza una puntata (dal telefono, scalata dal saldo) ────────────────────────
router.post("/gestione/casino/table/bet", async (req, res): Promise<void> => {
  const seatCode = String(req.body?.seatCode ?? "").toUpperCase().trim();
  const kind = String(req.body?.kind ?? "");
  const amount = Math.round(Number(req.body?.amount));
  const numbers = Array.isArray(req.body?.numbers) ? (req.body.numbers as unknown[]).map(n => Math.round(Number(n))).filter(n => Number.isFinite(n) && n >= 0 && n <= 36) : [];
  if (!(kind in PAYOUT)) { res.status(400).json({ error: "Tipo puntata non valido" }); return; }
  if (!Number.isFinite(amount) || amount <= 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  if ((kind === "straight" || kind === "split") && numbers.length === 0) { res.status(400).json({ error: "Scegli il numero" }); return; }
  // Il pieno copre UN numero, il cavallo DUE numeri vicini: prima un "pieno" con
  // 0..36 dentro vinceva sempre 35:1 (fiche create dal nulla).
  if (kind === "straight" && numbers.length !== 1) { res.status(400).json({ error: "Il pieno si gioca su un solo numero" }); return; }
  if (kind === "split" && !cavalloValido(numbers)) { res.status(400).json({ error: "Il cavallo si gioca su due numeri vicini" }); return; }
  if (kind !== "straight" && kind !== "split") numbers.length = 0;
  const found = await findGameTable(seatCode);
  if (!found || !found.seatNo) { res.status(404).json({ error: "Postazione non trovata" }); return; }
  const seatNo = found.seatNo, tableId = found.table.id;
  // ATOMICO + SERIALIZZATO: escrow (scala le fiche) e aggiunta della puntata sul
  // tavolo nella STESSA transazione → niente fiche scalate senza puntata (report §0c).
  const out = await mutateSession<{ status: number; body: Record<string, unknown>; table?: GameTable }>(found.sessionId, async (tx, cfg) => {
    const table = cfg.gameTables?.[tableId];
    if (!table) return { save: false, result: { status: 404, body: { error: "Postazione non trovata" } } };
    if (table.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Puntate chiuse" } } };
    const seat = table.seats[seatNo];
    if (!seat?.playerId) return { save: false, result: { status: 409, body: { error: "Siediti prima alla postazione" } } };
    const bal = await moveFish(tx, found.sessionId, { playerId: seat.playerId, delta: -amount, kind: "roulette_bet", tableId: null, requireFunds: true });
    if (bal == null) return { save: false, result: { status: 409, body: { error: "Fiche insufficienti" } } };
    table.bets.push({ id: makeCode(8), seatNo: Number(seatNo), playerId: seat.playerId, kind, numbers, amount });
    return { save: true, result: { status: 200, body: { ok: true, balance: bal }, table } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  if (out.table) await broadcastTable(found.sessionId, out.table);
  await broadcast(found.sessionId);
  res.json(out.body);
});

// ── Annulla l'ultima puntata della sedia (rimborso) ─────────────────────────────
router.post("/gestione/casino/table/undo", async (req, res): Promise<void> => {
  const seatCode = String(req.body?.seatCode ?? "").toUpperCase().trim();
  const found = await findGameTable(seatCode);
  if (!found || !found.seatNo) { res.status(404).json({ error: "Postazione non trovata" }); return; }
  const seatNo = Number(found.seatNo), tableId = found.table.id;
  // ATOMICO: rimozione della puntata dal tavolo + rimborso (saldo+ledger) insieme.
  const out = await mutateSession<{ status: number; body: Record<string, unknown>; table?: GameTable }>(found.sessionId, async (tx, cfg) => {
    const table = cfg.gameTables?.[tableId];
    if (!table) return { save: false, result: { status: 404, body: { error: "Postazione non trovata" } } };
    if (table.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Puntate chiuse" } } };
    const idx = [...table.bets].reverse().findIndex(b => b.seatNo === seatNo);
    if (idx === -1) return { save: false, result: { status: 404, body: { error: "Nessuna puntata da annullare" } } };
    const realIdx = table.bets.length - 1 - idx;
    const [bet] = table.bets.splice(realIdx, 1);
    await moveFish(tx, found.sessionId, { playerId: bet!.playerId, delta: bet!.amount, kind: "roulette_undo", tableId: null });
    return { save: true, result: { status: 200, body: { ok: true }, table } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  if (out.table) await broadcastTable(found.sessionId, out.table);
  await broadcast(found.sessionId);
  res.json(out.body);
});

// ── Gira la ruota: estrae il numero, paga i vincitori ───────────────────────────
router.post("/gestione/casino/table/spin", async (req, res): Promise<void> => {
  const code = String(req.body?.displayCode ?? req.body?.seatCode ?? "").toUpperCase().trim();
  const found = await findGameTable(code);
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const tableId = found.table.id;
  // IDEMPOTENTE + ATOMICO: estrazione, flip di fase e pagamento vincite in UNA sola
  // transazione sotto lock. Un secondo /spin sullo stesso giro vede phase≠"betting"
  // e ritorna il numero già estratto SENZA ripagare (report §1).
  const out = await mutateSession<{ status: number; body: Record<string, unknown>; table?: GameTable }>(found.sessionId, async (tx, cfg) => {
    const table = cfg.gameTables?.[tableId];
    if (!table) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (!rouletteCanSpin(table.phase)) {
      return { save: false, result: { status: 200, body: { ok: true, number: table.result?.number ?? null, alreadySpun: true }, table } };
    }
    const r = randomInt(37); // 0–36, zero singolo europeo — RNG crittografico (node:crypto)
    table.phase = "result";
    table.result = { number: r, at: new Date().toISOString() };
    table.history = [r, ...table.history].slice(0, 20);
    // Paga i vincitori (lo stake era già scalato all'ingresso della puntata).
    await payAll(fishTxOf(tx, found.sessionId), rouletteWinMoves(table.bets, r));
    return { save: true, result: { status: 200, body: { ok: true, number: r }, table } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  if (out.table) await broadcastTable(found.sessionId, out.table);
  await broadcast(found.sessionId);
  res.json(out.body);
});

// ── Nuovo giro: pulisce le puntate, LIBERA i posti di chi non ha puntato ─────────
//    Auto-leave: chi era seduto ma NON ha piazzato nessuna puntata nel giro appena
//    concluso lascia il posto (niente sedie-fantasma di chi non si scollega). Chi ha
//    puntato resta. Così "ogni puntata va validata, altrimenti lasci il posto".
router.post("/gestione/casino/table/next", async (req, res): Promise<void> => {
  const code = String(req.body?.displayCode ?? req.body?.seatCode ?? "").toUpperCase().trim();
  const found = await findGameTable(code);
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const tableId = found.table.id;
  // ATOMICO, sulla copia fresca del tavolo: prima leggeva il tavolo fuori dal lock
  // e azzerava anche le puntate GIÀ scalate di un giro non ancora girato.
  const out = await mutateSession<{ status: number; body: Record<string, unknown>; table?: GameTable }>(found.sessionId, async (_tx, cfg) => {
    const table = cfg.gameTables?.[tableId];
    if (!table) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (table.phase === "betting" && table.bets.length > 0) {
      return { save: false, result: { status: 409, body: { error: "Ci sono puntate sul tavolo: gira prima la ruota" } } };
    }
    const betted = new Set(table.bets.map(b => String(b.seatNo)));
    for (const [no, seat] of Object.entries(table.seats)) if (seat.playerId && !betted.has(no)) seat.playerId = null;
    table.phase = "betting"; table.bets = []; table.result = null; table.round += 1;
    return { save: true, result: { status: 200, body: { ok: true }, table } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  if (out.table) await broadcastTable(found.sessionId, out.table);
  await broadcast(found.sessionId);
  res.json(out.body);
});

// ── Abbandona tavolo (telefono): libera il posto. Le puntate del giro restano
//    SCALATE e NON vengono rimborsate (chi esce durante la manche perde la posta). ──
router.post("/gestione/casino/table/leave", async (req, res): Promise<void> => {
  const seatCode = String(req.body?.seatCode ?? "").toUpperCase().trim();
  const found = await findGameTable(seatCode);
  if (!found || !found.seatNo) { res.status(404).json({ error: "Postazione non trovata" }); return; }
  const seatNo = found.seatNo, tableId = found.table.id;
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => {
    const table = cfg.gameTables?.[tableId]; if (!table) return { save: false, result: null };
    const seat = table.seats[seatNo]; if (!seat) return { save: false, result: null };
    seat.playerId = null;                                   // libera il posto
    table.bets = table.bets.filter(b => String(b.seatNo) !== String(seatNo)); // puntate perse (già scalate, nessun rimborso)
    return { save: true, result: null };
  });
  const fr = await findGameTable(found.table.displayCode);
  if (fr) await broadcastTable(found.sessionId, fr.table);
  await broadcast(found.sessionId);
  res.json({ ok: true });
});

// ── Regia: lega/slega un DEALER a un tavolo roulette (gli dà il comando dal suo telefono) ──
router.post("/gestione/casino/sessions/:id/game-tables/:tableId/dealer", async (req, res): Promise<void> => {
  const id = String(req.params["id"]); const tableId = String(req.params["tableId"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const assign = req.body?.assign !== false; // default: assegna
  const out = await mutateSession<{ status: number; body: Record<string, unknown>; table?: GameTable }>(id, async (_tx, cfg) => {
    const table = cfg.gameTables?.[tableId];
    if (!table) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    // Riusa il codice se già assegnato (QR stabile); altrimenti ne genera uno nuovo. assign=false → slega.
    table.dealerCode = assign ? (table.dealerCode || makeCode(6)) : null;
    return { save: true, result: { status: 200, body: { ok: true, dealerCode: table.dealerCode }, table } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  if (out.table) await broadcastTable(id, out.table);
  res.json(out.body);
});

// ── Dealer risolve il giro: number dato = IBRIDO (ruota fisica, il dealer scrive il numero uscito);
//    number assente = DIGITALE (RNG). Paga i vincitori come /spin. Idempotente (solo in "betting"). ──
router.post("/gestione/casino/table/dealer-settle", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const found = await findGameTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Dealer non autorizzato" }); return; }
  const hasNum = req.body?.number != null && req.body?.number !== "";
  const num = Math.round(Number(req.body?.number));
  if (hasNum && (!Number.isFinite(num) || num < 0 || num > 36)) { res.status(400).json({ error: "Numero non valido (0–36)" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown>; table?: GameTable }>(found.sessionId, async (tx, cfg) => {
    const table = cfg.gameTables?.[tableId];
    if (!table) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (table.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Dealer non autorizzato" } } };
    if (!rouletteCanSpin(table.phase)) return { save: false, result: { status: 200, body: { ok: true, number: table.result?.number ?? null, alreadySpun: true }, table } };
    const r = hasNum ? num : randomInt(37);
    table.phase = "result"; table.result = { number: r, at: new Date().toISOString() }; table.history = [r, ...table.history].slice(0, 20);
    await payAll(fishTxOf(tx, found.sessionId), rouletteWinMoves(table.bets, r));
    return { save: true, result: { status: 200, body: { ok: true, number: r }, table } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  if (out.table) await broadcastTable(found.sessionId, out.table);
  await broadcast(found.sessionId);
  res.json(out.body);
});

// ── Dealer del tavolo: accredita/toglie fish a un giocatore (autorizzato dal codice del tavolo) ──
router.post("/gestione/casino/table/dealer-tx", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const delta = Math.round(Number(req.body?.delta));
  if (!Number.isFinite(delta) || delta === 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  const found = await findGameTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Dealer non autorizzato" }); return; }
  const playerId = String(req.body?.playerId ?? "");
  if (!isUUID(playerId)) { res.status(400).json({ error: "Giocatore non valido" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId));
  if (!player || player.sessionId !== found.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  if (!(await dentroTettoDealer(found.sessionId, delta))) { res.status(403).json(erroreTetto()); return; }
  const newBalance = await db.transaction((tx) => moveFish(tx, found.sessionId, { playerId, delta, kind: delta > 0 ? "dealer_pay" : "dealer_take", tableId: null, requireFunds: true }));
  if (newBalance == null) { res.status(409).json({ error: "Fish insufficienti", balance: player.fishBalance }); return; }
  const fr2 = await findGameTable(found.table.displayCode);
  if (fr2) await broadcastTable(found.sessionId, fr2.table);
  await broadcast(found.sessionId);
  res.json({ ok: true, balance: newBalance });
});

/* ═══ BLACKJACK ───────────────────────────────────────────────────────────────
   Tavolo interattivo 80" (sola lettura) + gioco dal telefono di ogni giocatore.
   Motore server-autorevole: 6 mazzi mescolati con RNG sicuro, banco pesca ≤16 e
   sta sul 17 (soft17 configurabile), BJ naturale 3:2, vincita 1:1, pareggio
   restituisce. Matematica intera (puntate multiple di 10 → payout sempre interi).
   La carta coperta del banco NON viene mai inviata al client prima della
   rivelazione. Saldo = casinoPlayersTable.fishBalance; stato in config.bjTables. */

type Card = { r: string; s: string }; // r: 2..10,J,Q,K,A ; s: s(picche) h(cuori) d(quadri) c(fiori)
type BjStatus = "empty" | "joined" | "bet" | "playing" | "stand" | "bust" | "blackjack" | "done";
type BjSeat = { code: string; playerId: string | null; bet: number; cards: Card[]; status: BjStatus; outcome: string | null; profit: number; doubled: boolean };
type BjResultRow = { seatNo: number; nickname: string; bet: number; total: number; outcome: string; profit: number };
type BjHistory = { hand: number; at: string; dealerTotal: number; dealerCards: Card[]; results: BjResultRow[] };
type BjTable = {
  id: string; type: "blackjack"; name: string; displayCode: string;
  phase: "waiting" | "betting" | "playing" | "dealer" | "result";
  round: number;
  seats: Record<string, BjSeat>;
  dealer: Card[]; hole: Card | null; shoe: Card[];
  activeSeat: number | null; turnEndsAt: string | null;
  betEndsAt: string | null;
  minBet: number; maxBet: number; step: number; timeout: number; betSeconds: number; soft17Hit: boolean;
  suspended: boolean;
  settledHand?: number;   // round già saldato (idempotenza: non ripagare lo stesso)
  dealerCode?: string | null;   // se valorizzato: un mazziere comanda il tavolo dal suo telefono
  mode?: "digital" | "hybrid"; // digital = il motore distribuisce le carte; hybrid = carte FISICHE, il mazziere segna gli esiti
  history: BjHistory[];
};

const BJ_RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const BJ_SUITS = ["s", "h", "d", "c"];
function freshShoe(): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < 6; d++) for (const s of BJ_SUITS) for (const r of BJ_RANKS) cards.push({ r, s });
  for (let i = cards.length - 1; i > 0; i--) { const j = randomInt(i + 1); const t = cards[i]!; cards[i] = cards[j]!; cards[j] = t; }
  return cards;
}
function cardVal(r: string): number { return r === "A" ? 11 : (r === "K" || r === "Q" || r === "J" || r === "10") ? 10 : parseInt(r, 10); }
function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0, aces = 0;
  for (const c of cards) { total += cardVal(c.r); if (c.r === "A") aces++; }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 && total <= 21 };
}
const isNaturalBJ = (cards: Card[]) => cards.length === 2 && handValue(cards).total === 21;
function drawCard(t: BjTable): Card { if (t.shoe.length === 0) t.shoe = freshShoe(); return t.shoe.shift()!; }
// creditFor: accredito invariato, ora in gestione-casino-atomic-lib.

async function findBjTable(code: string): Promise<{ sessionId: string; table: BjTable; seatNo?: number; isDealer?: boolean } | null> {
  const sessions = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.status, "active"));
  for (const s of sessions) {
    const cfg = (s.config ?? {}) as CasinoConfig;
    for (const t of Object.values(cfg.bjTables ?? {})) {
      if (t.displayCode === code) return { sessionId: s.id, table: t };
      if (t.dealerCode && t.dealerCode === code) return { sessionId: s.id, table: t, isDealer: true };
      for (const [no, seat] of Object.entries(t.seats)) if (seat.code === code) return { sessionId: s.id, table: t, seatNo: Number(no) };
    }
  }
  return null;
}
async function saveBjTable(sessionId: string, table: BjTable): Promise<void> {
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, bjTables: { ...(cur.bjTables ?? {}), [table.id]: table } } }).where(eq(casinoSessionsTable.id, sessionId));
  });
}
// Stato ripulito per il client: niente shoe, carta coperta nascosta finché non rivelata.
async function bjState(sessionId: string, table: BjTable) {
  const ids = Object.values(table.seats).map(s => s.playerId).filter((x): x is string => !!x);
  const players = ids.length ? await db.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  const avatars = ((sess?.config ?? {}) as CasinoConfig).playerAvatars ?? {};
  const pMap = new Map(players.map(p => [p.id, p]));
  const seats: Record<string, unknown> = {};
  for (const [no, s] of Object.entries(table.seats)) {
    const p = s.playerId ? pMap.get(s.playerId) : null;
    const hv = handValue(s.cards);
    seats[no] = { code: s.code, playerId: s.playerId, nickname: p?.nickname ?? null, avatarUrl: p ? (avatars[p.id] ?? null) : null,
      balance: p?.fishBalance ?? null, bet: s.bet, cards: s.cards, total: s.cards.length ? hv.total : null, soft: hv.soft,
      status: s.status, outcome: s.outcome, profit: s.profit, doubled: s.doubled };
  }
  const dhv = handValue(table.dealer);
  return {
    table: {
      id: table.id, name: table.name, displayCode: table.displayCode, type: "blackjack",
      phase: table.phase, round: table.round, seats,
      dealer: { cards: table.dealer, total: table.dealer.length ? dhv.total : null, hidden: table.hole != null },
      activeSeat: table.activeSeat, turnEndsAt: table.turnEndsAt, betEndsAt: table.betEndsAt,
      minBet: table.minBet, maxBet: table.maxBet, step: table.step, timeout: table.timeout, betSeconds: table.betSeconds,
      soft17Hit: table.soft17Hit, suspended: table.suspended,
      hasDealer: !!table.dealerCode, mode: table.mode ?? "digital",
      history: table.history.slice(0, 20),
    },
    sessionId,
  };
}

// Prossima postazione che deve ancora giocare (in ordine di posto).
function nextBjActive(table: BjTable): number | null {
  for (const no of Object.keys(table.seats).map(Number).sort((a, b) => a - b)) {
    const s = table.seats[String(no)]!;
    if (s.bet > 0 && s.status === "playing") return no;
  }
  return null;
}
// Chiude i turni: scopre la coperta, banco pesca, salda, accredita, storicizza.
// ATOMICO: gli accrediti usano `tx` (saldo+ledger insieme). IDEMPOTENTE: se la mano
// corrente è già stata saldata (settledHand === round) non ripaga (report §2).
async function finishBjHand(tx: Tx, sessionId: string, table: BjTable): Promise<void> {
  if (alreadySettled(table.settledHand, table.round)) return;
  if (table.hole) { table.dealer.push(table.hole); table.hole = null; }
  const anyStand = Object.values(table.seats).some(s => s.bet > 0 && s.status === "stand");
  if (anyStand) {
    // banco pesca fino a 16, sta sul 17 (soft17 opzionale)
    for (let guard = 0; guard < 20; guard++) {
      const hv = handValue(table.dealer);
      if (hv.total < 17) { table.dealer.push(drawCard(table)); continue; }
      if (hv.total === 17 && hv.soft && table.soft17Hit) { table.dealer.push(drawCard(table)); continue; }
      break;
    }
  }
  const dhv = handValue(table.dealer);
  const dealerBJ = isNaturalBJ(table.dealer);
  const ids = Object.values(table.seats).map(s => s.playerId).filter((x): x is string => !!x);
  const players = ids.length ? await tx.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const pMap = new Map(players.map(p => [p.id, p]));
  const results: BjResultRow[] = [];
  for (const [no, s] of Object.entries(table.seats)) {
    if (s.bet <= 0 || !s.playerId) continue;
    const hv = handValue(s.cards);
    const outcome = bjOutcome(s.status, hv.total, dhv.total, dealerBJ);
    const credit = creditFor(outcome, s.bet);
    s.outcome = outcome; s.profit = credit - s.bet; s.status = "done";
    const p = pMap.get(s.playerId);
    if (credit > 0 && p) {
      // ATOMICO: UPDATE saldo + INSERT ledger nella stessa transazione.
      const nb = await moveFish(tx, sessionId, { playerId: p.id, delta: credit, kind: outcome === "push" ? "blackjack_push" : "blackjack_win", tableId: null });
      if (nb != null) p.fishBalance = nb;
    }
    results.push({ seatNo: Number(no), nickname: p?.nickname ?? "—", bet: s.bet, total: hv.total, outcome, profit: s.profit });
  }
  table.history.unshift({ hand: table.round, at: new Date().toISOString(), dealerTotal: dhv.total, dealerCards: [...table.dealer], results });
  table.history = table.history.slice(0, 50);
  table.settledHand = table.round;   // marca la mano come saldata (idempotenza)
  table.activeSeat = null; table.turnEndsAt = null; table.phase = "result";
}
// Dopo un'azione: passa al prossimo giocatore o chiude la mano. Ritorna se ha chiuso.
async function advanceBj(tx: Tx, sessionId: string, table: BjTable): Promise<void> {
  const nxt = nextBjActive(table);
  if (nxt != null) { table.activeSeat = nxt; table.turnEndsAt = new Date(Date.now() + table.timeout * 1000).toISOString(); table.phase = "playing"; return; }
  await finishBjHand(tx, sessionId, table);
}

/* ── Creazione / elenco (regia) ── */
router.post("/gestione/casino/sessions/:id/bj-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const b = req.body as { name?: string; seats?: number; minBet?: number; maxBet?: number; step?: number; timeout?: number; betSeconds?: number };
  const seatsN = Math.min(7, Math.max(1, Math.round(Number(b.seats) || 7)));
  const seats: Record<string, BjSeat> = {};
  for (let i = 1; i <= seatsN; i++) seats[String(i)] = { code: makeCode(6), playerId: null, bet: 0, cards: [], status: "empty", outcome: null, profit: 0, doubled: false };
  const table: BjTable = {
    id: makeCode(8), type: "blackjack", name: (b.name || "Tavolo Blackjack").slice(0, 40), displayCode: makeCode(6),
    phase: "waiting", round: 1, seats, dealer: [], hole: null, shoe: freshShoe(), activeSeat: null, turnEndsAt: null, betEndsAt: null,
    minBet: Math.max(1, Math.round(Number(b.minBet) || 10)), maxBet: Math.max(1, Math.round(Number(b.maxBet) || 500)),
    step: Math.max(1, Math.round(Number(b.step) || 10)), timeout: Math.max(10, Math.round(Number(b.timeout) || 30)),
    betSeconds: Math.max(10, Math.round(Number(b.betSeconds) || 30)), soft17Hit: false, suspended: false, history: [],
  };
  await saveBjTable(id, table);
  res.json(await bjState(id, table));
});
router.get("/gestione/casino/sessions/:id/bj-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  const tables = Object.values(((s?.config ?? {}) as CasinoConfig).bjTables ?? {}).map(t => ({
    id: t.id, name: t.name, displayCode: t.displayCode, phase: t.phase, round: t.round, suspended: t.suspended,
    seatsN: Object.keys(t.seats).length, occupied: Object.values(t.seats).filter(x => x.playerId).length,
    minBet: t.minBet, maxBet: t.maxBet, timeout: t.timeout,
  }));
  res.json({ tables });
});

/* ── Stato tavolo (monitor 80" + telefono) ── */
router.get("/gestione/casino/bj/:code", async (req, res): Promise<void> => {
  const code = (req.params.code || "").toUpperCase();
  const found = await findBjTable(code);
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  // timeout turno gestito lato server: se scaduto, forza STAI e avanza — ATOMICO
  // (eventuale chiusura mano con pagamenti nella stessa tx; idempotente via settledHand).
  if (found.table.phase === "playing" && found.table.turnEndsAt && Date.now() > Date.parse(found.table.turnEndsAt) + 1500) {
    const tableId = found.table.id;
    await mutateSession<null>(found.sessionId, async (tx, cfg) => {
      const t = cfg.bjTables?.[tableId];
      if (!t || !(t.phase === "playing" && t.turnEndsAt && Date.now() > Date.parse(t.turnEndsAt) + 1500)) return { save: false, result: null };
      const no = t.activeSeat;
      if (no == null) return { save: false, result: null };
      const s = t.seats[String(no)];
      if (!s || s.status !== "playing") return { save: false, result: null };
      s.status = "stand"; await advanceBj(tx, found.sessionId, t);
      return { save: true, result: null };
    });
  }
  const fresh = await findBjTable(code) ?? found;
  const st = await bjState(fresh.sessionId, fresh.table);
  res.json({ ...st, seatNo: fresh.seatNo ?? null });
});

/* ── Regia: apri puntate / distribuisci / impostazioni / sospendi ── */
router.post("/gestione/casino/bj/open", async (req, res): Promise<void> => {
  const found = await findBjTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.suspended) { res.status(409).json({ error: "Tavolo sospeso" }); return; }
  const completed = t.phase === "result";
  if (completed) t.round += 1;
  // AUTO-LEAVE: dopo una mano conclusa, chi NON ha puntato (bet 0) lascia il posto.
  if (completed) for (const s of Object.values(t.seats)) if (s.playerId && (s.bet ?? 0) <= 0) s.playerId = null;
  if (t.shoe.length < 78) t.shoe = freshShoe(); // rimescola sotto il 25%
  for (const s of Object.values(t.seats)) { s.bet = 0; s.cards = []; s.outcome = null; s.profit = 0; s.doubled = false; s.status = s.playerId ? "joined" : "empty"; }
  t.dealer = []; t.hole = null; t.activeSeat = null; t.turnEndsAt = null;
  t.phase = "betting"; t.betEndsAt = new Date(Date.now() + t.betSeconds * 1000).toISOString();
  await saveBjTable(found.sessionId, t);
  res.json({ ok: true });
});
router.post("/gestione/casino/bj/deal", async (req, res): Promise<void> => {
  const loc = await findBjTable((req.body?.displayCode || "").toUpperCase());
  if (!loc) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const tableId = loc.table.id;
  // Distribuzione + eventuale chiusura (dealer BJ) ATOMICHE: se peek chiude la mano,
  // i pagamenti vivono nella STESSA transazione del salvataggio del tavolo (report §2).
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(loc.sessionId, async (tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.mode === "hybrid") return { save: false, result: { status: 409, body: { error: "Tavolo con carte fisiche: distribuisce il mazziere" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Non in fase puntate" } } };
    // Come la roulette: la mano parte anche SENZA puntate (il banco gioca da solo); chi si
    // siede entra dalla mano successiva. Niente blocco "serve una puntata".
    const participants = Object.entries(t.seats).filter(([, s]) => s.bet > 0 && s.playerId);
    t.betEndsAt = null;
    for (const [, s] of participants) s.cards = [];
    t.dealer = [];
    for (const [, s] of participants) s.cards.push(drawCard(t));
    t.dealer.push(drawCard(t));                 // carta visibile del banco
    for (const [, s] of participants) s.cards.push(drawCard(t));
    t.hole = drawCard(t);                        // carta coperta (segreta)
    for (const [, s] of participants) s.status = isNaturalBJ(s.cards) ? "blackjack" : "playing";
    const up = t.dealer[0]!;
    const dealerPeek = (up.r === "A" || cardVal(up.r) === 10) && isNaturalBJ([up, t.hole]);
    if (dealerPeek) { await finishBjHand(tx, loc.sessionId, t); }
    else { t.phase = "playing"; await advanceBj(tx, loc.sessionId, t); }
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/bj/settings", async (req, res): Promise<void> => {
  const found = await findBjTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.phase === "playing" || t.phase === "dealer") { res.status(409).json({ error: "Mano in corso" }); return; }
  const b = req.body as { minBet?: number; maxBet?: number; step?: number; timeout?: number; betSeconds?: number; soft17Hit?: boolean };
  if (b.minBet != null) t.minBet = Math.max(1, Math.round(b.minBet));
  if (b.maxBet != null) t.maxBet = Math.max(t.minBet, Math.round(b.maxBet));
  if (b.step != null) t.step = Math.max(1, Math.round(b.step));
  if (b.timeout != null) t.timeout = Math.max(10, Math.round(b.timeout));
  if (b.betSeconds != null) t.betSeconds = Math.max(10, Math.round(b.betSeconds));
  if (b.soft17Hit != null) t.soft17Hit = !!b.soft17Hit;
  await saveBjTable(found.sessionId, t);
  res.json({ ok: true });
});
router.post("/gestione/casino/bj/suspend", async (req, res): Promise<void> => {
  const found = await findBjTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  found.table.suspended = !!req.body?.suspended;
  await saveBjTable(found.sessionId, found.table);
  res.json({ ok: true, suspended: found.table.suspended });
});

/* ── Telefono: scelta posto, puntata, azioni ── */
router.post("/gestione/casino/bj/join", async (req, res): Promise<void> => {
  const { displayCode, seatNo, playerCode, playerId } = req.body as { displayCode?: string; seatNo?: number; playerCode?: string; playerId?: string };
  const found = await findBjTable((displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.suspended) { res.status(409).json({ error: "Tavolo sospeso" }); return; }
  const no = String(Math.round(Number(seatNo)));
  const seat = t.seats[no];
  if (!seat) { res.status(400).json({ error: "Posto inesistente" }); return; }
  const [player] = playerId && isUUID(playerId)
    ? await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId))
    : await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, (playerCode || "").toUpperCase()));
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  if (seat.playerId && seat.playerId !== player.id) { res.status(409).json({ error: "Posto occupato" }); return; }
  // un solo posto per tavolo: libera eventuale altro posto dello stesso giocatore
  for (const other of Object.values(t.seats)) if (other.playerId === player.id && other !== seat) { other.playerId = null; other.status = "empty"; other.bet = 0; other.cards = []; }
  seat.playerId = player.id;
  if (seat.status === "empty") seat.status = t.phase === "betting" ? "joined" : "joined";
  await saveBjTable(found.sessionId, t);
  res.json({ ok: true, seatNo: Number(no), seatCode: seat.code, player: { id: player.id, nickname: player.nickname, fishBalance: player.fishBalance } });
});
router.post("/gestione/casino/bj/bet", async (req, res): Promise<void> => {
  const { seatCode, amount, playerCode } = req.body as { seatCode?: string; amount?: number; playerCode?: string };
  void playerCode;
  const loc = await findBjTable((seatCode || "").toUpperCase());
  if (!loc || loc.seatNo == null) { res.status(404).json({ error: "Posto non trovato" }); return; }
  const seatNo = loc.seatNo, tableId = loc.table.id;
  const amt = Math.round(Number(amount));
  // ATOMICO: addebito/rimborso differenziale (saldo+ledger) + riserva sul posto insieme.
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(loc.sessionId, async (tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    const seat = t.seats[String(seatNo)];
    if (!seat) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Puntate chiuse" } } };
    if (!seat.playerId) return { save: false, result: { status: 409, body: { error: "Posto libero" } } };
    if (!(amt > 0) || amt < t.minBet || amt > t.maxBet || amt % t.step !== 0) return { save: false, result: { status: 400, body: { error: `Puntata ${t.minBet}–${t.maxBet}, multipli di ${t.step}` } } };
    const delta = seat.bet - amt; // >0 rimborso, <0 addebito differenziale
    const bal = await moveFish(tx, loc.sessionId, { playerId: seat.playerId, delta, kind: "blackjack_bet", tableId: null, requireFunds: true });
    if (bal == null) return { save: false, result: { status: 409, body: { error: "Credito insufficiente" } } };
    seat.bet = amt; seat.status = "bet";
    return { save: true, result: { status: 200, body: { ok: true, balance: bal, reserved: amt } } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/bj/unbet", async (req, res): Promise<void> => {
  const loc = await findBjTable((req.body?.seatCode || "").toUpperCase());
  if (!loc || loc.seatNo == null) { res.status(404).json({ error: "Posto non trovato" }); return; }
  const seatNo = loc.seatNo, tableId = loc.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(loc.sessionId, async (tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    const seat = t.seats[String(seatNo)];
    if (!seat || t.phase !== "betting" || seat.bet <= 0 || !seat.playerId) return { save: false, result: { status: 409, body: { error: "Niente da annullare" } } };
    await moveFish(tx, loc.sessionId, { playerId: seat.playerId, delta: seat.bet, kind: "blackjack_unbet", tableId: null });
    seat.bet = 0; seat.status = "joined";
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body);
});
// Azione del giocatore (hit/stand/double) ATOMICA: rivalida posto/fase/turno/proprietà
// sullo stato FRESCO sotto lock, applica l'azione e avanza (eventuale chiusura mano +
// pagamenti nella STESSA transazione, idempotente via settledHand).
async function bjAction(
  body: unknown,
  act: (tx: Tx, sessionId: string, table: BjTable, seat: BjSeat) => Promise<{ save: boolean; status: number; body: Record<string, unknown> }>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const b = (body ?? {}) as { seatCode?: string; playerCode?: string };
  const loc = await findBjTable((b.seatCode || "").toUpperCase());
  if (!loc || loc.seatNo == null) return { status: 404, body: { error: "Posto non trovato" } };
  const seatNo = loc.seatNo, tableId = loc.table.id;
  return mutateSession(loc.sessionId, async (tx, cfg) => {
    const table = cfg.bjTables?.[tableId];
    const seat = table?.seats[String(seatNo)];
    if (!table || !seat) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    if (table.phase !== "playing") return { save: false, result: { status: 409, body: { error: "Non è fase di gioco" } } };
    if (table.activeSeat !== seatNo) return { save: false, result: { status: 409, body: { error: "Non è il tuo turno" } } };
    if (seat.status !== "playing") return { save: false, result: { status: 409, body: { error: "Turno concluso" } } };
    if (b.playerCode) {
      const [p] = await tx.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, b.playerCode.toUpperCase()));
      if (!p || p.id !== seat.playerId) return { save: false, result: { status: 403, body: { error: "Non autorizzato" } } };
    }
    const r = await act(tx, loc.sessionId, table, seat);
    return { save: r.save, result: { status: r.status, body: r.body } };
  });
}
router.post("/gestione/casino/bj/hit", async (req, res): Promise<void> => {
  const out = await bjAction(req.body, async (tx, sid, table, seat) => {
    seat.cards.push(drawCard(table));
    if (handValue(seat.cards).total > 21) seat.status = "bust";
    await advanceBj(tx, sid, table);
    return { save: true, status: 200, body: { ok: true } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/bj/stand", async (req, res): Promise<void> => {
  const out = await bjAction(req.body, async (tx, sid, table, seat) => {
    seat.status = "stand";
    await advanceBj(tx, sid, table);
    return { save: true, status: 200, body: { ok: true } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/bj/double", async (req, res): Promise<void> => {
  const out = await bjAction(req.body, async (tx, sid, table, seat) => {
    if (seat.cards.length !== 2 || seat.doubled) return { save: false, status: 409, body: { error: "Raddoppio non consentito" } };
    const bal = await moveFish(tx, sid, { playerId: seat.playerId!, delta: -seat.bet, kind: "blackjack_double", tableId: null, requireFunds: true });
    if (bal == null) return { save: false, status: 409, body: { error: "Credito insufficiente" } };
    seat.bet *= 2; seat.doubled = true;
    seat.cards.push(drawCard(table));
    seat.status = handValue(seat.cards).total > 21 ? "bust" : "stand";
    await advanceBj(tx, sid, table);
    return { save: true, status: 200, body: { ok: true, balance: bal } };
  });
  res.status(out.status).json(out.body);
});

/* ── Blackjack IBRIDO: mazziere legato dalla regia, carte FISICHE ──
   Stessa economia del digitale (saldo in casinoPlayersTable, escrow su bj/bet),
   ma le carte le dà il mazziere al tavolo vero. Il mazziere apre la mano, i
   giocatori puntano dal telefono, poi lui segna l'esito di ciascuno e paga. */
// Regia: lega/slega un mazziere al tavolo (gli dà il suo codice telefono).
router.post("/gestione/casino/sessions/:id/bj-tables/:tableId/dealer", async (req, res): Promise<void> => {
  const id = String(req.params["id"]); const tableId = String(req.params["tableId"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const assign = req.body?.assign !== false;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(id, async (_tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    t.dealerCode = assign ? (t.dealerCode || makeCode(6)) : null;
    if (!assign) t.mode = "digital"; // slegando il mazziere il tavolo torna autonomo
    return { save: true, result: { status: 200, body: { ok: true, dealerCode: t.dealerCode } } };
  });
  res.status(out.status).json(out.body);
});
// Mazziere: imposta la modalità (digital = motore / hybrid = carte fisiche).
router.post("/gestione/casino/bj/dealer-mode", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const mode = req.body?.mode === "hybrid" ? "hybrid" : "digital";
  const found = await findBjTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t || t.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Mazziere non autorizzato" } } };
    if (t.phase === "playing") return { save: false, result: { status: 409, body: { error: "Mano in corso" } } };
    t.mode = mode;
    for (const s of Object.values(t.seats)) { s.bet = 0; s.cards = []; s.outcome = null; s.profit = 0; s.doubled = false; s.status = s.playerId ? "joined" : "empty"; }
    t.dealer = []; t.hole = null; t.activeSeat = null; t.turnEndsAt = null; t.betEndsAt = null; t.phase = "waiting";
    return { save: true, result: { status: 200, body: { ok: true, mode } } };
  });
  res.status(out.status).json(out.body);
});
// Mazziere (hybrid): apre la fase puntate. I giocatori puntano dal telefono.
router.post("/gestione/casino/bj/dealer-open", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const found = await findBjTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t || t.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Mazziere non autorizzato" } } };
    if (t.suspended) return { save: false, result: { status: 409, body: { error: "Tavolo sospeso" } } };
    if (t.phase === "result") t.round += 1;
    t.mode = "hybrid";
    for (const s of Object.values(t.seats)) { s.bet = 0; s.cards = []; s.outcome = null; s.profit = 0; s.doubled = false; s.status = s.playerId ? "joined" : "empty"; }
    t.dealer = []; t.hole = null; t.activeSeat = null; t.turnEndsAt = null;
    t.phase = "betting"; t.betEndsAt = null;
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body);
});
// Mazziere (hybrid): segna l'esito di ogni giocatore e paga. Idempotente per mano.
// outcomes: { "<playerId>": "win" | "blackjack" | "push" | "lose" }
router.post("/gestione/casino/bj/dealer-settle", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const outcomes = (req.body?.outcomes ?? {}) as Record<string, string>;
  const found = await findBjTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(found.sessionId, async (tx, cfg) => {
    const t = cfg.bjTables?.[tableId];
    if (!t || t.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Mazziere non autorizzato" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Apri prima una mano" } } };
    if (alreadySettled(t.settledHand, t.round)) return { save: false, result: { status: 200, body: { ok: true, already: true } } };
    const results: BjResultRow[] = [];
    const ids = Object.values(t.seats).map(s => s.playerId).filter((x): x is string => !!x);
    const players = ids.length ? await tx.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
    const pMap = new Map(players.map(p => [p.id, p]));
    for (const [no, s] of Object.entries(t.seats)) {
      if (s.bet <= 0 || !s.playerId) continue;
      const mark = outcomes[s.playerId];
      const outcome = mark === "blackjack" ? "blackjack" : mark === "push" ? "push" : mark === "win" ? "win" : "lose";
      const credit = creditFor(outcome, s.bet);
      s.outcome = outcome; s.profit = credit - s.bet; s.status = "done";
      if (credit > 0) {
        const kind = outcome === "push" ? "blackjack_push" : "blackjack_win";
        await moveFish(tx, found.sessionId, { playerId: s.playerId, delta: credit, kind, tableId: null });
      }
      results.push({ seatNo: Number(no), nickname: pMap.get(s.playerId)?.nickname ?? "—", bet: s.bet, total: 0, outcome, profit: s.profit });
    }
    t.history.unshift({ hand: t.round, at: new Date().toISOString(), dealerTotal: 0, dealerCards: [], results });
    t.history = t.history.slice(0, 50);
    t.settledHand = t.round; t.activeSeat = null; t.turnEndsAt = null; t.phase = "result";
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  if (out.status === 200) await broadcast(found.sessionId);
  res.status(out.status).json(out.body);
});
// Mazziere: accredita/toglie fish a un giocatore (atomico, guard anti-scoperto).
router.post("/gestione/casino/bj/dealer-tx", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const delta = Math.round(Number(req.body?.delta));
  if (!Number.isFinite(delta) || delta === 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  const found = await findBjTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const playerId = String(req.body?.playerId ?? "");
  if (!isUUID(playerId)) { res.status(400).json({ error: "Giocatore non valido" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId));
  if (!player || player.sessionId !== found.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  if (!(await dentroTettoDealer(found.sessionId, delta))) { res.status(403).json(erroreTetto()); return; }
  const newBalance = await db.transaction((tx) => moveFish(tx, found.sessionId, { playerId, delta, kind: delta > 0 ? "dealer_pay" : "dealer_take", tableId: null, requireFunds: true }));
  if (newBalance == null) { res.status(409).json({ error: "Fish insufficienti", balance: player.fishBalance }); return; }
  await broadcast(found.sessionId);
  res.json({ ok: true, balance: newBalance });
});

/* ═══ SETTE E MEZZO ───────────────────────────────────────────────────────────
   Tavolo interattivo 80" + telefono di ogni giocatore. Motore server-autorevole:
   mazzo SICILIANO da 40 carte mescolato con RNG sicuro. Punto = avvicinarsi a 7½
   senza sballare; figure (fante/cavallo/re) = ½; matta = Re di Denari. Il giocatore
   fa CARTA/STO; il banco pesca finché resta sotto la soglia e poi si ferma; pareggio
   vince il banco. Vincita 1:1 (puntate intere ⇒ payout intero). Stato in config.smTables.
   La MATTA e i valori stanno nell'atomic-lib (testabili). */
type SmStatus = "empty" | "joined" | "bet" | "playing" | "stand" | "bust" | "done";
type SmSeat = { code: string; playerId: string | null; bet: number; cards: SmCard[]; status: SmStatus; outcome: string | null; profit: number };
type SmResultRow = { seatNo: number; nickname: string; bet: number; total: number; outcome: string; profit: number };
type SmHistory = { hand: number; at: string; bancoTotal: number; bancoCards: SmCard[]; results: SmResultRow[] };
type SmTable = {
  id: string; type: "settemezzo"; name: string; displayCode: string;
  phase: "waiting" | "betting" | "playing" | "result";
  round: number;
  seats: Record<string, SmSeat>;
  banco: SmCard[]; shoe: SmCard[];
  activeSeat: number | null; turnEndsAt: string | null; betEndsAt: string | null;
  minBet: number; maxBet: number; step: number; timeout: number; betSeconds: number;
  bancoStandAt: number;   // il banco pesca finché il punto è < soglia (default 5)
  suspended: boolean;
  settledHand?: number;   // mano già saldata (idempotenza)
  dealerCode?: string | null;   // se valorizzato: un mazziere comanda il tavolo dal suo telefono
  mode?: "digital" | "hybrid"; // digital = il motore distribuisce le carte; hybrid = carte FISICHE, il mazziere segna i vincitori
  history: SmHistory[];
};

const SM_SUITS: SmSuit[] = ["coppe", "denari", "spade", "bastoni"];
function freshSmDeck(): SmCard[] {
  const cards: SmCard[] = [];
  for (const s of SM_SUITS) for (let r = 1; r <= 10; r++) cards.push({ suit: s, rank: r });
  for (let i = cards.length - 1; i > 0; i--) { const j = randomInt(i + 1); const t = cards[i]!; cards[i] = cards[j]!; cards[j] = t; }
  return cards;
}
function drawSm(t: SmTable): SmCard { if (t.shoe.length === 0) t.shoe = freshSmDeck(); return t.shoe.shift()!; }

async function findSmTable(code: string): Promise<{ sessionId: string; table: SmTable; seatNo?: number; isDealer?: boolean } | null> {
  const c = code.toUpperCase().trim();
  const sessions = await db.select().from(casinoSessionsTable).where(eq(casinoSessionsTable.status, "active"));
  for (const s of sessions) {
    const cfg = (s.config ?? {}) as CasinoConfig;
    for (const t of Object.values(cfg.smTables ?? {})) {
      if (t.displayCode === c) return { sessionId: s.id, table: t };
      if (t.dealerCode && t.dealerCode === c) return { sessionId: s.id, table: t, isDealer: true };
      for (const [no, seat] of Object.entries(t.seats)) if (seat.code === c) return { sessionId: s.id, table: t, seatNo: Number(no) };
    }
  }
  return null;
}
async function saveSmTable(sessionId: string, table: SmTable): Promise<void> {
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, smTables: { ...(cur.smTables ?? {}), [table.id]: table } } }).where(eq(casinoSessionsTable.id, sessionId));
  });
}
// Stato ripulito per il client (niente shoe; il codice dealer non si espone mai).
async function smState(sessionId: string, table: SmTable) {
  const ids = Object.values(table.seats).map(s => s.playerId).filter((x): x is string => !!x);
  const players = ids.length ? await db.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  const avatars = ((sess?.config ?? {}) as CasinoConfig).playerAvatars ?? {};
  const pMap = new Map(players.map(p => [p.id, p]));
  const seats: Record<string, unknown> = {};
  for (const [no, s] of Object.entries(table.seats)) {
    const p = s.playerId ? pMap.get(s.playerId) : null;
    seats[no] = { code: s.code, playerId: s.playerId, nickname: p?.nickname ?? null, avatarUrl: p ? (avatars[p.id] ?? null) : null,
      balance: p?.fishBalance ?? null, bet: s.bet, cards: s.cards, total: s.cards.length ? smHandTotal(s.cards) : null,
      status: s.status, outcome: s.outcome, profit: s.profit };
  }
  return {
    table: {
      id: table.id, name: table.name, displayCode: table.displayCode, type: "settemezzo",
      phase: table.phase, round: table.round, seats,
      banco: { cards: table.banco, total: table.banco.length ? smHandTotal(table.banco) : null },
      activeSeat: table.activeSeat, turnEndsAt: table.turnEndsAt, betEndsAt: table.betEndsAt,
      minBet: table.minBet, maxBet: table.maxBet, step: table.step, timeout: table.timeout, betSeconds: table.betSeconds,
      bancoStandAt: table.bancoStandAt, suspended: table.suspended, hasDealer: !!table.dealerCode, mode: table.mode ?? "digital",
      history: table.history.slice(0, 20),
    },
    sessionId,
  };
}
// Prossima postazione che deve ancora giocare (ordine di posto).
function nextSmActive(table: SmTable): number | null {
  for (const no of Object.keys(table.seats).map(Number).sort((a, b) => a - b)) {
    const s = table.seats[String(no)]!;
    if (s.bet > 0 && s.status === "playing") return no;
  }
  return null;
}
// Chiude la mano: il banco pesca fino alla soglia, salda ogni posto, accredita, storicizza.
// ATOMICO (accrediti via tx) + IDEMPOTENTE (settledHand === round ⇒ non ripaga).
async function finishSmHand(tx: Tx, sessionId: string, table: SmTable): Promise<void> {
  if (alreadySettled(table.settledHand, table.round)) return;
  const alive = Object.values(table.seats).some(s => s.bet > 0 && s.status === "stand");
  if (alive) {
    for (let guard = 0; guard < 20; guard++) {
      if (smHandTotal(table.banco) < table.bancoStandAt) { table.banco.push(drawSm(table)); continue; }
      break;
    }
  }
  const bancoTotal = smHandTotal(table.banco);
  const bancoBust = smBust(table.banco);
  const ids = Object.values(table.seats).map(s => s.playerId).filter((x): x is string => !!x);
  const players = ids.length ? await tx.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const pMap = new Map(players.map(p => [p.id, p]));
  const results: SmResultRow[] = [];
  for (const [no, s] of Object.entries(table.seats)) {
    if (s.bet <= 0 || !s.playerId) continue;
    const pBust = s.status === "bust" || smBust(s.cards);
    const pTotal = smHandTotal(s.cards);
    const outcome = smOutcome(pBust, pTotal, bancoBust, bancoTotal);
    const credit = smCreditFor(outcome, s.bet);
    s.outcome = outcome; s.profit = credit - s.bet; s.status = "done";
    const p = pMap.get(s.playerId);
    if (credit > 0 && p) {
      const nb = await moveFish(tx, sessionId, { playerId: p.id, delta: credit, kind: "settemezzo_win", tableId: null });
      if (nb != null) p.fishBalance = nb;
    }
    results.push({ seatNo: Number(no), nickname: p?.nickname ?? "—", bet: s.bet, total: pTotal, outcome, profit: s.profit });
  }
  table.history.unshift({ hand: table.round, at: new Date().toISOString(), bancoTotal, bancoCards: [...table.banco], results });
  table.history = table.history.slice(0, 50);
  table.settledHand = table.round;
  table.activeSeat = null; table.turnEndsAt = null; table.phase = "result";
}
// Dopo un'azione: passa al prossimo giocatore o chiude la mano.
async function advanceSm(tx: Tx, sessionId: string, table: SmTable): Promise<void> {
  const nxt = nextSmActive(table);
  if (nxt != null) { table.activeSeat = nxt; table.turnEndsAt = new Date(Date.now() + table.timeout * 1000).toISOString(); table.phase = "playing"; return; }
  await finishSmHand(tx, sessionId, table);
}

/* ── Creazione / elenco (regia) ── */
router.post("/gestione/casino/sessions/:id/sm-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const b = req.body as { name?: string; seats?: number; minBet?: number; maxBet?: number; step?: number; timeout?: number; betSeconds?: number; bancoStandAt?: number };
  const seatsN = Math.min(7, Math.max(1, Math.round(Number(b.seats) || 7)));
  const seats: Record<string, SmSeat> = {};
  for (let i = 1; i <= seatsN; i++) seats[String(i)] = { code: makeCode(6), playerId: null, bet: 0, cards: [], status: "empty", outcome: null, profit: 0 };
  const table: SmTable = {
    id: makeCode(8), type: "settemezzo", name: (b.name || "Sette e Mezzo").slice(0, 40), displayCode: makeCode(6),
    phase: "waiting", round: 1, seats, banco: [], shoe: freshSmDeck(), activeSeat: null, turnEndsAt: null, betEndsAt: null,
    minBet: Math.max(1, Math.round(Number(b.minBet) || 10)), maxBet: Math.max(1, Math.round(Number(b.maxBet) || 500)),
    step: Math.max(1, Math.round(Number(b.step) || 10)), timeout: Math.max(10, Math.round(Number(b.timeout) || 30)),
    betSeconds: Math.max(10, Math.round(Number(b.betSeconds) || 30)),
    bancoStandAt: Math.min(7, Math.max(4, Number(b.bancoStandAt) || 5)), suspended: false, dealerCode: null, mode: "digital", history: [],
  };
  await saveSmTable(id, table);
  res.json(await smState(id, table));
});
router.get("/gestione/casino/sessions/:id/sm-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  const tables = Object.values(((s?.config ?? {}) as CasinoConfig).smTables ?? {}).map(t => ({
    id: t.id, name: t.name, displayCode: t.displayCode, phase: t.phase, round: t.round, suspended: t.suspended,
    seatsN: Object.keys(t.seats).length, occupied: Object.values(t.seats).filter(x => x.playerId).length,
    minBet: t.minBet, maxBet: t.maxBet, timeout: t.timeout, hasDealer: !!t.dealerCode, mode: t.mode ?? "digital",
  }));
  res.json({ tables });
});

/* ── Stato tavolo (monitor 80" + telefono) ── */
router.get("/gestione/casino/sm/:code", async (req, res): Promise<void> => {
  const code = (req.params.code || "").toUpperCase();
  const found = await findSmTable(code);
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  // Timeout turno lato server: scaduto ⇒ forza STO e avanza (chiusura + pagamenti atomici, idempotenti).
  if (found.table.phase === "playing" && found.table.turnEndsAt && Date.now() > Date.parse(found.table.turnEndsAt) + 1500) {
    const tableId = found.table.id;
    await mutateSession<null>(found.sessionId, async (tx, cfg) => {
      const t = cfg.smTables?.[tableId];
      if (!t || !(t.phase === "playing" && t.turnEndsAt && Date.now() > Date.parse(t.turnEndsAt) + 1500)) return { save: false, result: null };
      const no = t.activeSeat; if (no == null) return { save: false, result: null };
      const s = t.seats[String(no)]; if (!s || s.status !== "playing") return { save: false, result: null };
      s.status = "stand"; await advanceSm(tx, found.sessionId, t);
      return { save: true, result: null };
    });
  }
  const fresh = await findSmTable(code) ?? found;
  const st = await smState(fresh.sessionId, fresh.table);
  res.json({ ...st, seatNo: fresh.seatNo ?? null, isDealer: !!fresh.isDealer });
});

/* ── Regia: apri puntate / distribuisci / impostazioni / sospendi ── */
router.post("/gestione/casino/sm/open", async (req, res): Promise<void> => {
  const found = await findSmTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.suspended) { res.status(409).json({ error: "Tavolo sospeso" }); return; }
  const completed = t.phase === "result";
  if (completed) t.round += 1;
  // AUTO-LEAVE: dopo una mano conclusa, chi NON ha puntato (bet 0) lascia il posto.
  if (completed) for (const s of Object.values(t.seats)) if (s.playerId && (s.bet ?? 0) <= 0) s.playerId = null;
  if (t.shoe.length < 14) t.shoe = freshSmDeck(); // rimescola il mazzo siciliano quando è quasi finito
  for (const s of Object.values(t.seats)) { s.bet = 0; s.cards = []; s.outcome = null; s.profit = 0; s.status = s.playerId ? "joined" : "empty"; }
  t.banco = []; t.activeSeat = null; t.turnEndsAt = null;
  t.phase = "betting"; t.betEndsAt = new Date(Date.now() + t.betSeconds * 1000).toISOString();
  await saveSmTable(found.sessionId, t);
  res.json({ ok: true });
});
router.post("/gestione/casino/sm/deal", async (req, res): Promise<void> => {
  const loc = await findSmTable((req.body?.displayCode || "").toUpperCase());
  if (!loc) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const tableId = loc.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(loc.sessionId, async (tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.mode === "hybrid") return { save: false, result: { status: 409, body: { error: "Tavolo in modalità carte fisiche: il mazziere segna gli esiti" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Non in fase puntate" } } };
    // Come il blackjack: la mano parte anche senza puntate (il banco gioca da solo).
    const participants = Object.entries(t.seats).filter(([, s]) => s.bet > 0 && s.playerId);
    t.betEndsAt = null;
    for (const [, s] of participants) { s.cards = [drawSm(t)]; s.status = "playing"; }
    t.banco = [drawSm(t)];                 // una carta scoperta del banco (gioca per ultimo)
    t.phase = "playing";
    await advanceSm(tx, loc.sessionId, t); // primo giocatore, o chiusura se nessuno ha puntato
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/sm/settings", async (req, res): Promise<void> => {
  const found = await findSmTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.phase === "playing") { res.status(409).json({ error: "Mano in corso" }); return; }
  const b = req.body as { minBet?: number; maxBet?: number; step?: number; timeout?: number; betSeconds?: number; bancoStandAt?: number };
  if (b.minBet != null) t.minBet = Math.max(1, Math.round(b.minBet));
  if (b.maxBet != null) t.maxBet = Math.max(t.minBet, Math.round(b.maxBet));
  if (b.step != null) t.step = Math.max(1, Math.round(b.step));
  if (b.timeout != null) t.timeout = Math.max(10, Math.round(b.timeout));
  if (b.betSeconds != null) t.betSeconds = Math.max(10, Math.round(b.betSeconds));
  if (b.bancoStandAt != null) t.bancoStandAt = Math.min(7, Math.max(4, Number(b.bancoStandAt)));
  await saveSmTable(found.sessionId, t);
  res.json({ ok: true });
});
router.post("/gestione/casino/sm/suspend", async (req, res): Promise<void> => {
  const found = await findSmTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  found.table.suspended = !!req.body?.suspended;
  await saveSmTable(found.sessionId, found.table);
  res.json({ ok: true, suspended: found.table.suspended });
});

/* ── Telefono: scelta posto, puntata, azioni (CARTA / STO) ── */
router.post("/gestione/casino/sm/join", async (req, res): Promise<void> => {
  const { displayCode, seatNo, playerCode, playerId } = req.body as { displayCode?: string; seatNo?: number; playerCode?: string; playerId?: string };
  const found = await findSmTable((displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.suspended) { res.status(409).json({ error: "Tavolo sospeso" }); return; }
  const no = String(Math.round(Number(seatNo)));
  const seat = t.seats[no];
  if (!seat) { res.status(400).json({ error: "Posto inesistente" }); return; }
  const [player] = playerId && isUUID(playerId)
    ? await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId))
    : await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, (playerCode || "").toUpperCase()));
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  if (seat.playerId && seat.playerId !== player.id) { res.status(409).json({ error: "Posto occupato" }); return; }
  for (const other of Object.values(t.seats)) if (other.playerId === player.id && other !== seat) { other.playerId = null; other.status = "empty"; other.bet = 0; other.cards = []; }
  seat.playerId = player.id;
  if (seat.status === "empty") seat.status = "joined";
  await saveSmTable(found.sessionId, t);
  res.json({ ok: true, seatNo: Number(no), seatCode: seat.code, player: { id: player.id, nickname: player.nickname, fishBalance: player.fishBalance } });
});
router.post("/gestione/casino/sm/bet", async (req, res): Promise<void> => {
  const { seatCode, amount } = req.body as { seatCode?: string; amount?: number };
  const loc = await findSmTable((seatCode || "").toUpperCase());
  if (!loc || loc.seatNo == null) { res.status(404).json({ error: "Posto non trovato" }); return; }
  const seatNo = loc.seatNo, tableId = loc.table.id;
  const amt = Math.round(Number(amount));
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(loc.sessionId, async (tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    const seat = t.seats[String(seatNo)];
    if (!seat) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Puntate chiuse" } } };
    if (!seat.playerId) return { save: false, result: { status: 409, body: { error: "Posto libero" } } };
    if (!(amt > 0) || amt < t.minBet || amt > t.maxBet || amt % t.step !== 0) return { save: false, result: { status: 400, body: { error: `Puntata ${t.minBet}–${t.maxBet}, multipli di ${t.step}` } } };
    const delta = seat.bet - amt; // >0 rimborso, <0 addebito differenziale
    const bal = await moveFish(tx, loc.sessionId, { playerId: seat.playerId, delta, kind: "settemezzo_bet", tableId: null, requireFunds: true });
    if (bal == null) return { save: false, result: { status: 409, body: { error: "Credito insufficiente" } } };
    seat.bet = amt; seat.status = "bet";
    return { save: true, result: { status: 200, body: { ok: true, balance: bal, reserved: amt } } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/sm/unbet", async (req, res): Promise<void> => {
  const loc = await findSmTable((req.body?.seatCode || "").toUpperCase());
  if (!loc || loc.seatNo == null) { res.status(404).json({ error: "Posto non trovato" }); return; }
  const seatNo = loc.seatNo, tableId = loc.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(loc.sessionId, async (tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    const seat = t.seats[String(seatNo)];
    if (!seat || t.phase !== "betting" || seat.bet <= 0 || !seat.playerId) return { save: false, result: { status: 409, body: { error: "Niente da annullare" } } };
    await moveFish(tx, loc.sessionId, { playerId: seat.playerId, delta: seat.bet, kind: "settemezzo_unbet", tableId: null });
    seat.bet = 0; seat.status = "joined";
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body);
});
// Azione del giocatore (carta/sto) ATOMICA: rivalida posto/fase/turno/proprietà sul fresco.
async function smAction(
  body: unknown,
  act: (tx: Tx, sessionId: string, table: SmTable, seat: SmSeat) => Promise<{ save: boolean; status: number; body: Record<string, unknown> }>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const b = (body ?? {}) as { seatCode?: string; playerCode?: string };
  const loc = await findSmTable((b.seatCode || "").toUpperCase());
  if (!loc || loc.seatNo == null) return { status: 404, body: { error: "Posto non trovato" } };
  const seatNo = loc.seatNo, tableId = loc.table.id;
  return mutateSession(loc.sessionId, async (tx, cfg) => {
    const table = cfg.smTables?.[tableId];
    const seat = table?.seats[String(seatNo)];
    if (!table || !seat) return { save: false, result: { status: 404, body: { error: "Posto non trovato" } } };
    if (table.phase !== "playing") return { save: false, result: { status: 409, body: { error: "Non è fase di gioco" } } };
    if (table.activeSeat !== seatNo) return { save: false, result: { status: 409, body: { error: "Non è il tuo turno" } } };
    if (seat.status !== "playing") return { save: false, result: { status: 409, body: { error: "Turno concluso" } } };
    if (b.playerCode) {
      const [p] = await tx.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, b.playerCode.toUpperCase()));
      if (!p || p.id !== seat.playerId) return { save: false, result: { status: 403, body: { error: "Non autorizzato" } } };
    }
    const r = await act(tx, loc.sessionId, table, seat);
    return { save: r.save, result: { status: r.status, body: r.body } };
  });
}
router.post("/gestione/casino/sm/hit", async (req, res): Promise<void> => {
  const out = await smAction(req.body, async (tx, sid, table, seat) => {
    seat.cards.push(drawSm(table));
    if (smBust(seat.cards)) seat.status = "bust";
    await advanceSm(tx, sid, table);
    return { save: true, status: 200, body: { ok: true } };
  });
  res.status(out.status).json(out.body);
});
router.post("/gestione/casino/sm/stand", async (req, res): Promise<void> => {
  const out = await smAction(req.body, async (tx, sid, table, seat) => {
    seat.status = "stand";
    await advanceSm(tx, sid, table);
    return { save: true, status: 200, body: { ok: true } };
  });
  res.status(out.status).json(out.body);
});

/* ── 7½ IBRIDO (carte FISICHE) — il mazziere comanda dal suo telefono ──────────
   Flusso: la regia lega un mazziere al tavolo e lo mette in modalità "hybrid".
   Il mazziere apre la mano (puntate), i giocatori puntano dal telefono, lui
   distribuisce carte VERE sul tavolo, poi sul telefono segna chi ha vinto e paga
   (vincita 1:1). Pareggi/perdite restano al banco (stake già scalato). Idempotente. */
// Regia: lega/slega un mazziere al tavolo 7½ (gli dà il comando dal telefono).
router.post("/gestione/casino/sessions/:id/sm-tables/:tableId/dealer", async (req, res): Promise<void> => {
  const id = String(req.params["id"]); const tableId = String(req.params["tableId"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const assign = req.body?.assign !== false;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(id, async (_tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    t.dealerCode = assign ? (t.dealerCode || makeCode(6)) : null;
    if (!assign) t.mode = "digital"; // slegando il mazziere il tavolo torna autonomo
    return { save: true, result: { status: 200, body: { ok: true, dealerCode: t.dealerCode } } };
  });
  res.status(out.status).json(out.body);
});
// Mazziere: imposta la modalità del tavolo (digital = motore / hybrid = carte fisiche).
router.post("/gestione/casino/sm/dealer-mode", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const mode = req.body?.mode === "hybrid" ? "hybrid" : "digital";
  const found = await findSmTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t || t.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Mazziere non autorizzato" } } };
    if (t.phase === "playing") return { save: false, result: { status: 409, body: { error: "Mano in corso" } } };
    t.mode = mode;
    // reset pulito al cambio modalità
    for (const s of Object.values(t.seats)) { s.bet = 0; s.cards = []; s.outcome = null; s.profit = 0; s.status = s.playerId ? "joined" : "empty"; }
    t.banco = []; t.activeSeat = null; t.turnEndsAt = null; t.betEndsAt = null; t.phase = "waiting";
    return { save: true, result: { status: 200, body: { ok: true, mode } } };
  });
  res.status(out.status).json(out.body);
});
// Mazziere (hybrid): apre la fase puntate. I giocatori puntano dal telefono.
router.post("/gestione/casino/sm/dealer-open", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const found = await findSmTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t || t.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Mazziere non autorizzato" } } };
    if (t.suspended) return { save: false, result: { status: 409, body: { error: "Tavolo sospeso" } } };
    if (t.phase === "result") t.round += 1;
    t.mode = "hybrid";
    for (const s of Object.values(t.seats)) { s.bet = 0; s.cards = []; s.outcome = null; s.profit = 0; s.status = s.playerId ? "joined" : "empty"; }
    t.banco = []; t.activeSeat = null; t.turnEndsAt = null; t.betEndsAt = null; t.phase = "betting";
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body);
});
// Mazziere (hybrid): segna i vincitori (playerId[]) e paga 1:1. Idempotente per mano.
router.post("/gestione/casino/sm/dealer-settle", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const winners = Array.isArray(req.body?.winners) ? (req.body.winners as unknown[]).map(String) : [];
  const found = await findSmTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const tableId = found.table.id;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(found.sessionId, async (tx, cfg) => {
    const t = cfg.smTables?.[tableId];
    if (!t || t.dealerCode !== dealerCode) return { save: false, result: { status: 403, body: { error: "Mazziere non autorizzato" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Apri prima una mano" } } };
    if (alreadySettled(t.settledHand, t.round)) return { save: false, result: { status: 200, body: { ok: true, already: true } } };
    const winSet = new Set(winners);
    const results: SmResultRow[] = [];
    const ids = Object.values(t.seats).map(s => s.playerId).filter((x): x is string => !!x);
    const players = ids.length ? await tx.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
    const pMap = new Map(players.map(p => [p.id, p]));
    for (const [no, s] of Object.entries(t.seats)) {
      if (s.bet <= 0 || !s.playerId) continue;
      const won = winSet.has(s.playerId);
      const credit = won ? s.bet * 2 : 0;
      s.outcome = won ? "win" : "lose"; s.profit = credit - s.bet; s.status = "done";
      if (credit > 0) await moveFish(tx, found.sessionId, { playerId: s.playerId, delta: credit, kind: "settemezzo_win", tableId: null });
      results.push({ seatNo: Number(no), nickname: pMap.get(s.playerId)?.nickname ?? "—", bet: s.bet, total: 0, outcome: s.outcome, profit: s.profit });
    }
    t.history.unshift({ hand: t.round, at: new Date().toISOString(), bancoTotal: 0, bancoCards: [], results });
    t.history = t.history.slice(0, 50);
    t.settledHand = t.round; t.phase = "result";
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  if (out.status === 200) await broadcast(found.sessionId);
  res.status(out.status).json(out.body);
});
// Mazziere: accredita/toglie fish a un giocatore (atomico, guard anti-scoperto).
router.post("/gestione/casino/sm/dealer-tx", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const delta = Math.round(Number(req.body?.delta));
  if (!Number.isFinite(delta) || delta === 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  const found = await findSmTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Mazziere non autorizzato" }); return; }
  const playerId = String(req.body?.playerId ?? "");
  if (!isUUID(playerId)) { res.status(400).json({ error: "Giocatore non valido" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId));
  if (!player || player.sessionId !== found.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  if (!(await dentroTettoDealer(found.sessionId, delta))) { res.status(403).json(erroreTetto()); return; }
  const newBalance = await db.transaction((tx) => moveFish(tx, found.sessionId, { playerId, delta, kind: delta > 0 ? "dealer_pay" : "dealer_take", tableId: null, requireFunds: true }));
  if (newBalance == null) { res.status(409).json({ error: "Fish insufficienti", balance: player.fishBalance }); return; }
  await broadcast(found.sessionId);
  res.json({ ok: true, balance: newBalance });
});

/* ════════════════════════════════════════════════════════════════════════════
   CORSA SICILIANA — 4 cavalli, uno per seme (coppe/denari/spade/bastoni). Si pesca
   una carta dal mazzo siciliano (40 carte, 10 per seme): avanza di UNA casella SOLO
   il cavallo di quel seme (il valore non conta). Primo al traguardo vince. L'esito
   deriva dalle CARTE estratte, non da un ordine pre-deciso. Economia come gli altri
   tavoli: posti ILLIMITATI, i giocatori PUNTANO fiche su 1 dei 4 semi (escrow
   immediato). Vince SOLO il primo cavallo al traguardo: chi ha azzeccato incassa
   ×SICILIA_QUOTA (puntata inclusa), tutto il resto resta al banco.
   VARIANTE opzionale "cavallo del Banco": N carte Banco mescolate nel mazzo fanno
   correre un 5° cavallo della casa; se arriva primo, il banco incassa TUTTE le
   puntate (nessun payout). Più carte Banco = banco vince più spesso = più margine. */
type Suit = "coppe" | "denari" | "spade" | "bastoni";
const SUITS: Suit[] = ["coppe", "denari", "spade", "bastoni"];
const SICILIA_QUOTA = 3;                // paga ×3 la puntata (puntata inclusa) sul seme vincente
type SiciliaCardSuit = Suit | "banco";
type SiciliaCard = { suit: SiciliaCardSuit; value: number };
type SiciliaWinner = Suit | "banco";
type SiciliaBet = { playerId: string; suit: Suit; amount: number; at: string };
type SiciliaHist = { race: number; at: string; winner: SiciliaWinner | null; cards: number; players: number; pickedWinner: number; pot: number };
type SiciliaTable = {
  id: string; type: "sicilia"; name: string; displayCode: string;
  phase: "betting" | "racing" | "result";
  race: number; trackLen: number;
  deck: SiciliaCard[]; drawn: number;
  positions: Record<Suit, number>;
  bancoEnabled: boolean; bancoCards: number; bancoPos: number;   // variante cavallo del Banco
  last: SiciliaCard | null; winner: SiciliaWinner | null;
  lastToken: string | null;            // anti doppio-click: stesso token ⇒ stessa pescata
  bets: SiciliaBet[]; known: string[]; settled: boolean;         // settled: payout della corsa già liquidato
  dealerCode?: string | null;   // dealer LEGGERO: legato dalla regia, vede le puntate + accredita/preleva fish
  suspended: boolean; history: SiciliaHist[];
};
function buildSiciliaDeck(bancoCards = 0): SiciliaCard[] {
  const deck: SiciliaCard[] = [];
  for (const suit of SUITS) for (let v = 1; v <= 10; v++) deck.push({ suit, value: v });
  for (let i = 0; i < bancoCards; i++) deck.push({ suit: "banco", value: 0 });
  for (let i = deck.length - 1; i > 0; i--) { const j = randomInt(i + 1); const t = deck[i]!; deck[i] = deck[j]!; deck[j] = t; }
  return deck;
}
/* Trova un tavolo sicilia dentro un cfg (clone di mutateSession) e normalizza i
   campi nuovi sui tavoli creati prima di questa feature (retrocompatibilità jsonb). */
function findSiciliaInCfg(cfg: CasinoConfig, code: string): SiciliaTable | null {
  const up = (code || "").toUpperCase();
  for (const t of Object.values(cfg.siciliaTables ?? {}) as SiciliaTable[]) {
    if (t.displayCode === up) {
      t.bancoEnabled ??= false; t.bancoCards ??= 6; t.bancoPos ??= 0; t.settled ??= false;
      return t;
    }
  }
  return null;
}
/* Rimborsa le puntate NON ancora liquidate (es. riapertura puntate a corsa non corsa). */
async function refundSiciliaBets(tx: Tx, sessionId: string, t: SiciliaTable): Promise<void> {
  for (const b of t.bets) {
    const amt = Number(b.amount) || 0;
    if (amt > 0) await moveFish(tx, sessionId, { playerId: b.playerId, delta: amt, kind: "sicilia_refund", tableId: null });
  }
  t.bets = [];
}
const zeroPos = (): Record<Suit, number> => ({ coppe: 0, denari: 0, spade: 0, bastoni: 0 });
async function findSiciliaTable(code: string): Promise<{ sessionId: string; table: SiciliaTable; isDealer?: boolean } | null> {
  const up = (code || "").toUpperCase();
  const rows = await db.select({ id: casinoSessionsTable.id, config: casinoSessionsTable.config }).from(casinoSessionsTable);
  for (const r of rows) { const cfg = (r.config ?? {}) as CasinoConfig; for (const t of Object.values(cfg.siciliaTables ?? {})) {
    if (t.displayCode === up) return { sessionId: r.id, table: t };
    if (t.dealerCode && t.dealerCode === up) return { sessionId: r.id, table: t, isDealer: true };
  } }
  return null;
}
async function saveSiciliaTable(sessionId: string, table: SiciliaTable): Promise<void> {
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, siciliaTables: { ...(cur.siciliaTables ?? {}), [table.id]: table } } }).where(eq(casinoSessionsTable.id, sessionId));
  });
}
async function siciliaState(sessionId: string, table: SiciliaTable) {
  const ids = Array.from(new Set([...table.known, ...table.bets.map(b => b.playerId)]));
  const players = ids.length ? await db.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  const avatars = ((sess?.config ?? {}) as CasinoConfig).playerAvatars ?? {};
  const betOf = new Map(table.bets.map(b => [b.playerId, b]));
  const plist = players.map(p => { const b = betOf.get(p.id); return { id: p.id, nickname: p.nickname, avatarUrl: avatars[p.id] ?? null, balance: p.fishBalance, suit: b?.suit ?? null, stake: Number(b?.amount) || 0 }; }).sort((a, b) => b.balance - a.balance);
  const pot: Record<Suit, number> & { total: number } = { coppe: 0, denari: 0, spade: 0, bastoni: 0, total: 0 };
  for (const b of table.bets) { const amt = Number(b.amount) || 0; pot[b.suit] += amt; pot.total += amt; }
  return {
    table: {
      id: table.id, name: table.name, displayCode: table.displayCode, type: "sicilia",
      phase: table.phase, race: table.race, trackLen: table.trackLen,
      positions: table.positions, last: table.last, winner: table.winner,
      drawn: table.drawn, deckLeft: table.deck.length - table.drawn,
      bancoEnabled: table.bancoEnabled ?? false, bancoCards: table.bancoCards ?? 6, bancoPos: table.bancoPos ?? 0,
      quota: SICILIA_QUOTA, pot,
      players: plist, suspended: table.suspended, hasDealer: !!table.dealerCode, history: table.history.slice(0, 20),
    },
    sessionId,
  };
}
const clampLen = (n: unknown): number => Math.max(3, Math.min(10, Math.round(Number(n) || 9)));

router.post("/gestione/casino/sessions/:id/sicilia-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const b = req.body as { name?: string; trackLen?: number };
  const table: SiciliaTable = {
    id: makeCode(8), type: "sicilia", name: (b.name || "Corsa Siciliana").slice(0, 40), displayCode: makeCode(6),
    phase: "betting", race: 1, trackLen: clampLen(b.trackLen), deck: buildSiciliaDeck(0), drawn: 0,
    positions: zeroPos(), bancoEnabled: false, bancoCards: 6, bancoPos: 0,
    last: null, winner: null, lastToken: null, bets: [], known: [], settled: false, suspended: false, history: [],
  };
  await saveSiciliaTable(id, table);
  res.json(await siciliaState(id, table));
});
router.get("/gestione/casino/sessions/:id/sicilia-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  const tables = Object.values(((s?.config ?? {}) as CasinoConfig).siciliaTables ?? {}).map(t => ({ id: t.id, name: t.name, displayCode: t.displayCode, phase: t.phase, race: t.race, trackLen: t.trackLen, suspended: t.suspended, players: t.known.length }));
  res.json({ tables });
});
router.get("/gestione/casino/sicilia/:code", async (req, res): Promise<void> => {
  const found = await findSiciliaTable(req.params.code || "");
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  res.json(await siciliaState(found.sessionId, found.table));
});
router.post("/gestione/casino/sicilia/open", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const out = await mutateSession<EpResult>(found.sessionId, async (tx, cfg) => {
    const t = findSiciliaInCfg(cfg, found.table.displayCode);
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.suspended) return { save: false, result: { status: 409, body: { error: "Tavolo sospeso" } } };
    if (!t.settled && t.bets.length) await refundSiciliaBets(tx, found.sessionId, t);  // rimborsa le puntate di una corsa non liquidata
    if (t.phase === "result") t.race += 1;
    t.phase = "betting"; t.deck = buildSiciliaDeck(t.bancoEnabled ? t.bancoCards : 0); t.drawn = 0; t.positions = zeroPos();
    t.bancoPos = 0; t.last = null; t.winner = null; t.lastToken = null; t.bets = []; t.settled = false;
    return { save: true, result: { status: 200, body: null } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fresh = await findSiciliaTable(found.table.displayCode);
  res.json(await siciliaState(found.sessionId, fresh!.table));
});
router.post("/gestione/casino/sicilia/start", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.phase !== "betting") { res.status(409).json({ error: "Non in fase puntate" }); return; }
  t.phase = "racing";
  await saveSiciliaTable(found.sessionId, t);
  res.json(await siciliaState(found.sessionId, t));
});
/* Pescata ATOMICA: una carta, avanza il cavallo del seme, eventuale vincitore. Il
   `token` client rende la pescata idempotente: un retry/doppio-click con lo stesso
   token NON pesca una seconda carta (ritorna lo stato corrente). */
router.post("/gestione/casino/sicilia/draw", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const token = String(req.body?.token ?? "");
  const out = await mutateSession<EpResult>(found.sessionId, async (tx, cfg) => {
    const t = findSiciliaInCfg(cfg, found.table.displayCode);
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (token && t.lastToken === token) return { save: false, result: { status: 200, body: null } };   // idempotente: nessuna nuova pescata
    if (t.phase !== "racing") return { save: false, result: { status: 409, body: { error: "La corsa non è in svolgimento" } } };
    if (t.winner) return { save: false, result: { status: 200, body: null } };
    if (t.drawn >= t.deck.length) return { save: false, result: { status: 409, body: { error: "Mazzo esaurito" } } };
    const card = t.deck[t.drawn]!; t.drawn += 1; t.last = card; t.lastToken = token || `d${t.drawn}`;
    const pot = t.bets.reduce((s, b) => s + (Number(b.amount) || 0), 0);
    if (card.suit === "banco") {
      t.bancoPos = Math.min(t.trackLen, (t.bancoPos ?? 0) + 1);
      if (t.bancoPos >= t.trackLen) {
        // Il cavallo del Banco arriva primo: la casa incassa TUTTE le puntate (già in escrow), nessun payout.
        t.winner = "banco"; t.phase = "result"; t.settled = true;
        t.history.unshift({ race: t.race, at: new Date().toISOString(), winner: "banco", cards: t.drawn, players: t.bets.length, pickedWinner: 0, pot });
        t.history = t.history.slice(0, 50);
      }
    } else {
      t.positions[card.suit] = Math.min(t.trackLen, t.positions[card.suit] + 1);
      if (t.positions[card.suit] >= t.trackLen) {
        const winSuit = card.suit;
        t.winner = winSuit; t.phase = "result";
        if (!t.settled) {   // paga ×quota (puntata inclusa) a chi ha azzeccato; le altre puntate restano al banco
          for (const b of t.bets) {
            const amt = Number(b.amount) || 0;
            if (b.suit === winSuit && amt > 0) await moveFish(tx, found.sessionId, { playerId: b.playerId, delta: amt * SICILIA_QUOTA, kind: "sicilia_win", tableId: null });
          }
          t.settled = true;
        }
        const picked = t.bets.filter(b => b.suit === winSuit).length;
        t.history.unshift({ race: t.race, at: new Date().toISOString(), winner: winSuit, cards: t.drawn, players: t.bets.length, pickedWinner: picked, pot });
        t.history = t.history.slice(0, 50);
      }
    }
    return { save: true, result: { status: 200, body: null } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fresh = await findSiciliaTable(found.table.displayCode);
  res.json(await siciliaState(found.sessionId, fresh!.table));
});
router.post("/gestione/casino/sicilia/settings", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table;
  if (t.phase === "racing") { res.status(409).json({ error: "Corsa in corso" }); return; }
  if (req.body?.name) t.name = String(req.body.name).slice(0, 40);
  if (req.body?.trackLen != null) { t.trackLen = clampLen(req.body.trackLen); t.positions = zeroPos(); t.bancoPos = 0; }
  if (req.body?.bancoEnabled != null) t.bancoEnabled = !!req.body.bancoEnabled;
  if (req.body?.bancoCards != null) t.bancoCards = Math.max(1, Math.min(15, Math.round(Number(req.body.bancoCards) || 6)));
  // In fase puntate ricostruisco il mazzo per riflettere la variante (le puntate restano valide: sono sui semi)
  if (t.phase === "betting") { t.deck = buildSiciliaDeck(t.bancoEnabled ? t.bancoCards : 0); t.drawn = 0; t.positions = zeroPos(); t.bancoPos = 0; t.last = null; }
  await saveSiciliaTable(found.sessionId, t);
  res.json(await siciliaState(found.sessionId, t));
});
router.post("/gestione/casino/sicilia/suspend", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const t = found.table; t.suspended = !t.suspended;
  await saveSiciliaTable(found.sessionId, t);
  res.json(await siciliaState(found.sessionId, t));
});
router.post("/gestione/casino/sicilia/bet", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const suit = String(req.body?.suit ?? "") as Suit;
  if (!SUITS.includes(suit)) { res.status(400).json({ error: "Seme non valido" }); return; }
  const amount = Math.round(Number(req.body?.amount ?? 0));
  if (!Number.isFinite(amount) || amount <= 0 || amount % 10 !== 0) { res.status(400).json({ error: "Puntata non valida (multipli di 10)" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(req.body?.playerCode ?? "")));
  if (!player || player.sessionId !== found.sessionId) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const out = await mutateSession<EpResult>(found.sessionId, async (tx, cfg) => {
    const t = findSiciliaInCfg(cfg, found.table.displayCode);
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Puntate chiuse" } } };
    const existing = t.bets.find(b => b.playerId === player.id);
    if (existing && existing.suit !== suit) return { save: false, result: { status: 409, body: { error: "Hai già puntato su un altro seme" } } };
    const bal = await moveFish(tx, found.sessionId, { playerId: player.id, delta: -amount, kind: "sicilia_bet", tableId: null, requireFunds: true });
    if (bal == null) return { save: false, result: { status: 402, body: { error: "Fiche insufficienti" } } };
    if (existing) existing.amount = (Number(existing.amount) || 0) + amount;
    else t.bets.push({ playerId: player.id, suit, amount, at: new Date().toISOString() });
    if (!t.known.includes(player.id)) t.known.push(player.id);
    return { save: true, result: { status: 200, body: null } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fresh = await findSiciliaTable(found.table.displayCode);
  res.json(await siciliaState(found.sessionId, fresh!.table));
});
router.post("/gestione/casino/sicilia/unbet", async (req, res): Promise<void> => {
  const found = await findSiciliaTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(req.body?.playerCode ?? "")));
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const out = await mutateSession<EpResult>(found.sessionId, async (tx, cfg) => {
    const t = findSiciliaInCfg(cfg, found.table.displayCode);
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.phase !== "betting") return { save: false, result: { status: 409, body: { error: "Puntate chiuse" } } };
    const b = t.bets.find(x => x.playerId === player.id);
    const amt = Number(b?.amount) || 0;
    if (amt > 0) await moveFish(tx, found.sessionId, { playerId: player.id, delta: amt, kind: "sicilia_refund", tableId: null });
    t.bets = t.bets.filter(x => x.playerId !== player.id);
    return { save: true, result: { status: 200, body: null } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fresh = await findSiciliaTable(found.table.displayCode);
  res.json(await siciliaState(found.sessionId, fresh!.table));
});

/* ═══ IPPODROMO SPRINT ──────────────────────────────────────────────────────────
   Modalità DISTINTA dall'ippodromo classico (type "sprint"): gara interattiva a 6
   cavalli con partenza da fermo, galoppo, 4 ostacoli, comandi SPRINT/SALTA dai
   telefoni dei piloti e un solo AVVIA in regia. Vincitore dall'avanzamento REALE
   simulato dal motore server (gestione-sprint-engine), MAI da un ordine predeciso.
   NESSUNA quota/accredito economico: i piloti non mettono fiche in gioco qui.

   Lo stato vive in config.sprintTables (jsonb, niente migrazioni, come la Sicilia).
   La corsa NON è ticchettata a 20 Hz sul DB: si persiste (startedAt, pausedAccum,
   piloti, LOG di input idempotenti) e lo stato si RICOSTRUISCE a ogni lettura con
   projectRace() a passo fisso. Clock monotono da tempo persistito, mai Date.now del
   client per l'arrivo. I posti liberi sono guidati da CPU (etichettati come CPU). */
type SprintSeat = { playerId: string | null; ready: boolean };
type SprintResultRow = { horse: number; name: string; pilot: string; time: number; cleared: number; hits: number; place: number; points: number };
type SprintHist = { race: number; at: string; winner: number; winnerName: string; pilot: string; time: number; results: SprintResultRow[] };
type SprintTable = {
  id: string; type: "sprint"; name: string; displayCode: string;
  race: number;
  started: boolean; startedAt: number | null;        // wall-clock (ms) dell'inizio del countdown
  paused: boolean; pausedAt: number | null; pausedAccum: number;
  finished: boolean; finishedRaceMs: number; results: SprintResultRow[] | null;
  seats: Record<string, SprintSeat>;                 // "1".."6" → pilota + pronto
  inputs: SprintInput[];                             // log azioni (sprint/jump) con tempo di gara agganciato alla griglia
  seq: number; seen: string[];                       // seq monotono + idempotenza commandId
  dealerCode?: string | null;   // dealer LEGGERO: legato dalla regia, vede i piloti + accredita/preleva fish
  suspended: boolean; history: SprintHist[];
};
const SPRINT_SEATS = ["1", "2", "3", "4", "5", "6"];
function freshSprintSeats(prev?: Record<string, SprintSeat>): Record<string, SprintSeat> {
  const seats: Record<string, SprintSeat> = {};
  for (const n of SPRINT_SEATS) seats[n] = { playerId: prev?.[n]?.playerId ?? null, ready: false };
  return seats;
}
async function findSprintTable(code: string): Promise<{ sessionId: string; table: SprintTable; isDealer?: boolean } | null> {
  const up = (code || "").toUpperCase();
  const rows = await db.select({ id: casinoSessionsTable.id, config: casinoSessionsTable.config }).from(casinoSessionsTable);
  for (const r of rows) { const cfg = (r.config ?? {}) as CasinoConfig; for (const t of Object.values(cfg.sprintTables ?? {})) {
    if (t.displayCode === up) return { sessionId: r.id, table: t };
    if (t.dealerCode && t.dealerCode === up) return { sessionId: r.id, table: t, isDealer: true };
  } }
  return null;
}
async function saveSprintTable(sessionId: string, table: SprintTable): Promise<void> {
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, sprintTables: { ...(cur.sprintTables ?? {}), [table.id]: table } } }).where(eq(casinoSessionsTable.id, sessionId));
  });
}
/* Clock della corsa, derivato dal tempo persistito (mai dal client). */
function sprintClock(t: SprintTable, now: number): { phase: "lobby" | "countdown" | "race" | "paused" | "results"; raceMs: number; countdown: number } {
  if (!t.started) return { phase: "lobby", raceMs: 0, countdown: 0 };
  if (t.finished) return { phase: "results", raceMs: t.finishedRaceMs, countdown: 0 };
  const eff = t.paused ? (t.pausedAt ?? now) : now;
  const elapsed = Math.max(0, eff - (t.startedAt ?? eff) - t.pausedAccum);
  if (elapsed < SPRINT_RULES.countdownMs) return { phase: t.paused ? "paused" : "countdown", raceMs: 0, countdown: SPRINT_RULES.countdownMs - elapsed };
  return { phase: t.paused ? "paused" : "race", raceMs: elapsed - SPRINT_RULES.countdownMs, countdown: 0 };
}
/* Ricostruisce i cavalli al tempo corrente usando i piloti noti + il log input. */
function pilotsOf(table: SprintTable, nameById: Map<string, string>): Record<number, SprintPilot> {
  const pilots: Record<number, SprintPilot> = {};
  for (const n of SPRINT_SEATS) { const pid = table.seats[n]?.playerId; pilots[Number(n)] = pid ? { name: nameById.get(pid) ?? "Pilota" } : null; }
  return pilots;
}
async function sprintState(sessionId: string, table: SprintTable) {
  const now = Date.now();
  const clk = sprintClock(table, now);
  const ids = SPRINT_SEATS.map((n) => table.seats[n]?.playerId).filter((x): x is string => !!x);
  const players = ids.length ? await db.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  const avatars = ((sess?.config ?? {}) as CasinoConfig).playerAvatars ?? {};
  const nameById = new Map(players.map((p) => [p.id, p.nickname]));
  const balById = new Map(players.map((p) => [p.id, p.fishBalance]));
  const race = projectRace(pilotsOf(table, nameById), table.inputs, clk.raceMs);
  // Corsa conclusa durante la ricostruzione ma non ancora persistita: salda una volta (idempotente).
  if (!table.finished && (clk.phase === "race") && race.status === "results") {
    await mutateSession<null>(sessionId, async (_tx, cfg) => {
      const t = cfg.sprintTables?.[table.id];
      if (!t || t.finished) return { save: false, result: null };
      t.finished = true; t.finishedRaceMs = clk.raceMs; t.results = race.results as SprintResultRow[];
      const w = race.results[0];
      if (w) { t.history.unshift({ race: t.race, at: new Date().toISOString(), winner: w.horse, winnerName: w.name, pilot: w.pilot, time: w.time, results: race.results as SprintResultRow[] }); t.history = t.history.slice(0, 50); }
      return { save: true, result: null };
    });
    table.finished = true; table.finishedRaceMs = clk.raceMs; table.results = race.results as SprintResultRow[];
  }
  const status = table.finished ? "results" : clk.phase;
  const seats = SPRINT_SEATS.map((n) => {
    const seat = table.seats[n]!; const hid = Number(n); const h = race.horses[hid - 1]!;
    const meta = SPRINT_HORSES[hid - 1]!;
    const pid = seat.playerId;
    return {
      horseId: hid, name: meta[0], color: meta[1],
      playerId: pid, nickname: pid ? (nameById.get(pid) ?? null) : null, avatarUrl: pid ? (avatars[pid] ?? null) : null,
      balance: pid ? (balById.get(pid) ?? null) : null,
      ready: seat.ready, cpu: !pid,
      position: h.position, speed: h.speed, energy: h.energy, finish: h.finish,
      sprintUntil: h.sprintUntil, jumpAt: h.jumpAt, lastSprint: h.lastSprint, lastJump: h.lastJump,
      slowUntil: h.slowUntil, nextHurdle: h.nextHurdle, cleared: h.cleared, hits: h.hits,
    };
  });
  // Classifica live (per progresso/resistenza in regia e posizione sul telefono).
  const order = [...seats].sort((a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.position - a.position || a.horseId - b.horseId);
  const rank = new Map(order.map((s, i) => [s.horseId, i + 1]));
  return {
    table: {
      id: table.id, name: table.name, displayCode: table.displayCode, type: "sprint",
      status, race: table.race, countdown: Math.ceil(clk.countdown / 1000), raceMs: clk.raceMs,
      serverTime: now, suspended: table.suspended, hasDealer: !!table.dealerCode,
      seats: seats.map((s) => ({ ...s, rank: rank.get(s.horseId) ?? null })),
      results: table.finished ? table.results : (status === "results" ? race.results : null),
      history: table.history.slice(0, 20),
      rules: { length: SPRINT_RULES.length, hurdles: SPRINT_RULES.hurdles, sprintCost: SPRINT_RULES.sprintCost, jumpCooldownMs: SPRINT_RULES.jumpCooldownMs, sprintCooldownMs: SPRINT_RULES.sprintCooldownMs, maxSprintPerSec: 4, baseSpeed: SPRINT_RULES.baseSpeed, jumpMs: SPRINT_RULES.jumpMs },
    },
    sessionId,
  };
}

/* ── Creazione / elenco (Master) ── */
router.post("/gestione/casino/sessions/:id/sprint-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const b = req.body as { name?: string };
  const table: SprintTable = {
    id: makeCode(8), type: "sprint", name: (b.name || "Ippodromo Sprint").slice(0, 40), displayCode: makeCode(6),
    race: 1, started: false, startedAt: null, paused: false, pausedAt: null, pausedAccum: 0,
    finished: false, finishedRaceMs: 0, results: null, seats: freshSprintSeats(), inputs: [], seq: 0, seen: [],
    suspended: false, history: [],
  };
  await saveSprintTable(id, table);
  res.json(await sprintState(id, table));
});
router.get("/gestione/casino/sessions/:id/sprint-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  const tables = Object.values(((s?.config ?? {}) as CasinoConfig).sprintTables ?? {}).map((t) => ({
    id: t.id, name: t.name, displayCode: t.displayCode, race: t.race, suspended: t.suspended,
    players: Object.values(t.seats).filter((x) => x.playerId).length,
  }));
  res.json({ tables });
});
router.get("/gestione/casino/sprint/:code", async (req, res): Promise<void> => {
  const found = await findSprintTable(req.params.code || "");
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  res.json(await sprintState(found.sessionId, found.table));
});

/* ── Comandi regia (host): avvia / pausa / riprendi / nuova gara / impostazioni ── */
router.post("/gestione/casino/sprint/start", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.suspended) return { save: false, result: { status: 409, body: { error: "Tavolo sospeso" } } };
    if (t.started && !t.finished) return { save: false, result: { status: 409, body: { error: "Gara già avviata" } } };
    const occupiedNotReady = SPRINT_SEATS.some((n) => t.seats[n]!.playerId && !t.seats[n]!.ready);
    if (occupiedNotReady) return { save: false, result: { status: 409, body: { error: "Attendi i piloti pronti" } } };
    if (t.finished) { t.race += 1; t.seats = freshSprintSeats(t.seats); }
    t.started = true; t.startedAt = Date.now(); t.paused = false; t.pausedAt = null; t.pausedAccum = 0;
    t.finished = false; t.finishedRaceMs = 0; t.results = null; t.inputs = []; t.seq = 0; t.seen = [];
    return { save: true, result: { status: 200 } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fresh = await findSprintTable(found.table.displayCode);
  res.json(await sprintState(found.sessionId, fresh!.table));
});
router.post("/gestione/casino/sprint/pause", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    const clk = sprintClock(t, Date.now());
    if (t.paused || t.finished || !(clk.phase === "race" || clk.phase === "countdown")) return { save: false, result: { status: 409, body: { error: "Pausa non disponibile" } } };
    t.paused = true; t.pausedAt = Date.now();
    return { save: true, result: { status: 200 } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});
router.post("/gestione/casino/sprint/resume", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (!t.paused) return { save: false, result: { status: 409, body: { error: "La gara non è in pausa" } } };
    t.pausedAccum += Date.now() - (t.pausedAt ?? Date.now()); t.paused = false; t.pausedAt = null;
    return { save: true, result: { status: 200 } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});
/* Nuova gara: conserva i piloti, azzera la dinamica, incrementa raceId (torna in lobby). */
router.post("/gestione/casino/sprint/reset", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: null };
    t.race += 1; t.started = false; t.startedAt = null; t.paused = false; t.pausedAt = null; t.pausedAccum = 0;
    t.finished = false; t.finishedRaceMs = 0; t.results = null; t.inputs = []; t.seq = 0; t.seen = [];
    t.seats = freshSprintSeats(t.seats);
    return { save: true, result: null };
  });
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});
router.post("/gestione/casino/sprint/settings", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: null };
    if (req.body?.name) t.name = String(req.body.name).slice(0, 40);
    return { save: true, result: null };
  });
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});
router.post("/gestione/casino/sprint/suspend", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => { const t = cfg.sprintTables?.[found.table.id]; if (t) t.suspended = !t.suspended; return { save: !!t, result: null }; });
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});

/* ── Pilota: sceglie/lascia un cavallo (atomico, esclusivo) e si dichiara pronto ── */
async function resolveSprintPlayer(sessionId: string, playerCode: string) {
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(playerCode ?? "").toUpperCase().trim()));
  return player && player.sessionId === sessionId ? player : null;
}
router.post("/gestione/casino/sprint/join", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolveSprintPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Accedi prima come giocatore della serata" }); return; }
  const horseId = Math.round(Number(req.body?.horseId));
  if (!SPRINT_SEATS.includes(String(horseId))) { res.status(400).json({ error: "Cavallo inesistente" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    const clk = sprintClock(t, Date.now());
    if (clk.phase !== "lobby") return { save: false, result: { status: 409, body: { error: "Ingresso dalla prossima gara" } } };
    const target = t.seats[String(horseId)]!;
    if (target.playerId && target.playerId !== player.id) return { save: false, result: { status: 409, body: { error: "Cavallo occupato" } } };
    // esclusività: libera l'eventuale cavallo precedente di questo pilota
    for (const n of SPRINT_SEATS) if (t.seats[n]!.playerId === player.id) t.seats[n] = { playerId: null, ready: false };
    t.seats[String(horseId)] = { playerId: player.id, ready: false };
    return { save: true, result: { status: 200 } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findSprintTable(found.table.displayCode);
  res.json({ ...(await sprintState(found.sessionId, fr!.table)), you: { playerId: player.id, horseId } });
});
router.post("/gestione/casino/sprint/leave", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolveSprintPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: null };
    if (sprintClock(t, Date.now()).phase !== "lobby") return { save: false, result: null };
    for (const n of SPRINT_SEATS) if (t.seats[n]!.playerId === player.id) t.seats[n] = { playerId: null, ready: false };
    return { save: true, result: null };
  });
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});
router.post("/gestione/casino/sprint/ready", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolveSprintPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (sprintClock(t, Date.now()).phase !== "lobby") return { save: false, result: { status: 409, body: { error: "Preparazione chiusa" } } };
    const n = SPRINT_SEATS.find((k) => t.seats[k]!.playerId === player.id);
    if (!n) return { save: false, result: { status: 409, body: { error: "Scegli prima un cavallo" } } };
    t.seats[n]!.ready = typeof req.body?.ready === "boolean" ? req.body.ready : !t.seats[n]!.ready;
    return { save: true, result: { status: 200 } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findSprintTable(found.table.displayCode); res.json(await sprintState(found.sessionId, fr!.table));
});

/* ── Pilota: input di gara (SPRINT/SALTA) — autorevole, idempotente, validato ──────
   L'attore è il giocatore (dal suo playerCode), non il body: non può pilotare un altro
   cavallo né usare comandi di regia. L'input è validato contro lo stato RICOSTRUITO al
   tempo corrente (fase/energia/cooldown) e, se valido, registrato nel log agganciato
   alla griglia. commandId rende l'operazione idempotente (niente tocchi doppi). */
router.post("/gestione/casino/sprint/input", async (req, res): Promise<void> => {
  const found = await findSprintTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolveSprintPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const act = String(req.body?.action ?? "");
  if (act !== "sprint" && act !== "jump") { res.status(400).json({ error: "Comando sconosciuto" }); return; }
  const commandId = String(req.body?.commandId ?? "").slice(0, 100);
  const now = Date.now();
  // Nomi piloti PRIMA della transazione: serve una sola connessione, rilasciata prima del
  // lock. Farlo DENTRO mutateSession chiedeva una SECONDA connessione mentre la tx teneva
  // già la sua → con molti tap simultanei in gara il pool andava in DEADLOCK (sprint rotto).
  const preIds = SPRINT_SEATS.map((k) => found.table.seats[k]?.playerId).filter((x): x is string => !!x);
  const preNames = preIds.length ? await db.select({ id: casinoPlayersTable.id, nickname: casinoPlayersTable.nickname }).from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, preIds)) : [];
  const nameById = new Map(preNames.map((p) => [p.id, p.nickname]));
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    const n = SPRINT_SEATS.find((k) => t.seats[k]!.playerId === player.id);
    if (!n) return { save: false, result: { status: 403, body: { error: "Non piloti un cavallo in questa gara" } } };
    const horseId = Number(n);
    if (commandId && t.seen.includes(commandId)) return { save: false, result: { status: 200, body: { ok: true, duplicate: true } } };
    const clk = sprintClock(t, now);
    if (clk.phase !== "race") return { save: false, result: { status: 409, body: { error: "Comando fuori fase" } } };
    const at = snapToGrid(clk.raceMs);
    const race = projectRace(pilotsOf(t, nameById), t.inputs, at);
    try { sprintEngineAction(race, act, horseId); }
    catch (e) { return { save: false, result: { status: 409, body: { error: (e as Error).message } } }; }
    t.inputs.push({ seq: ++t.seq, horseId, action: act, at });
    if (commandId) { t.seen.push(commandId); if (t.seen.length > 4000) t.seen = t.seen.slice(-2000); }
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body ?? { ok: true });
});

/* ═══ BILIARDO CLUB (type "pool") ───────────────────────────────────────────────
   8-ball "casino veloce": 2 giocatori, al meglio di 3 rack. Ogni palla imbucata
   accredita FISH automaticamente (palla + bonus rack + bonus partita). Server
   AUTOREVOLE su turno/identità/fish; la FISICA gira sul monitor (80" fidato) che
   riporta l'esito del tiro con /pool/resolve. Il telefono invia la mira con
   /pool/shoot → pendingShot che il monitor gioca. Niente regia: tutto da touch+telefoni.
   Stato in config.poolTables (jsonb, niente migrazioni, come Sprint/Sicilia).
   Coordinate bilie in PIXEL del tavolo dipinto (stesse del monitor). */
type PoolSeat = { playerId: string | null; cpu?: boolean };
type PoolBall = { id: number; x: number; y: number; in: boolean };
type PoolShot = { by: 0 | 1; angle: number; power: number; spinX: number; spinY: number; id: string; seq: number };
type PoolTable = {
  id: string; type: "pool"; name: string; displayCode: string;
  seats: { "1": PoolSeat; "2": PoolSeat };
  turn: 0 | 1; rack: number; wins: [number, number];
  balls: PoolBall[];
  pending: PoolShot | null; shotSeq: number; seen: string[];
  dealerCode?: string | null;   // dealer LEGGERO: legato dalla regia/plancia, vede i 2 giocatori + accredita/preleva fish
  monitorKey?: string;          // chiave del monitor 80": solo lui riporta l'esito dei tiri (che accredita fiche)
  winner: 0 | 1 | null; suspended: boolean;
  local?: boolean;              // partita avviata DAL TAVOLO (tocco sul monitor): 2 giocatori hot-seat o vs CPU, senza telefoni
};
const POOL_FISH_BALL = 100, POOL_BONUS_RACK = 500, POOL_BONUS_MATCH = 1500, POOL_WIN_RACKS = 2;
// geometria (px del tavolo dipinto 1536×1024) — IDENTICA al monitor
const POOL_BR = 23, POOL_BX0 = 132, POOL_BX1 = 1404, POOL_BY0 = 200, POOL_BY1 = 784;
function freshRack(): PoolBall[] {
  const balls: PoolBall[] = [];
  const dx = POOL_BR * Math.sqrt(3) * 1.03, dz = POOL_BR * 2 * 1.03, apexX = 1000, midY = (POOL_BY0 + POOL_BY1) / 2;
  const order = [[11], [7, 14], [2, 8, 15], [9, 10, 3, 1], [5, 13, 4, 6, 12]];
  for (let r = 0; r < 5; r++) for (let j = 0; j < order[r]!.length; j++) balls.push({ id: order[r]![j]!, x: apexX + r * dx, y: midY + (j - r / 2) * dz, in: true });
  balls.push({ id: 0, x: POOL_BX0 + 150, y: midY, in: true });
  return balls;
}
function poolSeatsFilled(t: PoolTable): number { return (t.seats["1"].playerId ? 1 : 0) + (t.seats["2"].playerId ? 1 : 0); }
async function findPoolTable(code: string): Promise<{ sessionId: string; table: PoolTable; isDealer?: boolean } | null> {
  const up = (code || "").toUpperCase();
  const rows = await db.select({ id: casinoSessionsTable.id, config: casinoSessionsTable.config }).from(casinoSessionsTable);
  for (const r of rows) { const cfg = (r.config ?? {}) as CasinoConfig; for (const t of Object.values(cfg.poolTables ?? {})) {
    if (t.displayCode === up) return { sessionId: r.id, table: t };
    if (t.dealerCode && t.dealerCode === up) return { sessionId: r.id, table: t, isDealer: true };
  } }
  return null;
}
async function savePoolTable(sessionId: string, table: PoolTable): Promise<void> {
  await db.transaction(async (tx) => {
    const [s] = await tx.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId)).for("update");
    const cur = (s?.config ?? {}) as CasinoConfig;
    await tx.update(casinoSessionsTable).set({ config: { ...cur, poolTables: { ...(cur.poolTables ?? {}), [table.id]: table } } }).where(eq(casinoSessionsTable.id, sessionId));
  });
}
async function poolState(sessionId: string, table: PoolTable) {
  const ids = (["1", "2"] as const).map((n) => table.seats[n].playerId).filter((x): x is string => !!x);
  const players = ids.length ? await db.select().from(casinoPlayersTable).where(inArray(casinoPlayersTable.id, ids)) : [];
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  const avatars = ((sess?.config ?? {}) as CasinoConfig).playerAvatars ?? {};
  const byId = new Map(players.map((p) => [p.id, p]));
  const seat = (n: "1" | "2") => { const pid = table.seats[n].playerId; const p = pid ? byId.get(pid) : null; return { playerId: pid, nickname: p?.nickname ?? null, avatarUrl: pid ? (avatars[pid] ?? null) : null, fish: p?.fishBalance ?? 0, cpu: table.seats[n].cpu ?? false }; };
  const filled = poolSeatsFilled(table);
  const status = table.winner != null ? "finished" : filled < 2 ? "lobby" : "playing";
  return {
    table: {
      id: table.id, name: table.name, displayCode: table.displayCode, type: "pool",
      status, turn: table.turn, rack: table.rack, wins: table.wins, winner: table.winner,
      seats: { 0: seat("1"), 1: seat("2") }, balls: table.balls,
      pending: table.pending, suspended: table.suspended, hasDealer: !!table.dealerCode, winRacks: POOL_WIN_RACKS, local: table.local ?? false, serverTime: Date.now(),
    }, sessionId,
  };
}
async function resolvePoolPlayer(sessionId: string, playerCode: string) {
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.playerCode, String(playerCode ?? "").toUpperCase().trim()));
  return player && player.sessionId === sessionId ? player : null;
}
const poolOk = { status: 200 as const };
/* creazione / elenco */
router.post("/gestione/casino/sessions/:id/pool-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const b = req.body as { name?: string };
  const table: PoolTable = {
    id: makeCode(8), type: "pool", name: (b.name || "Biliardo Club").slice(0, 40), displayCode: makeCode(6),
    seats: { "1": { playerId: null }, "2": { playerId: null } }, turn: 0, rack: 1, wins: [0, 0],
    balls: freshRack(), pending: null, shotSeq: 0, seen: [], winner: null, suspended: false,
    monitorKey: makeCode(12),
  };
  await savePoolTable(id, table);
  res.json(await poolState(id, table));
});
router.get("/gestione/casino/sessions/:id/pool-tables", async (req, res): Promise<void> => {
  const { id } = req.params;
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  // Regia: i tavoli nati prima della chiave del monitor la ricevono adesso.
  if (res.locals["regia"]) {
    await mutateSession<null>(id, async (_tx, cfg) => {
      let cambiato = false;
      for (const t of Object.values(cfg.poolTables ?? {})) if (!t.monitorKey) { t.monitorKey = makeCode(12); cambiato = true; }
      return { save: cambiato, result: null };
    });
  }
  const [s] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, id));
  // monitorKey esce solo verso la regia (per i non-regia la toglie ripulisci()).
  const tables = Object.values(((s?.config ?? {}) as CasinoConfig).poolTables ?? {}).map((t) => ({ id: t.id, name: t.name, displayCode: t.displayCode, rack: t.rack, suspended: t.suspended, players: poolSeatsFilled(t), hasDealer: !!t.dealerCode, monitorKey: t.monitorKey ?? null }));
  res.json({ tables });
});
router.get("/gestione/casino/pool/:code", async (req, res): Promise<void> => {
  const found = await findPoolTable(req.params.code || "");
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  res.json(await poolState(found.sessionId, found.table));
});
/* telefono: entra in un posto (max 2, esclusivo) */
router.post("/gestione/casino/pool/join", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolvePoolPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Accedi prima come giocatore della serata" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.poolTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.seats["1"].playerId === player.id || t.seats["2"].playerId === player.id) return { save: false, result: { status: 200, body: { ok: true } } };
    const free = !t.seats["1"].playerId ? "1" : !t.seats["2"].playerId ? "2" : null;
    if (!free) return { save: false, result: { status: 409, body: { error: "Tavolo pieno (2 giocatori)" } } };
    t.seats[free as "1" | "2"] = { playerId: player.id };
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findPoolTable(found.table.displayCode);
  res.json({ ...(await poolState(found.sessionId, fr!.table)), you: { playerId: player.id } });
});
router.post("/gestione/casino/pool/leave", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolvePoolPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.poolTables?.[found.table.id]; if (!t) return { save: false, result: null };
    for (const n of ["1", "2"] as const) if (t.seats[n].playerId === player.id) t.seats[n] = { playerId: null };
    return { save: true, result: null };
  });
  const fr = await findPoolTable(found.table.displayCode); res.json(await poolState(found.sessionId, fr!.table));
});
/* telefono: invia la mira (solo chi è di turno) → pendingShot che il monitor gioca */
router.post("/gestione/casino/pool/shoot", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  const player = await resolvePoolPlayer(found.sessionId, req.body?.playerCode);
  if (!player) { res.status(404).json({ error: "Giocatore non trovato" }); return; }
  const angle = Number(req.body?.angle), power = Math.max(0, Math.min(1, Number(req.body?.power)));
  const spinX = Math.max(-0.8, Math.min(0.8, Number(req.body?.spinX) || 0)), spinY = Math.max(-0.8, Math.min(0.8, Number(req.body?.spinY) || 0));
  const commandId = String(req.body?.commandId || makeCode(10));
  if (!Number.isFinite(angle) || !Number.isFinite(power) || power <= 0.02) { res.status(400).json({ error: "Tiro non valido" }); return; }
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.poolTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (t.winner != null || poolSeatsFilled(t) < 2) return { save: false, result: { status: 409, body: { error: "Partita non in corso" } } };
    const mySeat = t.seats["1"].playerId === player.id ? 0 : t.seats["2"].playerId === player.id ? 1 : null;
    if (mySeat == null) return { save: false, result: { status: 403, body: { error: "Non sei a questo tavolo" } } };
    if (mySeat !== t.turn) return { save: false, result: { status: 409, body: { error: "Non è il tuo turno" } } };
    if (t.pending) return { save: false, result: { status: 409, body: { error: "Tiro già in corso" } } };
    if (t.seen.includes(commandId)) return { save: false, result: { status: 200, body: { ok: true } } };
    t.pending = { by: t.turn, angle, power, spinX, spinY, id: commandId, seq: ++t.shotSeq };
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  res.status(out.status).json(out.body ?? { ok: true });
});
/* Il monitor 80" (fisica del biliardo) è l'unico che può dire quali bilie sono
   entrate: quell'esito ACCREDITA fiche. Prima bastava il displayCode, che è
   scritto sul tavolo e sui telefoni: chiunque poteva "imbucare" e incassare. */
function chiaveMonitorOk(t: PoolTable, fornita: unknown): boolean {
  return !!t.monitorKey && typeof fornita === "string" && codiceRegiaValido(fornita, t.monitorKey);
}
/* monitor: riporta l'esito del tiro (fisica sul monitor) → accredita fish + turno/rack */
router.post("/gestione/casino/pool/resolve", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  if (!chiaveMonitorOk(found.table, req.body?.monitorKey)) { res.status(403).json({ error: "Solo il monitor del tavolo può farlo." }); return; }
  const shotId = String(req.body?.shotId || "");
  const pocketed = Array.isArray(req.body?.pocketed) ? (req.body.pocketed as unknown[]).map(Number).filter((n) => Number.isFinite(n)) : [];
  const scratch = pocketed.includes(0);
  const rawBalls = Array.isArray(req.body?.balls) ? (req.body.balls as { id: number; x: number; y: number; in: boolean }[]) : null;
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (tx, cfg) => {
    const t = cfg.poolTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    if (shotId && t.seen.includes(shotId)) return { save: false, result: { status: 200, body: { ok: true, dup: true } } };
    if (t.winner != null) return { save: false, result: { status: 409, body: { error: "Partita conclusa" } } };
    const by = t.turn, pid = t.seats[by === 0 ? "1" : "2"].playerId;
    let gained = 0; for (const b of pocketed) if (b !== 0) gained += POOL_FISH_BALL;
    if (pid && gained > 0) await moveFish(tx, found.sessionId, { playerId: pid, delta: gained, kind: "pool_pot", tableId: null });
    // snapshot bilie dal monitor (validato minimale: dentro i limiti)
    if (rawBalls) t.balls = rawBalls.map((b) => ({ id: Math.round(b.id), x: Math.max(0, Math.min(1536, +b.x || 0)), y: Math.max(0, Math.min(1024, +b.y || 0)), in: !!b.in }));
    const objLeft = t.balls.some((b) => b.in && b.id !== 0);
    if (!objLeft) { // rack svuotato → vince chi ha tirato
      if (pid) await moveFish(tx, found.sessionId, { playerId: pid, delta: POOL_BONUS_RACK, kind: "pool_rack", tableId: null });
      t.wins[by]++;
      if (t.wins[by] >= POOL_WIN_RACKS) { if (pid) await moveFish(tx, found.sessionId, { playerId: pid, delta: POOL_BONUS_MATCH, kind: "pool_match", tableId: null }); t.winner = by; }
      else { t.rack++; t.balls = freshRack(); t.turn = (1 - by) as 0 | 1; }
    } else {
      const scored = gained > 0 && !scratch;
      t.turn = (scored ? by : 1 - by) as 0 | 1;
    }
    t.pending = null;
    if (shotId) { t.seen.push(shotId); if (t.seen.length > 500) t.seen = t.seen.slice(-200); }
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findPoolTable(found.table.displayCode);
  res.json(await poolState(found.sessionId, fr!.table));
});
/* monitor touch: nuova partita (rivincita) / sospendi */
router.post("/gestione/casino/pool/new", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  if (!chiaveMonitorOk(found.table, req.body?.monitorKey)) { res.status(403).json({ error: "Solo il monitor del tavolo può farlo." }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.poolTables?.[found.table.id]; if (!t) return { save: false, result: null };
    t.rack = 1; t.wins = [0, 0]; t.winner = null; t.turn = 0; t.balls = freshRack(); t.pending = null;
    return { save: true, result: null };
  });
  const fr = await findPoolTable(found.table.displayCode); res.json(await poolState(found.sessionId, fr!.table));
});
/* monitor touch: AVVIA una partita DAL TAVOLO (senza telefoni) — 2 giocatori hot-seat o vs CPU.
   Crea 2 giocatori locali (senza selfie) e li siede, così il tavolo passa a 'playing' e il tocco sul monitor gioca. */
router.post("/gestione/casino/pool/start-local", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  if (!chiaveMonitorOk(found.table, req.body?.monitorKey)) { res.status(403).json({ error: "Solo il monitor del tavolo può farlo." }); return; }
  const mode: "cpu" | "2p" = req.body?.mode === "cpu" ? "cpu" : "2p";
  const names = mode === "cpu" ? ["Giocatore", "CPU"] : ["Giocatore 1", "Giocatore 2"];
  const [session] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, found.sessionId));
  const startFish = (cfgOf(session ?? {}).startFish) ?? DEFAULT_START_FISH;
  // crea i 2 giocatori locali FUORI da mutateSession (iscriviConDotazione usa la propria tx) → niente deadlock del pool
  const makeLocal = (nickname: string) => db.transaction(async (tx) => {
    const { playerId } = await iscriviConDotazione({
      pay: (m) => moveFish(tx, found.sessionId, m),
      creaGiocatore: async () => (await tx.insert(casinoPlayersTable).values({ sessionId: found.sessionId, nickname, playerCode: makeCode(8), tableId: null, fishBalance: 0 }).returning({ id: casinoPlayersTable.id }))[0]!.id,
    }, startFish);
    return playerId;
  });
  const p1 = await makeLocal(names[0]!);
  const p2 = await makeLocal(names[1]!);
  const out = await mutateSession<{ status: number; body?: unknown }>(found.sessionId, async (_tx, cfg) => {
    const t = cfg.poolTables?.[found.table.id]; if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    t.seats["1"] = { playerId: p1 };
    t.seats["2"] = { playerId: p2, cpu: mode === "cpu" };
    t.local = true;
    t.rack = 1; t.wins = [0, 0]; t.winner = null; t.turn = 0; t.balls = freshRack(); t.pending = null; t.suspended = false; t.seen = []; t.shotSeq = 0;
    return { save: true, result: { status: 200, body: { ok: true } } };
  });
  if (out.status !== 200) { res.status(out.status).json(out.body); return; }
  const fr = await findPoolTable(found.table.displayCode);
  res.json(await poolState(found.sessionId, fr!.table));
});
router.post("/gestione/casino/pool/suspend", async (req, res): Promise<void> => {
  const found = await findPoolTable((req.body?.displayCode || "").toUpperCase());
  if (!found) { res.status(404).json({ error: "Tavolo non trovato" }); return; }
  if (!chiaveMonitorOk(found.table, req.body?.monitorKey)) { res.status(403).json({ error: "Solo il monitor del tavolo può farlo." }); return; }
  await mutateSession<null>(found.sessionId, async (_tx, cfg) => { const t = cfg.poolTables?.[found.table.id]; if (t) t.suspended = !t.suspended; return { save: !!cfg.poolTables?.[found.table.id], result: null }; });
  const fr = await findPoolTable(found.table.displayCode); res.json(await poolState(found.sessionId, fr!.table));
});

/* ════════════════════════════════════════════════════════════════════════════
   DEALER LEGGERO — Corsa Siciliana / Sprint / Biliardo
   Il mazziere è legato dalla regia (o dalla plancia) e dal suo telefono VEDE le
   puntate/giocatori di quel tavolo e accredita/preleva fish a mano. NON tocca la
   partita (carte/gara restano digitali): è il "leggero sul resto". Stesso ledger
   del banco dealer (dealer_pay/dealer_take, atomico anti-scoperto).
   ════════════════════════════════════════════════════════════════════════════ */
// Lega/slega un dealer leggero a un tavolo Corsa Siciliana.
router.post("/gestione/casino/sessions/:id/sicilia-tables/:tableId/dealer", async (req, res): Promise<void> => {
  const id = String(req.params["id"]); const tableId = String(req.params["tableId"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const assign = req.body?.assign !== false;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(id, async (_tx, cfg) => {
    const t = cfg.siciliaTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    t.dealerCode = assign ? (t.dealerCode || makeCode(6)) : null;
    return { save: true, result: { status: 200, body: { ok: true, dealerCode: t.dealerCode } } };
  });
  res.status(out.status).json(out.body);
});
// Lega/slega un dealer leggero a un tavolo Ippodromo Sprint.
router.post("/gestione/casino/sessions/:id/sprint-tables/:tableId/dealer", async (req, res): Promise<void> => {
  const id = String(req.params["id"]); const tableId = String(req.params["tableId"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const assign = req.body?.assign !== false;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(id, async (_tx, cfg) => {
    const t = cfg.sprintTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    t.dealerCode = assign ? (t.dealerCode || makeCode(6)) : null;
    return { save: true, result: { status: 200, body: { ok: true, dealerCode: t.dealerCode } } };
  });
  res.status(out.status).json(out.body);
});
// Lega/slega un dealer leggero a un tavolo Biliardo.
router.post("/gestione/casino/sessions/:id/pool-tables/:tableId/dealer", async (req, res): Promise<void> => {
  const id = String(req.params["id"]); const tableId = String(req.params["tableId"]);
  if (!isUUID(id)) { res.status(400).json({ error: "id non valido" }); return; }
  const assign = req.body?.assign !== false;
  const out = await mutateSession<{ status: number; body: Record<string, unknown> }>(id, async (_tx, cfg) => {
    const t = cfg.poolTables?.[tableId];
    if (!t) return { save: false, result: { status: 404, body: { error: "Tavolo non trovato" } } };
    t.dealerCode = assign ? (t.dealerCode || makeCode(6)) : null;
    return { save: true, result: { status: 200, body: { ok: true, dealerCode: t.dealerCode } } };
  });
  res.status(out.status).json(out.body);
});
// Dealer leggero: accredita/preleva fish a un giocatore (atomico, guard anti-scoperto).
// Vale per Siciliana/Sprint/Biliardo: il dealerCode identifica il tavolo in uno dei tre bucket.
router.post("/gestione/casino/light-dealer-tx", async (req, res): Promise<void> => {
  const dealerCode = String(req.body?.dealerCode ?? "").toUpperCase().trim();
  const delta = Math.round(Number(req.body?.delta));
  if (!Number.isFinite(delta) || delta === 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  const found = await findSiciliaTable(dealerCode) ?? await findSprintTable(dealerCode) ?? await findPoolTable(dealerCode);
  if (!found || !found.isDealer) { res.status(403).json({ error: "Dealer non autorizzato" }); return; }
  const playerId = String(req.body?.playerId ?? "");
  if (!isUUID(playerId)) { res.status(400).json({ error: "Giocatore non valido" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId));
  if (!player || player.sessionId !== found.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  if (!(await dentroTettoDealer(found.sessionId, delta))) { res.status(403).json(erroreTetto()); return; }
  const newBalance = await db.transaction((tx) => moveFish(tx, found.sessionId, { playerId, delta, kind: delta > 0 ? "dealer_pay" : "dealer_take", tableId: null, requireFunds: true }));
  if (newBalance == null) { res.status(409).json({ error: "Fish insufficienti", balance: player.fishBalance }); return; }
  await broadcast(found.sessionId);
  res.json({ ok: true, balance: newBalance });
});

/* ════════════════════════════════════════════════════════════════════════════
   DEALER UNIVERSALE — galleria facce della serata + filtro "a questo tavolo"
   Un dealerCode (di QUALUNQUE tavolo: roulette/bj/7½/siciliana/sprint/biliardo)
   identifica la serata. Il dealer vede TUTTE le facce degli ospiti entrati e
   assegna/toglie PUNTI a mano; sa quali sono "a questo tavolo" (filtro/badge).
   ════════════════════════════════════════════════════════════════════════════ */
type DealerCtx = { sessionId: string; tableName: string; kind: string; atTable: Set<string> };
/* Risolve la serata + i giocatori "a questo tavolo" da un dealerCode, scansionando
   tutti i bucket dei tavoli. Ritorna null se il codice non è di nessun dealer. */
async function resolveDealer(code: string): Promise<DealerCtx | null> {
  const up = (code || "").toUpperCase().trim();
  if (!up) return null;
  const rows = await db.select({ id: casinoSessionsTable.id, config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.status, "active"));
  for (const r of rows) {
    const cfg = (r.config ?? {}) as CasinoConfig;
    for (const t of Object.values(cfg.gameTables ?? {})) if (t.dealerCode === up) {
      const at = new Set<string>();
      for (const s of Object.values(t.seats)) if (s.playerId) at.add(s.playerId);
      for (const b of t.bets) if (b.playerId) at.add(b.playerId);
      return { sessionId: r.id, tableName: t.name, kind: "roulette", atTable: at };
    }
    for (const t of Object.values(cfg.bjTables ?? {})) if (t.dealerCode === up) {
      const at = new Set<string>(); for (const s of Object.values(t.seats)) if (s.playerId) at.add(s.playerId);
      return { sessionId: r.id, tableName: t.name, kind: "blackjack", atTable: at };
    }
    for (const t of Object.values(cfg.smTables ?? {})) if (t.dealerCode === up) {
      const at = new Set<string>(); for (const s of Object.values(t.seats)) if (s.playerId) at.add(s.playerId);
      return { sessionId: r.id, tableName: t.name, kind: "settemezzo", atTable: at };
    }
    for (const t of Object.values(cfg.siciliaTables ?? {})) if (t.dealerCode === up) {
      const at = new Set<string>([...(t.known ?? []), ...t.bets.map(b => b.playerId)]);
      return { sessionId: r.id, tableName: t.name, kind: "sicilia", atTable: at };
    }
    for (const t of Object.values(cfg.sprintTables ?? {})) if (t.dealerCode === up) {
      const at = new Set<string>(); for (const s of Object.values(t.seats)) if (s.playerId) at.add(s.playerId);
      return { sessionId: r.id, tableName: t.name, kind: "sprint", atTable: at };
    }
    for (const t of Object.values(cfg.poolTables ?? {})) if (t.dealerCode === up) {
      const at = new Set<string>(); for (const n of ["1", "2"] as const) { const pid = t.seats[n]?.playerId; if (pid) at.add(pid); }
      return { sessionId: r.id, tableName: t.name, kind: "pool", atTable: at };
    }
  }
  return null;
}
// Galleria: tutti gli ospiti della serata (foto+nome+punti) + chi è a questo tavolo.
router.get("/gestione/casino/dealer-roster/:dealerCode", async (req, res): Promise<void> => {
  const ctx = await resolveDealer(String(req.params["dealerCode"] ?? ""));
  if (!ctx) { res.status(404).json({ error: "Dealer non trovato" }); return; }
  const [sess] = await db.select({ config: casinoSessionsTable.config }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, ctx.sessionId));
  const avatars = ((sess?.config ?? {}) as CasinoConfig).playerAvatars ?? {};
  const players = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.sessionId, ctx.sessionId));
  const list = players
    .map(p => ({ id: p.id, nickname: p.nickname, avatarUrl: avatars[p.id] ?? null, balance: p.fishBalance, atTable: ctx.atTable.has(p.id) }))
    .sort((a, b) => Number(b.atTable) - Number(a.atTable) || b.balance - a.balance);
  res.json({ ok: true, tableName: ctx.tableName, kind: ctx.kind, atTableCount: ctx.atTable.size, players: list });
});
// joinCode della serata da un QUALUNQUE dealerCode (tavoli config o dealer cassa):
// serve al pulsante "QR nuovi giocatori" sulle schermate dealer.
router.get("/gestione/casino/dealer-join/:dealerCode", async (req, res): Promise<void> => {
  const code = String(req.params["dealerCode"] ?? "").toUpperCase().trim();
  let sessionId: string | null = null;
  const ctx = await resolveDealer(code);
  if (ctx) sessionId = ctx.sessionId;
  else { const [t] = await db.select({ sessionId: casinoTablesTable.sessionId }).from(casinoTablesTable).where(eq(casinoTablesTable.dealerCode, code)); if (t) sessionId = t.sessionId; }
  if (!sessionId) { res.status(404).json({ error: "Dealer non trovato" }); return; }
  const [sess] = await db.select({ joinCode: casinoSessionsTable.joinCode }).from(casinoSessionsTable).where(eq(casinoSessionsTable.id, sessionId));
  res.json({ ok: true, joinCode: sess?.joinCode ?? null });
});
// Assegna/toglie PUNTI a mano a un ospite qualsiasi della serata del dealer.
router.post("/gestione/casino/dealer-tx-any", async (req, res): Promise<void> => {
  const ctx = await resolveDealer(String(req.body?.dealerCode ?? ""));
  if (!ctx) { res.status(403).json({ error: "Dealer non autorizzato" }); return; }
  const delta = Math.round(Number(req.body?.delta));
  if (!Number.isFinite(delta) || delta === 0) { res.status(400).json({ error: "Importo non valido" }); return; }
  const playerId = String(req.body?.playerId ?? "");
  if (!isUUID(playerId)) { res.status(400).json({ error: "Giocatore non valido" }); return; }
  const [player] = await db.select().from(casinoPlayersTable).where(eq(casinoPlayersTable.id, playerId));
  if (!player || player.sessionId !== ctx.sessionId) { res.status(404).json({ error: "Giocatore non trovato in questa serata" }); return; }
  if (!(await dentroTettoDealer(ctx.sessionId, delta))) { res.status(403).json(erroreTetto()); return; }
  const newBalance = await db.transaction((tx) => moveFish(tx, ctx.sessionId, { playerId, delta, kind: delta > 0 ? "dealer_pay" : "dealer_take", tableId: null, requireFunds: true }));
  if (newBalance == null) { res.status(409).json({ error: "Punti insufficienti", balance: player.fishBalance }); return; }
  await broadcast(ctx.sessionId);
  res.json({ ok: true, balance: newBalance });
});

export default router;
