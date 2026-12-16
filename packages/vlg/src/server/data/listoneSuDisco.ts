/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il listone scaricato dal provider, su disco.
 *
 * Regola: se il file non c'è o è rotto, si continua col listone scritto a mano.
 * Nessuna partita deve saltare per colpa di un'importazione andata storta.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sostituisciListone, type Cartellino } from '../../shared/dati/serieA.ts'

const qui = dirname(fileURLToPath(import.meta.url))

/**
 * Dove vive lo stato del club.
 *
 * Si può spostare con `VLG_DATI`, e non è un vezzo da configurazione: **le
 * prove scrivevano qui dentro**. Girando `npm test` sulla macchina di
 * sviluppo, `data/utenti.json` veniva sovrascritto con gli account finti dei
 * test e gli account veri sparivano. È successo, e me ne sono accorto solo
 * perché non riuscivo più a entrare per collaudare.
 *
 * Le prove adesso puntano altrove (vedi lo script `test` in package.json), così
 * non possono più toccare niente di vero.
 */
export const CARTELLA_DATI = scegliCartella()

function scegliCartella(): string {
  /*
    Le prove: **una cartella per processo**.

    `node --test` fa girare i file di prova in parallelo, in processi diversi,
    e tutti scrivevano nella stessa cartella. Il risultato è una prova che passa
    novantanove volte e fallisce la centesima, senza che nessuno abbia toccato
    niente — è successo con la parola del fondatore, sovrascritta da un altro
    file di prova a metà corsa. Una prova ballerina avvelena ogni misura futura,
    perché insegna a rilanciare invece che a guardare.
  */
  const prove = process.env.VLG_DATI_PROVE
  if (prove) return resolve(prove, String(process.pid))
  if (process.env.VLG_DATI) return resolve(process.env.VLG_DATI)
  return join(qui, '..', '..', '..', 'data')
}
export const PERCORSO_LISTONE = join(CARTELLA_DATI, 'listone.json')

/**
 * Che codice sta girando: commit, data e momento della compilazione.
 * Lo scrive `scripts/versione.mjs` alla fine di `npm run build`.
 */
export function versioneCompilata(): Record<string, unknown> {
  try {
    const percorso = join(qui, '..', '..', '..', 'dist', 'versione.json')
    if (!existsSync(percorso)) return { commit: null, nota: 'compilato senza versione' }
    return JSON.parse(readFileSync(percorso, 'utf8')) as Record<string, unknown>
  } catch {
    return { commit: null, nota: 'non leggibile' }
  }
}

/**
 * La cartella dei dati si può scrivere?
 *
 * Sembra una domanda da niente e invece è la prima da farsi quando l'app gira
 * ma "non funziona": se il disco è di sola lettura non si registra nessuno,
 * non si salva un'asta, non resta niente di una lega. Meglio saperlo aprendo
 * `/api/salute` che indovinandolo.
 */
export function statoCartellaDati(): { cartella: string; scrivibile: boolean; errore?: string } {
  try {
    mkdirSync(CARTELLA_DATI, { recursive: true })
    const prova = join(CARTELLA_DATI, '.prova-scrittura')
    writeFileSync(prova, 'ok')
    rmSync(prova)
    return { cartella: CARTELLA_DATI, scrivibile: true }
  } catch (e) {
    return {
      cartella: CARTELLA_DATI,
      scrivibile: false,
      errore: e instanceof Error ? e.message : String(e),
    }
  }
}

export interface ListoneSuDisco {
  versione: number
  stagione: number
  aggiornato: string
  calciatori: Cartellino[]
}

function sembraValido(d: unknown): d is ListoneSuDisco {
  const l = d as ListoneSuDisco
  return (
    !!l &&
    Array.isArray(l.calciatori) &&
    l.calciatori.length >= 120 &&
    l.calciatori.every(
      (c) =>
        typeof c?.id === 'string' &&
        typeof c?.nome === 'string' &&
        typeof c?.squadraReale === 'string' &&
        typeof c?.attributi?.elevazione === 'number',
    )
  )
}

/** Da chiamare all'avvio del server. Dice se ha caricato qualcosa. */
export function caricaListoneSalvato(): boolean {
  try {
    if (!existsSync(PERCORSO_LISTONE)) return false
    const dati = JSON.parse(readFileSync(PERCORSO_LISTONE, 'utf8')) as unknown
    if (!sembraValido(dati)) {
      console.warn('[listone] il file salvato non è utilizzabile: resto su quello scritto a mano')
      return false
    }
    sostituisciListone(dati.calciatori, {
      fonte: 'provider',
      aggiornato: dati.aggiornato,
      stagione: dati.stagione,
    })
    console.log(
      `[listone] caricati ${dati.calciatori.length} calciatori dal provider ` +
        `(stagione ${dati.stagione}, aggiornato ${dati.aggiornato.slice(0, 10)})`,
    )
    return true
  } catch (e) {
    console.warn('[listone] non sono riuscito a rileggere il file:', e)
    return false
  }
}
