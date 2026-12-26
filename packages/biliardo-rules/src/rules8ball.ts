/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Motore REGOLE dell'8-ball CLASSICO (regole ufficiali, stile WPA/BCA con
 * "call shot" sull'8). Logica PURA: una funzione `applyShot(state, outcome)`
 * che, dato lo stato di gioco e l'esito di una simulazione fisica, restituisce
 * il NUOVO stato e la lista di eventi. Non muta l'input, non tocca la fisica.
 *
 * Copre: spacco e sua validità, tavolo aperto fino alla scelta "pulita" del
 * gruppo, assegnazione lisce(1-7)/strisciate(9-15), colpo legale (prima palla
 * del proprio gruppo + poi palla a sponda o imbucata), falli (scratch, nessun
 * contatto, prima palla avversaria, nessuna sponda, bianca fuori), ball-in-hand
 * all'avversario dopo fallo, 8 anticipata = sconfitta, 8 illegale/scratch
 * sull'8 = sconfitta, vittoria = 8 nella buca dichiarata dopo aver pulito il
 * proprio gruppo.
 *
 * SCELTA DI DESIGN "call shot": la dichiarazione della buca è OBBLIGATORIA
 * solo sull'8 (variante da bar/APA molto diffusa). Sulle altre palline la
 * buca non va dichiarata. È configurabile con `requireCallOnEight`.
 */

import {
  EIGHT_ID,
  type DecisionReason,
  type FoulReason,
  type Group,
  type NormalizedOutcome,
  type PlayerId,
  type ShotOutcome,
  groupCleared,
  kindOf,
  normalizeOutcome,
  otherGroup,
  otherPlayer,
} from "./types.ts";

/** Fase della partita. */
export type Phase =
  | "break" // si deve ancora spaccare
  | "open" // tavolo aperto (gruppi non assegnati)
  | "assigned" // gruppi assegnati
  | "over"; // partita finita

/** Stato completo di una partita di 8-ball classico. */
export interface GameState {
  mode: "classic";
  currentPlayer: PlayerId;
  phase: Phase;
  /** Gruppo per giocatore: [p0, p1]; null finché il tavolo è aperto. */
  groups: [Group | null, Group | null];
  /** Id delle palline oggetto già imbucate (8 compresa solo a fine partita). */
  pocketed: number[];
  /** Il giocatore di turno ha ball-in-hand (dopo un fallo avversario). */
  ballInHand: boolean;
  /** Vincitore della partita, o null se in corso. */
  winner: PlayerId | null;
  /** Falli dell'ultimo tiro (vuoto se legale). */
  lastFouls: FoulReason[];
}

export interface ClassicOptions {
  /** Chi spacca (default 0). */
  breaker?: PlayerId;
  /** La dichiarazione della buca è obbligatoria sull'8 (default true). */
  requireCallOnEight?: boolean;
}

/** Eventi emessi da un tiro: pensati per l'UI e per accreditare fish/punti. */
export type GameEvent =
  | { type: "pocket"; ball: number; player: PlayerId }
  | { type: "spot-ball"; ball: number }
  | { type: "group-assigned"; player: PlayerId; group: Group }
  | { type: "foul"; reasons: FoulReason[]; player: PlayerId }
  | { type: "ball-in-hand"; player: PlayerId }
  | { type: "continue"; player: PlayerId }
  | { type: "turn-passed"; to: PlayerId }
  | { type: "win"; player: PlayerId; reason: DecisionReason }
  | { type: "game-over"; winner: PlayerId };

export interface ShotResult {
  state: GameState;
  events: GameEvent[];
}

/** Crea una nuova partita pronta allo spacco. */
export function createClassicGame(opts: ClassicOptions = {}): GameState {
  return {
    mode: "classic",
    currentPlayer: opts.breaker ?? 0,
    phase: "break",
    groups: [null, null],
    pocketed: [],
    ballInHand: false,
    winner: null,
    lastFouls: [],
  };
}

function cloneState(s: GameState): GameState {
  return {
    mode: s.mode,
    currentPlayer: s.currentPlayer,
    phase: s.phase,
    groups: [s.groups[0], s.groups[1]],
    pocketed: s.pocketed.slice(),
    ballInHand: s.ballInHand,
    winner: s.winner,
    lastFouls: s.lastFouls.slice(),
  };
}

/**
 * La prima palla colpita è legale per il giocatore di turno?
 * - spacco: qualunque contatto col rack va bene;
 * - tavolo aperto: qualunque palla TRANNE l'8;
 * - gruppi assegnati: palla del proprio gruppo; se il gruppo è pulito, l'8.
 */
function isLegalFirstContact(
  s: GameState,
  shooter: PlayerId,
  firstId: number,
  wasBreak: boolean,
): boolean {
  const k = kindOf(firstId);
  if (k === "cue" || k === "unknown") return false;
  if (wasBreak) return true;
  if (s.phase === "open") {
    return k !== "eight";
  }
  // assigned
  const myGroup = s.groups[shooter];
  if (myGroup === null) {
    // sicurezza: trattato come tavolo aperto
    return k !== "eight";
  }
  if (groupCleared(myGroup, s.pocketed)) {
    return k === "eight";
  }
  return k === myGroup;
}

/** Termina la partita con un vincitore, emettendo gli eventi relativi. */
function finishGame(
  s: GameState,
  winner: PlayerId,
  reason: DecisionReason,
  events: GameEvent[],
): ShotResult {
  s.phase = "over";
  s.winner = winner;
  s.ballInHand = false;
  events.push({ type: "win", player: winner, reason });
  events.push({ type: "game-over", winner });
  return { state: s, events };
}

/**
 * Applica l'esito di un tiro allo stato e restituisce il nuovo stato + eventi.
 * Funzione PURA: `state` non viene mutato.
 */
export function applyShot(
  state: GameState,
  outcome: ShotOutcome,
  opts: ClassicOptions = {},
): ShotResult {
  const requireCall = opts.requireCallOnEight ?? true;
  const events: GameEvent[] = [];
  const s = cloneState(state);

  if (s.phase === "over") {
    // Partita già finita: nessun effetto.
    return { state: s, events };
  }

  const o: NormalizedOutcome = normalizeOutcome(outcome);
  const shooter = s.currentPlayer;
  const opponent = otherPlayer(shooter);
  const wasBreak = s.phase === "break";

  // la ball-in-hand (se c'era) viene consumata piazzando la bianca: a questo
  // punto il tiro è già partito.
  s.ballInHand = false;

  // --- scomposizione delle imbucate --------------------------------------
  const eightPocketed = o.pocketed.includes(EIGHT_ID);
  const eightOffTable = o.ballsOffTable.includes(EIGHT_ID);
  const objectPocketed = o.pocketed.filter(
    (id) => id !== EIGHT_ID && kindOf(id) !== "cue",
  );

  // stato "gruppo pulito" PRIMA di questo tiro (per la regola dell'8 sullo
  // stesso tiro in cui si pulisce il gruppo).
  const myGroupBefore = s.groups[shooter];
  const myGroupClearedBefore =
    myGroupBefore !== null && groupCleared(myGroupBefore, s.pocketed);

  // --- determinazione del fallo ------------------------------------------
  const fouls: FoulReason[] = [];
  if (o.cuePocketed) fouls.push("scratch");
  if (o.cueOffTable) fouls.push("cue-off-table");
  if (o.firstContact === null) {
    fouls.push("no-contact");
  } else if (!isLegalFirstContact(s, shooter, o.firstContact, wasBreak)) {
    fouls.push("wrong-first-ball");
  }
  // "nessuna sponda dopo il contatto": c'è stato contatto, nulla imbucato e
  // nessuna sponda toccata dopo il contatto.
  if (
    o.firstContact !== null &&
    o.pocketed.length === 0 &&
    !o.cuePocketed &&
    !o.railAfterContact
  ) {
    fouls.push("no-rail");
  }
  // spacco valido: imbuca almeno una palla OPPURE manda almeno una pallina a
  // sponda. La regola WPA "4 a sponda" presuppone uno spacco da tavolo
  // regolamentare; su questo tavolo arcade (rack denso, 1000x500) uno spacco
  // pieno porta a sponda 1-2 palline, mai 4, quindi la soglia 4 rendeva OGNI
  // spacco un fallo. Un colpetto morto (nessuna pallina a sponda, niente
  // imbucato) resta comunque fallo tramite "no-rail" qui sopra.
  if (wasBreak) {
    const legalBreak = objectPocketed.length > 0 || o.ballsToRailCount >= 1;
    if (!legalBreak) fouls.push("illegal-break");
  }
  const foul = fouls.length > 0;

  // --- le palline oggetto imbucate restano giù (anche su fallo) ----------
  for (const id of objectPocketed) {
    if (!s.pocketed.includes(id)) {
      s.pocketed.push(id);
      events.push({ type: "pocket", ball: id, player: shooter });
    }
  }

  // --- gestione dell'8 ----------------------------------------------------
  // 8 fuori dal tavolo = sconfitta immediata (sempre).
  if (eightOffTable) {
    return finishGame(s, opponent, "eight-off-table", events);
  }

  if (eightPocketed) {
    if (wasBreak) {
      // 8 sullo spacco: si rimette in gioco (spot), non è né vittoria né
      // sconfitta. Un eventuale scratch resta fallo (gestito sotto).
      events.push({ type: "spot-ball", ball: EIGHT_ID });
    } else {
      const targetingEight = myGroupClearedBefore;
      if (!targetingEight) {
        // 8 anticipata (gruppo non ancora pulito, o tavolo aperto) -> sconfitta
        s.pocketed.push(EIGHT_ID);
        return finishGame(s, opponent, "early-eight", events);
      }
      // l'8 era il bersaglio legale di questo tiro
      s.pocketed.push(EIGHT_ID);
      if (foul) {
        // fallo (es. scratch) imbucando l'8 -> sconfitta
        events.push({ type: "foul", reasons: fouls, player: shooter });
        return finishGame(s, opponent, "foul-on-eight", events);
      }
      if (requireCall && o.eightPocket !== o.calledPocket) {
        // buca sbagliata (o non dichiarata) -> sconfitta
        return finishGame(s, opponent, "wrong-pocket-eight", events);
      }
      // vittoria pulita
      return finishGame(s, shooter, "legal-eight", events);
    }
  }

  // --- assegnazione gruppi (solo tavolo aperto, tiro legale) --------------
  if (s.phase === "open" && !foul && objectPocketed.length > 0) {
    const kinds = new Set<Group>();
    for (const id of objectPocketed) {
      const k = kindOf(id);
      if (k === "solids" || k === "stripes") kinds.add(k);
    }
    if (kinds.size === 1) {
      const g = kinds.values().next().value as Group;
      s.groups[shooter] = g;
      s.groups[opponent] = otherGroup(g);
      s.phase = "assigned";
      events.push({ type: "group-assigned", player: shooter, group: g });
    }
    // se sono cadute palline di entrambi i gruppi, il tavolo RESTA aperto
    // (scelta non "pulita"): nessuna assegnazione.
  }

  // dopo lo spacco, se il tavolo è ancora da "aprire", si passa a "open".
  if (wasBreak && s.phase === "break") {
    s.phase = "open";
  }

  // --- continuazione / passaggio di turno --------------------------------
  let continues: boolean;
  if (foul) {
    continues = false;
  } else {
    const myGroupNow = s.groups[shooter];
    if (myGroupNow === null) {
      // tavolo aperto (o spacco): si continua se è caduta almeno una palla
      // oggetto.
      continues = objectPocketed.length > 0;
    } else {
      // gruppi assegnati: si continua solo imbucando almeno una palla del
      // proprio gruppo.
      continues = objectPocketed.some((id) => kindOf(id) === myGroupNow);
    }
  }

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
    s.ballInHand = true; // per il giocatore entrante (ora currentPlayer)
    events.push({ type: "ball-in-hand", player: s.currentPlayer });
  }

  s.lastFouls = foul ? fouls : [];
  return { state: s, events };
}
