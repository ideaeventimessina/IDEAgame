/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { CategoriaId, Giro, LivelloId } from "./types";
import { LIVELLI, ORDINE_CATEGORIE, MIN_PAROLE_CATEGORIA } from "./dati";

/** Generatore pseudo-casuale iniettabile (per test deterministici). */
export type Rng = () => number;

const rngDefault: Rng = Math.random;

/**
 * Estrae una lettera del livello evitando quelle già uscite (anti-ripetizione).
 * Quando tutte le lettere del livello sono state usate, riparte da capo.
 * `lettereUsate` va letta/salvata in gameConfig.usedContent["nomi-cose-citta"].
 */
export function estraiLettera(
  livello: LivelloId,
  lettereUsate: readonly string[] = [],
  rng: Rng = rngDefault,
): { lettera: string; lettereUsate: string[] } {
  const alfabeto = LIVELLI[livello].lettere.split("");
  const usate = lettereUsate.map((l) => l.toUpperCase());
  let disponibili = alfabeto.filter((l) => !usate.includes(l));
  let base = usate;
  if (disponibili.length === 0) {
    // tutte usate: si ricomincia il ciclo
    disponibili = alfabeto;
    base = [];
  }
  const lettera = disponibili[Math.floor(rng() * disponibili.length)]!;
  return { lettera, lettereUsate: [...base, lettera] };
}

/**
 * Categorie giocabili per una lettera. Una categoria si oscura quando ha meno
 * di MIN_PAROLE_CATEGORIA parole che iniziano con quella lettera: `conteggio`
 * restituisce quante parole ha la categoria per quella lettera (o undefined se
 * la categoria non va oscurata, es. quelle decise dall'AI senza elenco).
 */
export function categorieGiocabili(
  lettera: string,
  conteggio?: (categoria: CategoriaId, lettera: string) => number | undefined,
): CategoriaId[] {
  if (!conteggio) return [...ORDINE_CATEGORIE];
  return ORDINE_CATEGORIE.filter((cat) => {
    const n = conteggio(cat, lettera);
    return n === undefined || n >= MIN_PAROLE_CATEGORIA;
  });
}

/** Compone un nuovo giro: estrae la lettera e calcola le categorie giocabili. */
export function nuovoGiro(
  livello: LivelloId,
  lettereUsate: readonly string[] = [],
  opts: {
    rng?: Rng;
    conteggio?: (categoria: CategoriaId, lettera: string) => number | undefined;
  } = {},
): Giro {
  const { lettera, lettereUsate: usateDopo } = estraiLettera(livello, lettereUsate, opts.rng);
  return {
    lettera,
    livello,
    categorie: categorieGiocabili(lettera, opts.conteggio),
    lettereUsate: usateDopo,
  };
}
