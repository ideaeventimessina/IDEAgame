/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SNAPSHOT_EVERY } from '../src/shared/sim/constants.ts'
import { creaPartita } from '../src/shared/sim/stato.ts'
import { step } from '../src/shared/sim/step.ts'
import { inputVuoto } from '../src/shared/sim/types.ts'
import type { Controllo, Input, StatoPartita, TeamId } from '../src/shared/sim/types.ts'
import { codificaStato, applicaStato, type StatoRete } from '../src/shared/rete/protocollo.ts'
import { Predittore } from '../src/shared/rete/predizione.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'

const CONTROLLO: [Controllo, Controllo] = ['umano', 'umano']
const FORMAZIONI = { casa: formazioneDemo(0), ospite: formazioneDemo(3) }
const SEME = 90210
const DURATA = 60

function nuovaPartita(): StatoPartita {
  return creaPartita({ formazioni: FORMAZIONI, controllo: CONTROLLO, seme: SEME, durataTempoSec: DURATA })
}

/** Input finti ma deterministici: due allenatori che si muovono in modo diverso. */
function inputDiProva(team: TeamId, t: number): Input {
  const a = t * (team === 0 ? 0.07 : 0.11)
  return {
    seq: t,
    moveX: Math.cos(a),
    moveY: Math.sin(a),
    azioneA: t % 37 === 0,
    azioneB: t % 53 === 0,
    azioneC: t % 71 === 0,
    sprint: t % 11 < 5,
  }
}

/** Canale di rete finto: consegna con un ritardo fisso, misurato in tick. */
class Canale<T> {
  private coda: Array<{ arrivo: number; dato: T }> = []
  constructor(private ritardo: number) {}
  invia(ora: number, dato: T): void {
    this.coda.push({ arrivo: ora + this.ritardo, dato })
  }
  ritira(ora: number): T[] {
    const pronti = this.coda.filter((p) => p.arrivo <= ora)
    this.coda = this.coda.filter((p) => p.arrivo > ora)
    return pronti.map((p) => p.dato)
  }
  get vuoto(): boolean {
    return this.coda.length === 0
  }
}

interface Istantanea {
  ack: number
  avv: Input
  s: StatoRete
}

/**
 * Fa girare una partita in rete finta: due client che predicono, un server che
 * decide, e un ritardo di `ritardoTick` in ogni direzione.
 */
function simulaRete(ritardoTick: number, tickGiocati: number) {
  const server = nuovaPartita()
  const predittori: [Predittore, Predittore] = [
    new Predittore(nuovaPartita(), 0),
    new Predittore(nuovaPartita(), 1),
  ]

  const versoServer: [Canale<Input>, Canale<Input>] = [
    new Canale(ritardoTick),
    new Canale(ritardoTick),
  ]
  const versoClient: [Canale<Istantanea>, Canale<Istantanea>] = [
    new Canale(ritardoTick),
    new Canale(ritardoTick),
  ]

  const inputServer: [Input, Input] = [inputVuoto(), inputVuoto()]
  const ultimoSeq: [number, number] = [-1, -1]
  let eventiInviati = -1
  let rigiocoMassimo = 0

  const passoServer = (ora: number) => {
    for (const team of [0, 1] as const) {
      for (const i of versoServer[team].ritira(ora)) {
        if (i.seq <= ultimoSeq[team]) continue
        ultimoSeq[team] = i.seq
        inputServer[team] = i
      }
    }
    step(server, inputServer, CONTROLLO)

    if (server.tick % SNAPSHOT_EVERY === 0) {
      const compatto = codificaStato(server, eventiInviati)
      eventiInviati = server.tick
      for (const team of [0, 1] as const) {
        versoClient[team].invia(ora, {
          ack: ultimoSeq[team],
          avv: inputServer[team === 0 ? 1 : 0],
          s: compatto,
        })
      }
    }
  }

  const passoClient = (ora: number) => {
    for (const team of [0, 1] as const) {
      for (const snap of versoClient[team].ritira(ora)) {
        predittori[team].riconcilia(snap.ack, snap.avv, snap.s)
        rigiocoMassimo = Math.max(rigiocoMassimo, predittori[team].tickRigiocati)
      }
    }
  }

  for (let t = 0; t < tickGiocati; t++) {
    for (const team of [0, 1] as const) {
      const i = inputDiProva(team, t)
      predittori[team].avanza(i)
      versoServer[team].invia(t, i)
    }
    passoServer(t)
    passoClient(t)
  }

  // Svuotamento: nessuno manda più input, si aspetta che il server consumi
  // tutto quello che era ancora in volo.
  let t = tickGiocati
  while (!versoServer[0].vuoto || !versoServer[1].vuoto) {
    passoServer(t)
    passoClient(t)
    t++
  }

  // Ultima istantanea, consegnata a mano: da qui in poi il server non avanza più,
  // così il confronto è fra due fotografie scattate nello stesso istante.
  const finale = codificaStato(server, -1)
  for (const team of [0, 1] as const) {
    // Prima si consegna quello che era ancora per strada.
    for (const snap of versoClient[team].ritira(Infinity)) {
      predittori[team].riconcilia(snap.ack, snap.avv, snap.s)
      rigiocoMassimo = Math.max(rigiocoMassimo, predittori[team].tickRigiocati)
    }
    predittori[team].riconcilia(ultimoSeq[team], inputServer[team === 0 ? 1 : 0], finale)
  }

  return { server, predittori, rigiocoMassimo }
}

function confronta(a: StatoPartita, b: StatoPartita): void {
  const ca = codificaStato(a, Infinity)
  const cb = codificaStato(b, Infinity)
  assert.deepEqual(ca.m, cb.m, 'i dati di partita non coincidono')
  assert.deepEqual(ca.b, cb.b, 'la palla non coincide')
  assert.deepEqual(ca.g, cb.g, 'i calciatori non coincidono')
}

/**
 * Confronto con tolleranza.
 *
 * Lo stato viaggia arrotondato al decimo di millimetro: dimezza la banda, che su
 * rete mobile conta. Il prezzo è che dopo una correzione le due simulazioni non
 * sono più identiche bit per bit, ma restano incollate — ed è questo che va misurato.
 */
function confrontaVicino(a: StatoPartita, b: StatoPartita, tolleranza: number): void {
  const ca = codificaStato(a, Infinity)
  const cb = codificaStato(b, Infinity)
  assert.equal(ca.g.length, cb.g.length)

  let peggiore = 0
  for (let i = 0; i < ca.g.length; i++) {
    peggiore = Math.max(peggiore, Math.abs(ca.g[i]! - cb.g[i]!))
  }
  for (let i = 0; i < ca.b.length; i++) {
    peggiore = Math.max(peggiore, Math.abs(ca.b[i]! - cb.b[i]!))
  }
  assert.ok(
    peggiore <= tolleranza,
    `le due simulazioni si sono staccate: scarto massimo ${peggiore.toFixed(4)}`,
  )
}

test('lo stato compresso sopravvive al viaggio di andata e ritorno', () => {
  const a = nuovaPartita()
  for (let i = 0; i < 500; i++) step(a, [inputDiProva(0, i), inputDiProva(1, i)], CONTROLLO)

  const b = nuovaPartita()
  applicaStato(b, codificaStato(a, -1))
  confronta(a, b)

  // Da lì in avanti, con gli stessi input, restano incollate.
  // L'orizzonte che conta è brevissimo: il server corregge ogni 3 tick, 50ms.
  for (let i = 500; i < 503; i++) {
    const inputs: [Input, Input] = [inputDiProva(0, i), inputDiProva(1, i)]
    step(a, inputs, CONTROLLO)
    step(b, inputs, CONTROLLO)
  }
  confrontaVicino(a, b, 0.002)

  /*
    Più in là non si misura, e non è pigrizia.

    Qui c'era la pretesa che le due simulazioni reggessero due secondi *senza*
    nessuna correzione. Passava, ma era fortuna di un seme: rifatto lo stesso
    conto su cinque semi diversi, l'orizzonte andava da **un tick a duecento**.
    Contrasti, duelli aerei e uscite del portiere sono decisioni secche —
    lasciate correre senza correzione, un arrotondamento al decimo di millimetro
    prima o poi fa finire un duello dall'altra parte, e da lì i due mondi si
    separano davvero.

    Non è un difetto da chiudere: è il motivo per cui il server corregge ogni
    tre tick. Che la correzione basti lo dicono le prove qui sotto, che la
    applicano davvero con sessanta e duecento millisecondi di latenza.
  */
})

test('con 60ms di latenza i client finiscono esattamente sullo stato del server', () => {
  // 4 tick a 60Hz per verso = circa 66ms di ping.
  const { server, predittori } = simulaRete(4, 1200)
  confronta(predittori[0].stato, server)
  confronta(predittori[1].stato, server)
})

test('regge anche con 200ms di latenza', () => {
  const { server, predittori } = simulaRete(12, 1200)
  confronta(predittori[0].stato, server)
  confronta(predittori[1].stato, server)
})

test('la correzione rigioca pochi tick, non mezza partita', () => {
  const { rigiocoMassimo } = simulaRete(6, 900)
  // Al massimo il viaggio andata e ritorno più un intervallo fra istantanee.
  const tetto = 6 * 2 + SNAPSHOT_EVERY + 2
  assert.ok(
    rigiocoMassimo <= tetto,
    `troppi tick rigiocati a ogni correzione: ${rigiocoMassimo} (tetto ${tetto})`,
  )
  assert.ok(rigiocoMassimo > 0, 'la predizione non sta rigiocando nulla: qualcosa non va')
})

test('la predizione serve davvero: senza riconciliazione si divergerebbe', () => {
  // Un client che predice l'avversario come fermo, senza mai correggersi.
  const solitario = nuovaPartita()
  const server = nuovaPartita()
  for (let t = 0; t < 600; t++) {
    step(solitario, [inputDiProva(0, t), inputVuoto()], CONTROLLO)
    step(server, [inputDiProva(0, t), inputDiProva(1, t)], CONTROLLO)
  }
  const a = codificaStato(solitario, Infinity)
  const b = codificaStato(server, Infinity)
  assert.notDeepEqual(a.g, b.g, 'senza correzione gli stati dovrebbero divergere')
})
