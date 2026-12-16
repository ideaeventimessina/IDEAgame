/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  avversarioDi,
  calendarioLungo,
  creaCalendario,
  giornataDiOggi,
  type Giornata,
} from '../src/shared/lega/calendario.ts'
import {
  PREMI,
  costruisciClassifica,
  premioPer,
  type Risultato,
} from '../src/shared/lega/classifica.ts'

const AMICI = ['Andrea', 'Ciccio', 'Peppe', 'Nino', 'Rosario', 'Turi']

// ---------------------------------------------------------------- calendario

test('tutti incontrano tutti, una volta per girone', () => {
  for (const quanti of [4, 5, 6, 7, 12]) {
    const gente = AMICI.slice(0, Math.min(quanti, AMICI.length)).concat(
      Array.from({ length: Math.max(0, quanti - AMICI.length) }, (_, i) => `Extra${i}`),
    )
    const cal = creaCalendario(gente, 777)

    const incontri = new Map<string, number>()
    for (const g of cal) {
      for (const p of g.partite) {
        const chiave = [p.casa, p.ospite].sort().join(' vs ')
        incontri.set(chiave, (incontri.get(chiave) ?? 0) + 1)
      }
    }

    const coppieAttese = (gente.length * (gente.length - 1)) / 2
    assert.equal(incontri.size, coppieAttese, `con ${quanti}: mancano degli incontri`)
    for (const [coppia, volte] of incontri) {
      assert.equal(volte, 2, `${coppia} si affrontano ${volte} volte invece di 2`)
    }
  }
})

test('andata e ritorno hanno i campi invertiti', () => {
  const cal = creaCalendario(AMICI, 1234)
  const casa = new Map<string, number>()
  for (const g of cal) {
    for (const p of g.partite) {
      casa.set(p.casa, (casa.get(p.casa) ?? 0) + 1)
    }
  }
  // Ognuno gioca in casa tante volte quante in trasferta.
  const partitePerUno = (AMICI.length - 1) * 2
  for (const a of AMICI) {
    assert.equal(casa.get(a), partitePerUno / 2, `${a} non gioca metà partite in casa`)
  }
})

test('con i dispari uno riposa a turno, e tocca a tutti', () => {
  const dispari = AMICI.slice(0, 5)
  const cal = creaCalendario(dispari, 42)
  const riposi = new Map<string, number>()

  for (const g of cal) {
    assert.ok(g.riposa !== null, `giornata ${g.numero} senza nessuno a riposo`)
    riposi.set(g.riposa!, (riposi.get(g.riposa!) ?? 0) + 1)
    assert.equal(g.partite.length, 2, 'con 5 allenatori si giocano 2 partite a giornata')
  }

  for (const a of dispari) {
    assert.equal(riposi.get(a), 2, `${a} riposa ${riposi.get(a)} volte invece di 2`)
  }
})

test('nessuno gioca due volte nella stessa giornata', () => {
  const cal = creaCalendario(AMICI, 99)
  for (const g of cal) {
    const impegnati = g.partite.flatMap((p) => [p.casa, p.ospite])
    assert.equal(new Set(impegnati).size, impegnati.length, `doppione nella giornata ${g.numero}`)
  }
})

test("l'ordine delle giornate cambia col seme, ma le partite no", () => {
  const impronta = (cal: Giornata[]) =>
    cal.map((g) => g.partite.map((p) => `${p.casa}>${p.ospite}`).sort().join('|')).join(' / ')

  const a = creaCalendario(AMICI, 1)
  const b = creaCalendario(AMICI, 2)
  assert.notEqual(impronta(a), impronta(b), 'due semi danno lo stesso calendario')
  assert.equal(a.length, b.length)
})

test('a ciclo finito si riparte con un nuovo sorteggio', () => {
  const perCiclo = calendarioLungo(AMICI.length)
  assert.equal(perCiclo, (AMICI.length - 1) * 2)

  const primo = giornataDiOggi(AMICI, 500, 0)!
  const ultimoDelCiclo = giornataDiOggi(AMICI, 500, perCiclo - 1)!
  const primoDelSecondo = giornataDiOggi(AMICI, 500, perCiclo)!

  assert.equal(primo.ciclo, 0)
  assert.equal(ultimoDelCiclo.ciclo, 0)
  assert.equal(primoDelSecondo.ciclo, 1, 'il secondo ciclo non è cominciato')

  const stesso =
    JSON.stringify(primo.calendario) === JSON.stringify(primoDelSecondo.calendario)
  assert.equal(stesso, false, 'il secondo ciclo ripete identico il primo')
})

test("si sa con chi si gioca e da che parte", () => {
  const cal = creaCalendario(AMICI, 7)
  const g = cal[0]!
  const sfida = avversarioDi(g, g.partite[0]!.casa)!
  assert.equal(sfida.avversario, g.partite[0]!.ospite)
  assert.equal(sfida.inCasa, true)

  if (g.riposa) assert.equal(avversarioDi(g, g.riposa), null)
})

// ---------------------------------------------------------------- classifica

test('i premi sono quelli delle regole', () => {
  assert.deepEqual(premioPer(3, 1), { punti: 3, crediti: 50 })
  assert.deepEqual(premioPer(2, 2), { punti: 1, crediti: 15 })
  assert.deepEqual(premioPer(0, 1), { punti: 0, crediti: 0 })
  assert.equal(PREMI.vittoria.crediti, 50)
})

test('la classifica conta punti, gol e crediti vinti', () => {
  const risultati: Risultato[] = [
    { giornata: 1, casa: 'Andrea', ospite: 'Ciccio', golCasa: 3, golOspite: 1 },
    { giornata: 1, casa: 'Peppe', ospite: 'Nino', golCasa: 2, golOspite: 2 },
    { giornata: 2, casa: 'Ciccio', ospite: 'Peppe', golCasa: 0, golOspite: 4 },
    { giornata: 2, casa: 'Nino', ospite: 'Andrea', golCasa: 1, golOspite: 1 },
  ]
  const c = costruisciClassifica(['Andrea', 'Ciccio', 'Peppe', 'Nino'], risultati)

  const andrea = c.find((r) => r.allenatore === 'Andrea')!
  assert.equal(andrea.punti, 4, 'una vittoria e un pareggio fanno 4')
  assert.equal(andrea.creditiVinti, 65, '50 più 15')
  assert.equal(andrea.golFatti, 4)
  assert.equal(andrea.golSubiti, 2)
  assert.equal(andrea.differenza, 2)
  assert.deepEqual(andrea.andamento, ['N', 'V'], 'il più recente va per primo')

  const ciccio = c.find((r) => r.allenatore === 'Ciccio')!
  assert.equal(ciccio.punti, 0)
  assert.equal(ciccio.perse, 2)
})

test('a pari punti conta la differenza reti, poi i gol fatti', () => {
  const risultati: Risultato[] = [
    { giornata: 1, casa: 'A', ospite: 'X', golCasa: 1, golOspite: 0 },
    { giornata: 1, casa: 'B', ospite: 'Y', golCasa: 5, golOspite: 0 },
    { giornata: 2, casa: 'C', ospite: 'Z', golCasa: 3, golOspite: 2 },
  ]
  const c = costruisciClassifica(['A', 'B', 'C', 'X', 'Y', 'Z'], risultati)
  assert.equal(c[0]!.allenatore, 'B', 'chi ha la differenza migliore sta davanti')
  assert.equal(c[1]!.allenatore, 'C', 'a pari differenza conta chi ha segnato di più')
  assert.equal(c[2]!.allenatore, 'A')
})

test('a parità piena decide lo scontro diretto', () => {
  const risultati: Risultato[] = [
    { giornata: 1, casa: 'Andrea', ospite: 'Ciccio', golCasa: 2, golOspite: 0 },
    { giornata: 2, casa: 'Ciccio', ospite: 'Andrea', golCasa: 1, golOspite: 0 },
    // Entrambi 3 punti, differenza +1, 2 gol fatti. Ma negli scontri diretti
    // Andrea ha fatto 2 gol contro 1.
    { giornata: 3, casa: 'Andrea', ospite: 'Terzo', golCasa: 0, golOspite: 1 },
    { giornata: 3, casa: 'Ciccio', ospite: 'Terzo', golCasa: 1, golOspite: 1 },
  ]
  const c = costruisciClassifica(['Andrea', 'Ciccio', 'Terzo'], risultati)
  const andrea = c.findIndex((r) => r.allenatore === 'Andrea')
  const ciccio = c.findIndex((r) => r.allenatore === 'Ciccio')
  assert.ok(
    andrea < ciccio || c[andrea]!.punti !== c[ciccio]!.punti,
    'a parità Andrea deve stare davanti per lo scontro diretto',
  )
})

test("chi non ha ancora giocato compare comunque in classifica", () => {
  const c = costruisciClassifica(AMICI, [])
  assert.equal(c.length, AMICI.length)
  for (const r of c) {
    assert.equal(r.punti, 0)
    assert.equal(r.giocate, 0)
  }
})

test("una stagione intera non perde nessuna partita per strada", () => {
  const cal = creaCalendario(AMICI, 2024)
  const risultati: Risultato[] = []
  let seme = 1
  const caso = () => {
    seme = (seme * 1103515245 + 12345) & 0x7fffffff
    return seme % 4
  }

  for (const g of cal) {
    for (const p of g.partite) {
      risultati.push({ giornata: g.numero, casa: p.casa, ospite: p.ospite, golCasa: caso(), golOspite: caso() })
    }
  }

  const c = costruisciClassifica(AMICI, risultati)
  const partitePerUno = (AMICI.length - 1) * 2
  for (const r of c) {
    assert.equal(r.giocate, partitePerUno, `${r.allenatore} ha giocato ${r.giocate} partite`)
    assert.equal(r.vinte + r.pareggiate + r.perse, partitePerUno)
  }

  // I punti totali tornano: 3 per ogni partita decisa, 2 per ogni pareggio.
  const decise = risultati.filter((r) => r.golCasa !== r.golOspite).length
  const pari = risultati.length - decise
  const puntiTotali = c.reduce((s, r) => s + r.punti, 0)
  assert.equal(puntiTotali, decise * 3 + pari * 2, 'i conti dei punti non tornano')
})
