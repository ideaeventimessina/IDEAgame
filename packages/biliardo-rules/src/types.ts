/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Tipi e identità delle palline condivisi dai due motori di regole
 * (8-ball classico e casino veloce). Nessuna dipendenza dalla fisica:
 * qui vive SOLO la semantica delle regole.
 *
 * Numerazione standard 8-ball:
 *  - 0        = bianca (cue)
 *  - 1..7     = lisce  (solids)
 *  - 8        = la nera (eight)
 *  - 9..15    = strisciate (stripes)
 */

/** I due giocatori. */
export type PlayerId = 0 | 1;

/** Gruppo di palline assegnabile a un giocatore nel gioco classico. */
export type Group = "solids" | "stripes";

/** Classificazione di una pallina per id. */
export type BallKind = "cue" | "solids" | "eight" | "stripes" | "unknown";

export const CUE_ID = 0;
export const EIGHT_ID = 8;

/** Id delle lisce (1..7). */
export const SOLID_IDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
/** Id delle strisciate (9..15). */
export const STRIPE_IDS: readonly number[] = [9, 10, 11, 12, 13, 14, 15];

/**
 * Le sei buche, nello stesso ordine di `pockets()` di pool-physics:
 * 0=alto-sx, 1=alto-centro, 2=alto-dx, 3=basso-sx, 4=basso-centro, 5=basso-dx.
 */
export const POCKET_COUNT = 6;
export type PocketIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** Classifica una pallina dal suo id. */
export function kindOf(id: number): BallKind {
  if (id === CUE_ID) return "cue";
  if (id === EIGHT_ID) return "eight";
  if (id >= 1 && id <= 7) return "solids";
  if (id >= 9 && id <= 15) return "stripes";
  return "unknown";
}

/** Il gruppo "avversario" rispetto a `g`. */
export function otherGroup(g: Group): Group {
  return g === "solids" ? "stripes" : "solids";
}

/** L'altro giocatore. */
export function otherPlayer(p: PlayerId): PlayerId {
  return (p === 0 ? 1 : 0);
}

/** Tutti gli id di un gruppo. */
export function idsOfGroup(g: Group): readonly number[] {
  return g === "solids" ? SOLID_IDS : STRIPE_IDS;
}

/** Id del gruppo ancora sul tavolo (non ancora imbucati). */
export function remainingOfGroup(g: Group, pocketed: readonly number[]): number[] {
  return idsOfGroup(g).filter((id) => !pocketed.includes(id));
}

/** True se tutte le 7 palline del gruppo sono già imbucate. */
export function groupCleared(g: Group, pocketed: readonly number[]): boolean {
  return remainingOfGroup(g, pocketed).length === 0;
}

/**
 * ESITO DI UN TIRO — ciò che lo strato regole riceve da una simulazione
 * fisica (pool-physics). È puro dato: lo producono il monitor/telefono dopo
 * aver simulato il tiro, oppure il nostro helper `simulateShot`.
 *
 * NB: le palline oggetto imbucate in `pocketed` NON includono di norma la
 * bianca (quella è segnalata da `cuePocketed`), ma l'engine è robusto se per
 * errore la bianca compare in `pocketed`.
 */
export interface ShotOutcome {
  /** Id della bianca (default 0). */
  cueId?: number;
  /**
   * Id della PRIMA pallina oggetto toccata dalla bianca, o null se la bianca
   * non ha colpito nulla (fallo "nessuna palla colpita").
   */
  firstContact: number | null;
  /** Id delle palline oggetto imbucate in questo tiro, in ordine. */
  pocketed: number[];
  /** La bianca è finita in buca (scratch)? */
  cuePocketed?: boolean;
  /** La bianca è volata fuori dal tavolo? (fallo) */
  cueOffTable?: boolean;
  /** Palline oggetto volate fuori dal tavolo (incl. eventualmente l'8). */
  ballsOffTable?: number[];
  /**
   * Dopo il primo contatto, almeno una pallina ha toccato una sponda?
   * Serve al fallo "nessuna sponda dopo il contatto". Se è stata imbucata una
   * pallina il requisito è comunque soddisfatto.
   */
  railAfterContact?: boolean;
  /**
   * Numero di palline distinte che hanno toccato una sponda durante il tiro.
   * Serve SOLO alla regola dello spacco (break legale = 1 imbucata OPPURE
   * almeno 4 palline a sponda).
   */
  ballsToRailCount?: number;
  /** In quale buca è finita l'8 (se imbucata), per la dichiarazione. */
  eightPocket?: PocketIndex | null;
  /** Buca dichiarata dal giocatore per questo tiro (rilevante per l'8). */
  calledPocket?: PocketIndex | null;
}

/** Normalizza un ShotOutcome applicando i default. */
export interface NormalizedOutcome {
  cueId: number;
  firstContact: number | null;
  pocketed: number[];
  cuePocketed: boolean;
  cueOffTable: boolean;
  ballsOffTable: number[];
  railAfterContact: boolean;
  ballsToRailCount: number;
  eightPocket: PocketIndex | null;
  calledPocket: PocketIndex | null;
}

export function normalizeOutcome(o: ShotOutcome): NormalizedOutcome {
  const cueId = o.cueId ?? CUE_ID;
  const pocketed = (o.pocketed ?? []).filter((id) => id !== cueId);
  return {
    cueId,
    firstContact: o.firstContact,
    pocketed,
    cuePocketed: o.cuePocketed ?? false,
    cueOffTable: o.cueOffTable ?? false,
    ballsOffTable: o.ballsOffTable ?? [],
    railAfterContact: o.railAfterContact ?? false,
    ballsToRailCount: o.ballsToRailCount ?? 0,
    eightPocket: o.eightPocket ?? null,
    calledPocket: o.calledPocket ?? null,
  };
}

/** Motivi di fallo riconosciuti dal gioco classico. */
export type FoulReason =
  | "scratch" // bianca in buca
  | "cue-off-table" // bianca fuori dal tavolo
  | "no-contact" // nessuna palla colpita
  | "wrong-first-ball" // prima palla colpita non valida
  | "no-rail" // nessuna sponda/imbuca dopo il contatto
  | "illegal-break"; // spacco non valido

/** Perché un giocatore ha vinto/perso sulla nera. */
export type DecisionReason =
  | "legal-eight" // 8 imbucata regolarmente nella buca dichiarata -> vittoria
  | "early-eight" // 8 imbucata prima di aver pulito il gruppo -> sconfitta
  | "foul-on-eight" // fallo (es. scratch) imbucando l'8 -> sconfitta
  | "wrong-pocket-eight" // 8 in una buca diversa da quella dichiarata -> sconfitta
  | "eight-off-table"; // 8 fuori dal tavolo -> sconfitta
