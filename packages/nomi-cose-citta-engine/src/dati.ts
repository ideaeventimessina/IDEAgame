/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { Categoria, CategoriaId, Livello, LivelloId } from "./types";

/* Le categorie e le loro definizioni sono riprese fedelmente dallo standalone
   "Nomi Cose Città Pop" (server.js, costante CATS): le definizioni servono al
   giudice AI, il campo `modo` dice chi decide il verdetto. */
export const CATEGORIE: Record<CategoriaId, Categoria> = {
  nomi: { id: "nomi", etichetta: "Nomi", definizione: "nomi propri di persona realmente in uso", modo: "elenco" },
  cose: { id: "cose", etichetta: "Cose", definizione: "oggetti concreti e inanimati; non valgono persone, animali, luoghi, verbi, aggettivi o concetti astratti", modo: "ai" },
  citta: { id: "citta", etichetta: "Città", definizione: "città o comuni realmente esistenti, di qualsiasi paese, con il nome usato in italiano", modo: "elenco" },
  animali: { id: "animali", etichetta: "Animali", definizione: "animali", modo: "ai" },
  frutta: { id: "frutta", etichetta: "Frutta e verdura", definizione: "frutti, ortaggi o verdure", modo: "ai" },
  mestieri: { id: "mestieri", etichetta: "Mestieri", definizione: "mestieri e professioni", modo: "ai" },
  corpo: { id: "corpo", etichetta: "Parti del corpo", definizione: "parti, organi, ossa o muscoli del corpo umano", modo: "ai" },
  colori: { id: "colori", etichetta: "Colori", definizione: "nomi di colori o tonalità", modo: "ai" },
  sport: { id: "sport", etichetta: "Sport", definizione: "discipline sportive", modo: "ai" },
  emozioni: { id: "emozioni", etichetta: "Emozioni", definizione: "emozioni, sentimenti e stati d'animo", modo: "ai" },
  abbigliamento: { id: "abbigliamento", etichetta: "Abbigliamento", definizione: "capi di vestiario, scarpe e accessori che si indossano", modo: "ai" },
  marche: { id: "marche", etichetta: "Marche", definizione: "marche, aziende e prodotti con un logo famoso", modo: "ai" },
};

/** Ordine canonico delle categorie (come nello standalone). */
export const ORDINE_CATEGORIE: CategoriaId[] = [
  "nomi", "cose", "citta", "animali", "frutta", "mestieri",
  "corpo", "colori", "sport", "emozioni", "abbigliamento", "marche",
];

/* Lettere per livello, identiche allo standalone (public/index.html):
   LETTERS (bambini) e LETTERS_PRO (esperti). J,K,W,X,Y restano fuori sempre. */
export const LIVELLI: Record<LivelloId, Livello> = {
  bambini: {
    id: "bambini",
    etichetta: "Bambini",
    lettere: "ABCDEFGILMNOPRSTV", // 17 lettere, senza H,Q,U,Z
    tempoMs: 15000,
    graziaMs: 2500,
  },
  esperti: {
    id: "esperti",
    etichetta: "Esperti",
    lettere: "ABCDEFGHILMNOPQRSTUVZ", // 21 lettere dell'alfabeto italiano
    tempoMs: 10000,
    graziaMs: 2500,
  },
};

/* ───── Punteggio (costanti fedeli allo standalone) ─────
   +10 risposta giusta e unica, +5 giusta ma data anche da altri,
   -1 parola ripetuta dallo stesso giocatore nel giro, 0 sbagliata/mancante,
   +20 al più veloce (fra chi ha almeno una giusta). */
export const PUNTI = {
  UNICA: 10,
  DOPPIA: 5,
  RIPETUTA: -1,
  NO: 0,
  VUOTA: 0,
  BONUS_VELOCITA: 20,
} as const;

/** Minimo di parole in elenco perché una categoria sia giocabile per una lettera. */
export const MIN_PAROLE_CATEGORIA = 3;
