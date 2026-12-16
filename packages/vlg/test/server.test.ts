/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import WebSocket from 'ws'
import { creaServer } from '../src/server/app.ts'
import { codificaInput, VERSIONE_PROTOCOLLO } from '../src/shared/rete/protocollo.ts'
import type { DalServer } from '../src/shared/rete/protocollo.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'
import { inputVuoto } from '../src/shared/sim/types.ts'
import { creaAccessi, pulisciAccessi } from './aiuto/accessi.ts'

/** Un client di prova: si collega, tiene i messaggi ricevuti e sa aspettarne uno. */
class ClientDiProva {
  readonly ricevuti: DalServer[] = []
  private ws: WebSocket
  private attese: Array<{ tipo: string; risolvi: (m: DalServer) => void }> = []

  constructor(porta: number, token = '') {
    this.ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`)
    // Ci si presenta appena aperto: senza token il server non ascolta.
    this.ws.on('open', () => {
      if (token) this.ws.send(JSON.stringify({ t: 'accedi', token }))
    })
    this.ws.on('message', (dati) => {
      const m = JSON.parse(String(dati)) as DalServer
      this.ricevuti.push(m)
      for (let i = this.attese.length - 1; i >= 0; i--) {
        if (this.attese[i]!.tipo === m.t) {
          this.attese.splice(i, 1)[0]!.risolvi(m)
        }
      }
    })
  }

  aperta(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve()
    return new Promise((r) => this.ws.once('open', () => r()))
  }

  aspetta<T extends DalServer['t']>(tipo: T, msMax = 5000): Promise<Extract<DalServer, { t: T }>> {
    const gia = this.ricevuti.find((m) => m.t === tipo)
    if (gia) return Promise.resolve(gia as Extract<DalServer, { t: T }>)
    return new Promise((risolvi, rifiuta) => {
      const timer = setTimeout(() => rifiuta(new Error(`nessun messaggio "${tipo}" entro ${msMax}ms`)), msMax)
      this.attese.push({
        tipo,
        risolvi: (m) => {
          clearTimeout(timer)
          risolvi(m as Extract<DalServer, { t: T }>)
        },
      })
    })
  }

  entra(partita: string, _nome: string, indiceFormazione = 0): void {
    // Il nome non si manda più: lo sa il server dalla sessione.
    this.ws.send(
      JSON.stringify({
        t: 'entra',
        versione: VERSIONE_PROTOCOLLO,
        partita,
        formazione: formazioneDemo(indiceFormazione),
      }),
    )
  }

  mandaInput(seq: number): void {
    this.ws.send(JSON.stringify({ t: 'input', i: codificaInput({ ...inputVuoto(seq), moveX: 1 }) }))
  }

  chiudi(): void {
    this.ws.close()
  }
}

/** Gli allenatori dei test, registrati in catena a ogni prova. */
let token = new Map<string, string>()
const gettone = (nome: string) => token.get(nome) ?? ''

async function conServer(prova: (porta: number) => Promise<void>): Promise<void> {
  token = creaAccessi(['Andrea', 'Ciccio', 'Terzo', 'Estraneo1', 'Estraneo2'])
  const vlg = creaServer({ durataTempoSec: 20 })
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port
  try {
    await prova(porta)
  } finally {
    await vlg.chiudi()
    pulisciAccessi()
  }
}

test('due client entrano nella stessa stanza e la partita parte', async () => {
  await conServer(async (porta) => {
    const casa = new ClientDiProva(porta, gettone('Andrea'))
    const ospite = new ClientDiProva(porta, gettone('Ciccio'))
    await Promise.all([casa.aperta(), ospite.aperta()])

    casa.entra('PROVA1', 'Andrea')
    const attesa = await casa.aspetta('attesa')
    assert.match(attesa.messaggio, /avversario/i)

    ospite.entra('PROVA1', 'Ciccio', 3)

    const benvenutoCasa = await casa.aspetta('benvenuto')
    const benvenutoOspite = await ospite.aspetta('benvenuto')
    assert.equal(benvenutoCasa.team, 0)
    assert.equal(benvenutoOspite.team, 1)
    assert.deepEqual(benvenutoCasa.nomi, ['Andrea', 'Ciccio'])
    assert.equal(benvenutoCasa.seme, benvenutoOspite.seme)

    await casa.aspetta('via')
    await ospite.aspetta('via')

    casa.chiudi()
    ospite.chiudi()
  })
})

test('le istantanee arrivano e la partita avanza', async () => {
  await conServer(async (porta) => {
    const casa = new ClientDiProva(porta, gettone('Andrea'))
    const ospite = new ClientDiProva(porta, gettone('Ciccio'))
    await Promise.all([casa.aperta(), ospite.aperta()])
    casa.entra('PROVA2', 'Andrea')
    ospite.entra('PROVA2', 'Ciccio', 3)
    await casa.aspetta('via')

    for (let seq = 0; seq < 30; seq++) casa.mandaInput(seq)

    const primo = await casa.aspetta('snap')
    await new Promise((r) => setTimeout(r, 500))

    const istantanee = casa.ricevuti.filter((m) => m.t === 'snap')
    assert.ok(istantanee.length > 5, `troppe poche istantanee: ${istantanee.length}`)

    const ultimo = istantanee[istantanee.length - 1]!
    assert.equal(ultimo.t, 'snap')
    if (ultimo.t !== 'snap' || primo.t !== 'snap') return

    // Il tick della partita è andato avanti.
    assert.ok(ultimo.s.m[0]! > primo.s.m[0]!, 'la partita non sta avanzando')
    // Il server conferma di aver ricevuto i nostri input.
    assert.equal(ultimo.ack, 29)

    casa.chiudi()
    ospite.chiudi()
  })
})

test('un terzo allenatore non entra in una partita già al completo', async () => {
  await conServer(async (porta) => {
    const casa = new ClientDiProva(porta, gettone('Andrea'))
    const ospite = new ClientDiProva(porta, gettone('Ciccio'))
    const intruso = new ClientDiProva(porta, gettone('Terzo'))
    await Promise.all([casa.aperta(), ospite.aperta(), intruso.aperta()])

    casa.entra('PROVA3', 'Andrea')
    ospite.entra('PROVA3', 'Ciccio', 3)
    await casa.aspetta('via')

    intruso.entra('PROVA3', 'Terzo', 1)
    const errore = await intruso.aspetta('errore')
    assert.match(errore.messaggio, /due allenatori/i)

    casa.chiudi()
    ospite.chiudi()
    intruso.chiudi()
  })
})

test('una formazione sbagliata viene rifiutata', async () => {
  await conServer(async (porta) => {
    const c = new ClientDiProva(porta, gettone('Andrea'))
    await c.aperta()
    // Formazione con un solo calciatore: il server deve dire di no.
    ;(c as unknown as { ws: WebSocket }).ws.send(
      JSON.stringify({
        t: 'entra',
        versione: VERSIONE_PROTOCOLLO,
        partita: 'PROVA4',
        formazione: [formazioneDemo(0)[0]],
      }),
    )
    const errore = await c.aspetta('errore')
    assert.match(errore.messaggio, /formazione/i)
    c.chiudi()
  })
})

test('chi cade dalla linea rientra e può giocare di nuovo', async () => {
  await conServer(async (porta) => {
    const casa = new ClientDiProva(porta, gettone('Andrea'))
    const ospite = new ClientDiProva(porta, gettone('Ciccio'))
    await Promise.all([casa.aperta(), ospite.aperta()])
    casa.entra('RIENTRO', 'Andrea')
    ospite.entra('RIENTRO', 'Ciccio', 3)
    await casa.aspetta('via')

    ospite.chiudi()
    await casa.aspetta('avversario')

    // Stesso nome, nuova connessione: il server deve restituire lo stesso posto.
    const tornato = new ClientDiProva(porta, gettone('Ciccio'))
    await tornato.aperta()
    tornato.entra('RIENTRO', 'Ciccio', 3)

    const benvenuto = await tornato.aspetta('benvenuto')
    assert.equal(benvenuto.team, 1, 'gli è stata data la squadra sbagliata')

    // Senza il "via" il client resterebbe a guardare senza poter muovere nulla.
    await tornato.aspetta('via')

    // E le istantanee ricominciano ad arrivargli.
    await tornato.aspetta('snap')

    casa.chiudi()
    tornato.chiudi()
  })
})

test('chi crea la partita può cadere e rientrare mentre aspetta', async () => {
  await conServer(async (porta) => {
    const casa = new ClientDiProva(porta, gettone('Andrea'))
    await casa.aperta()
    casa.entra('ATTESA1', 'Andrea')
    await casa.aspetta('attesa')

    // Sul telefono basta passare su WhatsApp per mandare il codice.
    casa.chiudi()
    await new Promise((r) => setTimeout(r, 120))

    const tornato = new ClientDiProva(porta, gettone('Ciccio'))
    await tornato.aperta()
    tornato.entra('ATTESA1', 'Andrea')
    // Deve ritrovare la stanza in attesa, non restare muto.
    await tornato.aspetta('attesa')

    const ospite = new ClientDiProva(porta, gettone('Ciccio'))
    await ospite.aperta()
    ospite.entra('ATTESA1', 'Ciccio', 3)

    const benvenuto = await tornato.aspetta('benvenuto')
    assert.equal(benvenuto.team, 0)
    await tornato.aspetta('via')

    tornato.chiudi()
    ospite.chiudi()
  })
})

test("l'avversario che cade dalla linea viene segnalato", async () => {
  await conServer(async (porta) => {
    const casa = new ClientDiProva(porta, gettone('Andrea'))
    const ospite = new ClientDiProva(porta, gettone('Ciccio'))
    await Promise.all([casa.aperta(), ospite.aperta()])
    casa.entra('PROVA5', 'Andrea')
    ospite.entra('PROVA5', 'Ciccio', 3)
    await casa.aspetta('via')

    ospite.chiudi()
    const avviso = await casa.aspetta('avversario')
    assert.equal(avviso.presente, false)
    assert.ok(avviso.secondiPerRientrare > 0)

    // La partita non si ferma: le istantanee continuano ad arrivare.
    const prima = casa.ricevuti.filter((m) => m.t === 'snap').length
    await new Promise((r) => setTimeout(r, 300))
    const dopo = casa.ricevuti.filter((m) => m.t === 'snap').length
    assert.ok(dopo > prima, 'la partita si è fermata quando è caduto l\'avversario')

    casa.chiudi()
  })
})

/**
 * Quando il server esplode, esce JSON.
 *
 * Andrea si è trovato davanti a *Unexpected token 'I', "Internal S"... is not
 * valid JSON* provando a registrarsi: il server aveva risposto con la pagina
 * di errore di Express in testo semplice, e il client la stava leggendo come
 * JSON. Il guasto vero era invisibile, e il messaggio non aiutava nessuno.
 */
test('un errore del server arriva al client come JSON, non come pagina di testo', async () => {
  const vlg = creaServer()
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port

  try {
    // Corpo JSON malformato: express.json() lancia, e finisce nella rete di sicurezza.
    const r = await fetch(`http://127.0.0.1:${porta}/api/registrati`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{questo non è json',
    })
    assert.ok(r.status >= 400, `atteso un errore, arrivato ${r.status}`)
    const tipo = r.headers.get('content-type') ?? ''
    assert.match(tipo, /application\/json/, `il corpo non è JSON: ${tipo}`)

    const dati = (await r.json()) as { errore?: string }
    assert.equal(typeof dati.errore, 'string', 'manca un messaggio leggibile')
  } finally {
    await vlg.chiudi()
  }
})

test('la salute dice che codice gira e se il disco si può scrivere', async () => {
  const vlg = creaServer()
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port
  try {
    const r = await fetch(`http://127.0.0.1:${porta}/api/salute`)
    const dati = (await r.json()) as {
      dati?: { scrivibile?: boolean; cartella?: string }
      codice?: { commit?: string | null }
    }
    assert.equal(dati.dati?.scrivibile, true, `disco non scrivibile: ${JSON.stringify(dati.dati)}`)
    assert.equal(typeof dati.dati?.cartella, 'string')
    // Quale codice sta girando: se manca, "il deploy è aggiornato?" torna a
    // essere una domanda a cui si risponde tirando a indovinare.
    assert.ok(dati.codice, 'la salute non dice che codice sta girando')
  } finally {
    await vlg.chiudi()
  }
})

/**
 * L'indirizzo da mettere negli inviti.
 *
 * Andrea ha creato un invito e l'ha mandato: dall'altra parte, il 404 di
 * Replit. Il link lo costruiva il browser con `location.origin`, e lui stava
 * guardando l'app dall'anteprima dell'editor — un indirizzo vivo solo mentre il
 * suo workspace è acceso. Adesso l'indirizzo lo dice il server.
 */
test("il server dice qual è l'indirizzo pubblico da mettere negli inviti", async () => {
  const prima = process.env.VLG_INDIRIZZO
  const primaReplit = process.env.REPLIT_DOMAINS
  const vlg = creaServer()
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port
  const chiedi = async () =>
    (await (await fetch(`http://127.0.0.1:${porta}/api/indirizzo`)).json()) as {
      pubblico: string | null
    }

  try {
    delete process.env.VLG_INDIRIZZO
    delete process.env.REPLIT_DOMAINS
    assert.equal((await chiedi()).pubblico, null, 'si è inventato un indirizzo')

    // Replit lo passa senza schema, e a volte più di uno.
    process.env.REPLIT_DOMAINS = 'vlgkind.replit.app,altro.replit.app'
    assert.equal((await chiedi()).pubblico, 'https://vlgkind.replit.app')

    // Se lo dici tu, vince il tuo.
    process.env.VLG_INDIRIZZO = 'https://vlg.iomiochio.it/'
    assert.equal(
      (await chiedi()).pubblico,
      'https://vlg.iomiochio.it',
      'la barra finale è rimasta attaccata',
    )
  } finally {
    if (prima === undefined) delete process.env.VLG_INDIRIZZO
    else process.env.VLG_INDIRIZZO = prima
    if (primaReplit === undefined) delete process.env.REPLIT_DOMAINS
    else process.env.REPLIT_DOMAINS = primaReplit
    await vlg.chiudi()
  }
})
