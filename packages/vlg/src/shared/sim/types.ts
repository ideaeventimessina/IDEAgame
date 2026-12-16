/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/** Tipi condivisi fra client e server per la simulazione della partita. */

export type TeamId = 0 | 1

/**
 * Attributi di gioco, 0-100, derivati dai dati reali del calciatore.
 *
 * Regola che mi sono dato: qui dentro entra solo quello che si sente in campo.
 * Ogni attributo muove qualcosa nella simulazione, altrimenti è un numero
 * decorativo che promette una differenza che non esiste.
 */
export interface Attributi {
  /** Velocità massima di corsa. */
  velocita: number
  /** Forza: quanto viaggia il tiro, quanto reggi un contrasto, quanto pesa uno stacco. */
  potenza: number
  /** Mira: quanto stretto è il cono d'errore del tiro. */
  precisione: number
  /** Qualità del passaggio: preciso, pesato, e più difficile da intercettare. */
  passaggi: number
  /** Tenuta della palla nei duelli e in conduzione. */
  dribbling: number
  /** Capacità di rubare palla. */
  contrasto: number
  /** Stacco: chi vince le palle alte e chi colpisce di testa. */
  elevazione: number
  /** Costanza: chi è affidabile sbaglia meno quando è sotto pressione. */
  affidabilita: number
  /** Solo per i portieri. */
  parata: number
}

/** Il calciatore schierato: identità (dai dati Serie A) + attributi. */
export interface Schierato {
  id: string
  nome: string
  squadraReale: string
  ruolo: 'P' | 'D' | 'C' | 'A'
  attributi: Attributi
}

export interface Vec2 {
  x: number
  y: number
}

/** Input di un allenatore per un singolo tick. */
export interface Input {
  /** Numero progressivo, serve al server per la riconciliazione. */
  seq: number
  /** Direzione del joystick, già normalizzata (modulo 0..1). */
  moveX: number
  moveY: number
  /** Tiro in attacco / spazzata in difesa. */
  azioneA: boolean
  /** Passaggio in attacco / contrasto in difesa. */
  azioneB: boolean
  /**
   * Il tasto acrobatico: **scivolata** a terra, **testa o rovesciata** per aria.
   * Non è un terzo comando da imparare — è lo stesso gesto, e a decidere cosa
   * succede è dove sta il pallone.
   */
  azioneC: boolean
  sprint: boolean
}

export function inputVuoto(seq = 0): Input {
  return { seq, moveX: 0, moveY: 0, azioneA: false, azioneB: false, azioneC: false, sprint: false }
}

export type StatoGiocatore =
  | 'normale'
  | 'contrasto'
  | 'atterrato'
  | 'esultanza'
  /** In salto per una palla alta: non può correre né essere contrastato. */
  | 'stacco'
  /** Lanciato a terra: non si sterza più, si arriva dove si è puntato. */
  | 'scivolata'
  /** A mezz'aria di rovesciata. */
  | 'acrobazia'
  /** Il portiere in volo: para di là, non di qua. */
  | 'tuffo'
  /** Scatto fulmineo: due passi a velocità che in partita non esistono. */
  | 'scatto'

export interface Giocatore {
  /** Indice globale 0..7: squadra * 4 + posto. */
  id: number
  team: TeamId
  /** Posto in squadra: 0 = portiere. */
  posto: number
  scheda: Schierato
  pos: Vec2
  vel: Vec2
  /** Direzione in cui guarda, in radianti. */
  angolo: number
  stato: StatoGiocatore
  /** Tick rimanenti nello stato corrente (contrasto, atterrato...). */
  statoTick: number
  stamina: number
  /** Tick prima di poter ritoccare la palla dopo un calcio. */
  cooldownCalcio: number
  cooldownContrasto: number
  /** true se in questo istante è il giocatore comandato dall'allenatore umano. */
  comandato: boolean
  /** Cartellini gialli presi in questa partita. Al secondo è rosso. */
  gialli: number
  /** Tick prima che il portiere possa ributtarsi in uscita. */
  cooldownUscita: number
  /**
   * Fino a che tick resta fuori dal campo dopo un'espulsione.
   * −1 quando è in campo. Non c'è panchina in un 4 contro 4: allo scadere del
   * minuto (o al primo gol subito) rientra lui.
   */
  fuoriFinoA: number
  /** Espulso almeno una volta: serve alla lega per le squalifiche. */
  espulso: boolean
}

export interface Palla {
  pos: Vec2
  vel: Vec2
  z: number
  vz: number
  /** id del giocatore che la sta conducendo, -1 se libera. */
  portatore: number
  /** id dell'ultimo giocatore che l'ha toccata, -1 se nessuno. */
  ultimoTocco: number
  /**
   * Effetto: accelerazione laterale, in m/s², applicata perpendicolarmente alla
   * corsa. È quella che fa curvare il calcio rotante — e si spegne da sola,
   * altrimenti il pallone girerebbe in tondo per sempre.
   */
  spin: number
  /**
   * Tick fino al quale la palla non è colpibile di testa.
   * Senza questo, una spazzata rimanda il pallone in zona di testa e parte un
   * palleggio infinito fra i due reparti: sembra pallavolo, non calcio.
   */
  staccoFinoA: number
}

export type FaseGara =
  | 'attesa'
  | 'in_gioco'
  | 'gol'
  /** Fallo fischiato: tutti fermi, la palla si rimette e si riparte. */
  | 'punizione'
  | 'rigore'
  /** Uno contro uno da porta a porta: vedi `EXTRABALL` in constants.ts. */
  | 'extraball'
  | 'intervallo'
  | 'finita'

/**
 * L'extraball in corso.
 *
 * Serve dentro lo stato e non solo nella fase perché mezzo motore deve sapere
 * **chi** sta correndo: gli altri sei sono parcheggiati fuori e non esistono,
 * e chi corre ha le gambe e il tiro moltiplicati.
 */
export interface Extraball {
  /** Chi ha subito il fallo, e adesso corre da solo. */
  attaccante: number
  /** Il portiere che deve fermarlo. */
  portiere: number
  team: TeamId
  /** Tick oltre il quale finisce comunque. */
  scadenza: number
}

export interface Evento {
  tick: number
  tipo:
    | 'gol'
    | 'parata'
    | 'contrasto'
    | 'stacco'
    | 'palo'
    | 'fallo'
    | 'extraball'
    | 'fine_tempo'
    | 'fine_partita'
  team?: TeamId
  giocatore?: number
  /** Solo sui falli, e solo se l'arbitro ha tirato fuori qualcosa. */
  cartellino?: 'giallo' | 'rosso'
  /** Dove è successo: serve all'arbitro per sapere dove correre. */
  dove?: Vec2
  /** Testo già pronto per il commento a schermo. */
  testo: string
}

export interface StatoPartita {
  tick: number
  fase: FaseGara
  /** Tempo corrente: 1 o 2. */
  tempo: number
  /** Tick rimanenti nel tempo in corso. */
  tickRimanenti: number
  /** Durata di un tempo, in tick. */
  durataTempoTick: number
  /** Tick di attesa prima di riprendere (dopo gol o inizio tempo). */
  tickAttesa: number
  gol: [number, number]
  giocatori: Giocatore[]
  palla: Palla
  /** Squadra che batte il calcio d'inizio alla prossima ripresa. */
  battuta: TeamId
  /** L'uno contro uno in corso, se la fase è `extraball`. */
  extraball: Extraball | null
  /** Stato del generatore pseudocasuale: la simulazione non usa mai Math.random. */
  seme: number
  eventi: Evento[]
}

/** Le due rose schierate, 4 contro 4. */
export interface FormazioniPartita {
  casa: Schierato[]
  ospite: Schierato[]
}

/** Chi controlla una squadra in questa partita. */
export type Controllo = 'umano' | 'cpu'

export interface ConfigPartita {
  formazioni: FormazioniPartita
  controllo: [Controllo, Controllo]
  seme: number
  /** Durata di un tempo in secondi (default da MATCH.halfDurationSec). */
  durataTempoSec?: number
}
