/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AEREO, BALL, TICK_HZ } from '../src/shared/sim/constants.ts'
import { creaPartita } from '../src/shared/sim/stato.ts'
import { step } from '../src/shared/sim/step.ts'
import { inputVuoto } from '../src/shared/sim/types.ts'
import type { Controllo, Input, StatoPartita } from '../src/shared/sim/types.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'
import { codificaStato, applicaStato } from '../src/shared/rete/protocollo.ts'

const CPU: [Controllo, Controllo] = ['cpu', 'cpu']
const FERMI: [Input, Input] = [inputVuoto(), inputVuoto()]

function partita(seme: number, durataTempoSec = 180): StatoPartita {
  return creaPartita({
    formazioni: { casa: formazioneDemo(0), ospite: formazioneDemo(3) },
    controllo: CPU,
    seme,
    durataTempoSec,
  })
}

/** L'altezza massima che raggiunge un pallone lanciato con quella velocità verticale. */
function apice(vz: number): number {
  return (vz * vz) / (2 * BALL.gravity)
}

test('un cross arriva davvero all\'altezza della testa', () => {
  // Regressione: le alzate sono velocità verticali, non altezze. Con i valori
  // sbagliati il pallone si alzava di mezzo metro e il gioco aereo non partiva mai.
  const altezzaCross = apice(BALL.passLiftAlto)
  assert.ok(
    altezzaCross > AEREO.altezzaMin,
    `un cross arriva a ${altezzaCross.toFixed(2)}m, la zona di testa comincia a ${AEREO.altezzaMin}m`,
  )
  assert.ok(altezzaCross < 3.5, `cross troppo alto: ${altezzaCross.toFixed(2)}m`)

  // Anche il rilancio del portiere e la spazzata devono essere colpibili.
  assert.ok(apice(AEREO.alzataSpazzata) > AEREO.altezzaMin)

  // Il tiro invece resta raso terra, altrimenti si segna solo di testa.
  assert.ok(apice(BALL.shotLift) < 0.6, 'il tiro si alza troppo')
})

test('in partita si gioca di testa, ma non è pallavolo', () => {
  let stacchi = 0
  const partite = 6
  for (let seme = 1; seme <= partite; seme++) {
    const s = partita(seme)
    let visti = -1
    while (s.fase !== 'finita') {
      step(s, FERMI, CPU)
      for (const e of s.eventi) if (e.tick > visti && e.tipo === 'stacco') stacchi++
      visti = s.tick
    }
  }
  const perPartita = stacchi / partite
  assert.ok(perPartita >= 3, `si gioca troppo poco di testa: ${perPartita.toFixed(1)} a partita`)
  assert.ok(
    perPartita <= 45,
    `troppi colpi di testa, sembra pallavolo: ${perPartita.toFixed(1)} a partita`,
  )
})

test('dopo uno stacco la palla non è ricolpibile di testa subito', () => {
  const s = partita(31337)
  let trovato = false
  while (s.fase !== 'finita' && !trovato) {
    step(s, FERMI, CPU)
    if (s.palla.staccoFinoA > s.tick) {
      trovato = true
      const pausa = (s.palla.staccoFinoA - s.tick) / TICK_HZ
      assert.ok(pausa <= AEREO.riposoPallaSec + 0.01, `pausa troppo lunga: ${pausa}s`)
    }
  }
  assert.ok(trovato, 'in tutta la partita non è mai partito uno stacco')
})

test('chi salta più in alto vince la palla alta', () => {
  // Due avversari sullo stesso pallone: uno che stacca, uno che non stacca.
  let vinteDalSaltatore = 0
  const prove = 40

  for (let seme = 0; seme < prove; seme++) {
    const s = partita(seme + 1)
    s.fase = 'in_gioco'

    const saltatore = s.giocatori[3]! // attaccante di casa
    const scarso = s.giocatori[7]! // attaccante ospite
    saltatore.scheda = {
      ...saltatore.scheda,
      attributi: { ...saltatore.scheda.attributi, elevazione: 95, potenza: 80 },
    }
    scarso.scheda = {
      ...scarso.scheda,
      attributi: { ...scarso.scheda.attributi, elevazione: 25, potenza: 40 },
    }

    // Entrambi sotto la palla, alla stessa distanza.
    saltatore.pos = { x: 0, y: -0.4 }
    scarso.pos = { x: 0, y: 0.4 }
    saltatore.stato = 'normale'
    scarso.stato = 'normale'
    saltatore.cooldownCalcio = 0
    scarso.cooldownCalcio = 0

    s.palla.portatore = -1
    s.palla.pos = { x: 0, y: 0 }
    s.palla.vel = { x: 0, y: 0 }
    s.palla.z = (AEREO.altezzaMin + AEREO.altezzaMax) / 2
    s.palla.vz = 0
    s.palla.staccoFinoA = 0

    step(s, FERMI, CPU)
    if (s.palla.ultimoTocco === saltatore.id) vinteDalSaltatore++
  }

  // Non deve vincerle tutte — c'è un margine di caso — ma la gran parte sì.
  assert.ok(
    vinteDalSaltatore >= prove * 0.8,
    `chi salta più in alto ne ha vinte solo ${vinteDalSaltatore} su ${prove}`,
  )
})

test('il portiere in area fa sua la palla alta', () => {
  const s = partita(4242)
  s.fase = 'in_gioco'
  const portiere = s.giocatori[0]!
  portiere.stato = 'normale'
  portiere.cooldownCalcio = 0

  s.palla.portatore = -1
  s.palla.pos = { x: portiere.pos.x, y: portiere.pos.y }
  s.palla.vel = { x: 0, y: 0 }
  s.palla.z = 1.8
  s.palla.vz = 0
  s.palla.staccoFinoA = 0

  step(s, FERMI, CPU)
  assert.equal(s.palla.portatore, portiere.id, 'il portiere non ha bloccato la palla alta')
  assert.equal(s.palla.z, 0)
})

test('il tempo morto della palla sopravvive al viaggio in rete', () => {
  const a = partita(99)
  a.palla.staccoFinoA = 1234
  const b = partita(99)
  applicaStato(b, codificaStato(a, -1))
  assert.equal(b.palla.staccoFinoA, 1234)
})
