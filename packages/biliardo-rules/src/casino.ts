/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Motore REGOLE "CASINO VELOCE" — variante arcade del biliardo per il casinò
 * IDEAgame. Coerente con la memoria del progetto (il casinò è un SEGNAPUNTI
 * digitale: nessun soldo vero, i "fish" sono punti) e con il piano:
 *
 *  - niente gruppi lisce/strisciate: ogni pallina oggetto (1..15, 8 esclusa)
 *    imbucata vale FISH_PER_BALL punti a chi tira;
 *  - imbuchi -> continui; sbagli (niente imbucato) o scratch -> passa il turno;
 *  - scratch: la bianca si ripristina (ball-in-hand), nessuna penalità in punti
 *    (friendly, coerente col "segnapunti");
 *  - bonus "imbucata dichiarata": se il giocatore dichiara la buca e almeno una
 *    pallina ci finisce dentro, bonus BONUS_CALLED;
 *  - bonus "combo": piu' palline in un solo tiro danno BONUS_COMBO per ogni
 *    pallina oltre la prima;
 *  - l'8 chiude il rack: va imbucata PER ULTIMA (tutte le altre 14 giù). Chi la
 *    imbuca legalmente vince il rack e incassa BONUS_RACK. 8 anticipata: si
 *    rimette in gioco (spot), nessuna penalità (arcade);
 *  - match al meglio di WIN_RACKS*2-1 rack; chi arriva a WIN_RACKS vince il
 *    match e incassa BONUS_MATCH.
 *
 * Logica pura: `applyCasinoShot(state, outcome)` non muta l'input.
 *
 * NB per Andrea: i valori fish di base (10/palla, 100 rack, 300 match, best-of-3)
 * vengono dalla memoria `project_biliardo_club`. I bonus CALLED(+5) e COMBO(+15)
 * sono nuovi: valori provvisori, da confermare.
 */

import {
  EIGHT_ID,
  type FoulReason,
  type PlayerId,
  type ShotOutcome,
  type NormalizedOutcome,
  kindOf,
  normalizeOutcome,
  otherPlayer,
} from "./types.ts";

// --- costanti punteggio (fish) ---------------------------------------------
export const FISH_PER_BALL = 10; // per ogni pallina oggetto imbucata
export const BONUS_RACK = 100; // a chi vince il rack
export const BONUS_MATCH = 300; // a chi vince il match
export const BONUS_CALLED = 5; // imbucata dichiarata riuscita (provvisorio)
export const BONUS_COMBO = 15; // per ogni pallina oltre la prima nello stesso tiro (provvisorio)
export const WIN_RACKS = 2; // rack da vincere per il match (best-of-3)

export interface CasinoState {
  mode: "casino";
  currentPlayer: PlayerId;
  /** Fish totali del match per giocatore. */
  scores: [number, number];
  /** Fish del rack corrente per giocatore. */
  rackScores: [number, number];
  /** Rack vinti per giocatore. */
  racksWon: [number, number];
  /** Indice del rack corrente (0-based). */
  rackIndex: number;
  /** Palline oggetto imbucate nel rack corrente. */
  pocketed: number[];
  /** Il giocatore di turno ha ball-in-hand. */
  ballInHand: boolean;
  /** Vincitore del rack appena chiuso (resettato all'inizio del rack dopo). */
  rackWinner: PlayerId | null;
  /** Vincitore del match, o null. */
  winner: PlayerId | null;
  /** Falli dell'ultimo tiro. */
  lastFouls: FoulReason[];
}

export interface CasinoOptions {
  starter?: PlayerId;
  winRacks?: number;
  fishPerBall?: number;
  bonusRack?: number;
  bonusMatch?: number;
  bonusCalled?: number;
  bonusCombo?: number;
}

interface CasinoConfig {
  winRacks: number;
  fishPerBall: number;
  bonusRack: number;
  bonusMatch: number;
  bonusCalled: number;
  bonusCombo: number;
}

function config(opts: CasinoOptions): CasinoConfig {
  return {
    winRacks: opts.winRacks ?? WIN_RACKS,
    fishPerBall: opts.fishPerBall ?? FISH_PER_BALL,
    bonusRack: opts.bonusRack ?? BONUS_RACK,
    bonusMatch: opts.bonusMatch ?? BONUS_MATCH,
    bonusCalled: opts.bonusCalled ?? BONUS_CALLED,
    bonusCombo: opts.bonusCombo ?? BONUS_COMBO,
  };
}

export type CasinoEvent =
  | { type: "pocket"; ball: number; player: PlayerId; fish: number }
  | { type: "score"; player: PlayerId; fish: number; reason: string }
  | { type: "spot-ball"; ball: number }
  | { type: "foul"; reasons: FoulReason[]; player: PlayerId }
  | { type: "ball-in-hand"; player: PlayerId }
  | { type: "continue"; player: PlayerId }
  | { type: "turn-passed"; to: PlayerId }
  | { type: "rack-over"; winner: PlayerId; fish: number }
  | { type: "match-over"; winner: PlayerId; fish: number };

export interface CasinoShotResult {
  state: CasinoState;
  events: CasinoEvent[];
}

export function createCasinoGame(opts: CasinoOptions = {}): CasinoState {
  return {
    mode: "casino",
    currentPlayer: opts.starter ?? 0,
    scores: [0, 0],
    rackScores: [0, 0],
    racksWon: [0, 0],
    rackIndex: 0,
    pocketed: [],
    ballInHand: false,
    rackWinner: null,
    winner: null,
    lastFouls: [],
  };
}

function cloneCasino(s: CasinoState): CasinoState {
  return {
    mode: s.mode,
    currentPlayer: s.currentPlayer,
    scores: [s.scores[0], s.scores[1]],
    rackScores: [s.rackScores[0], s.rackScores[1]],
    racksWon: [s.racksWon[0], s.racksWon[1]],
    rackIndex: s.rackIndex,
    pocketed: s.pocketed.slice(),
    ballInHand: s.ballInHand,
    rackWinner: s.rackWinner,
    winner: s.winner,
    lastFouls: s.lastFouls.slice(),
  };
}

/** Tutte le 14 palline oggetto (1..7, 9..15) sono imbucate? */
function allObjectBallsDown(pocketed: readonly number[]): boolean {
  for (let id = 1; id <= 15; id++) {
    if (id === EIGHT_ID) continue;
    if (!pocketed.includes(id)) return false;
  }
  return true;
}

/**
 * Applica l'esito di un tiro in modalità casino veloce. Funzione PURA.
 */
export function applyCasinoShot(
  state: CasinoState,
  outcome: ShotOutcome,
  opts: CasinoOptions = {},
): CasinoShotResult {
  const cfg = config(opts);
  const events: CasinoEvent[] = [];
  const s = cloneCasino(state);

  if (s.winner !== null) {
    return { state: s, events };
  }

  const o: NormalizedOutcome = normalizeOutcome(outcome);
  const shooter = s.currentPlayer;
  const opponent = otherPlayer(shooter);
  s.ballInHand = false;

  const eightPocketed = o.pocketed.includes(EIGHT_ID);
  const objectPocketed = o.pocketed.filter(
    (id) => id !== EIGHT_ID && kindOf(id) !== "cue",
  );

  // falli: in casino bastano scratch / bianca fuori / nessun contatto.
  const fouls: FoulReason[] = [];
  if (o.cuePocketed) fouls.push("scratch");
  if (o.cueOffTable) fouls.push("cue-off-table");
  if (o.firstContact === null) fouls.push("no-contact");
  const foul = fouls.length > 0;

  // --- punteggio delle palline oggetto -----------------------------------
  let potted = 0;
  for (const id of objectPocketed) {
    if (!s.pocketed.includes(id)) {
      s.pocketed.push(id);
      s.scores[shooter] += cfg.fishPerBall;
      s.rackScores[shooter] += cfg.fishPerBall;
      potted += 1;
      events.push({
        type: "pocket",
        ball: id,
        player: shooter,
        fish: cfg.fishPerBall,
      });
    }
  }

  // bonus combo: piu' di una pallina nello stesso tiro
  if (potted >= 2) {
    const bonus = cfg.bonusCombo * (potted - 1);
    s.scores[shooter] += bonus;
    s.rackScores[shooter] += bonus;
    events.push({ type: "score", player: shooter, fish: bonus, reason: "combo" });
  }

  // bonus imbucata dichiarata: buca dichiarata e almeno una pallina imbucata
  if (o.calledPocket !== null && potted >= 1) {
    s.scores[shooter] += cfg.bonusCalled;
    s.rackScores[shooter] += cfg.bonusCalled;
    events.push({
      type: "score",
      player: shooter,
      fish: cfg.bonusCalled,
      reason: "called",
    });
  }

  // --- gestione dell'8 ----------------------------------------------------
  if (eightPocketed) {
    const lastBall = allObjectBallsDown(s.pocketed);
    if (lastBall && !foul) {
      // rack vinto!
      s.pocketed.push(EIGHT_ID);
      s.rackWinner = shooter;
      s.racksWon[shooter] += 1;
      s.scores[shooter] += cfg.bonusRack;
      s.rackScores[shooter] += cfg.bonusRack;
      events.push({ type: "rack-over", winner: shooter, fish: cfg.bonusRack });

      if (s.racksWon[shooter] >= cfg.winRacks) {
        s.winner = shooter;
        s.scores[shooter] += cfg.bonusMatch;
        events.push({ type: "match-over", winner: shooter, fish: cfg.bonusMatch });
        s.lastFouls = [];
        return { state: s, events };
      }

      // nuovo rack: si azzera il tavolo, tira il perdente del rack.
      s.rackIndex += 1;
      s.pocketed = [];
      s.rackScores = [0, 0];
      s.currentPlayer = opponent;
      s.ballInHand = false;
      s.lastFouls = [];
      return { state: s, events };
    }
    // 8 anticipata o con fallo: si rimette in gioco (spot), nessuna penalita'.
    events.push({ type: "spot-ball", ball: EIGHT_ID });
  }

  // --- continuazione / turno ---------------------------------------------
  const continues = !foul && potted >= 1;
  if (foul) {
    events.push({ type: "foul", reasons: fouls, player: shooter });
  }
  if (continues) {
    s.currentPlayer = shooter;
    events.push({ type: "continue", player: shooter });
  } else {
    s.currentPlayer = opponent;
    events.push({ type: "turn-passed", to: opponent });
  }
  if (foul) {
    s.ballInHand = true;
    events.push({ type: "ball-in-hand", player: s.currentPlayer });
  }

  s.lastFouls = foul ? fouls : [];
  return { state: s, events };
}
