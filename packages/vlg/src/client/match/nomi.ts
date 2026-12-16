/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Nomi, numeri e tinte: le poche cose che servono sia in campo sia nei menù.
 *
 * Stanno qui e non nel renderer perché la mezza dozzina di schermate che
 * scrivono il cognome di un calciatore non devono tirarsi dietro un motore
 * grafico: così il 2D e il 3D restano entrambi caricabili solo a partita
 * iniziata, e chi guarda la classifica non scarica né l'uno né l'altro.
 */

import { MATCH } from '@shared/sim/constants.ts'

/**
 * Il numero di maglia. Non ce l'abbiamo nei dati, quindi si ricava dal nome:
 * arbitrario ma **stabile**, che è l'unica cosa che conta — un numero che
 * cambia a ogni partita si nota subito e dà fastidio.
 */
export function numeroMaglia(g: { nome: string; posto: number }): number {
  if (g.posto === MATCH.keeperIndex) return 1
  let h = 0
  for (let i = 0; i < g.nome.length; i++) h = (h * 31 + g.nome.charCodeAt(i)) >>> 0
  return 2 + (h % 98)
}

/**
 * "Lautaro Martinez" → "Martinez": sulla maglia ci sta solo il cognome.
 *
 * Attenzione ai cognomi composti: prendere l'ultima parola trasformava
 * "Giovanni Di Lorenzo" in "Lorenzo". Le particelle vanno tenute insieme.
 */
const PARTICELLE = new Set([
  'di',
  'de',
  'del',
  'della',
  'dello',
  'dei',
  'degli',
  'da',
  'dal',
  'dalla',
  'la',
  'lo',
  'le',
  'van',
  'von',
  'der',
  'den',
  'ten',
  'ter',
  'el',
  'al',
  'bin',
  'dos',
  'das',
  'do',
  'mc',
  'mac',
  "o'",
  'saint',
  'st',
])

export function cognome(nome: string): string {
  const parti = nome.trim().split(/\s+/)
  if (parti.length < 2) return nome.trim()

  // Si risale finché si incontrano particelle: "Di Lorenzo", "van der Sar".
  let inizio = parti.length - 1
  while (inizio > 1 && PARTICELLE.has(parti[inizio - 1]!.toLowerCase().replace(/\.$/, ''))) {
    inizio--
  }
  return parti.slice(inizio).join(' ')
}

/** Scurisce un colore, per le ombre di maglia, pelle e calzettoni. */
export function scurisci(colore: string, fattore: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(colore)
  if (!m) return colore
  const n = parseInt(m[1]!, 16)
  const r = Math.round(((n >> 16) & 255) * fattore)
  const g = Math.round(((n >> 8) & 255) * fattore)
  const b = Math.round((n & 255) * fattore)
  return `rgb(${r},${g},${b})`
}
