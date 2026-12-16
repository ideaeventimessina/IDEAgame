/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La regia: interpolazione, nastro e replay del gol.
 *
 * Sono le prove che tengono in piedi la parte visiva senza doverla guardare.
 * Quello che conta davvero è l'ultima: **il replay non deve mai rubare un
 * istante di gioco vero**. In una partita online, perdersi il calcio d'inizio
 * dell'avversario per guardare la moviola sarebbe imperdonabile.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Regia } from '../src/client/match/regia.ts'
import { creaPartita } from '../src/shared/sim/stato.ts'
import { step } from '../src/shared/sim/step.ts'
import { inputVuoto, type Controllo, type StatoPartita } from '../src/shared/sim/types.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'
import { TICK_HZ } from '../src/shared/sim/constants.ts'

const CPU: [Controllo, Controllo] = ['cpu', 'cpu']

function partita(seme = 1): StatoPartita {
  return creaPartita({
    formazioni: { casa: formazioneDemo(0), ospite: formazioneDemo(3) },
    controllo: CPU,
    seme,
    durataTempoSec: 90,
  })
}

/**
 * Una partita che **finisce con un gol**, con la regia che l'ha seguita.
 *
 * Prima ogni prova prendeva un seme fisso e dava per scontato che lì si
 * segnasse. Poi il portiere ha imparato a uscire sui piedi, e quel seme è
 * diventato uno 0-0: quattro prove del replay rosse per un motivo che col
 * replay non c'entrava niente. Le partite finite in bianco esistono — misurato,
 * su dieci semi i gol vanno da zero a sette — quindi qui si prova finché non ne
 * esce una in cui si è segnato davvero.
 */
function partitaConGol(): { stato: StatoPartita; regia: Regia } {
  for (let seme = 1; seme <= 20; seme++) {
    const stato = partita(seme)
    const regia = new Regia(stato)
    if (finoAlGol(stato, regia)) return { stato, regia }
  }
  throw new Error('in venti partite non si è mai segnato: non è la regia, è la simulazione')
}

/** Fa girare la partita finché non si segna, tenendo la regia al passo. */
function finoAlGol(stato: StatoPartita, regia: Regia, maxTick = 40_000): boolean {
  const partenza = stato.gol[0] + stato.gol[1]
  for (let i = 0; i < maxTick; i++) {
    regia.registra(stato)
    step(stato, [inputVuoto(), inputVuoto()], CPU)
    if (stato.gol[0] + stato.gol[1] > partenza) {
      // Un giro in più: la regia scopre il gol al tick dopo, come nel ciclo vero.
      regia.registra(stato)
      return true
    }
  }
  return false
}

test('la posa segue la partita, con i nomi giusti al posto giusto', () => {
  const stato = partita()
  const regia = new Regia(stato)
  for (let i = 0; i < 120; i++) {
    regia.registra(stato)
    step(stato, [inputVuoto(), inputVuoto()], CPU)
  }

  const posa = regia.fotogramma(stato, 0)
  assert.equal(posa.giocatori.length, stato.giocatori.length)
  for (const [i, p] of posa.giocatori.entries()) {
    const g = stato.giocatori[i]!
    assert.equal(p.nome, g.scheda.nome, 'i nomi si sono mescolati')
    assert.equal(p.team, g.team)
    assert.ok(Math.abs(p.x - g.pos.x) < 0.5, 'la posa è lontana dallo stato')
  }
  assert.equal(posa.replay, false)
})

test("a metà tick la posa sta davvero in mezzo", () => {
  const stato = partita(7)
  const regia = new Regia(stato)
  for (let i = 0; i < 200; i++) {
    regia.registra(stato)
    step(stato, [inputVuoto(), inputVuoto()], CPU)
  }

  // Si congela dove sta la palla adesso, poi si guarda com'era un tick fa.
  const adesso = { x: stato.palla.pos.x, y: stato.palla.pos.y }
  const prima = regia.fotogramma(stato, 0)
  const primaX = prima.bx
  const dopo = regia.fotogramma(stato, 1)
  assert.ok(Math.abs(dopo.bx - adesso.x) < 1e-6, 'con alpha=1 non si arriva allo stato')

  const mezzo = regia.fotogramma(stato, 0.5)
  const atteso = (primaX + adesso.x) / 2
  assert.ok(Math.abs(mezzo.bx - atteso) < 1e-6, "l'interpolazione non è lineare")
})

test('il gol diventa un effetto da mostrare', () => {
  const { regia } = partitaConGol()

  const effetti = regia.raccogliEffetti()
  assert.ok(
    effetti.some((e) => e.tipo === 'gol'),
    'il gol non è arrivato al renderer',
  )
  // Svuotata: gli effetti si consumano una volta sola, altrimenti i coriandoli
  // ripartirebbero a ogni fotogramma.
  assert.equal(regia.raccogliEffetti().length, 0)
})

test('dopo il gol si rivede la moviola, e le pose vengono dal passato', () => {
  const { stato, regia } = partitaConGol()
  assert.equal(regia.inMoviola, false, 'il replay è partito prima del respiro')

  // Passa il mezzo secondo di respiro: la palla deve entrare in diretta.
  for (let i = 0; i < 40; i++) regia.aggiorna(1 / 60, true)
  assert.equal(regia.inMoviola, true, 'il replay non è mai partito')

  const inizio = regia.fotogramma(stato, 0)
  assert.equal(inizio.replay, true)
  assert.equal(inizio.segnata !== null, true, 'non si sa chi ha segnato')
  // La posa è un oggetto solo, riscritto a ogni fotogramma: si copiano i numeri,
  // non il riferimento, altrimenti si confronta una cosa con se stessa.
  const primoX = inizio.bx
  const primoAvanzamento = inizio.avanzamento

  // Mandando avanti il nastro la palla si muove: sono fotogrammi diversi, non
  // la stessa immagine congelata.
  for (let i = 0; i < 40; i++) regia.aggiorna(1 / 60, true)
  const dopo = regia.fotogramma(stato, 0)
  assert.equal(dopo.replay, true)
  assert.ok(dopo.avanzamento > primoAvanzamento, 'il replay non scorre')
  assert.ok(Math.abs(dopo.bx - primoX) > 0.01, 'il nastro è fermo')
})

test('il replay finisce da solo entro la pausa del gol', () => {
  const { regia } = partitaConGol()

  // La simulazione lascia celebrationSec più un secondo e mezzo di piazzamento.
  // Il replay deve starci dentro tutto, respiro iniziale compreso.
  let tick = 0
  while (regia.inMoviola || tick < 40) {
    regia.aggiorna(1 / 60, true)
    tick++
    assert.ok(tick < 10 * TICK_HZ, 'il replay non finisce mai')
  }
  assert.ok(tick < 4 * TICK_HZ, `il replay dura ${(tick / TICK_HZ).toFixed(1)}s: troppo`)
})

test('appena il gioco riparte il replay si taglia: non si perde un istante', () => {
  const { stato, regia } = partitaConGol()
  for (let i = 0; i < 60; i++) regia.aggiorna(1 / 60, true)
  assert.equal(regia.inMoviola, true)

  // Il gioco riparte a metà moviola.
  regia.aggiorna(1 / 60, false)
  assert.equal(regia.inMoviola, false, 'il replay è andato avanti sul gioco vero')
  assert.equal(regia.fotogramma(stato, 0).replay, false)
})

test('senza gol non si rivede niente', () => {
  const stato = partita(11)
  const regia = new Regia(stato)
  for (let i = 0; i < 600; i++) {
    regia.registra(stato)
    step(stato, [inputVuoto(), inputVuoto()], CPU)
    regia.aggiorna(1 / 60, stato.fase !== 'in_gioco')
    assert.equal(regia.inMoviola, stato.gol[0] + stato.gol[1] > 0 ? regia.inMoviola : false)
  }
})
