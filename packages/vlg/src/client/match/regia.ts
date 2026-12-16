/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La regia: chi decide cosa si vede.
 *
 * Sta fra la simulazione e il disegno, e fa tre cose che il renderer non deve
 * sapere fare:
 *
 * 1. **interpola** fra un tick e l'altro, perché la partita gira a 60Hz fissi
 *    mentre gli schermi vanno a 90 o 120;
 * 2. **registra** gli ultimi secondi di gioco in un nastro;
 * 3. **rivede il gol** al rallentatore, appena si segna, dentro i quattro
 *    secondi morti che la simulazione lascia fra la rete e la ripresa.
 *
 * Il renderer riceve solo una **posa**: dove sono tutti in questo fotogramma.
 * Non sa se quella posa viene dal presente o dal nastro, e infatti il replay
 * funziona identico in 2D e in 3D senza una riga in più.
 *
 * Niente di tutto questo tocca la simulazione, che deve restare deterministica.
 */

import { MATCH, TICK_HZ } from '@shared/sim/constants.ts'
import type { StatoGiocatore, StatoPartita, TeamId } from '@shared/sim/types.ts'

const N_GIOCATORI = MATCH.playersPerTeam * 2

/** Quanti numeri servono per congelare un calciatore, e dove stanno. */
const PER_GIOCATORE = 8
const OFF_X = 0
const OFF_Y = 1
const OFF_VX = 2
const OFF_VY = 3
const OFF_ANG = 4
const OFF_STATO = 5
const OFF_STATO_TICK = 6
const OFF_COMANDATO = 7

const BASE_PALLA = PER_GIOCATORE * N_GIOCATORI
const PER_FRAME = BASE_PALLA + 6

/** Quanto passato si tiene: più di così non serve, il gol dura un attimo. */
const MEMORIA_TICK = 4 * TICK_HZ

/**
 * Il replay.
 *
 * Dopo un gol la simulazione si ferma per `celebrationSec` più un secondo e
 * mezzo di piazzamento (vedi `gestisciAttese` in step.ts): il replay vive tutto
 * lì dentro e finisce prima, così **non si perde mai un istante di gioco vero**
 * — che in una partita online sarebbe imperdonabile.
 *
 * Il ritmo non è scelto a occhio: è quello che fa entrare i due secondi di
 * azione nella pausa disponibile, respiro e margine tolti. Scritto a mano, la
 * prima versione durava 4,2 secondi dentro una pausa di 4 — e si tagliava
 * proprio sul gol, che è l'unica cosa che si voleva rivedere.
 */
const PAUSA_DOPO_GOL_SEC = MATCH.celebrationSec + 1.5
/** Un attimo di respiro dopo la rete, per vedere la palla entrare in diretta. */
const REPLAY_RITARDO_SEC = 0.45
/** Quanto si sta larghi rispetto alla ripresa del gioco. */
const MARGINE_SEC = 0.6
const REPLAY_SEC = 1.8
const REPLAY_TICK = Math.round(REPLAY_SEC * TICK_HZ)
const REPLAY_RITMO = Math.min(
  1,
  Math.max(0.35, REPLAY_SEC / (PAUSA_DOPO_GOL_SEC - REPLAY_RITARDO_SEC - MARGINE_SEC)),
)

const STATI: StatoGiocatore[] = [
  'normale',
  'contrasto',
  'atterrato',
  'esultanza',
  'stacco',
  'scivolata',
  'acrobazia',
  'tuffo',
  'scatto',
]

export interface PosaGiocatore {
  id: number
  team: TeamId
  posto: number
  nome: string
  /** Il club vero: in campo diventa la fascia al braccio. */
  squadraReale: string
  /** Servono solo alla grafica, per la corporatura. Non cambiano mai. */
  potenza: number
  velocita: number
  x: number
  y: number
  vx: number
  vy: number
  angolo: number
  stato: StatoGiocatore
  /** Quanto manca alla fine dello stato corrente, in tick. */
  statoTick: number
  comandato: boolean
}

/**
 * Un fatto da mostrare: polvere, coriandoli, scossa della telecamera.
 *
 * Li ricava la regia dagli eventi della simulazione, così i renderer non hanno
 * bisogno di conoscere né gli eventi né il loro formato: ricevono già "polvere
 * qui" invece di "contrasto al tick 812".
 */
export interface Effetto {
  tipo: 'gol' | 'contrasto' | 'stacco' | 'parata' | 'tiro' | 'fallo' | 'extraball'
  x: number
  y: number
  team?: TeamId
  /** Direzione, per la scia del tiro. */
  dx?: number
  dy?: number
  /** Solo sui falli: fa uscire l'arbitro col cartellino in mano. */
  cartellino?: 'giallo' | 'rosso'
}

/** Un fotogramma pronto da disegnare: nessun renderer ha bisogno di altro. */
export interface Posa {
  giocatori: PosaGiocatore[]
  bx: number
  by: number
  bz: number
  bvx: number
  bvy: number
  portatore: number
  /** Si sta rivedendo il gol. */
  replay: boolean
  /** Da 0 a 1: a che punto è il replay, per la barretta. */
  avanzamento: number
  /** La squadra che ha appena segnato, mentre si rivede. */
  segnata: TeamId | null
  /** È in corso un extraball: la telecamera scende addosso a chi corre. */
  extraball: boolean
  /** Chi sta correndo l'extraball, −1 se non ce n'è uno. */
  protagonista: number
}

export class Regia {
  /** Nastro circolare del presente. */
  private nastro = new Float32Array(MEMORIA_TICK * PER_FRAME)
  private scritti = 0

  /** Copia congelata dell'azione del gol: il nastro girerebbe sotto i piedi. */
  private moviola = new Float32Array(REPLAY_TICK * PER_FRAME)
  private moviolaLunghezza = 0
  private moviolaT = 0
  private ritardo = 0
  private inReplay = false
  private segnata: TeamId | null = null

  private ultimoGolVisto = -1
  private ultimoEventoVisto = -1
  private portatorePrecedente = -1
  /** Coda dei fatti da mostrare: il renderer la svuota a ogni fotogramma. */
  private coda: Effetto[] = []
  private readonly posa: Posa

  constructor(stato: StatoPartita) {
    // La posa si alloca una volta sola e si riscrive: in mezzo a una partita
    // non si buttano oggetti nuovi nel garbage collector sessanta volte al secondo.
    this.posa = {
      giocatori: stato.giocatori.map((g) => ({
        id: g.id,
        team: g.team,
        posto: g.posto,
        nome: g.scheda.nome,
        squadraReale: g.scheda.squadraReale,
        potenza: g.scheda.attributi.potenza,
        velocita: g.scheda.attributi.velocita,
        x: g.pos.x,
        y: g.pos.y,
        vx: 0,
        vy: 0,
        angolo: g.angolo,
        stato: 'normale' as StatoGiocatore,
        statoTick: 0,
        comandato: false,
      })),
      bx: 0,
      by: 0,
      bz: 0,
      bvx: 0,
      bvy: 0,
      portatore: -1,
      replay: false,
      avanzamento: 0,
      segnata: null,
      extraball: false,
      protagonista: -1,
    }
  }

  get inMoviola(): boolean {
    return this.inReplay
  }

  /** Prende i fatti nuovi e svuota la coda. Durante il replay non se ne emettono. */
  raccogliEffetti(): Effetto[] {
    if (this.coda.length === 0) return VUOTO
    const fuori = this.coda
    this.coda = []
    return fuori
  }

  // ---------------------------------------------------------------- registrazione

  /** Da chiamare a ogni tick di simulazione: congela l'istante appena concluso. */
  registra(stato: StatoPartita): void {
    const b = (this.scritti % MEMORIA_TICK) * PER_FRAME
    this.scriviFrame(this.nastro, b, stato)
    this.scritti++

    this.leggiEventi(stato)
  }

  /**
   * Traduce gli eventi della simulazione in fatti da vedere, e sul gol ritaglia
   * la moviola **subito**: aspettare anche solo un secondo significherebbe
   * trovare il nastro già girato.
   */
  private leggiEventi(stato: StatoPartita): void {
    for (const e of stato.eventi) {
      if (e.tick <= this.ultimoEventoVisto) continue
      const g = e.giocatore !== undefined ? stato.giocatori[e.giocatore] : undefined
      switch (e.tipo) {
        case 'gol':
          if (e.tick > this.ultimoGolVisto) {
            this.ultimoGolVisto = e.tick
            this.ritaglia()
            this.segnata = e.team ?? null
            this.ritardo = REPLAY_RITARDO_SEC
          }
          this.coda.push({
            tipo: 'gol',
            x: stato.palla.pos.x,
            y: stato.palla.pos.y,
            ...(e.team !== undefined ? { team: e.team } : {}),
          })
          break
        case 'fallo':
          // Solo i falli veri: il rientro dopo un'espulsione usa lo stesso tipo
          // di evento ma non ha un posto sul campo, e l'arbitro non deve correre.
          if (e.dove) {
            this.coda.push({
              tipo: 'fallo',
              x: e.dove.x,
              y: e.dove.y,
              ...(e.team !== undefined ? { team: e.team } : {}),
              ...(e.cartellino ? { cartellino: e.cartellino } : {}),
            })
          }
          break
        case 'extraball':
          if (e.dove) {
            this.coda.push({
              tipo: 'extraball',
              x: e.dove.x,
              y: e.dove.y,
              ...(e.team !== undefined ? { team: e.team } : {}),
            })
          }
          break
        case 'contrasto':
        case 'stacco':
        case 'parata':
          if (g) this.coda.push({ tipo: e.tipo, x: g.pos.x, y: g.pos.y })
          break
        default:
          break
      }
    }
    this.ultimoEventoVisto = stato.tick

    // Il tiro non è un evento: si riconosce dal fatto che la palla ha appena
    // lasciato i piedi di qualcuno andandosene forte.
    const portatore = stato.palla.portatore
    if (this.portatorePrecedente >= 0 && portatore < 0) {
      const v = Math.hypot(stato.palla.vel.x, stato.palla.vel.y)
      if (v > 9) {
        this.coda.push({
          tipo: 'tiro',
          x: stato.palla.pos.x,
          y: stato.palla.pos.y,
          dx: stato.palla.vel.x / v,
          dy: stato.palla.vel.y / v,
        })
      }
    }
    this.portatorePrecedente = portatore
  }

  private scriviFrame(dove: Float32Array, base: number, stato: StatoPartita): void {
    for (let i = 0; i < N_GIOCATORI; i++) {
      const g = stato.giocatori[i]
      if (!g) continue
      const o = base + i * PER_GIOCATORE
      dove[o + OFF_X] = g.pos.x
      dove[o + OFF_Y] = g.pos.y
      dove[o + OFF_VX] = g.vel.x
      dove[o + OFF_VY] = g.vel.y
      dove[o + OFF_ANG] = g.angolo
      dove[o + OFF_STATO] = STATI.indexOf(g.stato)
      dove[o + OFF_STATO_TICK] = g.statoTick
      dove[o + OFF_COMANDATO] = g.comandato ? 1 : 0
    }
    const p = base + BASE_PALLA
    dove[p] = stato.palla.pos.x
    dove[p + 1] = stato.palla.pos.y
    dove[p + 2] = stato.palla.z
    dove[p + 3] = stato.palla.vel.x
    dove[p + 4] = stato.palla.vel.y
    dove[p + 5] = stato.palla.portatore
  }

  /** Copia gli ultimi secondi dal nastro alla moviola, prima che si sovrascrivano. */
  private ritaglia(): void {
    const quanti = Math.min(REPLAY_TICK, this.scritti)
    this.moviolaLunghezza = quanti
    this.moviolaT = 0
    for (let k = 0; k < quanti; k++) {
      // Il frame più vecchio dei `quanti` finisce in testa.
      const assoluto = this.scritti - quanti + k
      const da = (assoluto % MEMORIA_TICK) * PER_FRAME
      this.moviola.set(this.nastro.subarray(da, da + PER_FRAME), k * PER_FRAME)
    }
  }

  // ---------------------------------------------------------------- riproduzione

  /**
   * Avanza il tempo della regia.
   *
   * `giocoFermo` dice se la simulazione è in pausa per il gol: appena riparte
   * si taglia il replay, costi quel che costi. Meglio un replay monco che
   * perdersi il calcio d'inizio dell'avversario.
   */
  aggiorna(dt: number, giocoFermo: boolean): void {
    if (this.ritardo > 0) {
      if (!giocoFermo) {
        this.ritardo = 0
        this.moviolaLunghezza = 0
        return
      }
      this.ritardo -= dt
      if (this.ritardo <= 0 && this.moviolaLunghezza > 1) {
        this.inReplay = true
        this.moviolaT = 0
      }
      return
    }

    if (!this.inReplay) return
    this.moviolaT += dt * REPLAY_RITMO * TICK_HZ
    if (this.moviolaT >= this.moviolaLunghezza - 1 || !giocoFermo) {
      this.inReplay = false
      this.moviolaLunghezza = 0
      this.segnata = null
    }
  }

  /** La posa da disegnare adesso: dal presente, o dal nastro se si rivede il gol. */
  fotogramma(stato: StatoPartita, alpha: number): Posa {
    if (this.inReplay && this.moviolaLunghezza > 1) {
      const t = Math.min(this.moviolaT, this.moviolaLunghezza - 1.001)
      const i = Math.floor(t)
      this.leggiFrame(this.moviola, i * PER_FRAME, (i + 1) * PER_FRAME, t - i)
      this.posa.replay = true
      this.posa.avanzamento = t / (this.moviolaLunghezza - 1)
      this.posa.segnata = this.segnata
      this.posa.extraball = false
      this.posa.protagonista = -1
      return this.posa
    }

    // Presente: fra l'ultimo tick registrato e lo stato attuale.
    const precedente = this.scritti > 0 ? ((this.scritti - 1) % MEMORIA_TICK) * PER_FRAME : -1
    if (precedente < 0) {
      this.daStato(stato)
    } else {
      this.leggiDaNastroVersoStato(precedente, stato, alpha)
    }
    this.posa.replay = false
    this.posa.avanzamento = 0
    this.posa.segnata = null
    this.posa.extraball = stato.fase === 'extraball' && stato.extraball !== null
    this.posa.protagonista = stato.extraball?.attaccante ?? -1
    return this.posa
  }

  private leggiFrame(dove: Float32Array, a: number, b: number, t: number): void {
    for (let i = 0; i < this.posa.giocatori.length; i++) {
      const p = this.posa.giocatori[i]!
      const oa = a + i * PER_GIOCATORE
      const ob = b + i * PER_GIOCATORE
      p.x = fondi(dove[oa + OFF_X]!, dove[ob + OFF_X]!, t)
      p.y = fondi(dove[oa + OFF_Y]!, dove[ob + OFF_Y]!, t)
      p.vx = fondi(dove[oa + OFF_VX]!, dove[ob + OFF_VX]!, t)
      p.vy = fondi(dove[oa + OFF_VY]!, dove[ob + OFF_VY]!, t)
      p.angolo = fondiAngolo(dove[oa + OFF_ANG]!, dove[ob + OFF_ANG]!, t)
      p.stato = STATI[dove[ob + OFF_STATO]!] ?? 'normale'
      p.statoTick = dove[ob + OFF_STATO_TICK]!
      p.comandato = dove[ob + OFF_COMANDATO]! > 0.5
    }
    const pa = a + BASE_PALLA
    const pb = b + BASE_PALLA
    this.posa.bx = fondi(dove[pa]!, dove[pb]!, t)
    this.posa.by = fondi(dove[pa + 1]!, dove[pb + 1]!, t)
    this.posa.bz = fondi(dove[pa + 2]!, dove[pb + 2]!, t)
    this.posa.bvx = dove[pb + 3]!
    this.posa.bvy = dove[pb + 4]!
    this.posa.portatore = dove[pb + 5]!
  }

  private leggiDaNastroVersoStato(base: number, stato: StatoPartita, t: number): void {
    for (let i = 0; i < this.posa.giocatori.length; i++) {
      const p = this.posa.giocatori[i]!
      const g = stato.giocatori[i]
      if (!g) continue
      const o = base + i * PER_GIOCATORE
      p.x = fondi(this.nastro[o + OFF_X]!, g.pos.x, t)
      p.y = fondi(this.nastro[o + OFF_Y]!, g.pos.y, t)
      p.vx = g.vel.x
      p.vy = g.vel.y
      p.angolo = fondiAngolo(this.nastro[o + OFF_ANG]!, g.angolo, t)
      p.stato = g.stato
      p.statoTick = g.statoTick
      p.comandato = g.comandato
    }
    const o = base + BASE_PALLA
    this.posa.bx = fondi(this.nastro[o]!, stato.palla.pos.x, t)
    this.posa.by = fondi(this.nastro[o + 1]!, stato.palla.pos.y, t)
    this.posa.bz = fondi(this.nastro[o + 2]!, stato.palla.z, t)
    this.posa.bvx = stato.palla.vel.x
    this.posa.bvy = stato.palla.vel.y
    this.posa.portatore = stato.palla.portatore
  }

  private daStato(stato: StatoPartita): void {
    for (let i = 0; i < this.posa.giocatori.length; i++) {
      const p = this.posa.giocatori[i]!
      const g = stato.giocatori[i]
      if (!g) continue
      p.x = g.pos.x
      p.y = g.pos.y
      p.vx = g.vel.x
      p.vy = g.vel.y
      p.angolo = g.angolo
      p.stato = g.stato
      p.statoTick = g.statoTick
      p.comandato = g.comandato
    }
    this.posa.bx = stato.palla.pos.x
    this.posa.by = stato.palla.pos.y
    this.posa.bz = stato.palla.z
    this.posa.bvx = stato.palla.vel.x
    this.posa.bvy = stato.palla.vel.y
    this.posa.portatore = stato.palla.portatore
  }
}

const VUOTO: Effetto[] = []

export function fondi(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Interpolazione angolare: evita il salto quando si passa da +π a -π. */
export function fondiAngolo(a: number, b: number, t: number): number {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}
