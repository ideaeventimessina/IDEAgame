/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * L'archivio: lo stato che sopravvive alle pubblicazioni.
 *
 * È la prova che vale più di tutte le altre messe insieme, perché il guasto che
 * previene è l'unico irreparabile: su Replit ogni pubblicazione ricostruisce il
 * disco, e con `data/` dentro il progetto sparivano utenti, inviti, leghe e
 * aste. È successo davvero, due volte, mentre si provava.
 *
 * Qui l'archivio è finto — un magazzino chiave-valore in memoria che parla lo
 * stesso HTTP di quello di Replit — così si può spegnere e riaccendere il mondo
 * senza dipendere da niente.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  archivia,
  archivioAttivo,
  comeSiChiamaLArchivio,
  comeVaLArchivio,
  copieFatte,
  dimentica,
  ripristina,
  rimettiTuttoLoStato,
  tuttoLoStato,
} from '../src/server/data/archivio.ts'
import { CARTELLA_DATI } from '../src/server/data/listoneSuDisco.ts'

/** Un magazzino chiave-valore che parla come quello di Replit. */
function magazzino(): Promise<{ server: Server; url: string; dentro: Map<string, string> }> {
  const dentro = new Map<string, string>()
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')

    if (req.method === 'GET' && url.searchParams.has('prefix')) {
      const p = url.searchParams.get('prefix')!
      res.end([...dentro.keys()].filter((k) => k.startsWith(p)).join('\n'))
      return
    }
    if (req.method === 'GET') {
      const chiave = decodeURIComponent(url.pathname.slice(1))
      const v = dentro.get(chiave)
      if (v === undefined) {
        res.statusCode = 404
        return res.end('')
      }
      return res.end(v)
    }
    if (req.method === 'DELETE') {
      dentro.delete(decodeURIComponent(url.pathname.slice(1)))
      return res.end('')
    }
    // POST: chiave=valore urlencoded
    let corpo = ''
    req.on('data', (c) => (corpo += c))
    req.on('end', () => {
      const uguale = corpo.indexOf('=')
      dentro.set(
        decodeURIComponent(corpo.slice(0, uguale)),
        decodeURIComponent(corpo.slice(uguale + 1)),
      )
      res.end('ok')
    })
  })
  return new Promise((r) =>
    server.listen(0, '127.0.0.1', () => {
      const porta = (server.address() as AddressInfo).port
      r({ server, url: `http://127.0.0.1:${porta}`, dentro })
    }),
  )
}

const FILE = 'lega-PROVAARCHIVIO.json'
const percorso = join(CARTELLA_DATI, FILE)

function pulisci(): void {
  try {
    rmSync(percorso)
  } catch {
    /* non c'era */
  }
}

async function conArchivio(
  prova: (dentro: Map<string, string>) => Promise<void>,
): Promise<void> {
  const prima = process.env.VLG_ARCHIVIO_URL
  const m = await magazzino()
  process.env.VLG_ARCHIVIO_URL = m.url
  try {
    await prova(m.dentro)
  } finally {
    if (prima === undefined) delete process.env.VLG_ARCHIVIO_URL
    else process.env.VLG_ARCHIVIO_URL = prima
    await new Promise<void>((r) => m.server.close(() => r()))
    pulisci()
  }
}

test('senza archivio il gioco funziona lo stesso, ma lo sa', () => {
  const prima = process.env.VLG_ARCHIVIO_URL
  const primaReplit = process.env.REPLIT_DB_URL
  delete process.env.VLG_ARCHIVIO_URL
  delete process.env.REPLIT_DB_URL
  try {
    assert.equal(archivioAttivo(), false)
    // Archiviare non deve lanciare: è una copia, non un obbligo.
    archivia('qualcosa.json', '{}')
  } finally {
    if (prima !== undefined) process.env.VLG_ARCHIVIO_URL = prima
    if (primaReplit !== undefined) process.env.REPLIT_DB_URL = primaReplit
  }
})

test("quello che si scrive finisce anche nell'archivio", async () => {
  await conArchivio(async (dentro) => {
    archivia(FILE, '{"membri":["Andrea"]}')
    await copieFatte()
    assert.equal(dentro.get(`vlg:dati:${FILE}`), '{"membri":["Andrea"]}')
  })
})

test('molte scritture di fila diventano una copia sola', async () => {
  await conArchivio(async (dentro) => {
    // Durante un'asta il file si riscrive a ogni rilancio: se ogni scrittura
    // fosse una richiesta, sarebbero centinaia al minuto per salvare sempre
    // l'ultimo stato.
    for (let i = 0; i < 50; i++) archivia(FILE, `{"rilancio":${i}}`)
    await copieFatte()
    assert.equal(dentro.get(`vlg:dati:${FILE}`), '{"rilancio":49}', "non è arrivato l'ultimo stato")
    assert.equal(dentro.size, 1, 'ha mandato più copie del necessario')
  })
})

test('dopo una pubblicazione il disco torna com era', async () => {
  await conArchivio(async () => {
    archivia(FILE, '{"membri":["Andrea","Ciccio"]}')
    await copieFatte()

    // La pubblicazione: il disco viene ricostruito da zero.
    pulisci()
    assert.equal(existsSync(percorso), false, 'la prova non sta simulando niente')

    const esito = await ripristina()
    assert.equal(esito.attivo, true)
    assert.ok(esito.rimessi.includes(FILE), `non ha rimesso ${FILE}: ${esito.rimessi.join(', ')}`)
    assert.equal(readFileSync(percorso, 'utf8'), '{"membri":["Andrea","Ciccio"]}')
  })
})

test('il ripristino non calpesta quello che c è già sul disco', async () => {
  await conArchivio(async () => {
    archivia(FILE, '{"vecchio":true}')
    await copieFatte()

    // Sul disco c'è una versione più fresca: è lì che si scrive per primo.
    mkdirSync(CARTELLA_DATI, { recursive: true })
    writeFileSync(percorso, '{"fresco":true}')

    await ripristina()
    assert.equal(
      readFileSync(percorso, 'utf8'),
      '{"fresco":true}',
      'ha sovrascritto il file buono con la copia vecchia',
    )
  })
})

test('una lega cancellata non torna su come uno zombie', async () => {
  await conArchivio(async (dentro) => {
    archivia(FILE, '{"membri":["Andrea"]}')
    await copieFatte()
    assert.equal(dentro.has(`vlg:dati:${FILE}`), true)

    dimentica(FILE)
    await new Promise((r) => setTimeout(r, 120))
    assert.equal(dentro.has(`vlg:dati:${FILE}`), false, 'la lega cancellata è rimasta in archivio')

    pulisci()
    const esito = await ripristina()
    assert.equal(esito.rimessi.includes(FILE), false, 'è tornata su dopo il ripristino')
  })
})

test('la copia da scaricare contiene tutto e si può rimettere', () => {
  mkdirSync(CARTELLA_DATI, { recursive: true })
  writeFileSync(percorso, '{"membri":["Andrea"],"crediti":{"Andrea":1000}}')

  const copia = tuttoLoStato()
  assert.ok(copia[FILE], 'la copia non contiene la lega')

  pulisci()
  assert.equal(existsSync(percorso), false)

  const scritti = rimettiTuttoLoStato(copia)
  assert.ok(scritti.includes(FILE))
  assert.deepEqual(JSON.parse(readFileSync(percorso, 'utf8')), {
    membri: ['Andrea'],
    crediti: { Andrea: 1000 },
  })
  pulisci()
})

test('una copia con dentro percorsi strani non esce dalla cartella', () => {
  const scritti = rimettiTuttoLoStato({
    '../fuori.json': { cattivo: true },
    'sotto/cartella.json': { cattivo: true },
    'niente.txt': { cattivo: true },
  })
  assert.deepEqual(scritti, [], 'ha scritto dove non doveva')
  assert.equal(existsSync(join(CARTELLA_DATI, '..', 'fuori.json')), false)
})

test("un archivio che smette di funzionare non resta in silenzio", async () => {
  const prima = process.env.VLG_ARCHIVIO_URL
  // Un indirizzo che non risponde: è quello che succede su Replit quando il
  // gettone dentro l'URL scade — dopo ottant'ore, senza nessun avviso.
  process.env.VLG_ARCHIVIO_URL = 'http://127.0.0.1:1'
  try {
    assert.equal(comeVaLArchivio().rotto, false, 'si lamenta prima ancora di provarci')
    archivia('lega-MORTA.json', '{}')
    await copieFatte()

    const stato = comeVaLArchivio()
    assert.equal(stato.rotto, true, 'la copia è fallita e nessuno lo dice')
    assert.ok(stato.copieFallite >= 1)
    assert.ok(stato.ultimoErrore, 'non dice nemmeno perché')
  } finally {
    if (prima === undefined) delete process.env.VLG_ARCHIVIO_URL
    else process.env.VLG_ARCHIVIO_URL = prima
  }
})

/**
 * Quale magazzino si sceglie, e in che ordine.
 *
 * L'ordine non è un dettaglio: è la cosa che ci è costata tre pubblicazioni.
 * Cercavamo `REPLIT_DB_URL`, che alle distribuzioni Reserved VM non arriva
 * mai — limite di piattaforma, non configurazione sbagliata — mentre
 * `DATABASE_URL` era già lì, iniettato da Replit sia nel laboratorio sia nella
 * copia pubblicata, e nessuno lo guardava.
 */
test('con DATABASE_URL si usa Postgres, e viene prima del database di Replit', () => {
  const prima = {
    a: process.env.VLG_ARCHIVIO_URL,
    p: process.env.DATABASE_URL,
    r: process.env.REPLIT_DB_URL,
  }
  try {
    delete process.env.VLG_ARCHIVIO_URL
    process.env.DATABASE_URL = 'postgres://finto/vlg'
    process.env.REPLIT_DB_URL = 'http://127.0.0.1:1'
    assert.equal(archivioAttivo(), true)
    assert.equal(comeSiChiamaLArchivio(), 'Postgres (DATABASE_URL)')

    // E la nostra variabile scavalca quella iniettata da Replit, che punta al
    // database di sviluppo e dalla distribuzione non si raggiunge.
    process.env.VLG_POSTGRES_URL = 'postgres://vero/vlg'
    assert.equal(comeSiChiamaLArchivio(), 'Postgres (VLG_POSTGRES_URL)')
    delete process.env.VLG_POSTGRES_URL

    // Ma quello indicato a mano scavalca tutti: serve a poter scegliere, e
    // serve alle prove, che altrimenti scriverebbero in un database vero.
    process.env.VLG_ARCHIVIO_URL = 'http://127.0.0.1:2'
    assert.equal(comeSiChiamaLArchivio(), 'VLG_ARCHIVIO_URL')
  } finally {
    for (const [k, v] of [
      ['VLG_ARCHIVIO_URL', prima.a],
      ['DATABASE_URL', prima.p],
      ['REPLIT_DB_URL', prima.r],
    ] as const) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
})

test('riscrivere lo stesso contenuto non sveglia il magazzino', async () => {
  await conArchivio(async (dentro) => {
    // Il Postgres di produzione si paga a ore di calcolo e si addormenta quando
    // nessuno lo tocca: ogni copia è una sveglia. Mezzo server risalva il
    // proprio file dopo operazioni che non hanno cambiato niente, e pagare per
    // riscrivere byte identici è il modo più stupido di spendere.
    archivia(FILE, '{"membri":["Andrea"]}')
    await copieFatte()
    assert.equal(dentro.size, 1)

    const quante = dentro.size
    const primaDelle20 = comeVaLArchivio().copieRiuscite
    for (let i = 0; i < 20; i++) archivia(FILE, '{"membri":["Andrea"]}')
    await copieFatte()
    assert.equal(dentro.size, quante, 'ha rispedito roba identica')
    assert.equal(
      comeVaLArchivio().copieRiuscite - primaDelle20,
      0,
      'ha svegliato il magazzino per riscrivere byte identici',
    )

    // Ma appena cambia davvero, riparte.
    archivia(FILE, '{"membri":["Andrea","Ciccio"]}')
    await copieFatte()
    assert.equal(dentro.get(`vlg:dati:${FILE}`), '{"membri":["Andrea","Ciccio"]}')
  })
})

test("all'avvio si sa se il magazzino ha risposto, anche senza nessuno iscritto", async () => {
  // L'ambiguità che questa prova chiude ci è costata una pubblicazione: con il
  // club vuoto non si scrive niente, quindi «zero copie fallite» poteva voler
  // dire «funziona» oppure «non ci ha ancora provato».
  await conArchivio(async () => {
    const esito = await ripristina()
    assert.equal(esito.attivo, true)
    assert.equal(comeVaLArchivio().allAvvio, 'ok')
    assert.equal(comeVaLArchivio().rotto, false)
  })

  // E se il magazzino non risponde, lo dice — sempre senza aver scritto niente.
  const prima = process.env.VLG_ARCHIVIO_URL
  process.env.VLG_ARCHIVIO_URL = 'http://127.0.0.1:1'
  try {
    await ripristina()
    const stato = comeVaLArchivio()
    assert.notEqual(stato.allAvvio, 'ok', 'non si è accorto che il magazzino è muto')
    assert.equal(stato.rotto, true, 'un magazzino che non risponde deve risultare rotto')
  } finally {
    if (prima === undefined) delete process.env.VLG_ARCHIVIO_URL
    else process.env.VLG_ARCHIVIO_URL = prima
  }
})

test("all'avvio si conta cosa c'è davvero nel magazzino", () => {
  /*
    L'unica misura che dice davvero se lo stato è al sicuro. Fin qui si
    ragionava per indizi — nessun errore, quindi funziona — e per tre volte
    l'indizio ha mentito: non ci aveva ancora provato, puntava a un database
    irraggiungibile, l'archivio non c'era. Un numero non mente.
  */
  return conArchivio(async () => {
    archivia(FILE, '{"membri":["Andrea"]}')
    archivia('lega-ALTRA.json', '{"membri":["Ciccio"]}')
    await copieFatte()

    await ripristina()
    assert.equal(comeVaLArchivio().chiaviTrovate, 2, 'non ha contato quello che ha trovato')
  })
})
