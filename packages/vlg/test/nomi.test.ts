/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cognome } from '../src/client/match/nomi.ts'

test('sulla maglia va il cognome, non il nome', () => {
  assert.equal(cognome('Lautaro Martinez'), 'Martinez')
  assert.equal(cognome('Mike Maignan'), 'Maignan')
})

test('i cognomi composti restano interi', () => {
  // Regressione: prendere l'ultima parola faceva diventare Di Lorenzo "Lorenzo".
  assert.equal(cognome('Giovanni Di Lorenzo'), 'Di Lorenzo')
  assert.equal(cognome('Edwin van der Sar'), 'van der Sar')
  assert.equal(cognome('Angel Di Maria'), 'Di Maria')
  assert.equal(cognome('Marten de Roon'), 'de Roon')
})

test('i nomi singoli restano come sono', () => {
  assert.equal(cognome('Dodo'), 'Dodo')
  assert.equal(cognome('  Kvaratskhelia  '), 'Kvaratskhelia')
})
