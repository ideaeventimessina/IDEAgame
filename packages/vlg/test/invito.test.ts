/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { testoInvito } from '../src/client/ui/invito.ts'

const INDIRIZZO = 'https://vlg.example.com'

test("l'invito dice cosa fare in tre passi", () => {
  const testo = testoInvito('KT47', INDIRIZZO)
  assert.ok(testo.includes(INDIRIZZO), "manca l'indirizzo dove aprire il gioco")
  assert.ok(testo.includes('KT47'), 'manca il codice della partita')
  assert.ok(testo.includes('Sfida un amico'), 'manca il pulsante da toccare')
})

test("l'invito dice anche cosa succede dopo", () => {
  // Chi lo riceve non conosce il gioco: deve sapere in cosa si sta infilando.
  const testo = testoInvito('AB23', INDIRIZZO)
  assert.match(testo, /4 contro 4/)
  assert.match(testo, /tre minuti/)
})

test("l'invito resta corto abbastanza da essere letto", () => {
  const testo = testoInvito('AB23', INDIRIZZO)
  assert.ok(testo.length < 320, `invito troppo lungo: ${testo.length} caratteri`)
  assert.ok(testo.split('\n').filter(Boolean).length <= 7)
})
