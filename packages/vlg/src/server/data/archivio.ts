/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * L'archivio: fa sopravvivere lo stato alle pubblicazioni.
 *
 * Il problema, misurato: su Replit ogni pubblicazione ricostruisce il disco
 * della macchina. La cartella `data/` sta dentro il progetto, quindi a ogni
 * deploy sparivano **utenti, inviti, leghe, aste** — cioè tutto. Con due partite
 * di prova è un fastidio; con un'asta fatta e una classifica in piedi è la
 * stagione buttata.
 *
 * La soluzione è una copia fuori dal disco che il deploy tocca:
 *
 * - **si scrive** sul file come sempre (veloce, sincrono: il resto del codice
 *   non cambia) e in più si manda una copia all'archivio, senza aspettarla;
 * - **all'avvio**, prima di leggere qualunque cosa, se sul disco manca un file
 *   che l'archivio ha, lo si rimette a posto.
 *
 * L'archivio è un magazzino chiave-valore via HTTP. Su Replit c'è già ed è
 * `REPLIT_DB_URL`; altrimenti se ne può indicare uno con `VLG_ARCHIVIO_URL`.
 * Se non c'è nessuno dei due il gioco funziona lo stesso — ma **lo dice forte
 * all'avvio**, perché nessuno deve scoprire che non c'era il giorno in cui
 * serviva.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CARTELLA_DATI } from './listoneSuDisco.ts'
import { PREFISSO, scegliMagazzino, type Magazzino } from './magazzino.ts'

/*
  Il magazzino si sceglie a ogni chiamata invece di una volta sola: costa
  niente, e le prove accendono e spengono `VLG_ARCHIVIO_URL` fra un test e
  l'altro. Memorizzandolo, la seconda prova parlerebbe al magazzino della prima.
*/
function dove(): Magazzino | null {
  return scegliMagazzino()
}

export function archivioAttivo(): boolean {
  return dove() !== null
}

export function comeSiChiamaLArchivio(): string {
  return dove()?.nome ?? 'nessuno'
}

// ---------------------------------------------------------------- scrittura

/**
 * Le copie si accumulano e partono a raffiche.
 *
 * Durante un'asta il file della lega si riscrive a ogni rilancio: mandare una
 * richiesta per ognuno significherebbe centinaia di chiamate al minuto per
 * salvare sempre l'ultimo stato. Si tiene solo l'ultimo contenuto per file e si
 * spedisce dopo un attimo di calma.
 *
 * L'attesa è passata da un secondo e mezzo a dieci, e non è pigrizia: il
 * Postgres di produzione si paga a **ore di calcolo**, e questi database si
 * addormentano quando nessuno li tocca. Ogni copia è una sveglia. Dieci secondi
 * di calma accorpano tutta la raffica di un'asta in una scrittura sola, e chi
 * gioca non se ne accorge — sul disco si è scritto subito, come sempre.
 *
 * Il rischio che si apre è una finestra di dieci secondi fra l'ultima scrittura
 * e la copia; si chiude svuotando la coda quando il processo viene fermato
 * (vedi `index.ts`), che è esattamente quello che succede prima di una
 * pubblicazione.
 */
const ATTESA_MS = 10_000
const inCoda = new Map<string, string>()
/**
 * Cosa c'è già nell'archivio, per file.
 *
 * Riscrivere lo stesso identico contenuto è la sveglia più stupida che si possa
 * dare a un database che si paga a ore: succede più spesso di quanto sembri,
 * perché mezzo server risalva il proprio file dopo operazioni che non hanno
 * cambiato niente.
 */
const giaDentro = new Map<string, string>()
/**
 * A quale magazzino appartiene quella cache.
 *
 * Se il magazzino cambia sotto i piedi — succede nelle prove, e succederebbe
 * anche in produzione il giorno in cui si passa da un archivio a un altro — la
 * cache diventa una bugia: direbbe «questo c'è già» di roba che nel magazzino
 * nuovo non è mai stata scritta, e quei file resterebbero fuori per sempre.
 */
let cacheDi: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let inCorso = false

/** Butta la cache se si sta parlando con un magazzino diverso da prima. */
function allineaLaCache(nome: string): void {
  if (cacheDi === nome) return
  giaDentro.clear()
  cacheDi = nome
}

/**
 * Com'è andata l'ultima volta.
 *
 * Serve perché **un archivio che smette di funzionare non fa rumore**: le copie
 * partono in sottofondo, e se cominciano a fallire tutto continua a sembrare
 * normale finché non serve ripristinare. Su Replit c'è un modo preciso in cui
 * questo succede: l'indirizzo del database contiene un gettone che scade dopo
 * ottant'ore, e se non viene rinnovato le copie si fermano in silenzio.
 */
let riuscite = 0
let fallite = 0
let ultimoErrore: string | null = null
let ultimaCopia: string | null = null
/**
 * Com'è andato il collegamento **all'avvio**.
 *
 * Serve a togliere un'ambiguità che ci ha fatto perdere una pubblicazione: con
 * il club vuoto non si scrive niente, quindi «zero copie fallite» poteva voler
 * dire «funziona» oppure «non ci ha ancora provato», e sono due mondi diversi.
 * Il ripristino all'avvio invece il magazzino lo interroga sempre, che ci sia
 * qualcuno iscritto o no: è la prova gratis che stavamo cercando.
 */
let allAvvio: 'non provato' | 'ok' | string = 'non provato'
/**
 * Quante cose c'erano dentro il magazzino all'avvio.
 *
 * È l'unica misura che dice **davvero** se lo stato è al sicuro. Fin qui si
 * ragionava per indizi — nessun errore, quindi funziona — e per tre volte
 * l'indizio ha mentito: la prima perché non ci aveva ancora provato, la
 * seconda perché puntava a un database irraggiungibile, la terza perché
 * l'archivio non c'era proprio. Un numero non mente: se dice zero, in quel
 * database non c'è niente, comunque vada il resto.
 */
let chiaviTrovate = -1

export function comeVaLArchivio(): {
  attivo: boolean
  quale: string
  copieRiuscite: number
  copieFallite: number
  ultimaCopia: string | null
  ultimoErrore: string | null
  /** 'ok' se all'avvio il magazzino ha risposto, altrimenti il perché. */
  allAvvio: string
  /** Quante cose c'erano nel magazzino all'avvio; −1 se non si è guardato. */
  chiaviTrovate: number
  /** Vero quando c'è un archivio ma non funziona: non scrive, o non risponde. */
  rotto: boolean
} {
  return {
    attivo: archivioAttivo(),
    quale: comeSiChiamaLArchivio(),
    copieRiuscite: riuscite,
    copieFallite: fallite,
    ultimaCopia,
    ultimoErrore,
    allAvvio,
    chiaviTrovate,
    rotto: archivioAttivo() && (ultimoErrore !== null || (allAvvio !== 'ok' && allAvvio !== 'non provato')),
  }
}

/** Da chiamare dopo ogni scrittura su disco. Non aspetta e non lancia mai. */
export function archivia(nomeFile: string, contenuto: string): void {
  const magazzino = dove()
  if (!magazzino) return
  allineaLaCache(magazzino.nome)
  if (giaDentro.get(nomeFile) === contenuto) return
  inCoda.set(nomeFile, contenuto)
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    void svuotaLaCoda()
  }, ATTESA_MS)
  // Non tiene sveglio il processo solo per una copia.
  timer.unref?.()
}

async function svuotaLaCoda(): Promise<void> {
  if (inCorso) return
  inCorso = true
  try {
    const magazzino = dove()
    if (!magazzino) return
    for (const [nome, contenuto] of [...inCoda]) {
      inCoda.delete(nome)
      try {
        await magazzino.metti(PREFISSO + nome, contenuto)
        giaDentro.set(nome, contenuto)
        riuscite++
        ultimaCopia = new Date().toISOString()
        if (ultimoErrore) {
          console.log('[archivio] è tornato a funzionare')
          ultimoErrore = null
        }
      } catch (e) {
        // Rimettere in coda e riprovare all'infinito farebbe crescere la coda
        // senza fine se l'archivio è giù. La prossima scrittura ci riproverà.
        fallite++
        ultimoErrore = e instanceof Error ? e.message : String(e)
        console.error(`[archivio] copia di ${nome} non riuscita: ${ultimoErrore}`)
      }
    }
  } finally {
    inCorso = false
  }
}

/** Toglie un file dall'archivio: serve quando una lega viene cancellata. */
export function dimentica(nomeFile: string): void {
  const magazzino = dove()
  if (!magazzino) return
  inCoda.delete(nomeFile)
  giaDentro.delete(nomeFile)
  void magazzino
    .togli(PREFISSO + nomeFile)
    .catch((e) => console.error(`[archivio] non sono riuscito a togliere ${nomeFile}:`, e))
}

/** Aspetta che le copie in sospeso siano partite. Serve alle prove e allo spegnimento. */
export async function copieFatte(): Promise<void> {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  await svuotaLaCoda()
}

// ---------------------------------------------------------------- lettura

interface Ripristino {
  attivo: boolean
  rimessi: string[]
  errore?: string
}

/**
 * Rimette sul disco quello che il deploy si è portato via.
 *
 * Non sovrascrive mai un file che c'è già: quello sul disco è più fresco per
 * definizione, perché è lì che si scrive per primo.
 */
export async function ripristina(): Promise<Ripristino> {
  const magazzino = dove()
  if (!magazzino) return { attivo: false, rimessi: [] }

  try {
    const chiavi = await magazzino.elenca()
    chiaviTrovate = chiavi.length
    mkdirSync(CARTELLA_DATI, { recursive: true })

    const rimessi: string[] = []
    for (const chiave of chiavi) {
      const nome = chiave.slice(PREFISSO.length)
      if (!nome || nome.includes('/') || nome.includes('..')) continue
      const percorso = join(CARTELLA_DATI, nome)
      if (existsSync(percorso)) continue

      const contenuto = await magazzino.prendi(chiave)
      if (!contenuto) continue
      writeFileSync(percorso, contenuto)
      rimessi.push(nome)
    }
    allAvvio = 'ok'
    return { attivo: true, rimessi }
  } catch (e) {
    allAvvio = e instanceof Error ? e.message : String(e)
    return {
      attivo: true,
      rimessi: [],
      errore: allAvvio,
    }
  }
}

/**
 * Tutto lo stato in un oggetto solo, per la copia di sicurezza da scaricare.
 * Vale anche senza archivio: è la rete di sicurezza che non dipende da nessuno.
 */
export function tuttoLoStato(): Record<string, unknown> {
  const dentro: Record<string, unknown> = {}
  try {
    if (!existsSync(CARTELLA_DATI)) return dentro
    for (const nome of leggiNomi()) {
      try {
        dentro[nome] = JSON.parse(readFileSync(join(CARTELLA_DATI, nome), 'utf8'))
      } catch {
        /* un file rotto non deve impedire di salvare gli altri */
      }
    }
  } catch {
    /* niente cartella, niente copia */
  }
  return dentro
}

function leggiNomi(): string[] {
  return readdirSync(CARTELLA_DATI).filter((f) => f.endsWith('.json'))
}

/** Rimette sul disco una copia scaricata prima. Sovrascrive. */
export function rimettiTuttoLoStato(dentro: Record<string, unknown>): string[] {
  mkdirSync(CARTELLA_DATI, { recursive: true })
  const scritti: string[] = []
  for (const [nome, contenuto] of Object.entries(dentro)) {
    if (!nome.endsWith('.json') || nome.includes('/') || nome.includes('..')) continue
    const testo = JSON.stringify(contenuto)
    writeFileSync(join(CARTELLA_DATI, nome), testo)
    archivia(nome, testo)
    scritti.push(nome)
  }
  return scritti
}

/** Lo dice all'avvio, e lo dice chiaro se manca. */
export function annunciaArchivio(rimessi: string[]): void {
  if (!archivioAttivo()) {
    console.warn('')
    console.warn('  ⚠  NESSUN ARCHIVIO: lo stato non sopravvive alle pubblicazioni.')
    console.warn('     Utenti, inviti, leghe e aste vivono solo sul disco di questa')
    console.warn('     macchina, e ogni deploy lo ricostruisce da zero.')
    console.warn('     Serve DATABASE_URL (il Postgres di Replit, che arriva anche')
    console.warn('     alla copia pubblicata) oppure un magazzino chiave-valore in')
    console.warn('     VLG_ARCHIVIO_URL. Sotto resta la memoria interna, che però è')
    console.warn("     ferma all'ultima istantanea.")
    console.warn('')
    return
  }
  const quali = rimessi.length ? `: ${rimessi.join(', ')}` : ''
  console.log(
    `[archivio] attivo (${comeSiChiamaLArchivio()}) · ${rimessi.length} file rimessi a posto${quali}`,
  )
}
