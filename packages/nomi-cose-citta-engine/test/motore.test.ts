/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  estraiLettera,
  nuovoGiro,
  categorieGiocabili,
  calcolaPunteggioGiro,
  verdettoLocale,
  decodeVocabolario,
  nelVocabolario,
  costruisciElenco,
  norm,
  LIVELLI,
  ORDINE_CATEGORIE,
  PUNTI,
  type VoceGiocatore,
  type Dizionari,
} from "../src/index";

/* ───────────────── Estrazione lettera + anti-ripetizione ───────────────── */

test("estraiLettera resta dentro l'alfabeto del livello", () => {
  const alfabeto = LIVELLI.esperti.lettere.split("");
  for (let i = 0; i < 200; i++) {
    const { lettera } = estraiLettera("esperti", []);
    assert.ok(alfabeto.includes(lettera), `${lettera} non è nell'alfabeto esperti`);
  }
});

test("estraiLettera non ripete finché l'alfabeto non è esaurito", () => {
  // rng che scorre: sceglie sempre il primo disponibile
  const rng = () => 0;
  let usate: string[] = [];
  const uscite: string[] = [];
  const n = LIVELLI.bambini.lettere.length;
  for (let i = 0; i < n; i++) {
    const r = estraiLettera("bambini", usate, rng);
    uscite.push(r.lettera);
    usate = r.lettereUsate;
  }
  // tutte diverse: nessuna ripetizione prima dell'esaurimento
  assert.equal(new Set(uscite).size, n);
  assert.equal(usate.length, n);
});

test("estraiLettera riparte quando tutte le lettere sono usate", () => {
  const tutte = LIVELLI.bambini.lettere.split("");
  const r = estraiLettera("bambini", tutte, () => 0);
  assert.ok(tutte.includes(r.lettera));
  // il ciclo è ripartito: usate contiene solo la nuova lettera
  assert.equal(r.lettereUsate.length, 1);
});

test("nuovoGiro produce categorie e porta avanti le lettere usate", () => {
  const giro = nuovoGiro("esperti", ["A", "B"], { rng: () => 0 });
  assert.ok(LIVELLI.esperti.lettere.includes(giro.lettera));
  assert.deepEqual(giro.categorie, ORDINE_CATEGORIE);
  assert.equal(giro.lettereUsate.length, 3);
  assert.ok(giro.lettereUsate.includes(giro.lettera));
});

test("categorieGiocabili oscura chi ha meno di 3 parole", () => {
  const conteggio = (cat: string) => (cat === "colori" ? 1 : 10);
  const giocabili = categorieGiocabili("H", conteggio as never);
  assert.ok(!giocabili.includes("colori"));
  assert.ok(giocabili.includes("nomi"));
});

/* ───────────────────────────── Punteggio ──────────────────────────────── */

function voce(
  giocatore: string,
  categoria: VoceGiocatore["categoria"],
  parola: string,
  valida: boolean,
  tempoMs: number,
): VoceGiocatore {
  return { giocatore, categoria, parola, valida, tempoMs };
}

test("unica vale +10, doppia +5", () => {
  // due giocatori: 'cane' doppio su animali; 'ananas' unico per A
  const voci: VoceGiocatore[] = [
    voce("A", "animali", "cane", true, 3000),
    voce("A", "frutta", "ananas", true, 4000),
    voce("B", "animali", "cane", true, 9000),
  ];
  const res = calcolaPunteggioGiro(voci, 10000);
  const a = res.find((r) => r.giocatore === "A")!;
  const b = res.find((r) => r.giocatore === "B")!;
  // A: cane doppia (+5) + ananas unica (+10) = 15 base
  assert.equal(a.puntiBase, PUNTI.DOPPIA + PUNTI.UNICA);
  // B: cane doppia (+5) = 5 base
  assert.equal(b.puntiBase, PUNTI.DOPPIA);
});

test("parola sbagliata vale 0, mancante vale 0", () => {
  const voci: VoceGiocatore[] = [
    voce("A", "cose", "xyzzy", false, 5000), // sbagliata
    voce("A", "citta", "", false, 10000), // mancante
  ];
  const res = calcolaPunteggioGiro(voci, 10000);
  assert.equal(res[0]!.puntiBase, 0);
  assert.equal(res[0]!.esiti[0]!.stato, "no");
  assert.equal(res[0]!.esiti[1]!.stato, "vuota");
});

test("parola ripetuta dallo stesso giocatore vale -1", () => {
  // 'rosa' come nome e come colore: la seconda è ripetuta
  const voci: VoceGiocatore[] = [
    voce("A", "nomi", "Rosa", true, 2000),
    voce("A", "colori", "rosa", true, 2500),
  ];
  const res = calcolaPunteggioGiro(voci, 10000);
  const a = res[0]!;
  assert.equal(a.esiti[0]!.stato, "unica");
  assert.equal(a.esiti[1]!.stato, "ripetuta");
  assert.equal(a.puntiBase, PUNTI.UNICA + PUNTI.RIPETUTA); // 10 - 1 = 9
});

test("bonus velocità +20 al più veloce fra chi ha almeno una giusta", () => {
  const voci: VoceGiocatore[] = [
    voce("A", "animali", "antilope", true, 2000),
    voce("B", "animali", "balena", true, 8000),
    voce("C", "cose", "", false, 10000), // nessuna giusta → non candidato
  ];
  const res = calcolaPunteggioGiro(voci, 10000);
  const a = res.find((r) => r.giocatore === "A")!;
  const b = res.find((r) => r.giocatore === "B")!;
  const c = res.find((r) => r.giocatore === "C")!;
  assert.equal(a.bonusVelocita, true);
  assert.equal(a.puntiGiro, a.puntiBase + PUNTI.BONUS_VELOCITA);
  assert.equal(b.bonusVelocita, false);
  assert.equal(c.bonusVelocita, false);
});

test("bonus velocità condiviso a parità di tempo", () => {
  const voci: VoceGiocatore[] = [
    voce("A", "animali", "antilope", true, 3000),
    voce("B", "animali", "balena", true, 3000),
  ];
  const res = calcolaPunteggioGiro(voci, 10000);
  assert.ok(res.every((r) => r.bonusVelocita === true));
});

/* ───────────────────────── Dizionario / verdetto ──────────────────────── */

test("verdettoLocale: giudice interno locale e DEFINITIVO (niente AI)", () => {
  const diz: Dizionari = {
    nomi: new Set(["marco"]),
    citta: new Set(["roma"]),
    vocabolario: new Set(["tavolo", "cane", "correre", "correndo", "correva"]),
    liste: { animali: new Set(["cane", "gatto"]), marche: new Set(["ferrari"]) },
    listeSenzaSpazi: { animali: new Set(), marche: new Set() },
    prestiti: new Set(["computer", "jeans"]),
  };
  // nomi/città in elenco → ok, fuori elenco → no (niente più null/AI)
  assert.equal(verdettoLocale("nomi", "Marco", diz), "ok");
  assert.equal(verdettoLocale("citta", "Roma", diz), "ok");
  assert.equal(verdettoLocale("nomi", "Zbigniew", diz), "no");
  // categorie con elenco curato: dentro → ok, inventata → no
  assert.equal(verdettoLocale("animali", "Cane", diz), "ok");
  assert.equal(verdettoLocale("marche", "Ferrari", diz), "ok");
  assert.equal(verdettoLocale("animali", "xyzzy", diz), "no");
  // cose: parola vera del vocabolario → ok; verbo → no; animale tra le cose → no
  assert.equal(verdettoLocale("cose", "tavolo", diz), "ok");
  assert.equal(verdettoLocale("cose", "correre", diz), "no"); // è un verbo
  assert.equal(verdettoLocale("cose", "cane", diz), "no"); // è un animale
  // cose: prestito d'uso comune → ok anche se non nel vocabolario
  assert.equal(verdettoLocale("cose", "computer", diz), "ok");
  assert.equal(verdettoLocale("cose", "sgrunf", diz), "no"); // inventata
  assert.equal(verdettoLocale("nomi", "", diz), "no"); // vuota
});

test("città riconosciuta anche senza spazi", () => {
  // costruisciElenco aggiunge la forma 'newyork' accanto a 'new york'
  const diz: Dizionari = { nomi: new Set(), citta: costruisciElenco(["New York"]) };
  assert.equal(verdettoLocale("citta", "NewYork", diz), "ok");
  assert.equal(verdettoLocale("citta", "new york", diz), "ok");
});

test("decodeVocabolario ricostruisce il delta-encoding a prefisso", () => {
  // "casa", "caso" (2+so), "casotto" (3+otto)
  const set = decodeVocabolario("0casa 3o 3otto");
  assert.ok(set.has("casa"));
  assert.ok(set.has("caso"));
  assert.ok(set.has("casotto"));
  assert.equal(set.size, 3);
});

test("nelVocabolario usa il set se presente", () => {
  const diz: Dizionari = { nomi: new Set(), citta: new Set(), vocabolario: new Set(["tavolo"]) };
  assert.equal(nelVocabolario("Tavolo", diz), true);
  assert.equal(nelVocabolario("inventata", diz), false);
});

test("norm toglie accenti e punteggiatura", () => {
  assert.equal(norm("  Città! "), "citta");
  assert.equal(norm("Perché"), "perche");
});
