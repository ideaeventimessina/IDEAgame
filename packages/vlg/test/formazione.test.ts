/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DI_MOVIMENTO_IN_CAMPO,
  IN_CAMPO,
  controllaFormazione,
  formazioneAutomatica,
  ordinaPerIlCampo,
} from '../src/shared/lega/formazione.ts'
import { perRuolo, type Cartellino } from '../src/shared/dati/serieA.ts'
import { formazioneValida } from '../src/shared/rete/protocollo.ts'
import { creaAsta, avanza, type StatoAsta } from '../src/shared/lega/asta.ts'
import { PER_ID } from '../src/shared/dati/serieA.ts'

/** Una rosa come quella che esce dall'asta: 2 P, 4 D, 3 C, 3 A. */
function rosaDiProva(): Cartellino[] {
  return [
    ...perRuolo('P').slice(0, 2),
    ...perRuolo('D').slice(0, 4),
    ...perRuolo('C').slice(0, 3),
    ...perRuolo('A').slice(0, 3),
  ]
}

test('in campo vanno un portiere e tre di movimento', () => {
  assert.equal(IN_CAMPO, 4)
  assert.equal(DI_MOVIMENTO_IN_CAMPO, 3)

  const rosa = rosaDiProva()
  const buona = [rosa[0]!, rosa[2]!, rosa[6]!, rosa[9]!]
  assert.equal(controllaFormazione(buona, rosa).ok, true)
})

test('due portieri in campo non si possono schierare', () => {
  const rosa = rosaDiProva()
  const esito = controllaFormazione([rosa[0]!, rosa[1]!, rosa[2]!, rosa[6]!], rosa)
  assert.equal(esito.ok, false)
  assert.match((esito as { motivo: string }).motivo, /portiere solo/i)
})

test('senza portiere non si gioca', () => {
  const rosa = rosaDiProva()
  const esito = controllaFormazione([rosa[2]!, rosa[3]!, rosa[6]!, rosa[9]!], rosa)
  assert.equal(esito.ok, false)
  assert.match((esito as { motivo: string }).motivo, /Serve un portiere/i)
})

test('i tre di movimento si scelgono come si vuole', () => {
  const rosa = rosaDiProva()
  const portiere = rosa[0]!
  const treAttaccanti = perRuolo('A').slice(0, 3)
  // Tre attaccanti è una scelta legittima: scriteriata, ma legittima.
  assert.equal(controllaFormazione([portiere, ...treAttaccanti], rosa).ok, true)

  const treDifensori = perRuolo('D').slice(0, 3)
  assert.equal(controllaFormazione([portiere, ...treDifensori], rosa).ok, true)
})

test('non si può schierare chi non è in rosa', () => {
  const rosa = rosaDiProva()
  const estraneo = perRuolo('A')[9]!
  const esito = controllaFormazione([rosa[0]!, rosa[2]!, rosa[6]!, estraneo], rosa)
  assert.equal(esito.ok, false)
  assert.match((esito as { motivo: string }).motivo, /non è in rosa/i)
})

test('lo stesso calciatore non si schiera due volte', () => {
  const rosa = rosaDiProva()
  const esito = controllaFormazione([rosa[0]!, rosa[2]!, rosa[2]!, rosa[9]!], rosa)
  assert.equal(esito.ok, false)
  assert.match((esito as { motivo: string }).motivo, /due volte/i)
})

test('la formazione proposta è valida e sensata', () => {
  const rosa = rosaDiProva()
  const f = formazioneAutomatica(rosa)
  assert.equal(controllaFormazione(f, rosa).ok, true)

  // Sceglie il portiere che para di più fra i suoi.
  const portieri = rosa.filter((c) => c.ruolo === 'P')
  const migliore = [...portieri].sort((a, b) => b.attributi.parata - a.attributi.parata)[0]!
  assert.equal(f[0]!.id, migliore.id)
})

test('il portiere finisce sempre al primo posto', () => {
  const rosa = rosaDiProva()
  const disordinata = [rosa[2]!, rosa[6]!, rosa[0]!, rosa[9]!]
  const ordinata = ordinaPerIlCampo(disordinata)
  assert.equal(ordinata[0]!.ruolo, 'P')
  assert.equal(ordinata.length, 4)
})

test('il server rifiuta le formazioni sbagliate', () => {
  const rosa = rosaDiProva()
  assert.equal(formazioneValida([rosa[0]!, rosa[2]!, rosa[6]!, rosa[9]!]), true)
  // Due portieri.
  assert.equal(formazioneValida([rosa[0]!, rosa[1]!, rosa[2]!, rosa[6]!]), false)
  // Nessun portiere.
  assert.equal(formazioneValida([rosa[2]!, rosa[3]!, rosa[6]!, rosa[9]!]), false)
  // Doppione.
  assert.equal(formazioneValida([rosa[0]!, rosa[2]!, rosa[2]!, rosa[9]!]), false)
})

test('la rosa che esce dall\'asta permette sempre di schierare', () => {
  // Non basta che l'asta finisca: deve finire con rose da cui si possa
  // effettivamente comporre una formazione legale.
  const gente = Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, nome: `A${i}` }))
  const asta: StatoAsta = creaAsta(gente, 777)
  while (asta.fase !== 'finita') avanza(asta, 1000)

  for (const a of asta.allenatori) {
    const rosa = a.rosa.map((id) => PER_ID.get(id)!) as Cartellino[]
    const f = formazioneAutomatica(rosa)
    const esito = controllaFormazione(f, rosa)
    assert.equal(esito.ok, true, `${a.nome}: ${(esito as { motivo?: string }).motivo}`)
  }
})
