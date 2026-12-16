/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BALL, PITCH, TICK_HZ } from '../src/shared/sim/constants.ts'
import { creaPartita } from '../src/shared/sim/stato.ts'
import { attivo, step } from '../src/shared/sim/step.ts'
import { inputVuoto } from '../src/shared/sim/types.ts'
import type { Controllo, Input, StatoPartita } from '../src/shared/sim/types.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'

const CPU: [Controllo, Controllo] = ['cpu', 'cpu']
const FERMI: [Input, Input] = [inputVuoto(), inputVuoto()]

function partitaDiProva(seme: number, durataTempoSec = 60): StatoPartita {
  return creaPartita({
    formazioni: { casa: formazioneDemo(0), ospite: formazioneDemo(3) },
    controllo: CPU,
    seme,
    durataTempoSec,
  })
}

/** Stessa identica formazione da entrambe le parti: isola il motore dalle rose. */
function partitaSpecchio(seme: number, durataTempoSec: number): StatoPartita {
  return creaPartita({
    formazioni: { casa: formazioneDemo(0), ospite: formazioneDemo(0) },
    controllo: CPU,
    seme,
    durataTempoSec,
  })
}

/** Fa girare la partita fino alla fine, con un tetto di sicurezza sui tick. */
function giocaFinoAllaFine(stato: StatoPartita, tickMassimi = 600 * TICK_HZ): number {
  let tick = 0
  while (stato.fase !== 'finita' && tick < tickMassimi) {
    step(stato, FERMI, CPU)
    tick++
  }
  return tick
}

test('la partita arriva alla fine e passa dal secondo tempo', () => {
  const stato = partitaDiProva(12345, 20)
  giocaFinoAllaFine(stato)
  assert.equal(stato.fase, 'finita')
  assert.equal(stato.tempo, 2)
})

test('nessuno esce dal campo e non compaiono NaN', () => {
  const stato = partitaDiProva(777, 30)
  const limiteX = PITCH.halfLength + 0.5
  const limiteY = PITCH.halfWidth + 0.5

  while (stato.fase !== 'finita') {
    step(stato, FERMI, CPU)
    for (const g of stato.giocatori) {
      assert.ok(Number.isFinite(g.pos.x) && Number.isFinite(g.pos.y), 'posizione non finita')
      // Chi non sta giocando questo tick sta legittimamente fuori: un espulso
      // dietro la propria porta, o i sei che durante un extraball guardano da
      // bordo campo. Il vincolo è su chi il campo ce l'ha sotto i piedi.
      if (!attivo(stato, g)) continue
      assert.ok(Math.abs(g.pos.x) <= limiteX, `${g.scheda.nome} fuori dal campo in x`)
      assert.ok(Math.abs(g.pos.y) <= limiteY, `${g.scheda.nome} fuori dal campo in y`)
    }
    const b = stato.palla
    assert.ok(Number.isFinite(b.pos.x) && Number.isFinite(b.pos.y) && Number.isFinite(b.z))
    assert.ok(b.z >= 0, 'palla sotto il livello del campo')
    assert.ok(Math.hypot(b.vel.x, b.vel.y) <= BALL.maxSpeed + 0.001, 'palla oltre la velocità massima')
  }
})

test('la simulazione è deterministica a parità di seme', () => {
  const a = partitaDiProva(4242, 30)
  const b = partitaDiProva(4242, 30)
  giocaFinoAllaFine(a)
  giocaFinoAllaFine(b)
  assert.deepEqual(a.gol, b.gol)
  assert.deepEqual(
    a.giocatori.map((g) => [g.pos.x, g.pos.y]),
    b.giocatori.map((g) => [g.pos.x, g.pos.y]),
  )
})

test('semi diversi producono partite diverse', () => {
  const a = partitaDiProva(1, 30)
  const b = partitaDiProva(999, 30)
  giocaFinoAllaFine(a)
  giocaFinoAllaFine(b)
  const stessaPosizione =
    a.giocatori[3]!.pos.x === b.giocatori[3]!.pos.x &&
    a.giocatori[3]!.pos.y === b.giocatori[3]!.pos.y
  assert.equal(stessaPosizione, false)
})

test('il punteggio è da partita vera, non da flipper', () => {
  const partite = 12
  let gol = 0
  for (let seme = 1; seme <= partite; seme++) {
    const stato = partitaDiProva(seme, 180)
    giocaFinoAllaFine(stato)
    gol += stato.gol[0] + stato.gol[1]
  }
  const media = gol / partite
  assert.ok(media >= 2, `si segna troppo poco: ${media.toFixed(1)} gol a partita`)
  assert.ok(media <= 9, `si segna troppo: ${media.toFixed(1)} gol a partita`)
})

test('il motore non favorisce nessuna delle due metà campo', () => {
  // Con rose identiche l'unica differenza possibile è il motore stesso.
  const partite = 30
  let casa = 0
  let ospite = 0
  for (let seme = 1; seme <= partite; seme++) {
    const stato = partitaSpecchio(seme, 180)
    giocaFinoAllaFine(stato)
    casa += stato.gol[0]
    ospite += stato.gol[1]
  }
  const quotaCasa = casa / (casa + ospite)
  assert.ok(
    quotaCasa > 0.38 && quotaCasa < 0.62,
    `una metà campo è avvantaggiata: casa ${casa}, ospite ${ospite}`,
  )
})

test('i contrasti avvengono davvero', () => {
  // Regressione: spostando il contrasto sul tasto A l'IA era rimasta sul tasto B,
  // e per un po' nessun avversario è più riuscito a rubare palla.
  let contrasti = 0
  for (const seme of [7, 8, 9]) {
    const stato = partitaDiProva(seme, 120)
    let visti = -1
    while (stato.fase !== 'finita') {
      step(stato, FERMI, CPU)
      for (const e of stato.eventi) {
        if (e.tick > visti && e.tipo === 'contrasto') contrasti++
      }
      visti = stato.tick
    }
  }
  assert.ok(contrasti >= 10, `troppo pochi contrasti riusciti in 3 partite: ${contrasti}`)
})

test('la palla cambia padrone durante la partita', () => {
  const stato = partitaDiProva(31337, 45)
  const portatori = new Set<number>()
  while (stato.fase !== 'finita') {
    step(stato, FERMI, CPU)
    if (stato.palla.portatore >= 0) portatori.add(stato.palla.portatore)
  }
  assert.ok(portatori.size >= 4, `la palla è passata da troppo pochi piedi: ${portatori.size}`)
})

/**
 * La linea è la linea anche con la palla al piede.
 *
 * Era il difetto che si vedeva giocando: entravi in porta palleggiando, sbattevi
 * contro la riga e non succedeva niente; il gol arrivava due secondi dopo,
 * quando perdevi il pallone per un motivo qualunque.
 */
test('chi entra in porta con la palla al piede segna subito', () => {
  const stato = partitaDiProva(5, 60)
  // Si porta un attaccante di casa davanti alla porta avversaria, palla al piede,
  // e gli si fa fare l'ultimo mezzo metro.
  const attaccante = stato.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  // Il portiere avversario si toglie di mezzo: da quando esce sui piedi, questa
  // prova finirebbe per misurare lui. Qui si misura la linea — che la palla
  // oltre la riga sia gol **subito**, anche condotta.
  stato.giocatori.find((g) => g.team === 1 && g.posto === 0)!.fuoriFinoA = stato.tick + 1_000_000
  stato.fase = 'in_gioco'
  stato.tickAttesa = 0
  attaccante.pos.x = PITCH.halfLength - 0.9
  attaccante.pos.y = 0
  attaccante.angolo = 0
  stato.palla.portatore = attaccante.id
  stato.palla.ultimoTocco = attaccante.id
  stato.palla.pos.x = attaccante.pos.x + 0.5
  stato.palla.pos.y = 0
  stato.palla.z = 0

  let quandoHaSegnato = -1
  for (let t = 0; t < 30; t++) {
    step(stato, FERMI, CPU)
    if (stato.gol[0] === 1) {
      quandoHaSegnato = t
      break
    }
  }
  assert.notEqual(quandoHaSegnato, -1, 'il pallone è entrato e non è stato dato gol')
  assert.ok(
    quandoHaSegnato < 10,
    `gol dato dopo ${quandoHaSegnato} tick: troppo tardi, si deve sentire subito`,
  )
})

test('il portiere che tiene la palla sulla linea non fa autogol', () => {
  const stato = partitaDiProva(6, 60)
  const portiere = stato.giocatori.find((g) => g.team === 0 && g.posto === 0)!
  stato.fase = 'in_gioco'
  stato.tickAttesa = 0
  // Sulla propria linea, girato verso la propria porta: il caso peggiore.
  portiere.pos.x = -PITCH.halfLength + 0.3
  portiere.pos.y = 0
  portiere.angolo = Math.PI
  stato.palla.portatore = portiere.id
  stato.palla.ultimoTocco = portiere.id
  // La palla la piazza la simulazione, mezzo metro davanti a dove guarda: qui
  // interessa proprio quel mezzo metro, che finisce oltre la linea.
  stato.palla.pos.x = portiere.pos.x
  stato.palla.pos.y = 0
  stato.palla.z = 0

  for (let t = 0; t < 30; t++) {
    step(stato, FERMI, CPU)
    assert.equal(stato.gol[1], 0, `autogol del portiere al tick ${t}`)
  }
})

test('la palla condotta non entra dentro le sponde', () => {
  const stato = partitaDiProva(8, 60)
  const g = stato.giocatori.find((x) => x.team === 0 && x.posto === 2)!
  stato.fase = 'in_gioco'
  stato.tickAttesa = 0
  // Addosso alla sponda lunga, girato verso il muro.
  g.pos.x = 0
  g.pos.y = PITCH.halfWidth - 0.5
  g.angolo = Math.PI / 2
  stato.palla.portatore = g.id
  stato.palla.pos.x = 0
  stato.palla.pos.y = g.pos.y + 0.5
  stato.palla.z = 0

  for (let t = 0; t < 20; t++) step(stato, FERMI, CPU)
  assert.ok(
    Math.abs(stato.palla.pos.y) <= PITCH.halfWidth - BALL.radius + 1e-6,
    `la palla è finita a y=${stato.palla.pos.y.toFixed(2)}, dentro il muro`,
  )
})
