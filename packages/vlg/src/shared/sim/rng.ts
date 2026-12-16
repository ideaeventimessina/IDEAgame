/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Generatore pseudocasuale deterministico (mulberry32).
 *
 * La simulazione non deve MAI usare Math.random: client e server devono poter
 * ricalcolare lo stesso tick e ottenere lo stesso risultato, altrimenti la
 * predizione lato client va fuori sincrono.
 *
 * Lo stato è un intero a 32 bit tenuto dentro StatoPartita.seme.
 */

export interface Rng {
  /** Prossimo numero in [0, 1). */
  next(): number
  /** Stato corrente, da risalvare nello stato partita. */
  stato(): number
}

export function creaRng(seme: number): Rng {
  let s = seme >>> 0
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    stato() {
      return s >>> 0
    },
  }
}

/** Semina a partire da una stringa (utile per generare un seme da un id partita). */
export function semeDaStringa(s: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
