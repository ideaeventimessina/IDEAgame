/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Quando si va a chiedere il mercato al provider.
 *
 * Il piano gratuito dà 100 richieste al giorno e un aggiornamento completo ne
 * costa una cinquantina. Quindi non si chiama l'API perché "tanto è gratis": si
 * chiama **solo quando serve davvero**, cioè all'apertura di un'asta, e il
 * risultato lo usano tutti.
 *
 * Tre regole:
 * - una sola richiesta alla volta (chi arriva dopo aspetta la stessa);
 * - non più di una ogni sei ore, per quanto glielo si chieda;
 * - se fallisce non succede niente di grave: si continua con l'ultimo listone.
 */

import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { normalizzaListone } from '../../shared/dati/normalizza.ts'
import { prezzoBase, sostituisciListone, type Cartellino } from '../../shared/dati/serieA.ts'
import { ErroreProvider, scaricaIndisponibili, scaricaSerieA } from './apiFootball.ts'
import { impostaIndisponibili, type Fermo } from '../../shared/dati/indisponibili.ts'
import { CALCIATORI } from '../../shared/dati/serieA.ts'
import { CARTELLA_DATI, PERCORSO_LISTONE, type ListoneSuDisco } from './listoneSuDisco.ts'

/** Sotto questo tempo dall'ultimo aggiornamento non si disturba il provider. */
const RIPOSO_MS = 6 * 60 * 60 * 1000
/** Chi ha giocato meno di così non interessa a un'asta. */
const MINUTI_MINIMI = 200

export type EsitoAggiornamento =
  | { stato: 'aggiornato'; quanti: number }
  | { stato: 'gia-fresco' }
  | { stato: 'senza-chiave' }
  | { stato: 'fallito'; motivo: string }

let inCorso: Promise<EsitoAggiornamento> | null = null

function stagioneCorrente(adesso = new Date()): number {
  return adesso.getMonth() >= 6 ? adesso.getFullYear() : adesso.getFullYear() - 1
}

function identificativo(nome: string, ruolo: string): string {
  return `${ruolo}-${nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]+/g, '-')
    .replace(/^-|-$/g, '')}`
}

/** Da quanto tempo abbiamo il listone su disco. */
function etaListoneMs(): number {
  try {
    return Date.now() - statSync(PERCORSO_LISTONE).mtimeMs
  } catch {
    return Infinity
  }
}

async function esegui(): Promise<EsitoAggiornamento> {
  const chiave = process.env.API_FOOTBALL_KEY?.trim()
  if (!chiave) return { stato: 'senza-chiave' }

  try {
    const stagione = Number(process.env.STAGIONE ?? stagioneCorrente())
    console.log(`[mercato] chiedo al provider la Serie A ${stagione}…`)
    const esito = await scaricaSerieA(chiave, stagione, 60, (m) => console.log('[mercato] ' + m))

    const utili = esito.calciatori.filter((c) => c.minuti >= MINUTI_MINIMI)
    if (utili.length < 120) {
      return {
        stato: 'fallito',
        motivo: `il provider ha dato solo ${utili.length} calciatori utili: tengo quello che ho`,
      }
    }

    const visti = new Set<string>()
    const cartellini: Cartellino[] = []
    for (const n of normalizzaListone(utili)) {
      const id = identificativo(n.nome, n.ruolo)
      if (visti.has(id)) continue
      visti.add(id)
      cartellini.push({
        id,
        nome: n.nome,
        squadraReale: n.club,
        ruolo: n.ruolo,
        fascia: n.fascia,
        prezzoBase: prezzoBase(n.ruolo, n.fascia),
        attributi: n.attributi,
      })
    }

    const contenuto: ListoneSuDisco = {
      versione: 1,
      stagione,
      aggiornato: new Date().toISOString(),
      calciatori: cartellini,
    }
    mkdirSync(CARTELLA_DATI, { recursive: true })
    writeFileSync(PERCORSO_LISTONE, JSON.stringify(contenuto))

    // Da adesso valgono questi, per tutti: server e client.
    sostituisciListone(cartellini, {
      fonte: 'provider',
      aggiornato: contenuto.aggiornato,
      stagione,
    })

    console.log(`[mercato] aggiornati ${cartellini.length} calciatori`)
    return { stato: 'aggiornato', quanti: cartellini.length }
  } catch (e) {
    const motivo = e instanceof ErroreProvider ? e.message : String(e)
    console.warn('[mercato] aggiornamento fallito:', motivo)
    return { stato: 'fallito', motivo }
  }
}

/** Quanto vale un elenco di infortunati prima di richiederlo: due ore. */
const RIPOSO_FERMI_MS = 2 * 60 * 60 * 1000
let ultimiFermi = 0
let fermiInCorso: Promise<number> | null = null

/** Dal nome del provider al nostro cartellino: si confronta il cognome. */
function indice(): Map<string, string> {
  const m = new Map<string, string>()
  for (const c of CALCIATORI) {
    const chiave = c.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    m.set(chiave, c.id)
    const pezzi = chiave.split(/\s+/)
    const cognome = pezzi[pezzi.length - 1]
    // Il cognome da solo aiuta: il provider scrive "M. Maignan", noi "Mike Maignan".
    if (cognome && cognome.length > 3 && !m.has(cognome)) m.set(cognome, c.id)
  }
  return m
}

/**
 * Chiede al provider chi è infortunato o squalificato.
 * Una richiesta sola: si fa all'apertura del mercato e vale per tutta la lega.
 * Ritorna quanti ne ha trovati fra i nostri.
 */
export function aggiornaIndisponibili(): Promise<number> {
  if (fermiInCorso) return fermiInCorso
  const chiave = process.env.API_FOOTBALL_KEY?.trim()
  if (!chiave) return Promise.resolve(0)
  if (Date.now() - ultimiFermi < RIPOSO_FERMI_MS) return Promise.resolve(0)

  fermiInCorso = (async () => {
    try {
      const stagione = Number(process.env.STAGIONE ?? stagioneCorrente())
      const elenco = await scaricaIndisponibili(chiave, stagione)
      const perNome = indice()
      const fermi = new Map<string, Fermo>()

      for (const i of elenco) {
        const chiaveNome = i.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        const pezzi = chiaveNome.split(/\s+/)
        const id =
          perNome.get(chiaveNome) ?? perNome.get(pezzi[pezzi.length - 1] ?? '')
        if (!id) continue
        fermi.set(id, { tipo: i.tipo, motivo: i.motivo })
      }

      impostaIndisponibili(fermi, new Date().toISOString())
      ultimiFermi = Date.now()
      console.log(`[mercato] ${fermi.size} calciatori non disponibili su ${elenco.length} segnalati`)
      return fermi.size
    } catch (e) {
      console.warn('[mercato] non ho potuto aggiornare infortuni e squalifiche:', e)
      return 0
    } finally {
      fermiInCorso = null
    }
  })()
  return fermiInCorso
}

/**
 * Aggiorna il listone, se ha senso farlo.
 * `forzato` salta solo il riposo, non il blocco delle richieste in parallelo.
 */
export function aggiornaListone(forzato = false): Promise<EsitoAggiornamento> {
  // Chi arriva mentre è già in corso aspetta lo stesso risultato: una richiesta
  // sola, condivisa. È tutto il punto.
  if (inCorso) return inCorso

  if (!forzato && etaListoneMs() < RIPOSO_MS) {
    return Promise.resolve({ stato: 'gia-fresco' })
  }

  inCorso = esegui().finally(() => {
    inCorso = null
  })
  return inCorso
}
