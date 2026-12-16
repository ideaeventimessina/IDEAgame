/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Cancellare una lega, e vedere quelle che ci sono.
 *
 * Due difetti che stavano insieme. Il primo: non c'era **nessun modo** di
 * cancellare una lega — una nata per sbaglio, o una di prova, restava lì per
 * sempre. Il secondo, scoperto mentre si sistemava il primo: l'elenco delle
 * leghe diceva il falso dopo ogni riavvio, perché le leghe stanno in una mappa
 * in memoria che si riempie solo quando qualcuno **nomina** una lega. I dati
 * non si perdevano, ma la lista era vuota — e su Replit il processo riparte a
 * ogni pubblicazione.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import {
  caricaLegheSalvate,
  elencoLeghe,
  eliminaLega,
  lega,
  legheDi,
  rinominaOvunque,
} from '../src/server/lega/lega.ts'
import { CARTELLA_DATI } from '../src/server/data/listoneSuDisco.ts'
import { creaServer } from '../src/server/app.ts'
import { creaAccessi, pulisciAccessi } from './aiuto/accessi.ts'

const NOME = 'DACANCELLARE'
const file = join(CARTELLA_DATI, `lega-${NOME}.json`)

function pulisci(): void {
  eliminaLega(NOME)
  try {
    rmSync(file)
  } catch {
    /* non c'era */
  }
}

test('una lega si cancella, e sparisce anche dal disco', () => {
  pulisci()
  const l = lega(NOME)
  l.iscrivi('Andrea')
  l.iscrivi('Ciccio')
  assert.equal(existsSync(file), true, 'la lega non è stata salvata')
  assert.ok(
    elencoLeghe().some((x) => x.nome === NOME),
    "la lega non compare nell'elenco",
  )

  const esito = eliminaLega(NOME)
  assert.equal(esito.ok, true, esito.motivo ?? '')
  assert.equal(existsSync(file), false, 'il file è rimasto sul disco')
  assert.equal(
    elencoLeghe().some((x) => x.nome === NOME),
    false,
    "la lega compare ancora nell'elenco",
  )
})

test('cancellare una lega che non esiste lo dice, invece di fingere', () => {
  pulisci()
  const esito = eliminaLega('MAI-ESISTITA-QUESTA')
  assert.equal(esito.ok, false)
  assert.match(esito.motivo ?? '', /non esiste/i)
})

test("l'elenco delle leghe non si dimentica di quelle su disco", () => {
  pulisci()
  // Si scrive il file a mano senza mai nominare la lega: è esattamente lo stato
  // in cui si trova il server appena riavviato, con le leghe già sul disco.
  writeFileSync(
    file,
    JSON.stringify({ versione: 1, membri: ['Andrea', 'Ciccio'], risultati: [], crediti: {} }),
  )
  assert.equal(
    elencoLeghe().some((x) => x.nome === NOME),
    false,
    'la prova non sta simulando niente',
  )

  caricaLegheSalvate()
  const trovata = elencoLeghe().find((x) => x.nome === NOME)
  assert.ok(trovata, "dopo il riavvio la lega è sparita dall'elenco")
  assert.equal(trovata.membri, 2, 'la lega è tornata vuota')
  pulisci()
})

test('solo chi amministra il club può cancellare una lega', async () => {
  pulisci()
  const token = creaAccessi(['Andrea', 'Ciccio'])
  lega(NOME).iscrivi('Andrea')

  const vlg = creaServer()
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port
  const url = `http://127.0.0.1:${porta}/api/lega/${NOME}`

  try {
    const senzaNiente = await fetch(url, { method: 'DELETE' })
    assert.equal(senzaNiente.status, 401, 'si cancella senza nemmeno essere entrati')

    const socio = await fetch(url, {
      method: 'DELETE',
      headers: { 'x-vlg-token': token.get('Ciccio')! },
    })
    assert.equal(socio.status, 403, 'un socio qualunque ha cancellato una lega')
    assert.equal(existsSync(file), true, 'la lega è stata cancellata lo stesso')

    const capo = await fetch(url, {
      method: 'DELETE',
      headers: { 'x-vlg-token': token.get('Andrea')! },
    })
    assert.equal(capo.status, 200, "chi amministra non è riuscito a cancellarla")
    assert.equal(existsSync(file), false, 'il file è rimasto')
  } finally {
    await vlg.chiudi()
    pulisciAccessi()
    pulisci()
  }
})

test('cambiando nome ci si porta dietro crediti, rosa e risultati', () => {
  pulisci()
  // Nomi che non usa nessun'altra prova: le leghe vivono in una cartella sola,
  // e rinominare "Andrea" qui lo rinominerebbe anche nelle leghe delle altre.
  const l = lega(NOME)
  l.iscrivi('AndreaProva')
  l.iscrivi('CiccioProva')
  l.registraRisultato('AndreaProva', 'CiccioProva', 3, 1)

  const prima = l.classifica().find((r) => r.allenatore === 'AndreaProva')
  assert.ok(prima, 'AndreaProva non è in classifica')
  const punti = prima.punti
  const crediti = prima.creditiVinti

  assert.ok(rinominaOvunque('AndreaProva', 'BomberProva') >= 1, 'nessuna lega rinominata')

  const dopo = l.classifica().find((r) => r.allenatore === 'BomberProva')
  assert.ok(dopo, 'dopo il cambio nome è sparito dalla classifica')
  assert.equal(dopo.punti, punti, 'ha perso i punti per strada')
  assert.equal(dopo.creditiVinti, crediti, 'ha perso i crediti per strada')
  assert.equal(
    l.classifica().some((r) => r.allenatore === 'AndreaProva'),
    false,
    'il vecchio nome è rimasto in classifica come un fantasma',
  )
  assert.equal(legheDi('BomberProva').includes(NOME), true)
  pulisci()
})
