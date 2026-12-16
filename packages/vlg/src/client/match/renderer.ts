/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Renderer essenziale: canvas 2D, vista dall'alto obliqua, mobile first.
 *
 * È la rete di sicurezza — gira dove WebGL non c'è o non regge — ma non è un
 * ripiego brutto: i calciatori hanno gambe con le ginocchia, la corsa ha un
 * ciclo vero, il campo ha tribune e fari, e il gol si rivede al rallentatore
 * come nello stadio.
 *
 * Scelte di fondo:
 * - il campo è ruotato su schermo verticale, si attacca sempre verso l'alto;
 * - riceve una `Posa` già interpolata dalla regia: qui non si sa niente né di
 *   tick né di simulazione, e infatti il replay funziona senza una riga in più;
 * - luci, ombre, animazioni ed effetti stanno tutti qui e non toccano la
 *   simulazione, che deve restare deterministica per il gioco in rete.
 */

import { AEREO, BALL, MATCH, PITCH, PLAYER, SUPER, TICK_HZ } from '@shared/sim/constants.ts'
import { clamp } from '@shared/sim/math.ts'
import type { Vec2 } from '@shared/sim/types.ts'
import { Particelle } from './particelle.ts'
import type { Effetto, Posa, PosaGiocatore } from './regia.ts'
import type { MotoreGrafico, OpzioniRender } from './motore.ts'
import { cognome, numeroMaglia, scurisci } from './nomi.ts'

/** Schiacciamento verticale della vista, diverso fra telefono in piedi e schermo largo. */
const TILT_ORIZZONTALE = 0.66
const TILT_VERTICALE = 0.9

/** Quanti metri dell'asse corto del campo stanno nello schermo: decide lo zoom. */
const VISTA_CORTA = 16

/** Altezza di un calciatore sullo schermo, in frazione di metro proiettato. */
const FATTORE_ALTEZZA = 0.62

/**
 * Tavolozza imparentata con quella dell'interfaccia: verde poco saturo, linee
 * nitide senza aloni, maglie nei colori di sistema (rosso e blu).
 */
const COLORI = {
  asfalto: '#04070a',
  prato: ['#1d5c37', '#20633b'],
  linee: 'rgba(255,255,255,0.82)',
  muroBasso: '#08190f',
  muroAlto: '#123f28',
  maglia: ['#ff453a', '#0a84ff'] as const,
  calzoncini: ['#c2261d', '#0a5dc2'] as const,
  calzettoni: ['#e03a30', '#0b6fd6'] as const,
  portiere: '#ffd60a',
  calzonciniPortiere: '#7d6406',
  calzettoniPortiere: '#c9a208',
  contorno: 'rgba(0,0,0,0.5)',
}

/** Qualche tono di pelle e di capelli: otto calciatori tutti uguali sembrano cloni. */
const PELLE = ['#f0c9a4', '#e0a878', '#b97b4d', '#8a5734', '#5d3720']
const CAPELLI = ['#1d1613', '#3a2418', '#6b4a2a', '#c79a4b', '#0f0d0c']
const SCARPE = ['#f5f7f6', '#1c1c1e', '#ff9f0a', '#30d158', '#ff375f']

interface Proiezione {
  scala: number
  cx: number
  cy: number
  camX: number
  camY: number
  ruotato: boolean
  tilt: number
}

export class Renderer implements MotoreGrafico {
  private ctx: CanvasRenderingContext2D
  private larghezza = 0
  private altezza = 0
  private dpr = 1

  private camX = 0
  private camY = 0
  private zoom = 1
  private avviata = false

  private scossa = 0
  private lampo = 0
  private tempoPrecedente = performance.now()
  private orologio = 0

  /**
   * Vista ribaltata. Chi gioca la squadra 1 attacca verso -x nel mondo: senza
   * ribaltare si ritroverebbe ad attaccare verso il basso dello schermo, che è
   * disorientante. Ribaltando, ognuno attacca sempre verso l'alto.
   */
  private specchio = false

  private faseCorsa: number[] = []
  private rotazionePalla = 0
  private particelle = new Particelle()

  /** Il cartellino appena mostrato: resta a schermo un paio di secondi. */
  private cartellino: { colore: 'giallo' | 'rosso'; x: number; y: number; vita: number } | null =
    null

  /** Scia della palla: le ultime posizioni, per la coda quando viaggia forte. */
  private scia: Array<{ x: number; y: number; z: number }> = []

  /** Le tribune si calcolano una volta sola: sono fisse. */
  private folla: Array<{ x: number; y: number; z: number; colore: string }> = []

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas 2D non disponibile')
    this.ctx = ctx
    this.costruisciFolla()
    this.ridimensiona()
  }

  ridimensiona(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    const rect = this.canvas.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.larghezza = w
    this.altezza = h
    this.dpr = dpr
  }

  distruggi(): void {
    this.particelle.svuota()
  }

  // ---------------------------------------------------------------- effetti

  effetti(elenco: readonly Effetto[]): void {
    for (const e of elenco) {
      switch (e.tipo) {
        case 'gol':
          this.lampo = 1
          this.scossa = 1.3
          this.particelle.coriandoli(e.x, e.y, e.team !== undefined ? COLORI.maglia[e.team] : '#fff')
          break
        case 'contrasto':
          this.scossa = Math.max(this.scossa, 0.45)
          this.particelle.polvere(e.x, e.y, 10)
          break
        case 'stacco':
          this.particelle.polvere(e.x, e.y, 6)
          break
        case 'parata':
          this.particelle.polvere(e.x, e.y, 8, 'rgba(255,236,180,0.85)')
          break
        case 'extraball':
          this.scossa = Math.max(this.scossa, 0.8)
          this.particelle.coriandoli(e.x, e.y, '#ff7a1a')
          this.particelle.polvere(e.x, e.y, 14, 'rgba(255,150,40,0.95)')
          break
        case 'tiro':
          this.particelle.tiro(e.x, e.y, e.dx ?? 0, e.dy ?? 0)
          break
        case 'fallo':
          this.scossa = Math.max(this.scossa, 0.35)
          if (e.cartellino) this.cartellino = { colore: e.cartellino, x: e.x, y: e.y, vita: 2.2 }
          break
      }
    }
  }

  // ---------------------------------------------------------------- proiezione

  private proiezione(palla: Vec2, avanti: Vec2, replay: boolean, extraball: boolean): Proiezione {
    const ruotato = this.altezza > this.larghezza
    const tilt = ruotato ? TILT_VERTICALE : TILT_ORIZZONTALE

    // Quando l'azione entra nell'ultimo terzo la telecamera stringe; sul replay
    // stringe di più, perché lì si guarda un dettaglio, non la partita.
    const vicinanzaPorta = clamp(
      (Math.abs(palla.x) - PITCH.halfLength * 0.45) / (PITCH.halfLength * 0.55),
      0,
      1,
    )
    // Nell'extraball si stringe come sul replay: è un uno contro uno, e da
    // lontano un uno contro uno sembra uguale a tutto il resto.
    const zoomVoluto =
      (1 + vicinanzaPorta * 0.09) * (replay ? 1.28 : extraball ? 1.34 : 1)
    this.zoom += (zoomVoluto - this.zoom) * (replay ? 0.09 : 0.05)

    const pixelCorto = ruotato ? this.larghezza : this.altezza
    const scala =
      (ruotato ? pixelCorto / VISTA_CORTA : pixelCorto / (VISTA_CORTA * tilt)) * this.zoom

    const metriCorto = (ruotato ? this.larghezza : this.altezza / tilt) / scala
    const metriLungo = (ruotato ? this.altezza / tilt : this.larghezza) / scala

    const fuori = 1
    const limiteX = Math.max(0, PITCH.halfLength + fuori - metriLungo / 2)
    const limiteY = Math.max(0, PITCH.halfWidth + fuori - metriCorto / 2)

    // La telecamera guarda un po' avanti alla palla, non la palla: è quello che
    // fa la differenza fra "inseguire" e "raccontare" l'azione.
    const bersaglioX = clamp(palla.x + avanti.x, -limiteX, limiteX)
    const bersaglioY = clamp((palla.y + avanti.y) * 0.8, -limiteY, limiteY)

    if (!this.avviata) {
      this.camX = bersaglioX
      this.camY = bersaglioY
      this.avviata = true
    } else {
      const inseguimento = replay ? 0.06 : extraball ? 0.16 : 0.12
      this.camX += (bersaglioX - this.camX) * inseguimento
      this.camY += (bersaglioY - this.camY) * inseguimento
    }

    // Scossa della telecamera: pura estetica, decade in fretta.
    const s = this.scossa
    const sx = s > 0 ? Math.sin(this.orologio * 61) * s * 0.22 : 0
    const sy = s > 0 ? Math.cos(this.orologio * 47) * s * 0.22 : 0

    return {
      scala,
      cx: this.larghezza / 2,
      cy: this.altezza / 2,
      camX: this.camX + sx,
      camY: this.camY + sy,
      ruotato,
      tilt,
    }
  }

  /** Proietta un punto del mondo (metri) in pixel schermo. */
  private p(pr: Proiezione, x: number, y: number, z = 0): Vec2 {
    const mx = this.specchio ? -x : x
    const my = this.specchio ? -y : y
    const dx = mx - pr.camX
    const dy = my - pr.camY
    const px = pr.ruotato ? dy : dx
    const py = pr.ruotato ? -dx : dy
    return {
      x: pr.cx + px * pr.scala,
      y: pr.cy + py * pr.scala * pr.tilt - z * pr.scala * 0.52,
    }
  }

  // ---------------------------------------------------------------- disegno

  disegna(posa: Posa, opz: OpzioniRender): void {
    const ora = performance.now()
    const dt = Math.min((ora - this.tempoPrecedente) / 1000, 0.05)
    this.tempoPrecedente = ora
    this.orologio += dt

    this.particelle.aggiorna(dt)
    this.scossa = Math.max(0, this.scossa - dt * 3.2)
    this.lampo = Math.max(0, this.lampo - dt * 2.4)

    const velocitaPalla = Math.hypot(posa.bvx, posa.bvy)
    this.rotazionePalla += velocitaPalla * dt * 1.6
    this.aggiornaScia(posa, velocitaPalla)

    const ctx = this.ctx
    ctx.save()
    ctx.scale(this.dpr, this.dpr)

    this.specchio = opz.miaSquadra === 1

    // La telecamera lavora nello spazio già ribaltato, come tutto il resto.
    const verso = this.specchio ? -1 : 1
    const palla: Vec2 = { x: posa.bx * verso, y: posa.by * verso }
    const anticipo = clamp(velocitaPalla / 22, 0, 1) * 3.2
    const avanti: Vec2 =
      velocitaPalla > 3
        ? {
            x: ((posa.bvx * verso) / velocitaPalla) * anticipo,
            y: ((posa.bvy * verso) / velocitaPalla) * anticipo,
          }
        : { x: 0, y: 0 }

    const pr = this.proiezione(palla, avanti, posa.replay, posa.extraball)

    this.disegnaSfondo(pr)
    this.disegnaTribune(pr)
    this.disegnaPrato(pr)
    this.disegnaLinee(pr)
    this.disegnaMuretto(pr)
    this.disegnaPorta(pr, -1)
    this.disegnaPorta(pr, 1)

    // Ombre di tutti prima dei corpi, così nessuna ombra finisce sopra un compagno.
    for (const g of posa.giocatori) {
      const inAria = g.stato === 'stacco'
      this.disegnaOmbra(pr, g.x, g.y, PLAYER.radius * (inAria ? 0.6 : 0.86), 0, inAria ? 0.2 : 0.32)
    }
    this.disegnaOmbra(pr, posa.bx, posa.by, BALL.radius * 1.5, posa.bz, 0.3)

    this.disegnaParticelle(pr)

    // Chi è più lontano dalla telecamera va disegnato per primo.
    const ordine = [...posa.giocatori]
    ordine.sort((a, b) => (pr.ruotato ? (b.x - a.x) * verso : (a.y - b.y) * verso))
    for (const g of ordine) this.disegnaGiocatore(pr, g, dt, opz)

    // La freccia del calciatore comandato va disegnata per ultima: in mezzo a un
    // contrasto il tuo giocatore finisce dietro l'avversario e non lo trovi più.
    for (const g of posa.giocatori) {
      if (g.comandato && g.team === opz.miaSquadra) this.disegnaFrecciaComandato(pr, g)
    }

    // Il campo infuocato: nell'essenziale non c'è un pool di braci a terra, ma
    // le stesse particelle della polvere in colore fuoco raccontano la stessa
    // cosa e non costano niente.
    if (velocitaPalla >= SUPER.velocitaFuoco) {
      this.particelle.polvere(posa.bx, posa.by, 3, 'rgba(255,150,40,0.95)')
    }

    this.disegnaScia(pr)
    this.disegnaPalla(pr, posa.bx, posa.by, posa.bz, velocitaPalla)

    if (this.lampo > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.lampo * 0.42})`
      ctx.fillRect(0, 0, this.larghezza, this.altezza)
    }

    this.disegnaCartellino(pr, dt)
    this.disegnaVignettatura()
    if (posa.replay) this.disegnaCornice(posa)

    ctx.restore()
  }

  // ---------------------------------------------------------------- scenario

  private disegnaSfondo(pr: Proiezione): void {
    const ctx = this.ctx
    ctx.fillStyle = COLORI.asfalto
    ctx.fillRect(0, 0, this.larghezza, this.altezza)

    // Quattro fari agli angoli: danno profondità senza costare nulla.
    for (const [fx, fy] of FARI) {
      const s = this.p(pr, fx, fy, 9)
      const raggio = pr.scala * 20
      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, raggio)
      grad.addColorStop(0, 'rgba(170,230,195,0.17)')
      grad.addColorStop(1, 'rgba(150,220,175,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, this.larghezza, this.altezza)
    }
  }

  /**
   * Le tribune.
   *
   * Non servono a niente per giocare, e cambiano tutto: senza, il campo
   * galleggia nel nero e sembra un prototipo. Sono puntini fermi, costano
   * pochissimo, e danno allo stadio un fondo.
   */
  private costruisciFolla(): void {
    // Un generatore suo, seminato fisso: la folla dev'essere identica a ogni
    // partita e su ogni telefono, non c'è motivo di farla ballare.
    let seme = 20240607
    const caso = () => {
      seme = (seme * 1664525 + 1013904223) >>> 0
      return seme / 4294967296
    }
    const tinte = ['#d8dee6', '#8e99a8', '#c94f45', '#3b78c9', '#e0c05a', '#4a5260', '#a8b2c0']
    const gradini = 7
    for (let g = 0; g < gradini; g++) {
      const fuori = 2.4 + g * 1.15
      const alto = 0.9 + g * 0.62
      const perLato = 34 - g
      for (let i = 0; i < perLato; i++) {
        const t = (i + 0.5) / perLato
        const x = -PITCH.halfLength - fuori + t * (PITCH.length + fuori * 2)
        for (const lato of [-1, 1] as const) {
          this.folla.push({
            x,
            y: lato * (PITCH.halfWidth + fuori),
            z: alto,
            colore: tinte[Math.floor(caso() * tinte.length)]!,
          })
        }
      }
      const perFondo = 16 - g
      for (let i = 0; i < perFondo; i++) {
        const t = (i + 0.5) / perFondo
        const y = -PITCH.halfWidth - fuori + t * (PITCH.width + fuori * 2)
        for (const lato of [-1, 1] as const) {
          this.folla.push({
            x: lato * (PITCH.halfLength + fuori),
            y,
            z: alto,
            colore: tinte[Math.floor(caso() * tinte.length)]!,
          })
        }
      }
    }
  }

  private disegnaTribune(pr: Proiezione): void {
    const ctx = this.ctx

    // La struttura: una fascia scura che sale, dietro alla folla.
    for (const g of [6, 4, 2, 0]) {
      const fuori = 2.0 + g * 1.15
      const alto = 0.6 + g * 0.62
      this.poligonoAlto(pr, fuori, alto)
      ctx.fillStyle = `rgba(${14 + g},${20 + g * 2},${26 + g * 2},1)`
      ctx.fill()
    }

    const r = Math.max(1.1, pr.scala * 0.11)
    for (const f of this.folla) {
      const s = this.p(pr, f.x, f.y, f.z)
      if (s.x < -20 || s.x > this.larghezza + 20 || s.y < -20 || s.y > this.altezza + 20) continue
      ctx.fillStyle = f.colore
      ctx.beginPath()
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    // I pali della luce, con il loro alone.
    for (const [fx, fy] of FARI) {
      const base = this.p(pr, fx, fy, 0)
      const cima = this.p(pr, fx, fy, 9)
      ctx.strokeStyle = 'rgba(40,48,56,0.95)'
      ctx.lineWidth = Math.max(1.5, pr.scala * 0.1)
      ctx.beginPath()
      ctx.moveTo(base.x, base.y)
      ctx.lineTo(cima.x, cima.y)
      ctx.stroke()
      ctx.fillStyle = 'rgba(240,255,240,0.9)'
      ctx.beginPath()
      ctx.ellipse(cima.x, cima.y, pr.scala * 0.5, pr.scala * 0.24, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  /** Il bordo del catino a una certa distanza dal campo e a una certa quota. */
  private poligonoAlto(pr: Proiezione, fuori: number, z: number): void {
    const ctx = this.ctx
    const X = PITCH.halfLength + fuori
    const Y = PITCH.halfWidth + fuori
    const punti: Array<[number, number]> = [
      [-X, -Y],
      [X, -Y],
      [X, Y],
      [-X, Y],
    ]
    ctx.beginPath()
    punti.forEach(([x, y], i) => {
      const s = this.p(pr, x, y, z)
      if (i === 0) ctx.moveTo(s.x, s.y)
      else ctx.lineTo(s.x, s.y)
    })
    ctx.closePath()
  }

  private disegnaPrato(pr: Proiezione): void {
    const ctx = this.ctx
    const strisce = 12
    const passo = PITCH.length / strisce
    for (let i = 0; i < strisce; i++) {
      const x0 = -PITCH.halfLength + i * passo
      this.poligono(pr, [
        [x0, -PITCH.halfWidth],
        [x0 + passo, -PITCH.halfWidth],
        [x0 + passo, PITCH.halfWidth],
        [x0, PITCH.halfWidth],
      ])
      ctx.fillStyle = COLORI.prato[i % 2]!
      ctx.fill()
    }

    // Pozza di luce al centro e ombra ai bordi: il campo smette di sembrare piatto.
    const centro = this.p(pr, 0, 0)
    const raggio = pr.scala * PITCH.halfLength * 0.95
    const luce = ctx.createRadialGradient(centro.x, centro.y, raggio * 0.15, centro.x, centro.y, raggio)
    luce.addColorStop(0, 'rgba(255,255,255,0.10)')
    luce.addColorStop(0.6, 'rgba(255,255,255,0.02)')
    luce.addColorStop(1, 'rgba(0,0,0,0.28)')
    this.poligono(pr, [
      [-PITCH.halfLength, -PITCH.halfWidth],
      [PITCH.halfLength, -PITCH.halfWidth],
      [PITCH.halfLength, PITCH.halfWidth],
      [-PITCH.halfLength, PITCH.halfWidth],
    ])
    ctx.fillStyle = luce
    ctx.fill()
  }

  private disegnaLinee(pr: Proiezione): void {
    const ctx = this.ctx
    ctx.save()
    ctx.strokeStyle = COLORI.linee
    ctx.lineWidth = Math.max(1.4, pr.scala * 0.05)
    ctx.lineJoin = 'round'

    this.poligono(pr, [
      [-PITCH.halfLength, -PITCH.halfWidth],
      [PITCH.halfLength, -PITCH.halfWidth],
      [PITCH.halfLength, PITCH.halfWidth],
      [-PITCH.halfLength, PITCH.halfWidth],
    ])
    ctx.stroke()

    const m0 = this.p(pr, 0, -PITCH.halfWidth)
    const m1 = this.p(pr, 0, PITCH.halfWidth)
    ctx.beginPath()
    ctx.moveTo(m0.x, m0.y)
    ctx.lineTo(m1.x, m1.y)
    ctx.stroke()

    this.ellisse(pr, 0, 0, 3.6)
    ctx.stroke()

    for (const lato of [-1, 1] as const) {
      const x = lato * PITCH.halfLength
      const xi = x - lato * PITCH.areaDepth
      this.poligono(pr, [
        [x, -PITCH.areaHalfWidth],
        [xi, -PITCH.areaHalfWidth],
        [xi, PITCH.areaHalfWidth],
        [x, PITCH.areaHalfWidth],
      ])
      ctx.stroke()
    }

    // Archi d'angolo: dettaglio da niente che però dice "questo è un campo".
    for (const sx of [-1, 1] as const) {
      for (const sy of [-1, 1] as const) {
        const c = this.p(pr, sx * PITCH.halfLength, sy * PITCH.halfWidth)
        ctx.beginPath()
        ctx.ellipse(c.x, c.y, pr.scala * 0.7, pr.scala * 0.7 * pr.tilt, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    ctx.fillStyle = COLORI.linee
    for (const [x, y] of [
      [0, 0],
      [-PITCH.halfLength + PITCH.areaDepth * 0.55, 0],
      [PITCH.halfLength - PITCH.areaDepth * 0.55, 0],
    ] as Array<[number, number]>) {
      const s = this.p(pr, x, y)
      ctx.beginPath()
      ctx.arc(s.x, s.y, Math.max(1.5, pr.scala * 0.07), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  /** Sponda bassa attorno al campo: è un campetto chiuso, la palla ci rimbalza. */
  private disegnaMuretto(pr: Proiezione): void {
    const ctx = this.ctx
    const perimetro: Array<[number, number]> = [
      [-PITCH.halfLength, -PITCH.halfWidth],
      [PITCH.halfLength, -PITCH.halfWidth],
      [PITCH.halfLength, PITCH.halfWidth],
      [-PITCH.halfLength, PITCH.halfWidth],
    ]
    ctx.save()
    ctx.lineJoin = 'round'
    this.poligono(pr, perimetro)
    ctx.strokeStyle = COLORI.muroBasso
    ctx.lineWidth = pr.scala * 0.95
    ctx.stroke()
    this.poligono(pr, perimetro)
    ctx.strokeStyle = COLORI.muroAlto
    ctx.lineWidth = pr.scala * 0.3
    ctx.stroke()
    ctx.restore()
  }

  private disegnaPorta(pr: Proiezione, lato: -1 | 1): void {
    const ctx = this.ctx
    const x = lato * PITCH.halfLength
    const g = PITCH.goalHalfWidth
    const h = PITCH.goalHeight
    const prof = 1.5 * lato

    const b0 = this.p(pr, x, -g)
    const b1 = this.p(pr, x, g)
    const a0 = this.p(pr, x, -g, h)
    const a1 = this.p(pr, x, g, h)
    const f0 = this.p(pr, x + prof, -g, h)
    const f1 = this.p(pr, x + prof, g, h)
    const p0 = this.p(pr, x + prof, -g)
    const p1 = this.p(pr, x + prof, g)

    // Sacca della rete
    ctx.fillStyle = 'rgba(8,20,14,0.72)'
    ctx.beginPath()
    ctx.moveTo(b0.x, b0.y)
    ctx.lineTo(p0.x, p0.y)
    ctx.lineTo(p1.x, p1.y)
    ctx.lineTo(b1.x, b1.y)
    ctx.closePath()
    ctx.fill()

    // Rete: maglia sottile sul fondo e sui fianchi
    ctx.strokeStyle = 'rgba(255,255,255,0.20)'
    ctx.lineWidth = 1
    for (let i = 0; i <= 8; i++) {
      const t = i / 8
      ctx.beginPath()
      ctx.moveTo(a0.x + (a1.x - a0.x) * t, a0.y + (a1.y - a0.y) * t)
      ctx.lineTo(f0.x + (f1.x - f0.x) * t, f0.y + (f1.y - f0.y) * t)
      ctx.stroke()
    }
    for (let i = 0; i <= 4; i++) {
      const t = i / 4
      ctx.beginPath()
      ctx.moveTo(a0.x + (f0.x - a0.x) * t, a0.y + (f0.y - a0.y) * t)
      ctx.lineTo(a1.x + (f1.x - a1.x) * t, a1.y + (f1.y - a1.y) * t)
      ctx.stroke()
    }

    // Specchio della porta, appena illuminato
    ctx.fillStyle = 'rgba(255,255,255,0.07)'
    ctx.beginPath()
    ctx.moveTo(b0.x, b0.y)
    ctx.lineTo(b1.x, b1.y)
    ctx.lineTo(a1.x, a1.y)
    ctx.lineTo(a0.x, a0.y)
    ctx.closePath()
    ctx.fill()

    // Pali e traversa, con un filo di spessore
    ctx.strokeStyle = '#f6f8f6'
    ctx.lineWidth = Math.max(3, pr.scala * 0.14)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(b0.x, b0.y)
    ctx.lineTo(a0.x, a0.y)
    ctx.lineTo(a1.x, a1.y)
    ctx.lineTo(b1.x, b1.y)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(120,140,125,0.85)'
    ctx.lineWidth = Math.max(1.2, pr.scala * 0.05)
    ctx.beginPath()
    ctx.moveTo(a0.x, a0.y)
    ctx.lineTo(f0.x, f0.y)
    ctx.moveTo(a1.x, a1.y)
    ctx.lineTo(f1.x, f1.y)
    ctx.stroke()
  }

  // ---------------------------------------------------------------- entità

  private disegnaOmbra(
    pr: Proiezione,
    x: number,
    y: number,
    raggio: number,
    z: number,
    forza: number,
  ): void {
    const ctx = this.ctx
    const s = this.p(pr, x, y, 0)
    const k = 1 / (1 + z * 0.4)
    const rx = raggio * pr.scala * k
    const ry = raggio * pr.scala * pr.tilt * k
    // Ombra sfumata: un bordo netto sull'erba stona.
    const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, Math.max(rx, ry) * 1.5)
    grad.addColorStop(0, `rgba(0,0,0,${forza * k})`)
    grad.addColorStop(0.6, `rgba(0,0,0,${forza * k * 0.7})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(s.x, s.y, rx * 1.5, ry * 1.5, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  /**
   * Il calciatore.
   *
   * Non è più un mucchio di rettangoli: le gambe hanno il ginocchio, le braccia
   * il gomito, il busto si rastrema verso le spalle. Le pose degli stati —
   * contrasto, stacco, esultanza, atterrato — non sono varianti dello stesso
   * disegno ma corpi messi davvero in un altro modo, perché è così che a colpo
   * d'occhio si capisce cosa sta succedendo.
   */
  private disegnaGiocatore(pr: Proiezione, g: PosaGiocatore, dt: number, opz: OpzioniRender): void {
    const ctx = this.ctx
    const piedi = this.p(pr, g.x, g.y)
    const s = pr.scala
    const H = 1.8 * s * FATTORE_ALTEZZA
    const W = 0.66 * s

    const portiere = g.posto === MATCH.keeperIndex
    const maglia = portiere ? COLORI.portiere : COLORI.maglia[g.team]
    const calzoncini = portiere ? COLORI.calzonciniPortiere : COLORI.calzoncini[g.team]
    const calzettoni = portiere ? COLORI.calzettoniPortiere : COLORI.calzettoni[g.team]
    const pelle = PELLE[g.id % PELLE.length]!
    const capelli = CAPELLI[(g.id * 3 + 1) % CAPELLI.length]!
    const scarpe = SCARPE[(g.id * 5 + 2) % SCARPE.length]!

    // Ciclo di corsa: la fase avanza con la velocità reale del calciatore.
    const velocita = Math.hypot(g.vx, g.vy)
    this.faseCorsa[g.id] = (this.faseCorsa[g.id] ?? g.id) + velocita * dt * 2.6
    const fase = this.faseCorsa[g.id]!
    const ampiezza = clamp(velocita / PLAYER.speedMax, 0, 1)
    const passo = velocita > 0.4 ? Math.sin(fase) * ampiezza : Math.sin(this.orologio * 1.6) * 0.06

    // Dove guarda, in coordinate schermo: serve a girare la testa e a capire
    // se stiamo vedendo la faccia o la nuca.
    const verso = this.specchio ? -1 : 1
    const fx = Math.cos(g.angolo) * verso
    const fy = Math.sin(g.angolo) * verso
    const guardaX = pr.ruotato ? fy : fx
    const guardaY = pr.ruotato ? -fx : fy

    // Lo stacco: chi salta si alza da terra e resta un attimo per aria.
    let salto = 0
    if (g.stato === 'stacco') {
      const durata = Math.max(1, Math.round(AEREO.duratoStaccoSec * TICK_HZ))
      salto = Math.sin(clamp(g.statoTick / durata, 0, 1) * Math.PI) * H * 0.42
    }
    if (g.stato === 'esultanza') salto = Math.abs(Math.sin(this.orologio * 5)) * H * 0.13

    const rimbalzo = Math.abs(Math.cos(fase)) * ampiezza * H * 0.035 + salto
    const suolo = piedi.y - rimbalzo

    if (g.comandato) this.disegnaAnelloComandato(pr, piedi, g, opz)

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Chi è a terra, o si è buttato in scivolata, si disegna coricato: si
    // ruota tutto il corpo attorno ai piedi invece di inventare un altro disegno.
    if (g.stato === 'atterrato' || g.stato === 'contrasto') {
      const quanto = g.stato === 'atterrato' ? 1 : 0.62
      ctx.translate(piedi.x, piedi.y)
      ctx.rotate(guardaX >= 0 ? -1.15 * quanto : 1.15 * quanto)
      ctx.translate(-piedi.x, -piedi.y)
    }

    const cosciaL = H * 0.24
    const gambaL = H * 0.22
    const bacino = suolo - (cosciaL + gambaL)
    const bustoL = H * 0.32
    const spalle = bacino - bustoL
    const testaR = H * 0.098
    const inclinazione = clamp((pr.ruotato ? g.vy : g.vx) * verso / PLAYER.speedMax, -1, 1) * W * 0.24
    const cxBusto = piedi.x + inclinazione * 0.7
    const wFianchi = W * 0.78
    const wSpalle = W * 1.02
    const bracciaAlzate = g.stato === 'esultanza' || g.stato === 'stacco'

    // Gambe: due segmenti con il ginocchio, una avanti e una indietro.
    for (const lato of [-1, 1] as const) {
      const oscilla = passo * lato
      const dietro = oscilla < 0
      const ancaX = piedi.x + lato * W * 0.17 + inclinazione * 0.4
      const angCoscia = oscilla * 0.85
      const flessione = Math.max(0, -oscilla) * 1.0 + 0.12
      const ginocchio = {
        x: ancaX + Math.sin(angCoscia) * cosciaL,
        y: bacino + Math.cos(angCoscia) * cosciaL,
      }
      const angGamba = angCoscia - flessione
      const piede = {
        x: ginocchio.x + Math.sin(angGamba) * gambaL,
        y: ginocchio.y + Math.cos(angGamba) * gambaL,
      }
      const scuro = dietro ? 0.78 : 1

      ctx.strokeStyle = tinta(pelle, scuro)
      ctx.lineWidth = W * 0.26
      ctx.beginPath()
      ctx.moveTo(ancaX, bacino)
      ctx.lineTo(ginocchio.x, ginocchio.y)
      ctx.stroke()

      ctx.strokeStyle = tinta(calzettoni, scuro)
      ctx.lineWidth = W * 0.23
      ctx.beginPath()
      ctx.moveTo(ginocchio.x, ginocchio.y)
      ctx.lineTo(piede.x, piede.y)
      ctx.stroke()

      ctx.fillStyle = tinta(scarpe, scuro)
      ctx.beginPath()
      ctx.ellipse(piede.x + Math.sin(angGamba) * W * 0.1, piede.y, W * 0.19, W * 0.11, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    // Braccio lontano dalla telecamera: dietro al busto.
    braccioInterno(-1, true, ctx)

    // Calzoncini
    ctx.fillStyle = calzoncini
    this.rettangolo(piedi.x + inclinazione * 0.5, bacino - H * 0.05, W * 0.94, H * 0.13, W * 0.2)
    ctx.fill()

    // Busto rastremato: fianchi stretti, spalle larghe.
    ctx.beginPath()
    ctx.moveTo(cxBusto - wFianchi / 2, bacino)
    ctx.quadraticCurveTo(cxBusto - wSpalle / 2 - W * 0.04, spalle + bustoL * 0.35, cxBusto - wSpalle / 2, spalle)
    ctx.lineTo(cxBusto + wSpalle / 2, spalle)
    ctx.quadraticCurveTo(cxBusto + wSpalle / 2 + W * 0.04, spalle + bustoL * 0.35, cxBusto + wFianchi / 2, bacino)
    ctx.closePath()
    ctx.fillStyle = maglia
    ctx.fill()

    // Numero sulla schiena, quando la si vede.
    if (guardaY < 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.font = `800 ${Math.max(6, bustoL * 0.5)}px system-ui, -apple-system, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(numeroMaglia(g)), cxBusto, spalle + bustoL * 0.52)
      ctx.textBaseline = 'alphabetic'
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.14)'
      this.rettangolo(cxBusto, spalle + bustoL * 0.14, W * 0.18, bustoL * 0.74, W * 0.07)
      ctx.fill()
    }

    // Ombra sotto le spalle: stacca il busto dalle braccia.
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    this.rettangolo(cxBusto, bacino - H * 0.03, wFianchi, H * 0.03, W * 0.06)
    ctx.fill()

    // Braccio vicino alla telecamera: davanti al busto.
    braccioInterno(1, false, ctx)

    // Collo, testa, capelli.
    const testaX = cxBusto + guardaX * W * 0.1 + inclinazione * 0.5
    const testaY = spalle - testaR * 0.78
    ctx.strokeStyle = tinta(pelle, 0.86)
    ctx.lineWidth = W * 0.2
    ctx.beginPath()
    ctx.moveTo(cxBusto, spalle)
    ctx.lineTo(testaX, testaY + testaR * 0.6)
    ctx.stroke()

    ctx.fillStyle = pelle
    ctx.beginPath()
    ctx.arc(testaX, testaY, testaR, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = capelli
    ctx.beginPath()
    if (guardaY < 0) {
      // Di spalle: si vede quasi solo la nuca.
      ctx.arc(testaX, testaY, testaR * 0.99, 0, Math.PI * 2)
    } else {
      ctx.arc(testaX, testaY - testaR * 0.18, testaR * 0.95, Math.PI * 1.04, Math.PI * 1.96)
    }
    ctx.fill()

    ctx.restore()

    if (g.comandato || opz.nomiSempre) {
      const testo = cognome(g.nome)
      ctx.font = `700 ${Math.max(9, s * 0.4)}px system-ui, -apple-system, sans-serif`
      ctx.textAlign = 'center'
      ctx.lineWidth = 3.5
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'
      // Sopra la freccia del comandato, altrimenti si sovrappongono.
      const y = piedi.y - H - s * 1.05
      ctx.strokeText(testo, piedi.x, y)
      ctx.fillStyle = g.comandato ? '#ffe86b' : '#ffffff'
      ctx.fillText(testo, piedi.x, y)
    }

    /** Un braccio: spalla → gomito → mano, con la mano guantata se è il portiere. */
    function braccioInterno(
      lato: -1 | 1,
      dietro: boolean,
      ctx2: CanvasRenderingContext2D,
    ): void {
      const spallaX = cxBusto + lato * wSpalle * 0.48
      const spallaY = spalle + bustoL * 0.08
      const bracciol = H * 0.17
      const avambraccio = H * 0.16
      // A braccia alzate le mani vanno in cielo; altrimenti oscillano al
      // contrario delle gambe, che è quello che fa sembrare vera una corsa.
      const angSpalla = bracciaAlzate ? lato * 0.5 + Math.PI * 0.86 : -passo * lato * 0.8 + lato * 0.18
      const angGomito = bracciaAlzate ? angSpalla + lato * 0.25 : angSpalla - 0.55
      const gomito = {
        x: spallaX + Math.sin(angSpalla) * bracciol,
        y: spallaY + Math.cos(angSpalla) * bracciol,
      }
      const mano = {
        x: gomito.x + Math.sin(angGomito) * avambraccio,
        y: gomito.y + Math.cos(angGomito) * avambraccio,
      }
      const scuro = dietro ? 0.74 : 1
      ctx2.strokeStyle = tinta(maglia, scuro * 0.92)
      ctx2.lineWidth = W * 0.2
      ctx2.beginPath()
      ctx2.moveTo(spallaX, spallaY)
      ctx2.lineTo(gomito.x, gomito.y)
      ctx2.stroke()

      ctx2.strokeStyle = tinta(pelle, scuro)
      ctx2.lineWidth = W * 0.17
      ctx2.beginPath()
      ctx2.moveTo(gomito.x, gomito.y)
      ctx2.lineTo(mano.x, mano.y)
      ctx2.stroke()

      if (portiere) {
        ctx2.fillStyle = tinta('#f2f4f6', scuro)
        ctx2.beginPath()
        ctx2.arc(mano.x, mano.y, W * 0.17, 0, Math.PI * 2)
        ctx2.fill()
      }
    }

    function tinta(colore: string, fattore: number): string {
      return fattore >= 0.999 ? colore : scurisci(colore, fattore)
    }
  }

  private disegnaAnelloComandato(
    pr: Proiezione,
    piedi: Vec2,
    g: PosaGiocatore,
    opz: OpzioniRender,
  ): void {
    const ctx = this.ctx
    const pulsazione = 0.9 + Math.sin(this.orologio * 5) * 0.1
    const raggio = PLAYER.radius * 1.7 * pr.scala * pulsazione
    const mio = g.team === opz.miaSquadra

    ctx.save()
    ctx.strokeStyle = mio ? 'rgba(255,224,90,0.95)' : 'rgba(255,255,255,0.55)'
    ctx.lineWidth = Math.max(2, pr.scala * 0.085)
    ctx.shadowColor = mio ? 'rgba(255,214,60,0.8)' : 'transparent'
    ctx.shadowBlur = mio ? 12 : 0
    ctx.beginPath()
    ctx.ellipse(piedi.x, piedi.y, raggio, raggio * pr.tilt, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  /** Freccia gialla sopra la testa: dice sempre chi stai comandando. */
  private disegnaFrecciaComandato(pr: Proiezione, g: PosaGiocatore): void {
    const ctx = this.ctx
    const piedi = this.p(pr, g.x, g.y)
    const s = pr.scala
    const salto = Math.sin(this.orologio * 4.5) * s * 0.06
    const base = piedi.y - 1.8 * s * FATTORE_ALTEZZA - s * 0.62 + salto
    const larghezza = s * 0.3
    const altezza = s * 0.26

    ctx.save()
    ctx.fillStyle = '#ffe05a'
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'
    ctx.lineWidth = Math.max(1, s * 0.035)
    ctx.shadowColor = 'rgba(255,214,60,0.75)'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.moveTo(piedi.x, base + altezza)
    ctx.lineTo(piedi.x - larghezza / 2, base)
    ctx.lineTo(piedi.x + larghezza / 2, base)
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.stroke()
    ctx.restore()
  }

  // ---------------------------------------------------------------- palla

  private aggiornaScia(posa: Posa, velocita: number): void {
    if (velocita > 7) {
      this.scia.push({ x: posa.bx, y: posa.by, z: posa.bz })
      if (this.scia.length > 14) this.scia.shift()
    } else if (this.scia.length > 0) {
      this.scia.shift()
    }
  }

  private disegnaScia(pr: Proiezione): void {
    if (this.scia.length < 2) return
    const ctx = this.ctx
    ctx.save()
    ctx.lineCap = 'round'
    for (let i = 1; i < this.scia.length; i++) {
      const a = this.scia[i - 1]!
      const b = this.scia[i]!
      const t = i / this.scia.length
      const s0 = this.p(pr, a.x, a.y, a.z)
      const s1 = this.p(pr, b.x, b.y, b.z)
      ctx.strokeStyle = `rgba(255,255,255,${t * 0.3})`
      ctx.lineWidth = BALL.radius * pr.scala * 1.7 * t
      ctx.beginPath()
      ctx.moveTo(s0.x, s0.y)
      ctx.lineTo(s1.x, s1.y)
      ctx.stroke()
    }
    ctx.restore()
  }

  private disegnaPalla(pr: Proiezione, x: number, y: number, z: number, velocita: number): void {
    const ctx = this.ctx
    const s = this.p(pr, x, y, z)
    const r = Math.max(3, BALL.radius * pr.scala * (1 + z * 0.06))

    if (velocita > 8) {
      const alpha = clamp((velocita - 8) / 18, 0, 0.5)
      ctx.fillStyle = `rgba(255,255,255,${alpha * 0.35})`
      ctx.beginPath()
      ctx.arc(s.x, s.y, r * 1.9, 0, Math.PI * 2)
      ctx.fill()
    }

    const grad = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 0.4, r * 0.1, s.x, s.y, r)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(1, '#c8cec8')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
    ctx.fill()

    // Pentagoni che ruotano: si capisce a occhio quanto corre la palla
    ctx.fillStyle = 'rgba(24,32,26,0.85)'
    for (let i = 0; i < 3; i++) {
      const a = this.rotazionePalla + (i * Math.PI * 2) / 3
      const d = r * 0.44
      ctx.beginPath()
      ctx.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.85, r * 0.24, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.strokeStyle = 'rgba(0,0,0,0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  private disegnaParticelle(pr: Proiezione): void {
    const ctx = this.ctx
    for (const p of this.particelle.elenco) {
      const s = this.p(pr, p.x, p.y, p.z)
      ctx.globalAlpha = clamp(p.vita / p.vitaMax, 0, 1)
      ctx.fillStyle = p.colore
      ctx.beginPath()
      ctx.arc(s.x, s.y, Math.max(1, p.raggio * pr.scala), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // ---------------------------------------------------------------- cornice

  /**
   * Il cartellino.
   *
   * Nell'essenziale l'arbitro non c'è: non ha senso far correre un pupazzo in
   * una vista dall'alto dove i calciatori sono alti mezzo centimetro. Si vede
   * il cartellino, che è la cosa che conta.
   */
  private disegnaCartellino(pr: Proiezione, dt: number): void {
    const c = this.cartellino
    if (!c) return
    c.vita -= dt
    if (c.vita <= 0) {
      this.cartellino = null
      return
    }
    const ctx = this.ctx
    const s = this.p(pr, c.x, c.y, 2.1)
    const w = pr.scala * 0.5
    const h = w * 1.45
    const sale = Math.min(1, (2.2 - c.vita) * 4)
    ctx.save()
    ctx.globalAlpha = Math.min(1, c.vita * 2)
    ctx.translate(s.x, s.y - sale * pr.scala * 0.4)
    ctx.rotate(-0.18)
    ctx.fillStyle = c.colore === 'giallo' ? '#ffd60a' : '#ff453a'
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'
    ctx.lineWidth = Math.max(1.5, pr.scala * 0.05)
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.16)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  /** Angoli appena scuriti: tiene l'occhio al centro senza che si noti. */
  private disegnaVignettatura(): void {
    const ctx = this.ctx
    const w = this.larghezza
    const h = this.altezza
    const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.78)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(1, 'rgba(0,0,0,0.42)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }

  /** Le bande nere e la scritta del replay: si deve capire che non è diretta. */
  private disegnaCornice(posa: Posa): void {
    const ctx = this.ctx
    const w = this.larghezza
    const h = this.altezza
    const banda = h * 0.055
    ctx.fillStyle = 'rgba(0,0,0,0.85)'
    ctx.fillRect(0, 0, w, banda)
    ctx.fillRect(0, h - banda, w, banda)

    // Nella banda bassa: sopra c'è il punteggio, largo quasi quanto lo schermo.
    const y = h - banda / 2
    ctx.font = `800 ${Math.max(10, banda * 0.52)}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    ctx.fillText('REPLAY', w - banda * 0.8, y + 1)
    ctx.fillStyle = '#ff453a'
    ctx.beginPath()
    ctx.arc(w - banda * 0.42, y, banda * 0.18, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillRect(0, h - banda, w * clamp(posa.avanzamento, 0, 1), 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
  }

  // ---------------------------------------------------------------- utilità

  private rettangolo(cx: number, y: number, larghezza: number, altezza: number, raggio: number): void {
    this.ctx.beginPath()
    this.ctx.roundRect(cx - larghezza / 2, y, larghezza, altezza, raggio)
  }

  private poligono(pr: Proiezione, punti: Array<[number, number]>): void {
    const ctx = this.ctx
    ctx.beginPath()
    punti.forEach(([x, y], i) => {
      const s = this.p(pr, x, y)
      if (i === 0) ctx.moveTo(s.x, s.y)
      else ctx.lineTo(s.x, s.y)
    })
    ctx.closePath()
  }

  private ellisse(pr: Proiezione, x: number, y: number, raggio: number): void {
    const c = this.p(pr, x, y)
    this.ctx.beginPath()
    this.ctx.ellipse(c.x, c.y, raggio * pr.scala, raggio * pr.scala * pr.tilt, 0, 0, Math.PI * 2)
  }
}

const FARI: Array<[number, number]> = [
  [-PITCH.halfLength * 0.72, -PITCH.halfWidth - 7.5],
  [PITCH.halfLength * 0.72, -PITCH.halfWidth - 7.5],
  [-PITCH.halfLength * 0.72, PITCH.halfWidth + 7.5],
  [PITCH.halfLength * 0.72, PITCH.halfWidth + 7.5],
]

