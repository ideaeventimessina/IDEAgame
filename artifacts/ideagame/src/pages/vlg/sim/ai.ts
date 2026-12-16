/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Intelligenza artificiale dei calciatori.
 *
 * Produce un Input identico a quello di un umano: così il motore di gioco non sa
 * (e non deve sapere) chi sta comandando un calciatore. Serve anche perché in ogni
 * partita 3 dei 4 calciatori per lato sono comunque guidati dall'IA.
 *
 * Deterministica: nessuna casualità qui dentro, così la predizione del client regge.
 */

import { AEREO, KEEPER, PITCH, PLAYER, attackDir, ownGoalX, targetGoalX } from './constants.ts'
import { clamp, dist, lerp, normalizza } from './math.ts'
import { attivo } from './stato.ts'
import type { Giocatore, Input, StatoPartita, TeamId, Vec2 } from './types.ts'
import { inputVuoto } from './types.ts'

/** Posizione base del calciatore nel "sistema d'attacco" della sua squadra. */
const SLOT_X: Record<number, number> = {
  1: -0.42, // difensore
  2: -0.02, // centrocampista
  3: 0.4, // attaccante
}
const SLOT_Y: Record<number, number> = {
  1: 0.16,
  2: -0.24,
  3: 0.1,
}

export function giocatoreDi(stato: StatoPartita, id: number): Giocatore | undefined {
  return stato.giocatori[id]
}

/** Il calciatore della squadra più vicino alla palla, portiere escluso. */
export function piuVicinoAllaPalla(stato: StatoPartita, team: TeamId): Giocatore | undefined {
  let migliore: Giocatore | undefined
  let minima = Infinity
  for (const g of stato.giocatori) {
    if (g.team !== team || g.posto === 0) continue
    if (!attivo(stato, g)) continue
    const d = dist(g.pos, stato.palla.pos)
    if (d < minima) {
      minima = d
      migliore = g
    }
  }
  return migliore
}

/** Il calciatore che l'allenatore umano sta comandando in questo istante. */
export function scegliComandato(stato: StatoPartita, team: TeamId): number {
  // Nell'extraball non c'è niente da scegliere: o corri tu, o pari tu.
  const e = stato.extraball
  if (e) return e.team === team ? e.attaccante : e.portiere

  const portatore = giocatoreDi(stato, stato.palla.portatore)
  if (portatore && portatore.team === team && portatore.posto !== 0) return portatore.id
  const vicino = piuVicinoAllaPalla(stato, team)
  return vicino ? vicino.id : team * 4 + 1
}

/** Avversario più vicino a una posizione. */
function avversarioPiuVicino(stato: StatoPartita, team: TeamId, p: Vec2): number {
  let minima = Infinity
  for (const g of stato.giocatori) {
    if (g.team === team || !attivo(stato, g)) continue
    const d = dist(g.pos, p)
    if (d < minima) minima = d
  }
  return minima
}

/** Punto dove conviene andare per intercettare la palla. */
function puntoIntercetto(stato: StatoPartita): Vec2 {
  const b = stato.palla
  return { x: b.pos.x + b.vel.x * 0.22, y: b.pos.y + b.vel.y * 0.22 }
}

function verso(da: Vec2, a: Vec2): Vec2 {
  return normalizza({ x: a.x - da.x, y: a.y - da.y })
}

function conMovimento(dir: Vec2, sprint = false): Input {
  const i = inputVuoto()
  i.moveX = dir.x
  i.moveY = dir.y
  i.sprint = sprint
  return i
}

/** Posizione che il calciatore dovrebbe tenere quando non è lui a inseguire la palla. */
function posizioneDiRuolo(stato: StatoPartita, g: Giocatore): Vec2 {
  const dir = attackDir(g.team)
  const baseX = (SLOT_X[g.posto] ?? 0) * PITCH.halfLength * dir
  const baseY = (SLOT_Y[g.posto] ?? 0) * PITCH.halfWidth

  const palla = stato.palla.pos
  // Ci si sposta verso la palla, ma senza abbandonare il proprio settore.
  const x = clamp(lerp(baseX, palla.x, 0.42), -PITCH.halfLength + 1.5, PITCH.halfLength - 1.5)
  const y = clamp(lerp(baseY, palla.y, 0.5), -PITCH.halfWidth + 1, PITCH.halfWidth - 1)
  return { x, y }
}

/**
 * Il portiere gioca sugli angoli: si mette sulla retta che unisce il centro della
 * porta alla palla, così copre lo specchio invece di inseguire la palla in orizzontale.
 */
function pensaPortiere(stato: StatoPartita, g: Giocatore): Input {
  const linea = ownGoalX(g.team)
  const palla = stato.palla.pos
  const centroPorta: Vec2 = { x: linea, y: 0 }

  // Quanto la palla è vicina alla nostra porta, da 0 (lontana) a 1 (addosso).
  const distanzaDallaPorta = dist(palla, centroPorta)
  const pericolo = clamp(1 - distanzaDallaPorta / (PITCH.length * 0.5), 0, 1)

  const versoPalla = verso(centroPorta, palla)
  let avanzata = clamp(0.75 + pericolo * KEEPER.maxAdvance, 0.75, KEEPER.maxAdvance)

  /*
    Uno contro uno: **si esce**.

    Un portiere che aspetta sulla linea uno che arriva palla al piede ha già
    perso: gli lascia tutto lo specchio e un solo istante per tuffarsi. Quando
    un avversario conduce dentro il raggio pericoloso, quindi, si va a
    prendergli la palla — che è l'unica cosa che si può fare, e infatti è quello
    che fanno i portieri veri.
  */
  const portatore = giocatoreDi(stato, stato.palla.portatore)
  const soloDavanti =
    portatore !== undefined &&
    portatore.team !== g.team &&
    dist(portatore.pos, centroPorta) < KEEPER.raggioUscitaAlta &&
    Math.abs(portatore.pos.y) < PITCH.areaHalfWidth + 1 &&
    !copertoDaUnDifensore(stato, g, portatore)
  if (soloDavanti) avanzata = KEEPER.maxAdvance
  const bersaglio: Vec2 = {
    x: linea + versoPalla.x * avanzata,
    y: clamp(versoPalla.y * avanzata, -PITCH.goalHalfWidth - 0.7, PITCH.goalHalfWidth + 0.7),
  }

  /*
    Se la palla sta arrivando, il portiere si mette **dove passerà**, non dove
    è. Sembra un dettaglio e non lo è: chi punta la palla istante per istante
    arriva sempre un fotogramma dopo, e su un tiro forte quel fotogramma è
    tutta la differenza fra la parata e il gol. Con la porta allargata, senza
    questo, il portiere sarebbe diventato un fondale.
  */
  const versoDiNoi = -attackDir(g.team)
  if (!soloDavanti && stato.palla.portatore < 0 && stato.palla.vel.x * versoDiNoi > 4) {
    const tempo = Math.abs((g.pos.x - palla.x) / stato.palla.vel.x)
    if (tempo < 1.5) {
      const dove = palla.y + stato.palla.vel.y * tempo
      bersaglio.y = clamp(dove, -PITCH.goalHalfWidth - 0.4, PITCH.goalHalfWidth + 0.4)
    }
  }

  /*
    Nell'extraball, **quando il tiro è già partito non si insegue più**.

    Fuori di qui il portiere segue la palla istante per istante, e va benissimo.
    Lì dentro però corre a tredici metri al secondo, e inseguendo la traiettoria
    tick per tick arrivava su qualunque pallone: il tiro a giro entrava
    regolarmente nello specchio — misurato, a 2,41 su una porta larga 2,70 — e
    lui ci si spostava sopra camminando. Un portiere che scivola di lato mentre
    la palla vola non è un portiere, è un tergicristallo.

    Fermo, decide un tuffo (vedi `tuffoPortiere` in step.ts) e quello lo impegna.
    Ed è lì che la curva paga: la previsione è in linea retta, quindi su un
    pallone che rientra dice "va fuori" e il tuffo non parte proprio.
  */
  const mioExtraball = stato.extraball !== null && stato.extraball.portiere === g.id
  if (mioExtraball && stato.palla.portatore < 0 && stato.palla.vel.x * versoDiNoi > 12) {
    return inputVuoto()
  }

  // In uscita si punta il portatore, non il punto geometrico: si va a chiudergli
  // il pallone sui piedi.
  const mira = soloDavanti && portatore ? portatore.pos : bersaglio
  const d = dist(g.pos, mira)
  const input = d < 0.15 ? inputVuoto() : conMovimento(verso(g.pos, mira), soloDavanti || d > 0.9)

  // Se ha la palla fra i piedi, la rilancia subito.
  if (stato.palla.portatore === g.id) {
    input.azioneA = true
  }
  return input
}

/**
 * C'è un nostro difensore addosso a chi conduce?
 *
 * Se sì il portiere resta: uscire in due sulla stessa palla vuol dire lasciare
 * la porta vuota per niente, ed è esattamente come si prende gol scaricandola
 * di lato.
 */
function copertoDaUnDifensore(stato: StatoPartita, portiere: Giocatore, chi: Giocatore): boolean {
  for (const d of stato.giocatori) {
    if (d.team !== portiere.team || d.id === portiere.id || !attivo(stato, d)) continue
    if (dist(d.pos, chi.pos) < KEEPER.coperturaDifensore) return true
  }
  return false
}

/** Il calciatore che ha la palla: tiro, passaggio o conduzione. */
function pensaPortatore(stato: StatoPartita, g: Giocatore): Input {
  const porta: Vec2 = { x: targetGoalX(g.team), y: 0 }
  const distanzaPorta = dist(g.pos, porta)
  const pressione = avversarioPiuVicino(stato, g.team, g.pos)

  // In zona tiro e non completamente murato: si calcia.
  // Il raggio è volutamente corto: da lontano si costruisce, non si spara.
  // Chi tira forte e preciso si permette di provarci da più lontano.
  const tiro = g.scheda.attributi.potenza * 0.5 + g.scheda.attributi.precisione * 0.5
  const raggioTiro = 6.5 + (tiro / 100) * 4.5
  if (distanzaPorta < raggioTiro && Math.abs(g.pos.y) < PITCH.halfWidth * 0.68) {
    const input = conMovimento(verso(g.pos, porta))
    input.azioneA = true
    return input
  }

  // Sotto pressione: si cerca il compagno più avanzato e libero.
  if (pressione < 2.0) {
    const compagno = miglioreAppoggio(stato, g)
    if (compagno) {
      const input = conMovimento(verso(g.pos, compagno.pos))
      input.azioneB = true
      return input
    }
  }

  // Altrimenti si conduce verso la porta, scansando l'avversario più vicino.
  const versoPorta = verso(g.pos, porta)
  const scarto = scartoLaterale(stato, g, versoPorta)
  const dir = normalizza({
    x: versoPorta.x + scarto.x * 0.7,
    y: versoPorta.y + scarto.y * 0.7,
  })
  return conMovimento(dir, pressione < 3.2)
}

/** Compagno meglio piazzato per ricevere un passaggio. */
function miglioreAppoggio(stato: StatoPartita, g: Giocatore): Giocatore | undefined {
  const dir = attackDir(g.team)
  let migliore: Giocatore | undefined
  let punteggioMigliore = -Infinity
  for (const c of stato.giocatori) {
    if (c.team !== g.team || c.id === g.id || c.posto === 0) continue
    const d = dist(g.pos, c.pos)
    if (d > 16 || d < 2.5) continue
    const avanzamento = (c.pos.x - g.pos.x) * dir
    const liberta = avversarioPiuVicino(stato, g.team, c.pos)
    const punteggio = avanzamento * 1.2 + liberta * 1.6 - d * 0.25
    if (punteggio > punteggioMigliore) {
      punteggioMigliore = punteggio
      migliore = c
    }
  }
  return migliore
}

/** Direzione perpendicolare per scansare l'avversario più vicino in conduzione. */
function scartoLaterale(stato: StatoPartita, g: Giocatore, versoPorta: Vec2): Vec2 {
  let vicino: Giocatore | undefined
  let minima = Infinity
  for (const a of stato.giocatori) {
    if (a.team === g.team) continue
    const d = dist(a.pos, g.pos)
    if (d < minima) {
      minima = d
      vicino = a
    }
  }
  if (!vicino || minima > 4) return { x: 0, y: 0 }

  // Perpendicolare alla direzione di attacco, dal lato opposto all'avversario.
  const perp = { x: -versoPorta.y, y: versoPorta.x }
  const versoAvversario = verso(g.pos, vicino.pos)
  const segno = perp.x * versoAvversario.x + perp.y * versoAvversario.y > 0 ? -1 : 1
  const forza = clamp(1 - minima / 4, 0, 1)
  return { x: perp.x * segno * forza, y: perp.y * segno * forza }
}

/** Il calciatore senza palla: insegue, pressa o tiene la posizione. */
function pensaSenzaPalla(stato: StatoPartita, g: Giocatore, inseguitore: boolean): Input {
  const palla = stato.palla
  const portatore = giocatoreDi(stato, palla.portatore)
  const nostraPalla = portatore !== undefined && portatore.team === g.team

  if (inseguitore && !nostraPalla) {
    const bersaglio = portatore ? portatore.pos : puntoIntercetto(stato)
    const d = dist(g.pos, bersaglio)
    const input = conMovimento(verso(g.pos, bersaglio), d > 1.6)
    // A distanza di contrasto: si prova a rubarla.
    // Il contrasto sta sul tasto A, esattamente come per chi gioca con le mani.
    if (portatore && d < PLAYER.tackleRadius + 0.3) input.azioneA = true
    // Stessa cosa per aria: sotto una palla alta ci si va su.
    if (palla.z > AEREO.altezzaMin * 0.7 && dist(g.pos, palla.pos) < AEREO.raggio + 0.6) {
      input.azioneA = true
    }
    // Palla libera vicinissima: spazzata d'istinto solo se è nella nostra metà.
    if (!portatore && d < 1.2 && (g.pos.x - ownGoalX(g.team)) * attackDir(g.team) < 6) {
      input.azioneA = true
    }
    return input
  }

  const bersaglio = posizioneDiRuolo(stato, g)
  const d = dist(g.pos, bersaglio)
  if (d < 0.6) return inputVuoto()
  return conMovimento(verso(g.pos, bersaglio), d > 6)
}

/**
 * Decide l'input di un calciatore guidato dall'IA.
 * `inseguitoreDi` indica, per ogni squadra, chi ha il compito di andare sulla palla.
 */
export function pensa(
  stato: StatoPartita,
  g: Giocatore,
  inseguitoreDi: [number, number],
): Input {
  if (g.stato === 'atterrato' || g.stato === 'esultanza') return inputVuoto()
  if (g.posto === 0) return pensaPortiere(stato, g)
  if (stato.palla.portatore === g.id) return pensaPortatore(stato, g)
  return pensaSenzaPalla(stato, g, inseguitoreDi[g.team] === g.id)
}
