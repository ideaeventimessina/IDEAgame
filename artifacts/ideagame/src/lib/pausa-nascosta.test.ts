/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from "node:test";
import assert from "node:assert/strict";
import { creaPausa, daFermare, PAUSA_DOPO_MS } from "./pausa-nascosta.ts";

function banco() {
  const s = { nascosta: false, eventi: [] as string[], timer: null as null | (() => void), ms: 0 };
  const p = creaPausa({
    nascosta: () => s.nascosta,
    scollega: () => s.eventi.push("scollega"),
    ricollega: () => s.eventi.push("ricollega"),
    aspetta: (fn, ms) => { s.timer = fn; s.ms = ms; return 1; },
    annulla: () => { s.timer = null; },
  });
  return { s, p };
}

test("una pagina visibile non va mai in pausa", () => {
  const { s, p } = banco();
  p.cambia();
  assert.equal(s.timer, null);
  assert.equal(p.inPausa(), false);
});

test("nascosta 15 minuti si scollega, riguardata si ricollega", () => {
  const { s, p } = banco();
  s.nascosta = true; p.cambia();
  assert.equal(s.ms, PAUSA_DOPO_MS);
  assert.deepEqual(s.eventi, []);
  s.timer!();
  assert.equal(p.inPausa(), true);
  s.nascosta = false; p.cambia();
  assert.equal(p.inPausa(), false);
  assert.deepEqual(s.eventi, ["scollega", "ricollega"]);
});

test("tornare prima dei 15 minuti annulla la pausa", () => {
  const { s, p } = banco();
  s.nascosta = true; p.cambia();
  s.nascosta = false; p.cambia();
  assert.equal(s.timer, null);
  assert.deepEqual(s.eventi, []);
});

test("si fermano solo le letture della nostra API", () => {
  const o = "https://ideagame.it";
  assert.equal(daFermare("/api/home/music-config", "GET", o), true);
  assert.equal(daFermare("/api/home/risposta", "POST", o), false);
  assert.equal(daFermare("/audio/a.mp3", "GET", o), false);
  assert.equal(daFermare("https://altro.it/api/x", "GET", o), false);
});
