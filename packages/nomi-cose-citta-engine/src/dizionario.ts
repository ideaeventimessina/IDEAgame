/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { CategoriaId, Dizionari, VerdettoLocale } from "./types";
import { CATEGORIE } from "./dati";

/* Normalizzazione identica allo standalone (public/index.html, funzione `norm`):
   minuscolo, via accenti, solo lettere/cifre/spazi, spazi compressi. */
export function norm(w: string): string {
  return String(w || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* Decoder del vocabolario compresso (public/vocabolario.json → campo `d`).
   Ogni token: la prima cifra è quanti caratteri tenere dalla parola precedente,
   il resto è il suffisso nuovo. Delta-encoding a prefisso condiviso (0-9).
   Fedele al decoder dello standalone. */
export function decodeVocabolario(d: string): Set<string> {
  const set = new Set<string>();
  let prev = "";
  for (const t of d.split(" ")) {
    if (!t) continue;
    const w = prev.slice(0, +t.charAt(0)) + t.slice(1);
    set.add(w);
    prev = w;
  }
  return set;
}

/** Variante "senza spazi" (lo standalone accetta «cocacola», «newyork»). */
function senzaSpazi(n: string): string {
  return n.replace(/ /g, "");
}

/**
 * Costruisce un elenco pronto per il giudizio locale a partire da parole grezze:
 * normalizza ogni voce e ne aggiunge anche la forma senza spazi, così «New York»
 * vale sia scritto «new york» sia «newyork» (come nello standalone).
 */
export function costruisciElenco(parole: Iterable<string>): Set<string> {
  const set = new Set<string>();
  for (const p of parole) {
    const n = norm(p);
    if (!n) continue;
    set.add(n);
    const ns = senzaSpazi(n);
    if (ns !== n) set.add(ns);
  }
  return set;
}

/**
 * Verdetto LOCALE di una voce, senza rete.
 *  - categorie con elenco (nomi, città): se la parola c'è → "ok", altrimenti null
 *    (lo standalone lascia comunque decidere l'AI per nomi/città rari);
 *  - altre categorie: null (le decide l'AI), salvo che il vocabolario non la
 *    conosca: resta null perché la categoria la deve comunque valutare l'AI.
 * Restituisce "ok" | "no" | null (null = incerto, va chiesto all'AI).
 */
export function verdettoLocale(
  categoria: CategoriaId,
  parola: string,
  dizionari: Dizionari,
): VerdettoLocale {
  const n = norm(parola);
  if (!n) return "no";
  const cat = CATEGORIE[categoria];
  if (cat.modo === "elenco") {
    const elenco = categoria === "nomi" ? dizionari.nomi : dizionari.citta;
    if (elenco.has(n) || elenco.has(senzaSpazi(n))) return "ok";
    return null; // non in elenco: rarità → la decide l'AI
  }
  // categorie AI: il verdetto locale non è mai definitivo
  return null;
}

/** La parola è nel vocabolario italiano? (segnale `nel_vocabolario` per l'AI). */
export function nelVocabolario(parola: string, dizionari: Dizionari): boolean {
  if (!dizionari.vocabolario) return false;
  const n = norm(parola);
  return dizionari.vocabolario.has(n) || dizionari.vocabolario.has(senzaSpazi(n));
}
