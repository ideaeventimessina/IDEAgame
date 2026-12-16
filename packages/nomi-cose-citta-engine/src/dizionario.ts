/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { CategoriaId, Dizionari, VerdettoLocale } from "./types";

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

/* Articoli in testa da ignorare per i doppioni e il confronto in elenco
   («L'Aquila» e «Aquila» sono la stessa risposta). Fedele allo standalone. */
const ARTICOLO = /^(l|la|le|il|lo|li|i|gli|los|las|el|al) (?=.{3,})/;
/** Forma canonica: normalizzata, senza l'articolo iniziale. */
function canon(n: string): string {
  return n.replace(ARTICOLO, "");
}

/** Articoli e preposizioni: una risposta non può essere fatta solo di questi. */
const SMALL = new Set(
  "a,ad,al,allo,alla,ai,agli,alle,con,d,da,dal,dalla,dei,del,della,delle,dello,di,e,ed,i,il,in,l,la,le,lo,nel,nella,per,su,sul,sulla,un,una,uno".split(
    ",",
  ),
);

/** Categorie che NON sono "cose": servono a bocciare un animale/mestiere/emozione
    scritto nella categoria Cose. */
const NON_COSE: CategoriaId[] = ["animali", "mestieri", "emozioni"];

/* Decoder del vocabolario compresso (public/vocabolario.json → campo `d`).
   Ogni token: la prima cifra è quanti caratteri tenere dalla parola precedente,
   il resto è il suffisso nuovo. Delta-encoding a prefisso condiviso (0-9). */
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

/** Possibili singolari di una parola al plurale (fedele allo standalone `forms`). */
function forme(t: string): string[] {
  const o = [t];
  const b = t.slice(0, -1);
  const b2 = t.slice(0, -2);
  if (/hi$/.test(t)) o.push(b2 + "o", b2 + "a");
  if (/he$/.test(t)) o.push(b2 + "a");
  if (/i$/.test(t)) o.push(b + "o", b + "e", b + "a", b + "io");
  if (/e$/.test(t)) o.push(b + "a", b + "ia");
  return o;
}

/** Un token (o una sua forma singolare) è nell'insieme? */
function tokIn(set: Set<string>, t: string): boolean {
  return forme(t).some((f) => set.has(f));
}

/** Troppo corta o fatta solo di articoli/preposizioni → non vale. */
function tooShort(n: string): boolean {
  const ts = n.split(" ").filter(Boolean);
  return ts.join("").length < 2 || ts.every((t) => SMALL.has(t));
}

/** L'elenco (e la sua forma senza spazi) di una categoria. */
function elencoDi(
  categoria: CategoriaId,
  diz: Dizionari,
): { set?: Set<string>; sq?: Set<string> } {
  if (categoria === "nomi") return { set: diz.nomi };
  if (categoria === "citta") return { set: diz.citta };
  return { set: diz.liste?.[categoria], sq: diz.listeSenzaSpazi?.[categoria] };
}

/** La parola (normalizzata) è nell'elenco della categoria? Fedele a `inList`. */
function inElenco(categoria: CategoriaId, n: string, diz: Dizionari): boolean {
  const { set, sq } = elencoDi(categoria, diz);
  if (!set) return false;
  if (set.has(n)) return true;
  const c = canon(n);
  if (c !== n && set.has(c)) return true;
  const q = senzaSpazi(n);
  if (q !== n && q.length > 3 && (set.has(q) || (sq ? sq.has(q) : false))) return true;
  // nomi propri, città e marche: serve la voce esatta, niente forme singolari
  if (categoria === "nomi" || categoria === "citta" || categoria === "marche") return false;
  return n.indexOf(" ") < 0 && tokIn(set, n);
}

/** La parola è nel vocabolario italiano? null se il vocabolario non è caricato. */
function inVoc(n: string, diz: Dizionari): boolean | null {
  if (diz.prestiti?.has(n)) return true;
  if (!diz.vocabolario) return null;
  const voc = diz.vocabolario;
  const ts = n.split(" ").filter(Boolean);
  return (
    ts.length > 0 &&
    ts.every(
      (t) => SMALL.has(t) || (diz.prestiti?.has(t) ?? false) || (t.length > 1 && tokIn(voc, t)),
    )
  );
}

/** Un infinito è un verbo se nel vocabolario esistono anche gerundio e imperfetto. */
function isVerbo(n: string, diz: Dizionari): boolean {
  if (!diz.vocabolario || n.indexOf(" ") >= 0) return false;
  const m = /^(.{2,})(are|ere|ire)$/.exec(n);
  if (!m) return false;
  const st = m[1]!;
  const are = m[2] === "are";
  const voc = diz.vocabolario;
  return (
    voc.has(st + (are ? "ando" : "endo")) &&
    voc.has(st + (are ? "ava" : m[2] === "ere" ? "eva" : "iva"))
  );
}

/**
 * Verdetto LOCALE e DEFINITIVO di una voce, senza rete e senza AI.
 * È il "giudice interno addestrato": elenchi curati per categoria + vocabolario
 * italiano + prestiti, con controllo di verbi e categoria incrociata per le Cose.
 * Fedele a `localVerdict` + `fallbackVerdict` dello standalone (senza Claude).
 * Restituisce sempre "ok" oppure "no" (mai null).
 */
export function verdettoLocale(
  categoria: CategoriaId,
  parola: string,
  diz: Dizionari,
): VerdettoLocale {
  const n = norm(parola);
  if (!n || tooShort(n)) return "no";

  // 1) nell'elenco della categoria (tranne "cose", che non ha elenco finito) → ok
  if (categoria !== "cose" && inElenco(categoria, n, diz)) return "ok";

  // 2) fallback locale (al posto dell'AI)
  if (categoria === "cose") {
    const v = inVoc(n, diz);
    if (v === null) return "ok"; // vocabolario non caricato: indulgente come lo standalone
    const eUnNome = diz.nomi.has(n) && !(diz.vocabolario?.has(n) ?? false);
    const vale = v && !isVerbo(n, diz) && !NON_COSE.some((k) => inElenco(k, n, diz)) && !eUnNome;
    return vale ? "ok" : "no";
  }
  // nomi/città/altre categorie non in elenco → bocciata (niente AI)
  return "no";
}

/** La parola è nel vocabolario italiano? (compatibilità: segnale per l'AI). */
export function nelVocabolario(parola: string, diz: Dizionari): boolean {
  if (!diz.vocabolario) return false;
  const n = norm(parola);
  return diz.vocabolario.has(n) || diz.vocabolario.has(senzaSpazi(n));
}

/** Quante parole dell'elenco di una categoria iniziano con `lettera`
    (per decidere se la categoria è giocabile). undefined = non oscurare. */
export function conteggioPerLettera(
  categoria: CategoriaId,
  lettera: string,
  diz: Dizionari,
): number | undefined {
  if (categoria === "cose") return undefined; // le cose si giocano sempre
  const { set } = elencoDi(categoria, diz);
  if (!set) return undefined;
  const ch = norm(lettera).charAt(0);
  let n = 0;
  for (const w of set) if (w.charAt(0) === ch) n++;
  return n;
}
