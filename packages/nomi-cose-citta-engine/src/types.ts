/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/** I due livelli di difficoltà del gioco. */
export type LivelloId = "bambini" | "esperti";

/** Identificatori delle categorie giocabili. */
export type CategoriaId =
  | "nomi"
  | "cose"
  | "citta"
  | "animali"
  | "frutta"
  | "mestieri"
  | "corpo"
  | "colori"
  | "sport"
  | "emozioni"
  | "abbigliamento"
  | "marche";

/** Come viene deciso il verdetto di una categoria. */
export type ModoGiudizio =
  /** Decisa da un elenco locale (es. nomi, città): se la parola c'è è valida. */
  | "elenco"
  /** Decisa dal giudice AI (e dal vocabolario come segnale/fallback). */
  | "ai";

export interface Categoria {
  id: CategoriaId;
  /** Etichetta mostrata ai giocatori. */
  etichetta: string;
  /** Definizione rigorosa, usata nel prompt del giudice AI. */
  definizione: string;
  /** Come si decide il verdetto per questa categoria. */
  modo: ModoGiudizio;
}

export interface Livello {
  id: LivelloId;
  etichetta: string;
  /** Lettere estraibili in questo livello (già filtrate: niente J,K,W,X,Y). */
  lettere: string;
  /** Secondi a disposizione per ogni risposta. */
  tempoMs: number;
  /** Margine di grazia prima che la risposta sia considerata mancante. */
  graziaMs: number;
}

/** Descrizione di un giro appena estratto. */
export interface Giro {
  lettera: string;
  livello: LivelloId;
  /** Categorie effettivamente giocabili in questo giro (le altre sono oscurate). */
  categorie: CategoriaId[];
  /** Lettere già uscite (incluse la corrente): va salvato in gameConfig.usedContent. */
  lettereUsate: string[];
}

/** Una risposta scritta da un giocatore in una categoria. */
export interface VoceGiocatore {
  giocatore: string;
  categoria: CategoriaId;
  /** Parola scritta (grezza, non normalizzata). Stringa vuota = non ha risposto. */
  parola: string;
  /** Se la parola è stata giudicata valida (dal giudice locale o AI). */
  valida: boolean;
  /** Millisecondi impiegati a scrivere; se non ha risposto usa il tempo pieno. */
  tempoMs: number;
}

export type StatoVoce = "unica" | "doppia" | "ripetuta" | "no" | "vuota";

export interface EsitoVoce {
  categoria: CategoriaId;
  parola: string;
  stato: StatoVoce;
  punti: number;
}

export interface PunteggioGiocatore {
  giocatore: string;
  esiti: EsitoVoce[];
  /** Punti del giro prima del bonus velocità. */
  puntiBase: number;
  /** Tempo totale del giro (ms), con penale piena per vuote/sbagliate. */
  tempoTotale: number;
  /** Ha vinto il bonus velocità (+BONUS_VELOCITA). */
  bonusVelocita: boolean;
  /** Punti totali del giro (base + eventuale bonus). */
  puntiGiro: number;
}

/** Verdetto locale: ok (valida), no (bocciata), null (non so, chiedere all'AI). */
export type VerdettoLocale = "ok" | "no" | null;

/** Insieme di elenchi/vocabolario per il giudizio locale. */
export interface Dizionari {
  nomi: Set<string>;
  citta: Set<string>;
  /** Vocabolario italiano (forme normalizzate); facoltativo. */
  vocabolario?: Set<string>;
  /**
   * Elenchi curati per le altre categorie (animali, frutta, mestieri, corpo,
   * colori, sport, emozioni, abbigliamento, marche). È l'"addestramento" del
   * giudice interno: con questi il verdetto è locale e definitivo, senza AI.
   */
  liste?: Partial<Record<CategoriaId, Set<string>>>;
  /** Forma "senza spazi" di ogni elenco (es. «cocacola» per «coca cola»). */
  listeSenzaSpazi?: Partial<Record<CategoriaId, Set<string>>>;
  /**
   * Prestiti: parole straniere d'uso comune e nomi di prodotti noti usati come
   * nomi comuni (bar, computer, jeans, lego, scotch). Valgono come "cose" anche
   * se non sono nel vocabolario italiano.
   */
  prestiti?: Set<string>;
}
