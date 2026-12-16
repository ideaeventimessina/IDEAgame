/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La stanza dell'asta.
 *
 * Il motore dell'asta è una macchina a stati pura (shared/lega/asta.ts): qui
 * intorno ci si mette il tempo che scorre, la rete e il salvataggio su disco.
 *
 * Il salvataggio conta: un'asta con dodici amici dura un'ora, e se il server
 * riparte a metà nessuno ha voglia di ricominciare da capo.
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { archivia } from '../data/archivio.ts'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { WebSocket } from 'ws'
import {
  MAX_ALLENATORI,
  MIN_ALLENATORI,
  avanza,
  chiama,
  creaAsta,
  rilancia,
  type StatoAsta,
} from '../../shared/lega/asta.ts'
import { semeDaStringa } from '../../shared/sim/rng.ts'
import { lega } from './lega.ts'
import { aggiornaListone } from '../data/aggiornamento.ts'
import type { AstaInRete, DalServer } from '../../shared/rete/protocollo.ts'

const qui = dirname(fileURLToPath(import.meta.url))
const CARTELLA_DATI = join(qui, '..', '..', '..', 'data')

/** Ogni quanto batte il cuore della stanza. */
const MS_BATTITO = 250
/** Dal "via" all'apertura vera: il tempo di raccogliere i ritardatari. */
const MS_APERTURA = 20_000
/** Quante righe di registro si mandano al client. */
const RIGHE_REGISTRO = 14

interface Iscritto {
  id: string
  nome: string
  ws: WebSocket | null
}

export class StanzaAsta {
  readonly lega: string
  private iscritti: Iscritto[] = []
  private asta: StatoAsta | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private ultimoIstante = 0
  private msAllApertura: number | null = null
  private msDallUltimoInvio = 0
  /** Vero mentre si sta chiedendo il mercato al provider. */
  private scaricandoMercato = false

  constructor(nomeLega: string) {
    this.lega = nomeLega
    this.carica()
    if (this.asta && this.asta.fase !== 'finita') this.accendi()
  }

  get quantiIscritti(): number {
    return this.iscritti.length
  }

  get inCorso(): boolean {
    return this.asta !== null
  }

  // ------------------------------------------------------------- ingresso

  entra(ws: WebSocket, nome: string): { id: string } | { errore: string } {
    const pulito = nome.trim().slice(0, 24)
    if (!pulito) return { errore: 'Serve un nome' }

    const gia = this.iscritti.find((i) => i.nome.toLowerCase() === pulito.toLowerCase())
    if (gia) {
      // Rientro: stesso nome, stesso posto, stessa rosa.
      gia.ws = ws
      // L'asta era in pausa perché non c'era nessuno: riparte da dove stava.
      if (this.asta || this.msAllApertura !== null) this.riprendi()
      this.mandaTutto()
      return { id: gia.id }
    }

    if (this.asta) return { errore: "L'asta è già cominciata" }
    if (this.iscritti.length >= MAX_ALLENATORI) {
      return { errore: `L'asta è al completo: ${MAX_ALLENATORI} allenatori` }
    }

    const id = `all-${semeDaStringa(`${this.lega}/${pulito}`)}`
    this.iscritti.push({ id, nome: pulito, ws })
    // Chi entra nell'asta entra anche in classifica: è la stessa lega.
    lega(this.lega).iscrivi(pulito)
    this.mandaTutto()
    return { id }
  }

  esce(id: string): void {
    const i = this.iscritti.find((x) => x.id === id)
    if (!i) return
    i.ws = null
    // Prima che l'asta cominci, chi se ne va libera il posto.
    if (!this.asta) {
      this.iscritti = this.iscritti.filter((x) => x.id !== id)
      if (this.msAllApertura !== null && this.iscritti.length < MIN_ALLENATORI) {
        this.msAllApertura = null
      }
    }
    this.mandaTutto()
  }

  // ------------------------------------------------------------- comandi

  /**
   * Fissa o sposta l'appuntamento con l'asta.
   * Lo decide chi ha creato la lega, e può cambiarlo quante volte vuole finché
   * l'asta non è partita.
   */
  fissaApertura(id: string, quando: number | null): void {
    if (this.asta) {
      this.errore(id, "L'asta è già cominciata: l'orario non si sposta più")
      return
    }
    const chi = this.iscritti.find((i) => i.id === id)
    if (!chi) return

    const l = lega(this.lega)
    if (!l.eIlFondatore(chi.nome)) {
      this.errore(id, "L'orario lo decide chi ha creato la lega")
      return
    }
    if (quando !== null && !Number.isFinite(quando)) {
      this.errore(id, 'Data non valida')
      return
    }
    l.impostaApertura(quando)
    // Se l'ora è già passata l'asta scatta al prossimo battito.
    this.accendi()
    this.mandaTutto()
  }

  /**
   * Avvio manuale: resta come scorciatoia per chi ha creato la lega, ma solo
   * dopo che l'ora fissata è scattata. Prima di quel momento non si compra.
   */
  avviaConteggio(id: string): void {
    if (this.asta || this.msAllApertura !== null) return
    if (this.iscritti.length < MIN_ALLENATORI) {
      this.errore(id, `Servono almeno ${MIN_ALLENATORI} allenatori`)
      return
    }
    const l = lega(this.lega)
    if (l.quandoApreLAsta !== null && !l.astaPuoAprirsi) {
      this.errore(id, "Non è ancora l'ora: l'asta apre all'orario fissato")
      return
    }
    this.msAllApertura = MS_APERTURA
    this.accendi()
    this.mandaTutto()
  }

  chiamaCartellino(id: string, idCartellino: string): void {
    if (!this.asta) return
    const esito = chiama(this.asta, id, String(idCartellino))
    if (!esito.ok) this.errore(id, esito.motivo)
    else this.mandaTutto()
  }

  rilanciaOfferta(id: string, offerta: number): void {
    if (!this.asta) return
    const esito = rilancia(this.asta, id, Math.floor(Number(offerta)))
    if (!esito.ok) this.errore(id, esito.motivo)
    else this.mandaTutto()
  }

  // ------------------------------------------------------------- battito

  private accendi(): void {
    if (this.timer) return
    this.ultimoIstante = Date.now()
    this.timer = setInterval(() => this.battito(), MS_BATTITO)
  }

  /** Riaccende il cronometro senza contare il tempo passato in pausa. */
  private riprendi(): void {
    this.ultimoIstante = Date.now()
    this.accendi()
  }

  /** Ferma tutto: serve allo spegnimento del server e ai test. */
  arresta(): void {
    this.spegni()
  }

  private spegni(): void {
    if (!this.timer) return
    clearInterval(this.timer)
    this.timer = null
  }

  private get qualcunoCollegato(): boolean {
    return this.iscritti.some((i) => i.ws && i.ws.readyState === 1)
  }

  private battito(): void {
    const ora = Date.now()
    const trascorso = ora - this.ultimoIstante
    this.ultimoIstante = ora

    // Se non c'è più nessuno l'asta si mette in pausa e basta. Senza questa
    // sosta la chiamata d'ufficio andrebbe avanti da sola e in mezz'ora
    // comprerebbe tutti i calciatori al posto di gente che non c'è.
    if (!this.qualcunoCollegato) {
      this.spegni()
      return
    }

    // L'appuntamento è arrivato: l'asta si apre da sola, senza che nessuno
    // debba premere niente. Prima però si chiede il mercato al provider: è
    // l'unico momento in cui ha senso spendere una chiamata, e il risultato
    // vale per tutti quelli seduti al tavolo.
    if (!this.asta && this.msAllApertura === null && !this.scaricandoMercato) {
      const l = lega(this.lega)
      if (l.astaPuoAprirsi && this.iscritti.length >= MIN_ALLENATORI) {
        this.scaricandoMercato = true
        this.mandaTutto()
        void aggiornaListone().then((esito) => {
          this.scaricandoMercato = false
          if (esito.stato === 'fallito') {
            console.warn(`[asta ${this.lega}] si gioca con l'ultimo listone: ${esito.motivo}`)
          }
          this.msAllApertura = MS_APERTURA
          this.riprendi()
          this.mandaTutto()
        })
      }
    }

    if (this.msAllApertura !== null) {
      this.msAllApertura -= trascorso
      if (this.msAllApertura <= 0) {
        this.msAllApertura = null
        this.asta = creaAsta(
          this.iscritti.map((i) => ({ id: i.id, nome: i.nome })),
          semeDaStringa(`${this.lega}/asta`),
        )
        this.mandaTutto()
        this.salva()
        return
      }
      this.mandaTempo(this.msAllApertura)
      return
    }

    if (!this.asta) return

    const cambiato = avanza(this.asta, trascorso)
    if (cambiato) {
      this.mandaTutto()
      this.salva()
      if (this.asta.fase === 'finita') {
        // Le rose passano alla lega: da qui comincia la stagione.
        const rose: Record<string, string[]> = {}
        const crediti: Record<string, number> = {}
        for (const a of this.asta.allenatori) {
          rose[a.nome] = [...a.rosa]
          crediti[a.nome] = a.crediti
        }
        lega(this.lega).chiudiAsta(rose, crediti)
        console.log(`[asta ${this.lega}] chiusa: la stagione è aperta`)
        this.spegni()
      }
      return
    }

    // Fra un cambio e l'altro basta far scorrere il cronometro.
    this.msDallUltimoInvio += trascorso
    if (this.msDallUltimoInvio >= 500) {
      this.msDallUltimoInvio = 0
      this.mandaTempo(this.asta.msRimanenti)
    }
  }

  // ------------------------------------------------------------- invio

  private inRete(): AstaInRete {
    const a = this.asta!
    return {
      fase: a.fase,
      allenatori: a.allenatori.map((x) => ({
        id: x.id,
        nome: x.nome,
        crediti: x.crediti,
        rosa: x.rosa,
      })),
      turno: a.turno,
      lotto: a.lotto,
      msRimanenti: a.msRimanenti,
      registro: a.registro.slice(-RIGHE_REGISTRO).map((v) => v.testo),
    }
  }

  private manda(i: Iscritto, m: DalServer): void {
    if (!i.ws || i.ws.readyState !== 1) return
    i.ws.send(JSON.stringify(m))
  }

  private errore(id: string, messaggio: string): void {
    const i = this.iscritti.find((x) => x.id === id)
    if (i) this.manda(i, { t: 'asta-errore', messaggio })
  }

  private mandaTempo(ms: number): void {
    for (const i of this.iscritti) this.manda(i, { t: 'asta-tempo', ms: Math.max(0, ms) })
  }

  mandaTutto(): void {
    for (const i of this.iscritti) {
      if (this.asta) {
        this.manda(i, { t: 'asta', s: this.inRete(), io: i.id })
      } else {
        const l = lega(this.lega)
        const fondatore = l.eIlFondatore(i.nome)
        this.manda(i, {
          t: 'asta-attesa',
          partecipanti: this.iscritti.map((x) => x.nome),
          io: i.id,
          puoiAvviare:
            fondatore &&
            this.iscritti.length >= MIN_ALLENATORI &&
            this.msAllApertura === null &&
            (l.quandoApreLAsta === null || l.astaPuoAprirsi),
          msAllApertura: this.msAllApertura,
          apreIl: l.quandoApreLAsta,
          decidiTu: fondatore,
          scaricandoMercato: this.scaricandoMercato,
        })
      }
    }
  }

  // ------------------------------------------------------------- disco

  private get nomeFile(): string {
    return `asta-${this.lega.replace(/[^A-Za-z0-9_-]/g, '')}.json`
  }

  private get percorso(): string {
    return join(CARTELLA_DATI, this.nomeFile)
  }

  private salva(): void {
    try {
      mkdirSync(CARTELLA_DATI, { recursive: true })
      const testo = JSON.stringify({
        iscritti: this.iscritti.map((i) => ({ id: i.id, nome: i.nome })),
        asta: this.asta,
      })
      writeFileSync(this.percorso, testo)
      archivia(this.nomeFile, testo)
    } catch (e) {
      console.error(`[asta ${this.lega}] salvataggio fallito:`, e)
    }
  }

  private carica(): void {
    try {
      if (!existsSync(this.percorso)) return
      const dati = JSON.parse(readFileSync(this.percorso, 'utf8')) as {
        iscritti: Array<{ id: string; nome: string }>
        asta: StatoAsta | null
      }
      this.iscritti = dati.iscritti.map((i) => ({ ...i, ws: null }))
      this.asta = dati.asta
      if (this.asta) console.log(`[asta ${this.lega}] ripresa da disco, fase ${this.asta.fase}`)
    } catch (e) {
      console.error(`[asta ${this.lega}] non sono riuscito a rileggere il salvataggio:`, e)
    }
  }
}

const stanze = new Map<string, StanzaAsta>()

export function stanzaAsta(lega: string): StanzaAsta {
  let s = stanze.get(lega)
  if (!s) {
    s = new StanzaAsta(lega)
    stanze.set(lega, s)
  }
  return s
}

/** Ferma i cronometri di tutte le stanze: spegnimento del server e test. */
/**
 * Butta via la stanza d'asta di una lega, dopo averla fermata.
 * Serve quando la lega viene cancellata: senza, l'asta continuerebbe a girare
 * per una lega che non esiste più.
 */
export function dimenticaAsta(nome: string): void {
  const chiave = nome.trim().toUpperCase()
  const s = stanze.get(chiave)
  if (!s) return
  s.arresta()
  stanze.delete(chiave)
}

export function arrestaTutteLeAste(): void {
  for (const s of stanze.values()) s.arresta()
}

export function elencoAste(): Array<{ lega: string; iscritti: number; inCorso: boolean }> {
  return [...stanze.values()].map((s) => ({
    lega: s.lega,
    iscritti: s.quantiIscritti,
    inCorso: s.inCorso,
  }))
}
