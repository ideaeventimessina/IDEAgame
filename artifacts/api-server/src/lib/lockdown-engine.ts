/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Lockdown BoardGame v1 — Shared Engine ─────────────────────────────────
   Pure logic over LockdownState: no DB, no Express. The home-mode route
   (home-lockdown.ts) imports this and only differs in WHERE it stores/emits
   the state (home_sessions.gameConfig.lockdownState), exactly like the
   Percorso a Risate engine.  Every function returns a NEW state (immutable).
──────────────────────────────────────────────────────────────────────────── */

import type {
  LockdownState, LockdownPlayerState, LockdownRoom,
  LockdownDpcm, LockdownMulta, LockdownContent,
} from "@workspace/db";
import { LOCKDOWN_CONTENT } from "./lockdown-content.js";

export { LOCKDOWN_CONTENT };

/* ─── Constants ───────────────────────────────────────────────────────────── */
export const START_LOCKEURO   = 500;
export const START_LOCKEURO_VIP = 1000;   // startBonus (Figlio di Papà)
export const MASTER_WIN_AT     = 1500;    // soglia vittoria Master + Spia (riequilibrata)
export const SPY_RAID_RATE     = 0.2;     // 20% del saldo di ogni giocatore dirottato al Master
export const SELFIE_BONUS      = 500;     // Figlio di Papà: bonus selfie (una sola volta)

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
function shuffled<T>(arr: T[]): T[] { return [...arr].sort(() => Math.random() - 0.5); }
function pickOne<T>(arr: T[]): T | undefined { return arr.length ? arr[Math.floor(Math.random() * arr.length)] : undefined; }
function pickN<T>(arr: T[], n: number): T[] { return shuffled(arr).slice(0, n); }

/** Identificatore stabile di un item di banca (per l'anti-ripetizione). */
function contentKey(item: unknown): string {
  if (typeof item === "string") return item;
  if (item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    return String(o["question"] ?? o["answer"] ?? o["image"] ?? JSON.stringify(item));
  }
  return String(item);
}

/** Estrae un item EVITANDO quelli già usciti nella serata (used[bank]).
 *  Quando la banca è esaurita, azzera il ciclo e riparte. Registra la scelta in used. */
function pickFresh<T>(arr: T[], bank: string, used: Record<string, string[]>): T | undefined {
  if (!arr.length) return undefined;
  const seen = used[bank] ?? (used[bank] = []);
  let pool = arr.filter(x => !seen.includes(contentKey(x)));
  if (!pool.length) { seen.length = 0; pool = arr; }
  const pick = pool[Math.floor(Math.random() * pool.length)]!;
  seen.push(contentKey(pick));
  return pick;
}

type QuizBankEntry = { question: string; answers: string[]; correctIndex: number };

/** Costruisce la sfida corrente a partire dal tipo/banco della stanza. */
function buildChallenge(room: LockdownRoom, used: Record<string, string[]>): NonNullable<LockdownState["currentChallenge"]> {
  const b: LockdownContent["banks"] = LOCKDOWN_CONTENT.banks;
  const base = { prompt: room.description, submissions: {} as Record<string, unknown> };

  switch (room.type) {
    case "quiz":
    case "adult_quiz": {
      const bankName = room.deckKey ?? (room.type === "adult_quiz" ? "sesso" : "culturaGenerale");
      const bank = ((b as Record<string, unknown>)[bankName] as QuizBankEntry[] | undefined) ?? b.culturaGenerale;
      const q = pickFresh(bank, bankName, used);
      // 10 SFUMATURE: pesca anche la POSIZIONE pegno che la coppia perdente dovrà simulare.
      const pen = room.type === "adult_quiz"
        ? pickFresh(b.posizioni, "posizioni", used)
        : undefined;
      const penitenza = pen ? { label: pen.label, image: pen.image } : undefined;
      return q
        ? { ...base, prompt: q.question, options: q.answers, correctIndex: q.correctIndex, ...(penitenza ? { penitenza } : {}) }
        : ({ ...base, ...(penitenza ? { penitenza } : {}) } as NonNullable<LockdownState["currentChallenge"]>);
    }
    case "recipes": {
      const ing = pickFresh(b.ingredienti, "ingredienti", used);
      return { ...base, ingredient: ing ?? "" };
    }
    case "charades": {
      const film = pickFresh(b.film, "film", used);
      return { ...base, answer: film ?? "" };
    }
    case "song_word": {
      const word = pickFresh(b.paroleCanzoni, "paroleCanzoni", used);
      return { ...base, words: word ? [word] : [] };
    }
    case "story": {
      return { ...base, words: [0, 1, 2].map(() => pickFresh(b.creaStoria, "creaStoria", used)).filter((w): w is string => !!w) };
    }
    case "objects": {
      const o = pickFresh(b.oggettiStudio, "oggettiStudio", used);
      return o ? { ...base, imageUrl: o.image, answer: o.answer } : (base as NonNullable<LockdownState["currentChallenge"]>);
    }
    case "lies": {
      const q = pickFresh(b.bugie, "bugie", used);
      return { ...base, prompt: q ?? room.description };
    }
    case "dice_bet":
      return { ...base, rolls: [], rollCount: 0 };
    default:
      return base as NonNullable<LockdownState["currentChallenge"]>;
  }
}

/* ─── Factory ─────────────────────────────────────────────────────────────── */
export interface LockdownPlayerInput { id: string; nickname: string; avatarColor?: string }

export function createLockdownState(players: LockdownPlayerInput[]): LockdownState {
  const roster = players ?? [];
  // Il PRIMO telefono entrato è il MASTER (il conduttore, non un concorrente): tiene la
  // regìa dal suo telefono e vince con la Spia. Gli altri ricevono un personaggio casuale
  // e distinto (finché il mazzo lo consente).
  const pool = shuffled(LOCKDOWN_CONTENT.characters.filter(c => c.id !== "master"));
  let contestantIdx = 0;

  const lockPlayers: LockdownPlayerState[] = roster.map((p, i) => {
    const isMaster = i === 0;
    const character = isMaster
      ? null
      : (pool.length ? pool[contestantIdx++ % pool.length]! : null);
    const lockEuro = isMaster ? 0 : (character?.startBonus ?? START_LOCKEURO);
    return {
      id: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor ?? "#F5B642",
      characterId: isMaster ? "master" : (character?.id ?? null),
      lockEuro,
      eliminated: false,     // ANTI-ELIMINAZIONE: sempre false, nessuno esce mai
      isBroke: isMaster ? false : lockEuro <= 0, // "in rosso" ma ancora in gioco
      accuseUsed: false,
      characterUsed: false,
    };
  });

  // Una spia segreta scelta a caso fra i CONCORRENTI (mai il Master).
  const spy = pickOne(lockPlayers.filter(pl => pl.characterId !== "master"));

  return {
    version: 1,
    status: "running",
    phase: "roles",
    players: lockPlayers,
    masterBalance: 0,
    spyPlayerId: spy?.id ?? null,
    roomIndex: 0,
    currentRoomId: null,
    currentChallenge: null,
    dpcm: null,
    lastMulta: null,
    lastFlash: { text: "🔒 Lockdown BoardGame — Assegnazione ruoli", type: "roles" },
    mode: "normal",
    endsAt: null,
    masterWinAt: MASTER_WIN_AT,
    winnerId: null,
    spyRevealed: false,
    votes: {},
    spyPowerUsed: false,
  };
}

/* ─── Room progression ────────────────────────────────────────────────────── */
/** Avanza alla stanza successiva (la prima volta usa roomIndex così com'è),
 *  imposta currentRoomId e costruisce la sfida. Fase → room_intro. */
export function enterRoom(state: LockdownState): LockdownState {
  const rooms = LOCKDOWN_CONTENT.rooms;
  const nextIndex = state.currentRoomId === null ? state.roomIndex : state.roomIndex + 1;
  const room = rooms[nextIndex];
  if (!room) {
    // Stanze finite → risolvi la vittoria.
    return checkWin({ ...state, phase: "result" });
  }
  // Anti-ripetizione: parti dalla memoria delle sfide già uscite (copia, poi la rimetti nello stato).
  const used: Record<string, string[]> = JSON.parse(JSON.stringify(state.usedContent ?? {}));
  const challenge = buildChallenge(room, used);

  // ── Poteri di personaggio che cambiano la SFIDA all'ingresso della stanza ──
  // CUOCO: in CUCINA sceglie lui l'ingrediente → si attende la sua scelta.
  if (room.id === "cucina") {
    const cuoco = state.players.find(p => !p.eliminated && p.characterId === "cuoco");
    if (cuoco) {
      challenge.awaitingIngredientFrom = cuoco.id;
      challenge.ingredientOptions = pickN(LOCKDOWN_CONTENT.banks.ingredienti, 4);
      challenge.ingredient = "";
    }
  }
  // CANTANTE: in BALCONE sceglie 2 delle parole del mazzo musicale.
  if (room.id === "balcone") {
    const cantante = state.players.find(p => !p.eliminated && p.characterId === "cantante");
    if (cantante) {
      challenge.awaitingWordsFrom = cantante.id;
      challenge.wordOptions = pickN(LOCKDOWN_CONTENT.banks.paroleCanzoni, 5);
      challenge.words = [];
    }
  }

  return {
    ...state,
    roomIndex: nextIndex,
    currentRoomId: room.id,
    currentChallenge: challenge,
    usedContent: used,
    dpcm: null,
    lastMulta: null,
    phase: "room_intro",
    endsAt: null,
    lastFlash: { text: `${room.emoji} ${room.name}`, type: "room_intro" },
  };
}

/* ─── Economy ─────────────────────────────────────────────────────────────── */
/** Aggiunge/sottrae Lock-Euro. Se amount<0 il denaro tolto va al Master, ma SOLO
 *  quanto è stato realmente sottratto (mai più di quanto il giocatore aveva).
 *  ANTI-ELIMINAZIONE: il saldo si ferma a 0 (isBroke=true), nessuno viene eliminato. */
export function applyAward(state: LockdownState, playerId: string, amount: number): LockdownState {
  const player = state.players.find(p => p.id === playerId);
  if (!player) return state;

  const raw = player.lockEuro + amount;
  const newBal = Math.max(0, raw);
  // Solo il denaro effettivamente tolto al giocatore va al Master (non di più).
  const removed = amount < 0 ? player.lockEuro - newBal : 0;

  // Voce di portafoglio (book 19-wallet): etichetta la stanza corrente o Premio/Penalità.
  const roomName = LOCKDOWN_CONTENT.rooms.find(r => r.id === state.currentRoomId)?.name
    ?? (amount >= 0 ? "Premio" : "Penalità Master");
  const entry = { label: roomName, amount };

  const players = state.players.map(p =>
    p.id === playerId
      ? { ...p, lockEuro: newBal, isBroke: newBal === 0, eliminated: false, ledger: [...(p.ledger ?? []), entry].slice(-20) }
      : p,
  );
  const masterBalance = state.masterBalance + removed;

  return {
    ...state,
    players,
    masterBalance,
    lastFlash: {
      text: amount >= 0
        ? `💶 ${player.nickname} +${amount} Lock-Euro`
        : `💸 ${player.nickname} -${Math.abs(amount)} Lock-Euro`,
      type: "award",
    },
  };
}

/** Applica una Multa: se ha un importo, viene tolto al giocatore (→ Master). */
export function applyMulta(state: LockdownState, playerId: string, multa: LockdownMulta): LockdownState {
  const amount = multa.amount ?? 0;
  const afterAward = amount > 0 ? applyAward(state, playerId, -amount) : state;
  const player = state.players.find(p => p.id === playerId);
  return {
    ...afterAward,
    lastMulta: multa,
    lastFlash: { text: `🚨 ${player?.nickname ?? "Giocatore"}: ${multa.text}`, type: "multa" },
  };
}

/** Pesca un DPCM casuale e passa alla fase dpcm. */
export function drawDpcm(state: LockdownState): LockdownState {
  const dpcm: LockdownDpcm | null = pickOne(LOCKDOWN_CONTENT.dpcm) ?? null;
  return {
    ...state,
    dpcm,
    phase: "dpcm",
    lastFlash: { text: dpcm ? `📜 DPCM: ${dpcm.text}` : "📜 DPCM", type: "dpcm" },
  };
}

/* ─── Accusa spia ─────────────────────────────────────────────────────────── */
/** ACCUSA APERTA A TUTTI: qualunque giocatore può accusare un sospetto, 1 sola volta.
 *  Giusto  → l'accusatore incassa il gruzzolo del Master, spia rivelata, Master a 0.
 *  Sbagliato → l'accusatore paga metà dei suoi Lock-Euro al Master. */
export function accuseSpy(state: LockdownState, accuserId: string, suspectId: string): LockdownState {
  const accuser = state.players.find(p => p.id === accuserId);
  if (!accuser) return state;
  if (accuser.accuseUsed) return state; // ogni giocatore può accusare una sola volta

  const correct = state.spyPlayerId != null && state.spyPlayerId === suspectId;

  if (correct) {
    const reward = state.masterBalance;
    const players = state.players.map(p =>
      p.id === accuserId
        ? { ...p, lockEuro: p.lockEuro + reward, isBroke: p.lockEuro + reward === 0, accuseUsed: true }
        : p,
    );
    return {
      ...state,
      players,
      masterBalance: 0,
      spyRevealed: true,
      phase: "accuse",
      lastFlash: { text: `🕵️ ${accuser.nickname} ha smascherato la spia! +${reward} Lock-Euro`, type: "accuse" },
    };
  }

  const half = Math.floor(accuser.lockEuro / 2);
  const players = state.players.map(p =>
    p.id === accuserId
      ? { ...p, lockEuro: p.lockEuro - half, isBroke: p.lockEuro - half === 0, accuseUsed: true }
      : p,
  );
  return {
    ...state,
    players,
    masterBalance: state.masterBalance + half,
    phase: "accuse",
    lastFlash: { text: `❌ ${accuser.nickname} ha accusato male! -${half} Lock-Euro al Master`, type: "accuse" },
  };
}

/* ─── Sfide OGGETTIVE (auto-risolte dall'app) ───────────────────────────────
   L'app conosce la risposta giusta → niente giudizio del Master: assegna il
   premio a chi ha risposto correttamente. Vale per le stanze con subjective=false
   (quiz, adult_quiz, objects). */
export function resolveObjective(state: LockdownState): LockdownState {
  const room: LockdownRoom | undefined = LOCKDOWN_CONTENT.rooms.find(r => r.id === state.currentRoomId);
  if (!room || room.subjective) return state; // solo sfide oggettive
  const challenge = state.currentChallenge;
  if (!challenge) return state;

  const submissions = (challenge["submissions"] as Record<string, { answerIndex?: number; text?: string }> | undefined) ?? {};
  const correctIndex = challenge.correctIndex;
  const rawAnswer = typeof challenge["answer"] === "string" ? (challenge["answer"] as string) : undefined;
  const answerNorm = rawAnswer?.trim().toLowerCase();

  const sedatedId = typeof challenge["sedatedPlayerId"] === "string" ? (challenge["sedatedPlayerId"] as string) : null;

  let next = state;
  let winners = 0;
  for (const player of state.players) {
    if (player.id === sedatedId) continue; // DOTTORE: il sedato non può vincere questa prova
    const sub = submissions[player.id];
    if (!sub) continue;
    let correct = false;
    if (typeof correctIndex === "number") {
      correct = sub.answerIndex === correctIndex;
    } else if (answerNorm != null) {
      correct = typeof sub.text === "string" && sub.text.trim().toLowerCase() === answerNorm;
    }
    if (correct) {
      next = applyAward(next, player.id, room.prize);
      winners++;
    }
  }

  next = {
    ...next,
    phase: "result",
    endsAt: null,
    lastFlash: { text: `✅ Sfida risolta: ${winners} risposte esatte (+${room.prize} a testa)`, type: "result" },
  };
  return checkWin(next);
}

/* ─── PALESTRA: lancio dei dadi (pari/dispari) ──────────────────────────────
   Ogni concorrente punta pari o dispari con una posta (via /answer: text + bet).
   Il Master lancia 2 dadi: se la parità della somma coincide con la puntata il
   giocatore vince (la casa copre: +posta); se sbaglia la posta va alla cassa del
   Master. Si gioca al massimo su 3 lanci; dopo il terzo la stanza va a risultato.
   Le puntate si azzerano a ogni lancio, così si può ripuntare per il lancio dopo. */
export function rollDice(state: LockdownState): LockdownState {
  const room = LOCKDOWN_CONTENT.rooms.find(r => r.id === state.currentRoomId);
  if (!room || room.type !== "dice_bet") return state;
  const challenge = state.currentChallenge;
  if (!challenge) return state;
  const rollCount = typeof challenge.rollCount === "number" ? challenge.rollCount : 0;
  if (rollCount >= 3) return state; // già fatti i 3 lanci

  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const sum = d1 + d2;
  const parity: "pari" | "dispari" = sum % 2 === 0 ? "pari" : "dispari";

  const submissions = (challenge["submissions"] as Record<string, { text?: string; bet?: number }> | undefined) ?? {};
  let next = state;
  let vinti = 0, persi = 0;
  for (const p of state.players) {
    if (p.characterId === "master") continue;
    const sub = submissions[p.id];
    if (!sub || (sub.text !== "pari" && sub.text !== "dispari")) continue;
    const stake = Math.max(0, Math.min(Math.floor(sub.bet ?? 0), p.lockEuro));
    if (stake <= 0) continue;
    if (sub.text === parity) { next = applyAward(next, p.id, stake); vinti++; }      // casa copre
    else { next = applyAward(next, p.id, -stake); persi++; }                          // posta alla cassa
  }

  const rolls = [...(challenge.rolls ?? []), { d1, d2, sum, parity }];
  const newCount = rollCount + 1;
  const done = newCount >= 3;
  next = {
    ...next,
    currentChallenge: { ...next.currentChallenge!, rolls, rollCount: newCount, submissions: {} },
    phase: done ? "result" : state.phase,
    endsAt: null,
    lastFlash: { text: `🎲 ${d1}+${d2}=${sum} → ${parity.toUpperCase()} · ${vinti} vincono, ${persi} perdono${done ? " · fine dadi" : ` · lancio ${newCount}/3`}`, type: "result" },
  };
  return done ? checkWin(next) : next;
}

/* ─── Voto del pubblico (sfide a GIUDIZIO) ──────────────────────────────────
   Per le stanze subjective=true (ricette, mimo, storia, canto, bugie, dadi) il
   pubblico vota chi merita il premio. Un giocatore può cambiare voto; non può
   votare un non-giocatore. */
export function castVote(state: LockdownState, voterId: string, votedPlayerId: string): LockdownState {
  const voter = state.players.find(p => p.id === voterId);
  const voted = state.players.find(p => p.id === votedPlayerId);
  if (!voter || !voted) return state; // votante o votato inesistente

  const votes = { ...state.votes, [voterId]: votedPlayerId };
  return {
    ...state,
    votes,
    lastFlash: { text: `🗳️ ${voter.nickname} ha votato ${voted.nickname}`, type: "vote" },
  };
}

/** Scrutina i voti: il più votato incassa room.prize (in caso di parità si divide),
 *  poi svuota i voti, fase → result, checkWin. */
export function resolveVotes(state: LockdownState): LockdownState {
  const room: LockdownRoom | undefined = LOCKDOWN_CONTENT.rooms.find(r => r.id === state.currentRoomId);
  let prize = room?.prize ?? 0;

  // ATTORE: nel SALONE il premio è RADDOPPIATO se un attore è tra i giocatori.
  const attorePresent = state.players.some(p => !p.eliminated && p.characterId === "attore");
  if (room?.id === "salone" && attorePresent) prize *= 2;

  // DOTTORE: il sedato di questa prova non può vincere → i suoi voti non contano.
  const sedatedId = typeof state.currentChallenge?.["sedatedPlayerId"] === "string"
    ? (state.currentChallenge["sedatedPlayerId"] as string) : null;

  const tally: Record<string, number> = {};
  for (const votedId of Object.values(state.votes)) {
    if (votedId === sedatedId) continue;
    if (state.players.some(p => p.id === votedId)) {
      tally[votedId] = (tally[votedId] ?? 0) + 1;
    }
  }

  const maxVotes = Object.values(tally).reduce((m, v) => (v > m ? v : m), 0);
  const winners = Object.keys(tally).filter(id => tally[id] === maxVotes);

  let next = state;
  if (maxVotes > 0 && winners.length > 0) {
    const share = Math.floor(prize / winners.length);
    for (const id of winners) next = applyAward(next, id, share);
  }

  const winnerNames = winners
    .map(id => state.players.find(p => p.id === id)?.nickname)
    .filter((n): n is string => Boolean(n));

  next = {
    ...next,
    votes: {},
    phase: "result",
    endsAt: null,
    lastFlash: {
      text: winnerNames.length
        ? `🏅 Voto del pubblico: ${winnerNames.join(", ")} (+${winners.length ? Math.floor(prize / winners.length) : 0})`
        : "🗳️ Nessun voto valido",
      type: "result",
    },
  };
  return checkWin(next);
}

/* ─── Spia: sabotaggio segreto ──────────────────────────────────────────────
   Potere concreto della spia (1 sola volta): dirotta il 20% dei Lock-Euro di OGNI
   altro giocatore verso il Master, avvicinandolo alla vittoria. No-op se non è la
   spia o se l'ha già usato. */
export function spySabotage(state: LockdownState, spyId: string): LockdownState {
  if (state.spyPlayerId == null || spyId !== state.spyPlayerId) return state; // non è la spia
  if (state.spyPowerUsed) return state; // già usato

  let raided = 0;
  const players = state.players.map(p => {
    if (p.id === state.spyPlayerId) return p; // la spia non si autosabota
    const taken = Math.round(p.lockEuro * SPY_RAID_RATE);
    if (taken <= 0) return p;
    const newBal = Math.max(0, p.lockEuro - taken);
    raided += p.lockEuro - newBal;
    return { ...p, lockEuro: newBal, isBroke: newBal === 0, eliminated: false };
  });

  const next: LockdownState = {
    ...state,
    players,
    masterBalance: state.masterBalance + raided,
    spyPowerUsed: true,
    lastFlash: { text: `🕵️ Sabotaggio della spia! ${raided} Lock-Euro dirottati al Master`, type: "spy" },
  };
  return checkWin(next);
}

/* ─── Poteri di personaggio (meccanici) ─────────────────────────────────────── */

/** CUOCO: nella prova in CUCINA sceglie lui l'ingrediente principale.
 *  No-op se non è il cuoco atteso o se non c'è una scelta in sospeso. */
export function chooseIngredient(state: LockdownState, playerId: string, ingredient: string): LockdownState {
  const ch = state.currentChallenge;
  if (!ch) return state;
  if (ch.awaitingIngredientFrom == null || ch.awaitingIngredientFrom !== playerId) return state; // solo il cuoco
  const chosen = String(ingredient ?? "").trim();
  if (!chosen) return state;
  const player = state.players.find(p => p.id === playerId);
  return {
    ...state,
    currentChallenge: { ...ch, ingredient: chosen, awaitingIngredientFrom: undefined },
    lastFlash: { text: `👨‍🍳 ${player?.nickname ?? "Cuoco"} sceglie l'ingrediente: ${chosen}`, type: "cuoco" },
  };
}

/** CANTANTE: nella prova in BALCONE sceglie fino a 2 parole del mazzo musicale.
 *  No-op se non è il cantante atteso o se non c'è una scelta in sospeso. */
export function chooseWords(state: LockdownState, playerId: string, words: string[]): LockdownState {
  const ch = state.currentChallenge;
  if (!ch) return state;
  if (ch.awaitingWordsFrom == null || ch.awaitingWordsFrom !== playerId) return state; // solo il cantante
  const picked = (Array.isArray(words) ? words : []).map(w => String(w).trim()).filter(Boolean).slice(0, 2);
  if (picked.length === 0) return state;
  const player = state.players.find(p => p.id === playerId);
  return {
    ...state,
    currentChallenge: { ...ch, words: picked, awaitingWordsFrom: undefined },
    lastFlash: { text: `🎤 ${player?.nickname ?? "Cantante"} sceglie: ${picked.join(", ")}`, type: "cantante" },
  };
}

/** DOTTORE: una sola volta a partita, "seda" un giocatore per la prova corrente
 *  (non potrà vincere/rispondere). No-op se non è il dottore, se l'ha già usato,
 *  se manca la sfida o il bersaglio. */
export function sedatePlayer(state: LockdownState, dottoreId: string, targetId: string): LockdownState {
  const dottore = state.players.find(p => p.id === dottoreId);
  if (!dottore || dottore.characterId !== "dottore") return state; // non è il dottore
  if (dottore.dottoreUsed) return state; // già usato
  const target = state.players.find(p => p.id === targetId);
  if (!target) return state;
  const ch = state.currentChallenge;
  if (!ch) return state;
  const players = state.players.map(p => p.id === dottoreId ? { ...p, dottoreUsed: true } : p);
  return {
    ...state,
    players,
    currentChallenge: { ...ch, sedatedPlayerId: targetId },
    lastFlash: { text: `😴 ${dottore.nickname} ha sedato ${target.nickname} per questa prova`, type: "dottore" },
  };
}

/** FIGLIO DI PAPÀ: incassa una sola volta il bonus selfie (+500 Lock-Euro).
 *  No-op se non è il figlio di papà o se l'ha già usato. */
export function selfieBonus(state: LockdownState, playerId: string): LockdownState {
  const player = state.players.find(p => p.id === playerId);
  if (!player || player.characterId !== "figlio_di_papa") return state;
  if (player.selfieBonusUsed) return state; // già incassato
  const players = state.players.map(p =>
    p.id === playerId
      ? { ...p, lockEuro: p.lockEuro + SELFIE_BONUS, isBroke: false, eliminated: false, selfieBonusUsed: true }
      : p,
  );
  return {
    ...state,
    players,
    lastFlash: { text: `📸 ${player.nickname} incassa il bonus selfie +${SELFIE_BONUS} Lock-Euro`, type: "selfie" },
  };
}

/* ─── Win check ───────────────────────────────────────────────────────────── */
/** Determina se la partita è finita e chi ha vinto. ANTI-ELIMINAZIONE: la partita
 *  non finisce MAI perché qualcuno è a 0 — nessuno viene rimosso.
 *  - masterBalance >= masterWinAt → vincono Spia + Master (winnerId = spia).
 *  - stanze esaurite / scadenza modalità a tempo → vince il più ricco fra TUTTI.
 *  Se nessuna condizione è soddisfatta, ritorna lo stato invariato. */
export function checkWin(state: LockdownState): LockdownState {
  // Vittoria Master + Spia
  if (state.masterBalance >= state.masterWinAt) {
    return {
      ...state,
      status: "ended",
      phase: "ended",
      winnerId: state.spyPlayerId,
      spyRevealed: true,
      lastFlash: { text: "🎩 Il Master e la Spia hanno vinto!", type: "end" },
    };
  }

  const timeUp = state.mode === "timed" && state.endsAt != null && Date.now() >= new Date(state.endsAt).getTime();
  const roomsDone = state.roomIndex >= LOCKDOWN_CONTENT.rooms.length - 1;

  // Nessuna vittoria per eliminazione: solo stanze finite o tempo scaduto.
  if (timeUp || roomsDone) {
    // Il Master non concorre al "più ricco": vince solo con la Spia (masterBalance).
    const richest = state.players
      .filter(p => p.characterId !== "master")
      .reduce<LockdownPlayerState | null>(
        (best, p) => (best == null || p.lockEuro > best.lockEuro ? p : best),
        null,
      );
    if (richest) {
      return {
        ...state,
        status: "ended",
        phase: "ended",
        winnerId: richest.id,
        spyRevealed: true,
        lastFlash: { text: `🏆 ${richest.nickname} vince con ${richest.lockEuro} Lock-Euro!`, type: "end" },
      };
    }
  }

  return state; // nessun vincitore ancora
}

/* ─── MERCATO DEI PERSONAGGI ──────────────────────────────────────────────────
 * Il Master apre il Mercato; i concorrenti mettono in vendita il proprio personaggio
 * a un prezzo. Chi compra PAGA il prezzo al venditore e i due si SCAMBIANO i personaggi
 * (identità + potere + stato d'uso del potere, che viaggia col personaggio). Nessuno
 * resta senza personaggio (anti-eliminazione). La spia resta spia, qualunque personaggio
 * abbia. Fuori dal Mercato non si scambia nulla. */

const MARKET_MIN_PRICE = 50;

/** Apre/chiude il Mercato. Aprendolo e chiudendolo azzera tutte le vendite. */
export function setMarket(state: LockdownState, open: boolean): LockdownState {
  const players = state.players.map(p => ({ ...p, salePrice: null }));
  return {
    ...state,
    players,
    marketOpen: open,
    lastFlash: { text: open ? "🛒 Il Mercato dei personaggi è aperto" : "🔒 Mercato chiuso", type: "market" },
  };
}

/** Un concorrente mette in vendita il proprio personaggio a `price` (o lo ritira con price<=0/null). */
export function listCharacter(state: LockdownState, playerId: string, price: number | null): LockdownState {
  if (!state.marketOpen) return state;
  const player = state.players.find(p => p.id === playerId);
  if (!player || player.characterId === "master") return state;
  const clean = price == null || price <= 0 ? null : Math.max(MARKET_MIN_PRICE, Math.round(price / 10) * 10);
  const players = state.players.map(p => (p.id === playerId ? { ...p, salePrice: clean } : p));
  return {
    ...state,
    players,
    lastFlash: clean != null
      ? { text: `🏷️ ${player.nickname} mette in vendita il personaggio (${clean} Lock-Euro)`, type: "market" }
      : { text: `↩️ ${player.nickname} ritira il personaggio dal mercato`, type: "market" },
  };
}

/** Il compratore acquista il personaggio in vendita del venditore: paga il prezzo e i due
 *  si scambiano personaggio + stato d'uso dei poteri. */
export function buyCharacter(state: LockdownState, buyerId: string, sellerId: string): LockdownState {
  if (!state.marketOpen) return state;
  if (buyerId === sellerId) return state;
  const buyer = state.players.find(p => p.id === buyerId);
  const seller = state.players.find(p => p.id === sellerId);
  if (!buyer || !seller) return state;
  if (buyer.characterId === "master" || seller.characterId === "master") return state;
  const price = seller.salePrice ?? 0;
  if (price <= 0) return state;                 // non in vendita
  if (buyer.lockEuro < price) return state;     // soldi insufficienti (non va sotto 0)

  const buyerChar = LOCKDOWN_CONTENT.characters.find(c => c.id === buyer.characterId);
  const sellerChar = LOCKDOWN_CONTENT.characters.find(c => c.id === seller.characterId);

  const players = state.players.map(p => {
    if (p.id === buyerId) {
      return {
        ...p,
        lockEuro: p.lockEuro - price,
        isBroke: p.lockEuro - price <= 0,
        eliminated: false,
        // riceve il personaggio del venditore + il suo stato d'uso
        characterId: seller.characterId,
        characterUsed: seller.characterUsed,
        dottoreUsed: seller.dottoreUsed,
        selfieBonusUsed: seller.selfieBonusUsed,
        salePrice: null,
        ledger: [...(p.ledger ?? []), { label: `Compra ${sellerChar?.name ?? "personaggio"}`, amount: -price }].slice(-20),
      };
    }
    if (p.id === sellerId) {
      return {
        ...p,
        lockEuro: p.lockEuro + price,
        isBroke: false,
        eliminated: false,
        // riceve il personaggio del compratore + il suo stato d'uso
        characterId: buyer.characterId,
        characterUsed: buyer.characterUsed,
        dottoreUsed: buyer.dottoreUsed,
        selfieBonusUsed: buyer.selfieBonusUsed,
        salePrice: null,
        ledger: [...(p.ledger ?? []), { label: `Vende ${sellerChar?.name ?? "personaggio"}`, amount: price }].slice(-20),
      };
    }
    return p;
  });

  return {
    ...state,
    players,
    lastFlash: {
      text: `🔁 ${buyer.nickname} ora è ${sellerChar?.name ?? "?"}, ${seller.nickname} è ${buyerChar?.name ?? "?"}`,
      type: "market",
    },
  };
}
