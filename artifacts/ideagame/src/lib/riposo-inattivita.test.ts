/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from "node:test";
import assert from "node:assert/strict";
import { creaRiposo, RIPOSO_DOPO_MS, CONTROLLO_OGNI_MS, OCCHIATA_MS, DIMENTICATA_DOPO_MS } from "./riposo-inattivita.ts";

const MIN = 60 * 1000;

function banco() {
  const s = { ora: 1_000_000_000, eventi: [] as string[] };
  const r = creaRiposo({
    ora: () => s.ora,
    scollega: () => s.eventi.push("scollega"),
    ricollega: () => s.eventi.push("ricollega"),
    mostra: () => s.eventi.push("mostra"),
    nascondi: () => s.eventi.push("nascondi"),
    rileggi: () => s.eventi.push("rileggi"),
  });
  const avanti = (ms: number) => { s.ora += ms; r.tic(); };
  return { s, r, avanti };
}

test("una pagina che non dichiara niente non va mai a riposo", () => {
  const { s, r, avanti } = banco();
  avanti(10 * RIPOSO_DOPO_MS);
  assert.equal(r.aRiposo(), false);
  assert.deepEqual(s.eventi, []);
});

test("una partita in corso non va mai a riposo, anche se nessuno tocca", () => {
  const { r, avanti } = banco();
  r.dichiara("tv", { niente: false });
  avanti(10 * RIPOSO_DOPO_MS);
  assert.equal(r.aRiposo(), false);
});

test("niente in corso e nessun tocco per 20 minuti: riposo, schermo e socket staccato", () => {
  const { s, r, avanti } = banco();
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS - MIN);
  assert.equal(r.aRiposo(), false);
  avanti(MIN);
  assert.equal(r.aRiposo(), true);
  assert.equal(r.lettureFerme(), true);
  assert.deepEqual(s.eventi, ["scollega", "mostra"]);
});

test("un tocco rimanda il riposo di altri 20 minuti", () => {
  const { r, avanti } = banco();
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS - MIN);
  r.tocco();
  avanti(RIPOSO_DOPO_MS - MIN);
  assert.equal(r.aRiposo(), false);
  avanti(MIN);
  assert.equal(r.aRiposo(), true);
});

test("basta una parte della pagina in corso per restare svegli", () => {
  const { r, avanti } = banco();
  r.dichiara("serata", { niente: true });
  r.dichiara("tavolo", { niente: false });
  avanti(2 * RIPOSO_DOPO_MS);
  assert.equal(r.aRiposo(), false);
});

test("i 20 minuti devono essere di fila: una partita in mezzo li azzera", () => {
  const { r, avanti } = banco();
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS - MIN);
  r.dichiara("tv", { niente: false });
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS - MIN);
  assert.equal(r.aRiposo(), false);
});

test("a riposo: al tocco riprende subito, ricollega e rilegge", () => {
  const { s, r, avanti } = banco();
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS);
  s.eventi.length = 0;
  r.tocco();
  assert.equal(r.aRiposo(), false);
  assert.equal(r.lettureFerme(), false);
  assert.deepEqual(s.eventi, ["ricollega", "nascondi", "rileggi"]);
});

test("a riposo: ogni 15 minuti un'occhiata di mezzo minuto, poi di nuovo ferma", () => {
  const { s, r, avanti } = banco();
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS);
  s.eventi.length = 0;
  avanti(CONTROLLO_OGNI_MS - MIN);
  assert.equal(r.lettureFerme(), true);
  avanti(MIN);
  assert.equal(r.lettureFerme(), false);
  assert.equal(r.aRiposo(), true);
  assert.deepEqual(s.eventi, ["rileggi"]);
  avanti(OCCHIATA_MS);
  assert.equal(r.lettureFerme(), true);
  assert.equal(r.aRiposo(), true);
});

test("se l'occhiata trova una serata partita la pagina si risveglia da sola", () => {
  const { s, r, avanti } = banco();
  r.dichiara("tv", { niente: true });
  avanti(RIPOSO_DOPO_MS);
  avanti(CONTROLLO_OGNI_MS);
  s.eventi.length = 0;
  r.dichiara("tv", { niente: false });
  assert.equal(r.aRiposo(), false);
  assert.deepEqual(s.eventi, ["ricollega", "nascondi", "rileggi"]);
});

test("serata mai chiusa ma ferma da 12 ore conta come dimenticata; una fresca no", () => {
  const { s, r, avanti } = banco();
  r.dichiara("tv", { niente: false, aggiornataIl: s.ora - DIMENTICATA_DOPO_MS + 5 * MIN });
  avanti(RIPOSO_DOPO_MS);
  assert.equal(r.aRiposo(), false);
  avanti(RIPOSO_DOPO_MS);
  assert.equal(r.aRiposo(), true);
  r.dichiara("tv", { niente: false, aggiornataIl: s.ora });
  assert.equal(r.aRiposo(), false);
});

test("se la pagina dichiarata se ne va, non resta niente che dica 'fermo': sveglia", () => {
  const { r, avanti } = banco();
  r.dichiara("lobby", { niente: true });
  avanti(RIPOSO_DOPO_MS);
  assert.equal(r.aRiposo(), true);
  r.ritira("lobby");
  assert.equal(r.aRiposo(), false);
});
