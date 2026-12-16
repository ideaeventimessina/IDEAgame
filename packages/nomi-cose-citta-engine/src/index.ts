/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

export * from "./types";
export { CATEGORIE, ORDINE_CATEGORIE, LIVELLI, PUNTI, MIN_PAROLE_CATEGORIA } from "./dati";
export {
  norm,
  decodeVocabolario,
  verdettoLocale,
  nelVocabolario,
  costruisciElenco,
  conteggioPerLettera,
} from "./dizionario";
export { estraiLettera, categorieGiocabili, nuovoGiro, type Rng } from "./giro";
export { calcolaPunteggioGiro } from "./punteggio";
