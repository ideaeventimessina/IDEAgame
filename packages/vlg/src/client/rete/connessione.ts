/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Collegamento al server di partita, con rientro automatico.
 *
 * Sui telefoni la linea cade di continuo: basta bloccare lo schermo o passare su
 * WhatsApp per mandare il codice all'amico e il sistema operativo sospende la
 * pagina. Qui si riapre da soli e si rimanda la richiesta di entrare: il server
 * riconosce il nome e restituisce il posto in campo.
 *
 * Misura anche il ping vero: si segna quando parte ogni input e, quando il server
 * conferma di averlo applicato, la differenza è il giro completo andata e ritorno.
 */

import { codificaInput, VERSIONE_PROTOCOLLO } from '@shared/rete/protocollo.ts'
import type { DalServer } from '@shared/rete/protocollo.ts'
import type { Input, Schierato } from '@shared/sim/types.ts'
import { token } from '../ui/sessione.ts'

export type Ascoltatore = (m: DalServer) => void

interface DatiEntrata {
  partita: string
  allenatore: string
  formazione: Schierato[]
  /** Se i due sono della stessa lega, il risultato finisce in classifica. */
  lega: string | null
}

/** Chi guarda dalla tribuna: gli serve solo sapere quale partita. */
interface DatiTribuna {
  partita: string
}

const ATTESA_MINIMA_MS = 800
const ATTESA_MASSIMA_MS = 6000

function indirizzo(): string {
  const protocollo = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocollo}//${location.host}/ws`
}

export class Connessione {
  private ws: WebSocket | null = null
  private partenze = new Map<number, number>()
  private pingMs = 0
  private chiusaVolutamente = false
  private tentativi = 0
  private timerRientro: ReturnType<typeof setTimeout> | null = null
  private entrata: DatiEntrata | null = null
  private tribuna: DatiTribuna | null = null

  constructor(
    private ascolta: Ascoltatore,
    private onStato: (aperta: boolean) => void,
  ) {
    this.apri()
  }

  private apri(): void {
    if (this.chiusaVolutamente) return
    const ws = new WebSocket(indirizzo())
    this.ws = ws

    ws.onopen = () => {
      this.tentativi = 0
      this.onStato(true)
      // Prima ci si presenta: senza token il server non ascolta.
      this.manda({ t: 'accedi', token: token() ?? '' })
      this.mandaEntrata()
    }

    ws.onclose = () => {
      if (this.chiusaVolutamente || this.ws !== ws) return
      this.onStato(false)
      this.riprova()
    }

    // A un errore segue sempre una chiusura: si gestisce tutto lì.
    ws.onerror = () => {}

    ws.onmessage = (ev) => {
      let m: DalServer
      try {
        m = JSON.parse(String(ev.data)) as DalServer
      } catch {
        return
      }
      if (m.t === 'ping') {
        this.manda({ t: 'pong', id: m.id })
        return
      }
      if (m.t === 'snap') this.misuraPing(m.ack)
      this.ascolta(m)
    }
  }

  private riprova(): void {
    if (this.chiusaVolutamente || this.timerRientro) return
    const attesa = Math.min(ATTESA_MINIMA_MS * 2 ** this.tentativi, ATTESA_MASSIMA_MS)
    this.tentativi++
    this.timerRientro = setTimeout(() => {
      this.timerRientro = null
      this.apri()
    }, attesa)
  }

  get ping(): number {
    return Math.round(this.pingMs)
  }

  get aperta(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  private manda(m: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m))
  }

  private misuraPing(ack: number): void {
    const partenza = this.partenze.get(ack)
    if (partenza === undefined) return
    const giro = performance.now() - partenza
    // Media mobile: un singolo pacchetto sfortunato non deve far ballare il numero.
    this.pingMs = this.pingMs === 0 ? giro : this.pingMs * 0.8 + giro * 0.2
    for (const seq of this.partenze.keys()) {
      if (seq <= ack) this.partenze.delete(seq)
    }
  }

  private mandaEntrata(): void {
    if (this.tribuna) {
      this.manda({ t: 'guarda', versione: VERSIONE_PROTOCOLLO, partita: this.tribuna.partita })
      return
    }
    if (!this.entrata) return
    this.manda({
      t: 'entra',
      versione: VERSIONE_PROTOCOLLO,
      partita: this.entrata.partita,
      allenatore: this.entrata.allenatore,
      formazione: this.entrata.formazione,
      ...(this.entrata.lega ? { lega: this.entrata.lega } : {}),
    })
  }

  /**
   * Chiede di entrare in partita. I dati restano in memoria: a ogni rientro
   * dopo una caduta di linea la richiesta parte di nuovo da sola.
   */
  entra(
    partita: string,
    allenatore: string,
    formazione: Schierato[],
    lega: string | null = null,
  ): void {
    this.entrata = { partita, allenatore, formazione, lega }
    this.mandaEntrata()
  }

  /**
   * Chiede di entrare in tribuna. Come `entra`, la richiesta resta in memoria:
   * quando la linea del telefono cade — e cade — si rientra da soli, che per
   * chi guarda una partita è ancora più importante che per chi la gioca:
   * l'altro non può mettersi in pausa e aspettarti.
   */
  guarda(partita: string): void {
    this.tribuna = { partita }
    this.mandaEntrata()
  }

  /** Un grido: arriva anche a chi sta giocando. */
  tifa(testo: string): void {
    this.manda({ t: 'tifo', testo })
  }

  inviaInput(input: Input): void {
    if (!this.aperta) return
    this.partenze.set(input.seq, performance.now())
    if (this.partenze.size > 300) {
      const primo = this.partenze.keys().next().value
      if (primo !== undefined) this.partenze.delete(primo)
    }
    this.manda({ t: 'input', i: codificaInput(input) })
  }

  chiudi(): void {
    this.chiusaVolutamente = true
    if (this.timerRientro) {
      clearTimeout(this.timerRientro)
      this.timerRientro = null
    }
    this.ws?.close()
    this.ws = null
  }
}
