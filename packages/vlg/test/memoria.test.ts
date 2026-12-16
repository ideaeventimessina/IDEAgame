/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La memoria interna.
 *
 * È la rete sotto la rete. L'archivio è una copia fuori dal disco e quando c'è
 * funziona; il problema misurato è che sulla copia **pubblicata** non c'è mai
 * stato, e tre pubblicazioni di fila hanno ripresentato il club vuoto.
 *
 * Qui si prova la cosa che non dipende da nessuno: un'istantanea versionata nel
 * repository, che la pubblicazione si porta dietro perché la pubblicazione *è*
 * il repository.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  PERCORSO_MEMORIA,
  diagnosiMemoria,
  leggiMemoria,
  ripristinaDallaMemoria,
  scriviMemoria,
} from '../src/server/data/memoria.ts'
import { CARTELLA_DATI } from '../src/server/data/listoneSuDisco.ts'

const FILE = 'lega-PROVAMEMORIA.json'
const percorso = join(CARTELLA_DATI, FILE)

/**
 * L'istantanea vera non si tocca.
 *
 * Il modulo scrive su un percorso fisso, che è **il file buono del progetto**:
 * una prova che lo sovrascrivesse e poi fallisse a metà cancellerebbe lo stato
 * del club dal repository. Si mette da parte e si rimette com'era.
 */
function conMemoriaFinta(prova: () => void): void {
  const prima = existsSync(PERCORSO_MEMORIA) ? readFileSync(PERCORSO_MEMORIA, 'utf8') : null
  try {
    prova()
  } finally {
    if (prima === null) rmSync(PERCORSO_MEMORIA, { force: true })
    else writeFileSync(PERCORSO_MEMORIA, prima)
    rmSync(percorso, { force: true })
  }
}

test("quello che c'è nell'istantanea torna sul disco", () => {
  conMemoriaFinta(() => {
    scriviMemoria({ [FILE]: { membri: ['Andrea'], crediti: { Andrea: 1000 } } }, '2026-01-01T00:00:00Z')
    rmSync(percorso, { force: true })

    const esito = ripristinaDallaMemoria()
    assert.ok(esito.rimessi.includes(FILE), `non ha rimesso ${FILE}`)
    assert.equal(esito.fatta, '2026-01-01T00:00:00Z')
    assert.deepEqual(JSON.parse(readFileSync(percorso, 'utf8')), {
      membri: ['Andrea'],
      crediti: { Andrea: 1000 },
    })
  })
})

test("l'istantanea non calpesta quello che c'è già", () => {
  conMemoriaFinta(() => {
    scriviMemoria({ [FILE]: { vecchio: true } }, '2026-01-01T00:00:00Z')

    // Sul disco c'è roba più fresca: o l'ha appena scritta il gioco, o l'ha
    // appena rimessa l'archivio. In tutti e due i casi vince lei.
    mkdirSync(CARTELLA_DATI, { recursive: true })
    writeFileSync(percorso, '{"fresco":true}')

    const esito = ripristinaDallaMemoria()
    assert.equal(esito.rimessi.includes(FILE), false, 'ha sovrascritto il file buono')
    assert.equal(readFileSync(percorso, 'utf8'), '{"fresco":true}')
  })
})

test("un'istantanea con dentro percorsi strani non esce dalla cartella", () => {
  conMemoriaFinta(() => {
    scriviMemoria(
      {
        '../fuori.json': { cattivo: true },
        'sotto/cartella.json': { cattivo: true },
        'niente.txt': { cattivo: true },
      },
      '2026-01-01T00:00:00Z',
    )
    const esito = ripristinaDallaMemoria()
    assert.deepEqual(esito.rimessi, [], 'ha scritto dove non doveva')
    assert.equal(existsSync(join(CARTELLA_DATI, '..', 'fuori.json')), false)
  })
})

test("senza istantanea non succede niente e non si lamenta", () => {
  conMemoriaFinta(() => {
    rmSync(PERCORSO_MEMORIA, { force: true })
    assert.equal(leggiMemoria(), null)
    assert.deepEqual(ripristinaDallaMemoria(), { rimessi: [], fatta: null })
  })
})

test('la diagnosi dice cosa ha in mano la macchina, e non dice i segreti', () => {
  conMemoriaFinta(() => {
    scriviMemoria({ [FILE]: { x: 1 } }, '2026-02-02T00:00:00Z')
    const d = diagnosiMemoria()

    assert.equal(d.istantanea?.fatta, '2026-02-02T00:00:00Z')
    assert.equal(d.istantanea?.file, 1)
    assert.equal(d.scrivibili.dati, true, 'non riesce a scrivere nemmeno in data/')

    // Dei segreti escono i **nomi**, mai i valori: l'indirizzo del database di
    // Replit contiene un gettone di accesso, e questa roba finisce in una
    // pagina pubblica.
    const tutto = JSON.stringify(d)
    for (const v of ['VLG_ARCHIVIO_URL', 'REPLIT_DB_URL', 'DATABASE_URL']) {
      const valore = process.env[v]
      if (valore) assert.equal(tutto.includes(valore), false, `${v} è finito nella diagnosi`)
    }
  })
})
