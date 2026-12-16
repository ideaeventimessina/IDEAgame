/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Caricatore degli elenchi e del vocabolario per "Nomi Cose Città".
   I file dati vivono in src/data/ncc/ (copiati in dist/data/ncc dal build).
   Il caricamento è PIGRO e in cache: il vocabolario (≈675.000 forme) viene
   decodificato solo alla prima richiesta al giudice, non all'avvio del server.
   Se un file manca, il giudizio degrada con grazia (niente segnale vocabolario,
   ma l'AI continua a funzionare). */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  costruisciElenco,
  decodeVocabolario,
  norm,
  type CategoriaId,
  type Dizionari,
} from "@workspace/nomi-cose-citta-engine";
import { logger } from "./logger.js";

/** Categorie con elenco curato (oltre a nomi/città, che stanno in elenchi.json). */
const CATEGORIE_CON_LISTA: CategoriaId[] = [
  "animali",
  "frutta",
  "mestieri",
  "corpo",
  "colori",
  "sport",
  "emozioni",
  "abbigliamento",
  "marche",
];

const qui = dirname(fileURLToPath(import.meta.url));

/** Trova un file dati provando i percorsi plausibili (src in dev, dist in prod). */
function trovaDato(nome: string): string | null {
  const candidati = [
    join(qui, "../data/ncc", nome), // src/lib → src/data/ncc (dev, tsx)
    join(qui, "data/ncc", nome), // dist/index.mjs → dist/data/ncc (bundle)
    join(process.cwd(), "src/data/ncc", nome),
    join(process.cwd(), "dist/data/ncc", nome),
  ];
  for (const p of candidati) {
    if (existsSync(p)) return p;
  }
  return null;
}

function leggiJson<T>(nome: string): T | null {
  const p = trovaDato(nome);
  if (!p) {
    logger.warn({ nome }, "[NCC] file dati non trovato");
    return null;
  }
  try {
    return JSON.parse(readFileSync(p, "utf8")) as T;
  } catch (err) {
    logger.error({ err, nome }, "[NCC] errore leggendo file dati");
    return null;
  }
}

let cache: Dizionari | null = null;

/** Restituisce (e mette in cache) gli elenchi + vocabolario per il giudizio locale. */
export function dizionari(): Dizionari {
  if (cache) return cache;

  const elenchi = leggiJson<{ nomi?: string[]; citta?: string[] }>("elenchi.json") ?? {};
  const cat =
    leggiJson<Record<string, string[]>>("categorie.json") ?? ({} as Record<string, string[]>);

  // nomi + nomi extra (stranieri d'uso comune, iniziali rare)
  const nomi = costruisciElenco([...(elenchi.nomi ?? []), ...(cat._nomiExtra ?? [])]);
  const citta = costruisciElenco(elenchi.citta ?? []);

  // elenchi curati per le altre categorie: forma normalizzata + forma senza spazi
  const liste: Partial<Record<CategoriaId, Set<string>>> = {};
  const listeSenzaSpazi: Partial<Record<CategoriaId, Set<string>>> = {};
  for (const c of CATEGORIE_CON_LISTA) {
    const parole = cat[c] ?? [];
    if (!parole.length) continue;
    const set = new Set<string>();
    const sq = new Set<string>();
    for (const p of parole) {
      const n = norm(p);
      if (!n) continue;
      set.add(n);
      if (n.indexOf(" ") >= 0) sq.add(n.replace(/ /g, ""));
    }
    liste[c] = set;
    listeSenzaSpazi[c] = sq;
  }

  // prestiti (parole straniere d'uso comune / prodotti usati come nomi comuni)
  const prestiti = new Set<string>();
  for (const p of cat._prestiti ?? []) {
    const n = norm(p);
    if (n) prestiti.add(n);
  }

  let vocabolario: Set<string> | undefined;
  const voc = leggiJson<{ d?: string }>("vocabolario.json");
  if (voc && typeof voc.d === "string") {
    try {
      vocabolario = decodeVocabolario(voc.d);
    } catch (err) {
      logger.error({ err }, "[NCC] errore decodificando il vocabolario");
    }
  }

  logger.info(
    {
      nomi: nomi.size,
      citta: citta.size,
      vocabolario: vocabolario?.size ?? 0,
      liste: Object.fromEntries(CATEGORIE_CON_LISTA.map((c) => [c, liste[c]?.size ?? 0])),
      prestiti: prestiti.size,
    },
    "[NCC] dizionari caricati",
  );
  cache = { nomi, citta, vocabolario, liste, listeSenzaSpazi, prestiti };
  return cache;
}

/** True se almeno gli elenchi sono disponibili (il giudice locale funziona). */
export function dizionariPronti(): boolean {
  const d = dizionari();
  return d.nomi.size > 0 || d.citta.size > 0;
}
