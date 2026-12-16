/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fasciaDa, normalizzaListone, type StatGrezze } from '../src/shared/dati/normalizza.ts'
import type { Ruolo } from '../src/shared/dati/serieA.ts'

let contatore = 0

/** Una riga di statistiche verosimile, che si può piegare caso per caso. */
function stat(ruolo: Ruolo, sopra: Partial<StatGrezze> = {}): StatGrezze {
  contatore++
  return {
    idProvider: contatore,
    nome: `Prova ${contatore}`,
    club: 'Squadra',
    ruolo,
    altezzaCm: 182,
    minuti: 1800,
    presenze: 22,
    voto: 6.5,
    gol: 3,
    tiri: 30,
    tiriInPorta: 12,
    passaggi: 900,
    precisionePassaggiPct: 80,
    dribblingTentati: 40,
    dribblingRiusciti: 20,
    duelli: 200,
    duelliVinti: 100,
    contrasti: 40,
    intercetti: 20,
    parate: 0,
    golSubiti: 0,
    ...sopra,
  }
}

/** Un listone finto con abbastanza gente per avere distribuzioni sensate. */
function listoneFinto(): StatGrezze[] {
  const fuori: StatGrezze[] = []
  for (let i = 0; i < 12; i++) {
    fuori.push(
      stat('P', { parate: 20 + i * 6, golSubiti: 40 - i * 2, minuti: 900 + i * 150 }),
      stat('D', { contrasti: 20 + i * 5, intercetti: 10 + i * 3, altezzaCm: 175 + i }),
      stat('C', { precisionePassaggiPct: 70 + i * 2, passaggi: 600 + i * 80 }),
      stat('A', { gol: i, tiri: 20 + i * 4, tiriInPorta: 5 + i * 3, dribblingRiusciti: 5 + i * 4 }),
    )
  }
  return fuori
}

test('gli attributi restano dentro la scala', () => {
  for (const c of normalizzaListone(listoneFinto())) {
    for (const [nome, v] of Object.entries(c.attributi)) {
      assert.ok(v >= 5 && v <= 99, `${c.nome}: ${nome} fuori scala (${v})`)
      assert.ok(Number.isInteger(v), `${c.nome}: ${nome} non è intero`)
    }
  }
})

test('i portieri parano e gli altri no', () => {
  const listone = normalizzaListone(listoneFinto())
  for (const c of listone) {
    if (c.ruolo === 'P') {
      assert.ok(c.attributi.parata >= 55, `un portiere con parata ${c.attributi.parata}`)
    } else {
      assert.ok(c.attributi.parata <= 18, `un ${c.ruolo} con parata ${c.attributi.parata}`)
    }
  }
})

test('chi para di più ha parata più alta', () => {
  const scarso = stat('P', { parate: 10, golSubiti: 50, minuti: 1800 })
  const bravo = stat('P', { parate: 120, golSubiti: 15, minuti: 1800 })
  const listone = normalizzaListone([...listoneFinto(), scarso, bravo])

  const a = listone.find((c) => c.idProvider === scarso.idProvider)!
  const b = listone.find((c) => c.idProvider === bravo.idProvider)!
  assert.ok(
    b.attributi.parata > a.attributi.parata,
    `il portiere bravo ha ${b.attributi.parata}, quello scarso ${a.attributi.parata}`,
  )
})

test('chi passa meglio ha passaggi più alti', () => {
  const impreciso = stat('C', { precisionePassaggiPct: 62, passaggi: 400 })
  const preciso = stat('C', { precisionePassaggiPct: 93, passaggi: 1800 })
  const listone = normalizzaListone([...listoneFinto(), impreciso, preciso])

  const a = listone.find((c) => c.idProvider === impreciso.idProvider)!
  const b = listone.find((c) => c.idProvider === preciso.idProvider)!
  assert.ok(b.attributi.passaggi > a.attributi.passaggi)
})

test('i giganti staccano più dei bassi', () => {
  const basso = stat('D', { altezzaCm: 168, duelli: 100, duelliVinti: 40 })
  const alto = stat('D', { altezzaCm: 196, duelli: 100, duelliVinti: 80 })
  const listone = normalizzaListone([...listoneFinto(), basso, alto])

  const a = listone.find((c) => c.idProvider === basso.idProvider)!
  const b = listone.find((c) => c.idProvider === alto.idProvider)!
  assert.ok(
    b.attributi.elevazione > a.attributi.elevazione,
    `alto ${b.attributi.elevazione} contro basso ${a.attributi.elevazione}`,
  )
})

test('il confronto è dentro il ruolo, non fra ruoli', () => {
  // Un difensore che contrasta come tutti gli altri difensori non deve
  // ritrovarsi 95 di contrasto solo perché gli attaccanti non contrastano.
  const listone = normalizzaListone(listoneFinto())
  const difensori = listone.filter((c) => c.ruolo === 'D').map((c) => c.attributi.contrasto)
  const min = Math.min(...difensori)
  const max = Math.max(...difensori)
  assert.ok(max - min > 20, `i difensori sono tutti uguali: da ${min} a ${max}`)
})

test('la fascia premia chi gioca e chi è votato bene', () => {
  assert.equal(fasciaDa(stat('A', { minuti: 2600, voto: 7.4 })), 5)
  assert.equal(fasciaDa(stat('A', { minuti: 300, voto: 6.0 })), 1)

  // A parità di voto, chi gioca di più vale di più.
  const poco = fasciaDa(stat('C', { minuti: 500, voto: 6.6 }))
  const tanto = fasciaDa(stat('C', { minuti: 2400, voto: 6.6 }))
  assert.ok(tanto > poco, `poco ${poco}, tanto ${tanto}`)
})

test('un listone senza statistiche non fa esplodere niente', () => {
  const vuoti = Array.from({ length: 6 }, () =>
    stat('C', {
      minuti: 0,
      presenze: 0,
      voto: null,
      gol: 0,
      tiri: 0,
      tiriInPorta: 0,
      passaggi: 0,
      precisionePassaggiPct: null,
      dribblingTentati: 0,
      dribblingRiusciti: 0,
      duelli: 0,
      duelliVinti: 0,
      contrasti: 0,
      intercetti: 0,
      altezzaCm: null,
    }),
  )
  const listone = normalizzaListone(vuoti)
  assert.equal(listone.length, 6)
  for (const c of listone) {
    for (const v of Object.values(c.attributi)) {
      assert.ok(Number.isFinite(v) && v >= 5, 'attributo non valido da statistiche vuote')
    }
  }
})
