/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import WebSocket from 'ws'
import { creaServer } from '../src/server/app.ts'
import { VERSIONE_PROTOCOLLO } from '../src/shared/rete/protocollo.ts'
import type { DalServer } from '../src/shared/rete/protocollo.ts'
import { MIN_ALLENATORI } from '../src/shared/lega/asta.ts'
import { creaAccessi, pulisciAccessi } from './aiuto/accessi.ts'

class Allenatore {
  readonly ricevuti: DalServer[] = []
  private ws: WebSocket
  private attese: Array<{ tipo: string; risolvi: (m: DalServer) => void }> = []

  constructor(porta: number, token = '') {
    this.ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`)
    this.ws.on('open', () => {
      if (token) this.ws.send(JSON.stringify({ t: 'accedi', token }))
    })
    this.ws.on('message', (dati) => {
      const m = JSON.parse(String(dati)) as DalServer
      this.ricevuti.push(m)
      for (let i = this.attese.length - 1; i >= 0; i--) {
        if (this.attese[i]!.tipo === m.t) this.attese.splice(i, 1)[0]!.risolvi(m)
      }
    })
  }

  aperta(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve()
    return new Promise((r) => this.ws.once('open', () => r()))
  }

  /** Aspetta il PROSSIMO messaggio di quel tipo, ignorando quelli già arrivati. */
  prossimo<T extends DalServer['t']>(tipo: T, msMax = 4000): Promise<Extract<DalServer, { t: T }>> {
    return new Promise((risolvi, rifiuta) => {
      const timer = setTimeout(() => rifiuta(new Error(`nessun "${tipo}" entro ${msMax}ms`)), msMax)
      this.attese.push({
        tipo,
        risolvi: (m) => {
          clearTimeout(timer)
          risolvi(m as Extract<DalServer, { t: T }>)
        },
      })
    })
  }

  ultimo<T extends DalServer['t']>(tipo: T): Extract<DalServer, { t: T }> | undefined {
    for (let i = this.ricevuti.length - 1; i >= 0; i--) {
      if (this.ricevuti[i]!.t === tipo) return this.ricevuti[i] as Extract<DalServer, { t: T }>
    }
    return undefined
  }

  entra(lega: string, _nome: string): void {
    // Il nome non si manda più: lo ricava il server dalla sessione.
    this.ws.send(JSON.stringify({ t: 'entra-asta', versione: VERSIONE_PROTOCOLLO, lega }))
  }

  invia(m: unknown): void {
    this.ws.send(JSON.stringify(m))
  }

  chiudi(): void {
    this.ws.close()
  }
}

let token = new Map<string, string>()
const gettone = (nome: string) => token.get(nome) ?? ''

async function conServer(prova: (porta: number) => Promise<void>): Promise<void> {
  token = creaAccessi(['Andrea', 'Ciccio', 'Peppe', 'Nino', 'Aldo', 'Bruno', 'Carlo', 'Dino'])
  const vlg = creaServer()
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port
  try {
    await prova(porta)
  } finally {
    await vlg.chiudi()
    pulisciAccessi()
  }
}

const attimo = () => new Promise((r) => setTimeout(r, 120))

test('gli allenatori si ritrovano nella stessa asta', async () => {
  await conServer(async (porta) => {
    const nomi = ['Andrea', 'Ciccio', 'Peppe', 'Nino']
    const gente = nomi.map((n) => new Allenatore(porta, gettone(n)))
    await Promise.all(gente.map((g) => g.aperta()))

    for (let i = 0; i < gente.length; i++) {
      const attesa = gente[i]!.prossimo('asta-attesa')
      gente[i]!.entra('LEGA-A', nomi[i]!)
      await attesa
      await attimo()
    }

    const ultimo = gente[3]!.ultimo('asta-attesa')!
    assert.deepEqual(ultimo.partecipanti, nomi, 'la lista degli iscritti non torna')
    assert.equal(ultimo.msAllApertura, null, "l'asta è partita da sola")

    // Solo il primo entrato può aprire l'asta.
    assert.equal(gente[0]!.ultimo('asta-attesa')!.puoiAvviare, true)
    assert.equal(gente[3]!.ultimo('asta-attesa')!.puoiAvviare, false)

    for (const g of gente) g.chiudi()
  })
})

test("sotto il minimo l'asta non si apre", async () => {
  await conServer(async (porta) => {
    const soli = new Allenatore(porta, gettone('Andrea'))
    await soli.aperta()
    soli.entra('LEGA-B', 'Andrea')
    await soli.prossimo('asta-attesa')

    const errore = soli.prossimo('asta-errore')
    soli.invia({ t: 'avvia-asta' })
    const m = await errore
    assert.match(m.messaggio, new RegExp(`almeno ${MIN_ALLENATORI}`, 'i'))

    soli.chiudi()
  })
})

test("chi apre l'asta fa partire il conto alla rovescia per tutti", async () => {
  await conServer(async (porta) => {
    const nomi = ['Aldo', 'Bruno', 'Carlo', 'Dino']
    const gente = nomi.map((n) => new Allenatore(porta, gettone(n)))
    await Promise.all(gente.map((g) => g.aperta()))
    for (let i = 0; i < gente.length; i++) {
      const attesa = gente[i]!.prossimo('asta-attesa')
      gente[i]!.entra('LEGA-C', nomi[i]!)
      await attesa
      await attimo()
    }

    const vedeIlConto = gente[2]!.prossimo('asta-attesa')
    gente[0]!.invia({ t: 'avvia-asta' })
    const m = await vedeIlConto

    assert.ok(m.msAllApertura !== null, "il conto alla rovescia non è partito")
    assert.ok(m.msAllApertura! > 0)

    for (const g of gente) g.chiudi()
  })
})

test('due allenatori non possono chiamarsi allo stesso modo', async () => {
  await conServer(async (porta) => {
    const primo = new Allenatore(porta, gettone('Andrea'))
    const secondo = new Allenatore(porta, gettone('Andrea'))
    await Promise.all([primo.aperta(), secondo.aperta()])

    primo.entra('LEGA-D', 'Andrea')
    await primo.prossimo('asta-attesa')

    // Stesso nome: il server lo tratta come un rientro, non come un nuovo iscritto.
    const attesa = secondo.prossimo('asta-attesa')
    secondo.entra('LEGA-D', 'Andrea')
    const m = await attesa
    assert.deepEqual(m.partecipanti, ['Andrea'], 'si è iscritto due volte')

    primo.chiudi()
    secondo.chiudi()
  })
})
