/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il mercato: chat e scambi, dalle 17:35 alle 17:55.
 *
 * Venti minuti, e poi si chiude. È la finestra che rende viva la lega: si
 * contratta di corsa, si accetta o si perde l'occasione. Fuori da lì si può
 * leggere quello che è stato detto, ma non si tratta.
 *
 * Le proposte scadono con la finestra: allo scoccare delle 17:55 quello che non
 * è stato accettato decade. Nessuno si sveglia il giorno dopo con uno scambio
 * che non ricordava di aver lasciato in sospeso.
 */

import type { WebSocket } from 'ws'
import { statoGiornata } from '../../shared/lega/giornata.ts'
import { lega } from './lega.ts'
import { aggiornaIndisponibili } from '../data/aggiornamento.ts'
import type { DalServer, MercatoInRete, Proposta } from '../../shared/rete/protocollo.ts'

/** Quanti messaggi si tengono: la chat di venti minuti non è un archivio. */
const MAX_MESSAGGI = 60

interface Presente {
  ws: WebSocket
  nome: string
}

let progressivo = 1

export class StanzaMercato {
  readonly nomeLega: string
  private presenti: Presente[] = []
  private messaggi: MercatoInRete['messaggi'] = []
  private proposte: Proposta[] = []

  constructor(nomeLega: string) {
    this.nomeLega = nomeLega
  }

  /** Il mercato è aperto solo dentro la sua finestra oraria. */
  get aperto(): boolean {
    return statoGiornata(new Date()).fase === 'mercato'
  }

  entra(ws: WebSocket, nome: string): boolean {
    const l = lega(this.nomeLega)
    // Il mercato è roba della stagione: prima dell'asta non esiste.
    if (!l.stagioneAperta || !l.eIscritto(nome)) return false

    this.presenti = this.presenti.filter((p) => p.nome.toLowerCase() !== nome.toLowerCase())
    this.presenti.push({ ws, nome })
    this.mandaA(ws, nome)
    return true
  }

  esce(ws: WebSocket): void {
    this.presenti = this.presenti.filter((p) => p.ws !== ws)
  }

  scrivi(nome: string, testo: string): void {
    const pulito = testo.trim().slice(0, 240)
    if (!pulito) return
    this.messaggi.push({ da: nome, testo: pulito, quando: Date.now() })
    if (this.messaggi.length > MAX_MESSAGGI) this.messaggi.shift()
    this.mandaTutti()
  }

  /** Una proposta: calciatori e crediti da una parte e dall'altra. */
  proponi(
    da: string,
    a: string,
    offro: string[],
    chiedo: string[],
    creditiOfferti: number,
    creditiChiesti: number,
  ): string | null {
    if (!this.aperto) return 'Il mercato è chiuso: si tratta dalle 17:35 alle 17:55'

    const l = lega(this.nomeLega)
    if (!l.eIscritto(a)) return 'Quell\'allenatore non è nella lega'
    if (da.toLowerCase() === a.toLowerCase()) return 'Non puoi trattare con te stesso'
    if (offro.length !== chiedo.length) {
      return 'Si scambia pari per pari: stesso numero di calciatori da entrambe le parti'
    }
    if (offro.length === 0 && creditiOfferti === 0 && creditiChiesti === 0) {
      return 'Una proposta vuota non è una proposta'
    }

    const mia = l.rosaDi(da)
    if (!offro.every((c) => mia.includes(c))) return 'Stai offrendo un calciatore che non è tuo'
    const sua = l.rosaDi(a)
    if (!chiedo.every((c) => sua.includes(c))) return 'Stai chiedendo un calciatore che non ha'
    if (creditiOfferti > l.creditiDi(da)) return 'Non hai tutti quei crediti'

    this.proposte.push({
      id: progressivo++,
      da,
      a,
      offro,
      chiedo,
      creditiOfferti,
      creditiChiesti,
      stato: 'aperta',
    })
    this.messaggi.push({
      da,
      testo: `ha proposto uno scambio a ${a}`,
      quando: Date.now(),
      diServizio: true,
    })
    this.mandaTutti()
    return null
  }

  rispondi(nome: string, id: number, accetta: boolean): string | null {
    const p = this.proposte.find((x) => x.id === id)
    if (!p || p.stato !== 'aperta') return 'Quella proposta non è più valida'
    if (p.a.toLowerCase() !== nome.toLowerCase()) return 'Non è una proposta per te'
    if (!this.aperto) return 'Il mercato è chiuso'

    if (!accetta) {
      p.stato = 'rifiutata'
      this.messaggi.push({
        da: nome,
        testo: `ha rifiutato lo scambio con ${p.da}`,
        quando: Date.now(),
        diServizio: true,
      })
      this.mandaTutti()
      return null
    }

    const fatto = lega(this.nomeLega).eseguiScambio(
      p.da,
      p.a,
      p.offro,
      p.chiedo,
      p.creditiOfferti,
      p.creditiChiesti,
    )
    if (!fatto) {
      p.stato = 'decaduta'
      this.mandaTutti()
      return 'Lo scambio non sta più in piedi: qualcosa è cambiato nelle rose'
    }

    p.stato = 'accettata'
    this.messaggi.push({
      da: nome,
      testo: `ha accettato lo scambio con ${p.da}`,
      quando: Date.now(),
      diServizio: true,
    })
    this.mandaTutti()
    return null
  }

  /** Un acquisto dal mercato: entra uno svincolato, esce uno dei tuoi. */
  acquista(nome: string, entra: string, esce: string): string | null {
    if (!this.aperto) return 'Il mercato è chiuso: si compra dalle 17:35 alle 17:55'
    const errore = lega(this.nomeLega).acquistaSvincolato(nome, entra, esce)
    if (errore) return errore

    this.messaggi.push({
      da: nome,
      testo: 'ha preso un calciatore dal mercato',
      quando: Date.now(),
      diServizio: true,
    })
    this.mandaTutti()
    return null
  }

  /** Allo scadere della finestra quello che è rimasto in sospeso decade. */
  scadiProposte(): void {
    let cambiato = false
    for (const p of this.proposte) {
      if (p.stato === 'aperta') {
        p.stato = 'decaduta'
        cambiato = true
      }
    }
    if (cambiato) this.mandaTutti()
  }

  private inRete(perChi: string): MercatoInRete {
    const l = lega(this.nomeLega)
    return {
      lega: this.nomeLega,
      aperto: this.aperto,
      io: perChi,
      allenatori: l.elencoMembri(),
      miaRosa: l.rosaDi(perChi),
      mieiCrediti: l.creditiDi(perChi),
      // Si vedono le rose di tutti: senza, non si potrebbe nemmeno proporre.
      rose: Object.fromEntries(l.elencoMembri().map((m) => [m, l.rosaDi(m)])),
      messaggi: this.messaggi,
      proposte: this.proposte.filter(
        (p) => p.stato === 'aperta' || p.da === perChi || p.a === perChi,
      ),
      svincolati: l.svincolati(),
    }
  }

  private mandaA(ws: WebSocket, nome: string): void {
    if (ws.readyState !== 1) return
    ws.send(JSON.stringify({ t: 'mercato', m: this.inRete(nome) } satisfies DalServer))
  }

  mandaTutti(): void {
    for (const p of this.presenti) this.mandaA(p.ws, p.nome)
  }

  erroreA(ws: WebSocket, messaggio: string): void {
    if (ws.readyState !== 1) return
    ws.send(JSON.stringify({ t: 'mercato-errore', messaggio } satisfies DalServer))
  }
}

const stanze = new Map<string, StanzaMercato>()

export function stanzaMercato(nomeLega: string): StanzaMercato {
  const chiave = nomeLega.trim().toUpperCase().slice(0, 40)
  let s = stanze.get(chiave)
  if (!s) {
    s = new StanzaMercato(chiave)
    stanze.set(chiave, s)
  }
  return s
}

/**
 * Un solo orologio per tutte le leghe: controlla ogni mezzo minuto se la
 * finestra si è chiusa, e in quel caso fa decadere le proposte rimaste.
 */
let orologio: ReturnType<typeof setInterval> | null = null
let eraAperto = false

export function avviaOrologioMercato(): void {
  if (orologio) return
  orologio = setInterval(() => {
    const aperto = statoGiornata(new Date()).fase === 'mercato'
    if (eraAperto && !aperto) {
      for (const s of stanze.values()) s.scadiProposte()
    }
    if (!eraAperto && aperto) {
      // Il mercato apre: si chiede al provider chi è infortunato o squalificato.
      // Una richiesta sola, e vale per tutte le leghe.
      void aggiornaIndisponibili().then(() => {
        for (const s of stanze.values()) s.mandaTutti()
      })
    }
    if (eraAperto !== aperto) {
      for (const s of stanze.values()) s.mandaTutti()
    }
    eraAperto = aperto
  }, 30_000)
  orologio.unref?.()
}

export function fermaOrologioMercato(): void {
  if (!orologio) return
  clearInterval(orologio)
  orologio = null
}
