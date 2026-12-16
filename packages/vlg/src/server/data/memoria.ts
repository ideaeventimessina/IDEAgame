/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La memoria interna: lo stato che viaggia **dentro il gioco**.
 *
 * L'archivio (`archivio.ts`) è una copia fuori dal disco, e quando c'è funziona
 * benissimo. Il guaio è che su Replit la copia pubblicata non l'ha mai avuto:
 * il database sta attaccato al laboratorio, non alla distribuzione, e ogni
 * pubblicazione riparte con il club vuoto. È successo tre volte.
 *
 * Questa è la rete che **non dipende da nessuno**. L'unica cosa che sopravvive
 * a una pubblicazione con certezza matematica è il repository, perché la
 * pubblicazione *è* il repository: se lo stato sta lì dentro, riparte con lui.
 *
 * Quindi:
 *
 * - `memoria/istantanea.json` è un file versionato con dentro tutto lo stato;
 * - all'avvio, quello che manca sul disco viene ripescato da lì;
 * - prima di pubblicare si aggiorna l'istantanea (`npm run memoria`).
 *
 * Il limite è dichiarato e non nascosto: **si perde quello che succede fra
 * l'ultima istantanea e la pubblicazione**. Per questo l'istantanea si prende
 * come primo gesto della pubblicazione, non come ultimo.
 *
 * Ordine di precedenza al ripristino, dal più fresco al più vecchio:
 * disco (se c'è già qualcosa, ha ragione lui) → archivio → memoria interna.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CARTELLA_DATI } from './listoneSuDisco.ts'
import { hostDelMagazzino } from './magazzino.ts'

const qui = dirname(fileURLToPath(import.meta.url))
export const CARTELLA_MEMORIA = join(qui, '..', '..', '..', 'memoria')
export const PERCORSO_MEMORIA = join(CARTELLA_MEMORIA, 'istantanea.json')

export interface Istantanea {
  versione: 1
  fatta: string
  dati: Record<string, unknown>
}

/** L'istantanea che viaggia col codice, se c'è. */
export function leggiMemoria(): Istantanea | null {
  try {
    if (!existsSync(PERCORSO_MEMORIA)) return null
    const dentro = JSON.parse(readFileSync(PERCORSO_MEMORIA, 'utf8')) as Istantanea
    if (!dentro || typeof dentro !== 'object' || typeof dentro.dati !== 'object') return null
    return dentro
  } catch {
    return null
  }
}

/** Scrive l'istantanea. La usa lo script prima di pubblicare. */
export function scriviMemoria(dati: Record<string, unknown>, quando: string): number {
  mkdirSync(CARTELLA_MEMORIA, { recursive: true })
  const dentro: Istantanea = { versione: 1, fatta: quando, dati }
  writeFileSync(PERCORSO_MEMORIA, `${JSON.stringify(dentro, null, 2)}\n`)
  return Object.keys(dati).length
}

/**
 * Rimette sul disco quello che manca, pescando dall'istantanea.
 *
 * **Non calpesta niente.** Se un file c'è già sul disco è più fresco per
 * definizione — o viene da un archivio vivo, o è stato scritto un attimo fa — e
 * l'istantanea, che è vecchia di una pubblicazione, non deve toccarlo.
 */
export function ripristinaDallaMemoria(): { rimessi: string[]; fatta: string | null } {
  const dentro = leggiMemoria()
  if (!dentro) return { rimessi: [], fatta: null }

  mkdirSync(CARTELLA_DATI, { recursive: true })
  const rimessi: string[] = []
  for (const [nome, valore] of Object.entries(dentro.dati)) {
    if (!nomeSicuro(nome)) continue
    const percorso = join(CARTELLA_DATI, nome)
    if (existsSync(percorso)) continue
    try {
      writeFileSync(percorso, `${JSON.stringify(valore, null, 2)}\n`)
      rimessi.push(nome)
    } catch {
      /* un file solo che non si scrive non deve fermare l'avvio */
    }
  }
  return { rimessi, fatta: dentro.fatta }
}

/**
 * Un nome di file e basta: niente cartelle, niente `..`.
 * Un'istantanea è un file di dati, ma resta roba che finisce in `writeFileSync`.
 */
function nomeSicuro(nome: string): boolean {
  return /^[A-Za-z0-9._-]+\.json$/.test(nome) && !nome.startsWith('.')
}

// ---------------------------------------------------------------- diagnosi

/**
 * Che cosa ha davvero in mano questa macchina.
 *
 * Serve perché su tre pubblicazioni di fila abbiamo perso lo stato senza sapere
 * *quale* dei pezzi mancasse: il database non attaccato? il disco ricostruito?
 * la cartella di casa cancellata? Tirare a indovinare su questo è costato tre
 * volte il club. Qui si guarda, e si guarda dal server pubblicato.
 *
 * Dei segreti si riportano **solo i nomi**, mai i valori: l'indirizzo del
 * database di Replit contiene un gettone di accesso.
 */
const VARIABILI_INTERESSANTI = [
  'VLG_ARCHIVIO_URL',
  'VLG_POSTGRES_URL',
  'REPLIT_DB_URL',
  'DATABASE_URL',
  'REPLIT_DEPLOYMENT',
  'REPLIT_DEPLOYMENT_ID',
  'REPL_ID',
  'HOME',
]

export function diagnosiMemoria(): {
  istantanea: { fatta: string; file: number } | null
  hostArchivio: string | null
  variabiliPresenti: string[]
  scrivibili: Record<string, boolean>
} {
  const dentro = leggiMemoria()
  return {
    istantanea: dentro ? { fatta: dentro.fatta, file: Object.keys(dentro.dati).length } : null,
    hostArchivio: hostDelMagazzino(),
    variabiliPresenti: VARIABILI_INTERESSANTI.filter((v) => {
      const x = process.env[v]
      return typeof x === 'string' && x.trim() !== ''
    }),
    scrivibili: {
      dati: siPuoScrivere(CARTELLA_DATI),
      casa: siPuoScrivere(join(process.env.HOME ?? '/tmp', '.vlg')),
      temporanea: siPuoScrivere('/tmp/vlg'),
    },
  }
}

function siPuoScrivere(cartella: string): boolean {
  try {
    mkdirSync(cartella, { recursive: true })
    const prova = join(cartella, '.prova')
    writeFileSync(prova, 'x')
    return true
  } catch {
    return false
  }
}
