/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Le due strade per perdere a tavolino.
 *
 * Nascono dallo stesso problema: **una partita non deve mai poter restare
 * ferma**. Chi cade dalla linea lascia l'altro ad aspettare senza poter fare
 * niente; chi posa il telefono è peggio ancora, perché la partita continua ma
 * non succede più niente — il calciatore comandato resta immobile addosso al
 * pallone e non segna più nessuno (misurato: 5,8 gol a partita fra due IA, 0,3
 * con un umano fermo).
 *
 * Qui le attese si accorciano a un secondo: aspettarne trenta per ogni prova
 * renderebbe la suite inutilizzabile. È per questo che `TAVOLINO` è un oggetto
 * modificabile e non una costante.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import WebSocket from 'ws'
import { creaServer } from '../src/server/app.ts'
import { TAVOLINO } from '../src/server/match/stanza.ts'
import { VERSIONE_PROTOCOLLO } from '../src/shared/rete/protocollo.ts'
import type { DalServer } from '../src/shared/rete/protocollo.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'
import { creaAccessi, pulisciAccessi } from './aiuto/accessi.ts'

class Cliente {
  readonly ricevuti: DalServer[] = []
  private ws: WebSocket
  private attese: Array<{ tipo: string; risolvi: (m: DalServer) => void }> = []
  private seq = 0
  private battito: ReturnType<typeof setInterval> | null = null

  constructor(porta: number, token: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`)
    this.ws.on('open', () => this.ws.send(JSON.stringify({ t: 'accedi', token })))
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

  aspetta<T extends DalServer['t']>(tipo: T, msMax = 15000): Promise<Extract<DalServer, { t: T }>> {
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

  entra(codice: string, form = 0): void {
    this.ws.send(
      JSON.stringify({
        t: 'entra',
        versione: VERSIONE_PROTOCOLLO,
        partita: codice,
        formazione: formazioneDemo(form),
      }),
    )
  }

  /**
   * Manda input sessanta volte al secondo, come fa il telefono vero.
   * L'input viaggia compatto — `[seq, moveX, moveY, A, B, sprint]` — non come
   * oggetto: mandarlo come oggetto arriva al server come tutto zero, cioè
   * esattamente come un pollice fermo, e la prova direbbe il falso.
   */
  private manda(moveX: number, moveY: number): void {
    this.battito ??= setInterval(() => {
      this.ws.send(JSON.stringify({ t: 'input', i: [++this.seq, moveX, moveY, 0, 0, 0] }))
    }, 16)
  }

  /** Gioca davvero: joystick spinto. */
  gioca(): void {
    this.manda(1, 0)
  }

  /** Guarda e basta: i pacchetti arrivano, il pollice è fermo. */
  guarda(): void {
    this.manda(0, 0)
  }

  chiudi(): void {
    if (this.battito) clearInterval(this.battito)
    this.battito = null
    this.ws.close()
  }
}

async function conServer(prova: (porta: number) => Promise<void>): Promise<void> {
  const vlg = creaServer({ durataTempoSec: 120 })
  await new Promise<void>((r) => vlg.server.listen(0, '127.0.0.1', () => r()))
  const porta = (vlg.server.address() as AddressInfo).port
  try {
    await prova(porta)
  } finally {
    await vlg.chiudi()
  }
}

/** Accorcia le attese per la durata di una prova, poi rimette tutto com'era. */
async function conAtteseCorte(prova: () => Promise<void>): Promise<void> {
  const prima = { ...TAVOLINO }
  TAVOLINO.secondiSenzaComandi = 1.2
  TAVOLINO.secondiDiAvviso = 1
  TAVOLINO.secondiPerRientrare = 0.8
  try {
    await prova()
  } finally {
    Object.assign(TAVOLINO, prima)
  }
}

test('chi resta fermo perde a tavolino, e prima viene avvisato', async () => {
  const token = creaAccessi(['Andrea', 'Ciccio'])
  await conAtteseCorte(() =>
    conServer(async (porta) => {
      const attivo = new Cliente(porta, token.get('Andrea')!)
      const fermo = new Cliente(porta, token.get('Ciccio')!)
      await Promise.all([attivo.aperta(), fermo.aperta()])

      attivo.entra('TAVOLINO-1', 0)
      fermo.entra('TAVOLINO-1', 3)
      await Promise.all([attivo.aspetta('via'), fermo.aspetta('via')])

      attivo.gioca()
      fermo.guarda()

      // Prima l'avviso, con i secondi che mancano.
      const avviso = await fermo.aspetta('fermo')
      assert.ok(avviso.secondi > 0, `avviso senza secondi: ${JSON.stringify(avviso)}`)

      const fine = await fermo.aspetta('fine')
      assert.match(fine.motivo, /fermo/i, `motivo inatteso: ${fine.motivo}`)
      // Perde chi era fermo: Ciccio è la squadra 1, quindi 3-0 per la 0.
      assert.deepEqual(fine.gol, [3, 0])

      // E l'avversario riceve la stessa fine, dalla parte giusta.
      const suaFine = await attivo.aspetta('fine')
      assert.deepEqual(suaFine.gol, [3, 0])

      attivo.chiudi()
      fermo.chiudi()
    }),
  )
  pulisciAccessi()
})

test('chi gioca non viene mai avvisato', async () => {
  const token = creaAccessi(['Andrea', 'Ciccio'])
  await conAtteseCorte(() =>
    conServer(async (porta) => {
      const uno = new Cliente(porta, token.get('Andrea')!)
      const due = new Cliente(porta, token.get('Ciccio')!)
      await Promise.all([uno.aperta(), due.aperta()])

      uno.entra('TAVOLINO-2', 0)
      due.entra('TAVOLINO-2', 3)
      await Promise.all([uno.aspetta('via'), due.aspetta('via')])

      uno.gioca()
      due.gioca()
      await new Promise((r) => setTimeout(r, 2500))

      for (const c of [uno, due]) {
        assert.equal(
          c.ricevuti.some((m) => m.t === 'fermo'),
          false,
          'avvisato uno che stava giocando',
        )
        assert.equal(c.ricevuti.some((m) => m.t === 'fine'), false, 'partita chiusa per sbaglio')
      }

      uno.chiudi()
      due.chiudi()
    }),
  )
  pulisciAccessi()
})

test("chi esce dalla partita la perde a tavolino, senza far aspettare l'altro", async () => {
  const token = creaAccessi(['Andrea', 'Ciccio'])
  await conAtteseCorte(() =>
    conServer(async (porta) => {
      const resta = new Cliente(porta, token.get('Andrea')!)
      const esce = new Cliente(porta, token.get('Ciccio')!)
      await Promise.all([resta.aperta(), esce.aperta()])

      resta.entra('TAVOLINO-3', 0)
      esce.entra('TAVOLINO-3', 3)
      await Promise.all([resta.aspetta('via'), esce.aspetta('via')])

      resta.gioca()
      esce.chiudi()

      const partenza = Date.now()
      const fine = await resta.aspetta('fine')
      const attesa = (Date.now() - partenza) / 1000

      assert.deepEqual(fine.gol, [3, 0], 'ha vinto la persona sbagliata')
      assert.match(fine.motivo, /rientrat/i)
      // Il punto di tutta la regola: non si aspetta due minuti guardando il vuoto.
      assert.ok(attesa < 4, `chi è rimasto in campo ha aspettato ${attesa.toFixed(1)}s`)

      resta.chiudi()
    }),
  )
  pulisciAccessi()
})
