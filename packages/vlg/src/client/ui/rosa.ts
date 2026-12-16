/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La rosa vinta all'asta, conservata sul telefono.
 *
 * Il server è la fonte di verità: questa è solo una copia locale per non dover
 * riaprire l'asta ogni volta che vuoi cambiare formazione. Se la copia parla di
 * calciatori che non esistono più nel listone, viene buttata.
 */

import { PER_ID, type Cartellino } from '@shared/dati/serieA.ts'

const CHIAVE = 'vlg.rosa'

interface RosaSalvata {
  lega: string
  ids: string[]
}

export function salvaRosa(lega: string, ids: string[]): void {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify({ lega, ids } satisfies RosaSalvata))
  } catch {
    // Spazio esaurito o modalità privata: si continua senza copia locale.
  }
}

export function leggiRosa(): { lega: string; rosa: Cartellino[] } | null {
  try {
    const grezzo = localStorage.getItem(CHIAVE)
    if (!grezzo) return null
    const dati = JSON.parse(grezzo) as RosaSalvata
    if (!Array.isArray(dati.ids) || dati.ids.length === 0) return null

    const rosa = dati.ids.map((id) => PER_ID.get(id)).filter(Boolean) as Cartellino[]
    // Se il listone è cambiato sotto i piedi, meglio nessuna rosa che una a metà.
    if (rosa.length !== dati.ids.length) return null

    return { lega: dati.lega, rosa }
  } catch {
    return null
  }
}

export function dimenticaRosa(): void {
  try {
    localStorage.removeItem(CHIAVE)
  } catch {
    /* niente da fare */
  }
}

const CHIAVE_FORMAZIONE = 'vlg.formazione'

export function salvaFormazione(ids: string[]): void {
  try {
    localStorage.setItem(CHIAVE_FORMAZIONE, JSON.stringify(ids))
  } catch {
    /* niente da fare */
  }
}

export function leggiFormazione(): Cartellino[] | null {
  try {
    const grezzo = localStorage.getItem(CHIAVE_FORMAZIONE)
    if (!grezzo) return null
    const ids = JSON.parse(grezzo) as string[]
    const scelti = ids.map((id) => PER_ID.get(id)).filter(Boolean) as Cartellino[]
    return scelti.length === ids.length && scelti.length > 0 ? scelti : null
  } catch {
    return null
  }
}
