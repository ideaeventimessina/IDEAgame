/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import WebSocket from 'ws'
import { creaServer } from '../src/server/app.ts'
import { VERSIONE_PROTOCOLLO } from '../src/shared/rete/protocollo.ts'
import type { DalServer } from '../src/shared/rete/protocollo.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'
import type { RigaClassifica } from '../src/shared/lega/classifica.ts'
import { creaAccessi, pulisciAccessi } from './aiuto/accessi.ts'

/** Un client che sa entrare nell'asta e giocare, e aspettare i messaggi. */
class Cliente {
  readonly ricevuti: DalServer[] = []
  private ws: WebSocket
  private attese: Array<{ tipo: string; risolvi: (m: DalServer) => void }> = []

  constructor(porta: number, token = '') {
    this.ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`)
    this.ws.on('open', () => {
      if (token) this.ws.send(JSON.stringify({ t: 'accedi', token }))
    })
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as DalServer
      this.ricevuti.push(m)
      if (m.t === 'ping') this.ws.send(JSON.stringify({ t: 'pong', id: m.id }))
      for (let i = this.attese.length - 1; i >= 0; i--) {
        if (this.attese[i]!.tipo === m.t) this.attese.splice(i, 1)[0]!.risolvi(m)
      }
    })
  }

  aperta(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve()
    return new Promise((r) => this.ws.once('open', () => r()))
  }

  aspetta<T extends DalServer['t']>(tipo: T, msMax = 30000): Promise<Extract<DalServer, { t: T }>> {
    const gia = this.ricevuti.find((m) => m.t === tipo)
    if (gia) return Promise.resolve(gia as Extract<DalServer, { t: T }>)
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

  entraAsta(lega: string, _nome: string): void {
    this.ws.send(JSON.stringify({ t: 'entra-asta', versione: VERSIONE_PROTOCOLLO, lega }))
  }

  entraPartita(codice: string, _nome: string, lega: string, form = 0): void {
    this.ws.send(
      JSON.stringify({
        t: 'entra',
        versione: VERSIONE_PROTOCOLLO,
        partita: codice,
        formazione: formazioneDemo(form),
        lega,
      }),
    )
  }

  chiudi(): void {
    this.ws.close()
  }
}

const LEGA = 'PROVALEGA'
// Una lega diversa per il secondo caso: le leghe restano in memoria per tutta la
// vita del processo, quindi due test che usano lo stesso nome si calpestano.
const LEGA_ESTRANEI = 'PROVAESTRANEI'

function pulisci(): void {
  for (const f of [
    `data/lega-${LEGA}.json`,
    `data/asta-${LEGA}.json`,
    `data/lega-${LEGA_ESTRANEI}.json`,
  ]) {
    try {
      rmSync(f)
    } catch {
      /* non c'era */
    }
  }
}

let token = new Map<string, string>()
const gettone = (nome: string) => token.get(nome) ?? ''

test('una partita fra iscritti alla stessa lega finisce in classifica', async () => {
  pulisci()
  token = creaAccessi(['Andrea', 'Ciccio'])
  // Due tempi da 2 secondi: la partita dura pochissimo ma è una partita vera.
  const vlg = creaServer({ durataTempoSec: 2 })
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port

  try {
    // Ci si iscrive alla lega passando dall'asta.
    const iscrizione = [
      new Cliente(porta, gettone('Andrea')),
      new Cliente(porta, gettone('Ciccio')),
    ]
    await Promise.all(iscrizione.map((c) => c.aperta()))
    iscrizione[0]!.entraAsta(LEGA, 'Andrea')
    await iscrizione[0]!.aspetta('asta-attesa')
    iscrizione[1]!.entraAsta(LEGA, 'Ciccio')
    await iscrizione[1]!.aspetta('asta-attesa')

    const prima = (await (await fetch(`http://127.0.0.1:${porta}/api/lega/${LEGA}`)).json()) as {
      classifica: RigaClassifica[]
    }
    assert.equal(prima.classifica.length, 2, 'i due non risultano iscritti alla lega')
    assert.equal(prima.classifica[0]!.giocate, 0)

    // Ora giocano.
    const casa = new Cliente(porta, gettone('Andrea'))
    const ospite = new Cliente(porta, gettone('Ciccio'))
    await Promise.all([casa.aperta(), ospite.aperta()])
    casa.entraPartita('SFIDA1', 'Andrea', LEGA, 0)
    ospite.entraPartita('SFIDA1', 'Ciccio', LEGA, 3)

    await casa.aspetta('via')
    const fine = await casa.aspetta('fine')

    assert.ok(fine.premio, 'la partita non ha assegnato nessun premio: non è contata')
    assert.ok([0, 1, 3].includes(fine.premio!.punti), `punti strani: ${fine.premio!.punti}`)

    const dopo = (await (await fetch(`http://127.0.0.1:${porta}/api/lega/${LEGA}`)).json()) as {
      classifica: RigaClassifica[]
      risultati: Array<{ casa: string; ospite: string }>
      giornateGiocate: number
    }

    assert.equal(dopo.giornateGiocate, 1, 'la giornata non è stata registrata')
    assert.equal(dopo.risultati.length, 1)
    assert.equal(dopo.risultati[0]!.casa, 'Andrea')
    assert.equal(dopo.risultati[0]!.ospite, 'Ciccio')

    for (const r of dopo.classifica) {
      assert.equal(r.giocate, 1, `${r.allenatore} non risulta aver giocato`)
    }
    const puntiTotali = dopo.classifica.reduce((s, r) => s + r.punti, 0)
    assert.ok(puntiTotali === 3 || puntiTotali === 2, `punti assegnati strani: ${puntiTotali}`)

    // I crediti vinti seguono il risultato.
    for (const r of dopo.classifica) {
      const atteso = r.vinte * 50 + r.pareggiate * 15
      assert.equal(r.creditiVinti, atteso, `crediti sbagliati per ${r.allenatore}`)
    }

    for (const c of [...iscrizione, casa, ospite]) c.chiudi()
  } finally {
    await vlg.chiudi()
    pulisci()
    pulisciAccessi()
  }
})

test('una partita fra estranei alla lega resta un amichevole', async () => {
  pulisci()
  token = creaAccessi(['Estraneo1', 'Estraneo2'])
  const vlg = creaServer({ durataTempoSec: 2 })
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port

  try {
    const casa = new Cliente(porta, gettone('Estraneo1'))
    const ospite = new Cliente(porta, gettone('Estraneo2'))
    await Promise.all([casa.aperta(), ospite.aperta()])

    // Nessuno dei due è iscritto: dichiarano la lega ma non ne fanno parte.
    casa.entraPartita('SFIDA2', 'Estraneo1', LEGA_ESTRANEI, 0)
    ospite.entraPartita('SFIDA2', 'Estraneo2', LEGA_ESTRANEI, 3)

    await casa.aspetta('via')
    const fine = await casa.aspetta('fine')
    assert.equal(fine.premio, undefined, 'ha assegnato punti a chi non è iscritto')

    const dati = (await (
      await fetch(`http://127.0.0.1:${porta}/api/lega/${LEGA_ESTRANEI}`)
    ).json()) as { giornateGiocate: number }
    assert.equal(dati.giornateGiocate, 0, 'ha sporcato la classifica con un amichevole')

    casa.chiudi()
    ospite.chiudi()
  } finally {
    await vlg.chiudi()
    pulisci()
    pulisciAccessi()
  }
})
