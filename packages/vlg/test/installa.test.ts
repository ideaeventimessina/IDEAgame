/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Chi vede le istruzioni per la schermata Home.
 *
 * È la porta di tutta la faccenda delle notifiche: **su iPhone gli avvisi
 * esistono solo dentro un'app installata**. Se questo riconoscimento sbaglia,
 * o si mostrano istruzioni per iPhone a chi ha un Android, oppure — molto
 * peggio — non si mostra niente a chi ha un iPhone, e quella persona non
 * riceverà mai un avviso senza capire perché.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eApple } from '../src/client/ui/installazione.ts'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const IPAD_VECCHIO =
  'Mozilla/5.0 (iPad; CPU OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1'
const IPAD_TRAVESTITO =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'

test('iPhone e iPad si riconoscono', () => {
  assert.equal(eApple(IPHONE, 5), true)
  assert.equal(eApple(IPAD_VECCHIO, 5), true)
})

test("l'iPad travestito da Mac si smaschera dal tocco", () => {
  // Gli iPad recenti si presentano identici a un Mac. L'unica differenza che
  // resta è che rispondono al tocco: senza questo controllo, chi gioca da iPad
  // non vedrebbe mai come installare l'app.
  assert.equal(eApple(IPAD_TRAVESTITO, 5), true)
})

test('un Mac vero non è un iPhone, e nemmeno un Android', () => {
  assert.equal(eApple(MAC, 0), false)
  assert.equal(eApple(ANDROID, 5), false)
})
