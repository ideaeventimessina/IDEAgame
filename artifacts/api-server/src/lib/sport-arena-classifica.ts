/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Sport Arena — logica pura delle classifiche (niente I/O, niente DB).
   Validazione gioco/nome e ordinamento: isolata qui per poterla testare. */

export const GIOCHI_VALIDI = [
  "padel",
  "calcio",
  "basket",
  "nuoto",
  "equitazione",
  "ostacoli",
] as const;

export type GiocoValido = (typeof GIOCHI_VALIDI)[number];

export const LIMITE_CLASSIFICA = 20;
const LUNGHEZZA_MAX_NOME = 24;

export function giocoValido(gioco: unknown): gioco is GiocoValido {
  return typeof gioco === "string" && (GIOCHI_VALIDI as readonly string[]).includes(gioco);
}

/* Normalizza il nome: taglia gli spazi, limita la lunghezza. Null = nome vuoto
   (da rifiutare con 400). */
export function normalizzaNome(nome: unknown): string | null {
  if (typeof nome !== "string") return null;
  const pulito = nome.trim().slice(0, LUNGHEZZA_MAX_NOME);
  return pulito.length > 0 ? pulito : null;
}

export interface RigaClassifica {
  nome: string;
  vittorie: number;
}

/* Ordina per vittorie decrescenti (a parità, per nome crescente così il risultato
   è stabile) e taglia ai primi LIMITE_CLASSIFICA. */
export function ordina(righe: readonly RigaClassifica[]): RigaClassifica[] {
  return [...righe]
    .sort((a, b) => b.vittorie - a.vittorie || a.nome.localeCompare(b.nome))
    .slice(0, LIMITE_CLASSIFICA);
}

/* Somma le classifiche di tutti i giochi in una classifica generale per nome. */
export function sommaGenerale(perGioco: readonly RigaClassifica[][]): RigaClassifica[] {
  const totali = new Map<string, number>();
  for (const righe of perGioco) {
    for (const { nome, vittorie } of righe) {
      totali.set(nome, (totali.get(nome) ?? 0) + vittorie);
    }
  }
  const righe: RigaClassifica[] = Array.from(totali, ([nome, vittorie]) => ({ nome, vittorie }));
  return ordina(righe);
}
