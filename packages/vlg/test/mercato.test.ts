/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { lega } from '../src/server/lega/lega.ts'
import { codicePartita } from '../src/shared/lega/calendario.ts'
import { statoGiornata, TAPPE } from '../src/shared/lega/giornata.ts'
import { perRuolo } from '../src/shared/dati/serieA.ts'
import { impostaIndisponibili } from '../src/shared/dati/indisponibili.ts'
import { controllaFormazione, formazioneAutomatica } from '../src/shared/lega/formazione.ts'

/**
 * Ogni prova la sua lega.
 * Le leghe restano in memoria per tutta la vita del processo: due test sullo
 * stesso nome si calpestano, e `chiudiAsta` per giunta non si lascia rifare.
 */
let contatore = 0
function nomeNuovo(): string {
  contatore++
  return `PROVAMERCATO${contatore}`
}

const creati: string[] = []

function pulisci(): void {
  for (const n of creati) {
    try {
      rmSync(`data/lega-${n}.json`)
    } catch {
      /* non c'era */
    }
  }
}

function legaPronta() {
  const nome = nomeNuovo()
  creati.push(nome)
  const l = lega(nome)
  for (const n of ['Andrea', 'Ciccio']) l.iscrivi(n)
  l.chiudiAsta(
    { Andrea: ['A-uno', 'A-due', 'A-tre'], Ciccio: ['C-uno', 'C-due', 'C-tre'] },
    { Andrea: 100, Ciccio: 50 },
  )
  return l
}

// ---------------------------------------------------------------- stagione

test('la stagione si apre solo dopo la prima asta', () => {
  const nome = nomeNuovo()
  creati.push(nome)
  const l = lega(nome)
  l.iscrivi('Andrea')
  assert.equal(l.stagioneAperta, false, 'la stagione è aperta senza asta')

  l.chiudiAsta({ Andrea: ['A-uno'] }, { Andrea: 900 })
  assert.equal(l.stagioneAperta, true)
})

test("chiudere l'asta due volte non riscrive le rose", () => {
  const l = legaPronta()
  l.chiudiAsta({ Andrea: ['ALTRO'] }, { Andrea: 0 })
  assert.deepEqual(l.rosaDi('Andrea'), ['A-uno', 'A-due', 'A-tre'])
})

// ---------------------------------------------------------------- scambi

test('uno scambio sposta calciatori e crediti', () => {
  const l = legaPronta()
  const fatto = l.eseguiScambio('Andrea', 'Ciccio', ['A-uno'], ['C-uno'], 20, 0)
  assert.equal(fatto, true)

  assert.ok(l.rosaDi('Andrea').includes('C-uno'), 'Andrea non ha ricevuto il calciatore')
  assert.ok(!l.rosaDi('Andrea').includes('A-uno'), 'Andrea ha ancora quello che ha dato')
  assert.ok(l.rosaDi('Ciccio').includes('A-uno'))
  assert.equal(l.creditiDi('Andrea'), 80, 'i 20 crediti non sono usciti')
  assert.equal(l.creditiDi('Ciccio'), 70, 'i 20 crediti non sono entrati')
})

test('le rose restano della stessa misura', () => {
  const l = legaPronta()
  // Due per uno sbilancerebbe le rose: si scambia pari per pari.
  assert.equal(l.eseguiScambio('Andrea', 'Ciccio', ['A-uno', 'A-due'], ['C-uno'], 0, 0), false)
  assert.equal(l.rosaDi('Andrea').length, 3)
  assert.equal(l.rosaDi('Ciccio').length, 3)
})

test('non si offre quello che non si ha, né i crediti che non ci sono', () => {
  const l = legaPronta()
  assert.equal(
    l.eseguiScambio('Andrea', 'Ciccio', ['NON-MIO'], ['C-uno'], 0, 0),
    false,
    'ha ceduto un calciatore che non era suo',
  )
  assert.equal(
    l.eseguiScambio('Andrea', 'Ciccio', ['A-uno'], ['C-uno'], 5000, 0),
    false,
    'ha promesso crediti che non aveva',
  )
  assert.equal(l.creditiDi('Andrea'), 100)
})

test('i crediti vinti sul campo si possono spendere al mercato', () => {
  const l = legaPronta()
  l.registraRisultato('Andrea', 'Ciccio', 2, 0)
  // 100 avanzati dall'asta + 50 di vittoria.
  assert.equal(l.creditiDi('Andrea'), 150)
  assert.equal(l.eseguiScambio('Andrea', 'Ciccio', ['A-uno'], ['C-uno'], 140, 0), true)
})

// ---------------------------------------------------------------- orari

test('la finestra del mercato è quella delle regole', () => {
  const alle = (h: number, m: number) => {
    const d = new Date()
    d.setHours(h, m, 0, 0)
    return statoGiornata(d).fase
  }
  // Alle 17:34 la giornata è già cominciata: è in corso la designazione.
  assert.equal(alle(17, 30), 'designazione')
  assert.equal(alle(17, 34), 'designazione', 'il mercato è aperto prima delle 17:35')
  assert.equal(alle(17, 35), 'mercato')
  assert.equal(alle(17, 54), 'mercato')
  assert.equal(alle(17, 55), 'formazione', 'il mercato è ancora aperto alle 17:55')
  assert.equal(alle(18, 0), 'in_campo')

  const mercato = TAPPE.find((t) => t.fase === 'mercato')!
  assert.equal(mercato.inizio, 17 * 60 + 35)
})

// ---------------------------------------------------------------- appuntamento

test('i due telefoni calcolano lo stesso codice partita', () => {
  const a = codicePartita('AMICI', 3, 'Andrea', 'Ciccio')
  const b = codicePartita(' amici ', 3, ' andrea ', 'ciccio')
  assert.equal(a, b, 'lo stesso incontro produce codici diversi')

  // Incontri diversi non si accavallano.
  assert.notEqual(a, codicePartita('AMICI', 4, 'Andrea', 'Ciccio'))
  assert.notEqual(a, codicePartita('AMICI', 3, 'Ciccio', 'Andrea'))
  assert.notEqual(a, codicePartita('ALTRA', 3, 'Andrea', 'Ciccio'))
  assert.ok(a.length <= 40)
})

// ---------------------------------------------------------------- svincolati

test('si compra uno svincolato lasciandone andare uno tuo, stesso ruolo', () => {
  const nome = nomeNuovo()
  creati.push(nome)
  const l = lega(nome)
  l.iscrivi('Andrea')

  const portieri = perRuolo('P')
  const attaccanti = perRuolo('A')
  const mio = portieri[0]!
  const libero = portieri[1]!
  const attaccante = attaccanti[0]!

  l.chiudiAsta({ Andrea: [mio.id, attaccante.id] }, { Andrea: 500 })

  // Ruolo diverso: si rifiuta, altrimenti la rosa si sbilancia.
  assert.match(
    l.acquistaSvincolato('Andrea', attaccanti[1]!.id, mio.id) ?? '',
    /ruolo per ruolo/i,
  )

  // Stesso ruolo: si fa, e costa il prezzo base.
  const prima = l.creditiDi('Andrea')
  assert.equal(l.acquistaSvincolato('Andrea', libero.id, mio.id), null)
  assert.ok(l.rosaDi('Andrea').includes(libero.id), 'il nuovo non è entrato')
  assert.ok(!l.rosaDi('Andrea').includes(mio.id), 'il vecchio non è uscito')
  assert.equal(l.creditiDi('Andrea'), prima - libero.prezzoBase)
  assert.equal(l.rosaDi('Andrea').length, 2, 'la rosa ha cambiato misura')
})

test('non si compra chi è già di qualcun altro', () => {
  const l = legaPronta()
  const suo = l.rosaDi('Ciccio')[0]!
  const mio = l.rosaDi('Andrea')[0]!
  assert.match(l.acquistaSvincolato('Andrea', suo, mio) ?? '', /già di qualcuno/i)
})

// ---------------------------------------------------------------- infortuni

test('un infortunato non si può schierare', () => {
  const rosa = [
    ...perRuolo('P').slice(0, 2),
    ...perRuolo('D').slice(0, 4),
    ...perRuolo('C').slice(0, 3),
    ...perRuolo('A').slice(0, 3),
  ]
  const undici = [rosa[0]!, rosa[2]!, rosa[6]!, rosa[9]!]
  assert.equal(controllaFormazione(undici, rosa).ok, true, 'senza infortuni deve andare')

  // Si ferma uno dei quattro.
  impostaIndisponibili(
    new Map([[rosa[9]!.id, { tipo: 'Injury', motivo: 'Knee Injury' }]]),
    new Date().toISOString(),
  )
  const esito = controllaFormazione(undici, rosa)
  assert.equal(esito.ok, false, 'ha schierato un infortunato')
  assert.match((esito as { motivo: string }).motivo, /non è disponibile/i)

  // E la formazione proposta dal gioco lo evita da sola.
  const auto = formazioneAutomatica(rosa)
  assert.ok(!auto.some((s) => s.id === rosa[9]!.id), 'lo ha proposto lo stesso')
  assert.equal(controllaFormazione(auto, rosa).ok, true)

  impostaIndisponibili(new Map(), '')
})

test('pulizia finale', () => {
  pulisci()
})
