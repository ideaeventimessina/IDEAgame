/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Test del motore VP del burraco: calcolo automatico (modo 'vittoria' e 'differenza')
 * e prevalenza dell'override manuale. Niente db, niente server.
 *   node --test src/routes/gestione-burraco-vp.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { calcolaVp, vpEffettivi, regoleDa, VP_REGOLE_DEFAULT, type VpRegole } from "./gestione-burraco-vp.ts";

// ── modo 'vittoria' (default) ───────────────────────────────────────────────────
test("vp vittoria: chi fa più punti prende 2, l'altro 0", () => {
  assert.deepEqual(calcolaVp(1200, 850), { vpA: 2, vpB: 0 });
  assert.deepEqual(calcolaVp(850, 1200), { vpA: 0, vpB: 2 });
});

test("vp vittoria: parità esatta ⇒ 1 a testa", () => {
  assert.deepEqual(calcolaVp(1000, 1000), { vpA: 1, vpB: 1 });
});

test("vp vittoria: soglia pareggio tratta i margini piccoli come pareggio", () => {
  const r: VpRegole = { ...VP_REGOLE_DEFAULT, sogliaPareggio: 50 };
  assert.deepEqual(calcolaVp(1020, 1000, r), { vpA: 1, vpB: 1 }); // diff 20 <= 50
  assert.deepEqual(calcolaVp(1100, 1000, r), { vpA: 2, vpB: 0 }); // diff 100 > 50
});

// ── modo 'differenza' (scala a gradini, somma fissa) ──────────────────────────────
test("vp differenza: vincitore per gradino, somma = vpTotale", () => {
  const r = regoleDa({ modo: "differenza" }); // usa i gradini di default, vpTotale 20
  const g = calcolaVp(1500, 1000, r);          // diff 500 ⇒ gradino minDiff 300 (15)
  assert.deepEqual(g, { vpA: 15, vpB: 5 });
  assert.equal(g.vpA + g.vpB, r.vpTotale);
  // margine enorme ⇒ gradino massimo; lato invertito se vince B
  assert.deepEqual(calcolaVp(1000, 3000, r), { vpA: 0, vpB: 20 }); // diff 2000 ⇒ 20
});

test("vp differenza: parità ⇒ metà e metà", () => {
  const r = regoleDa({ modo: "differenza", vpTotale: 20 });
  assert.deepEqual(calcolaVp(900, 900, r), { vpA: 10, vpB: 10 });
});

test("regoleDa: fonde sul default e ordina i gradini", () => {
  const r = regoleDa({ soglie: [{ minDiff: 500, vpVincitore: 18 }, { minDiff: 1, vpVincitore: 11 }] });
  assert.equal(r.modo, "vittoria"); // ereditato dal default
  assert.deepEqual(r.soglie.map((s) => s.minDiff), [1, 500]); // ordinati
});

// ── override manuale del regista (prevale sul calcolato, lato per lato) ───────────
test("vpEffettivi: senza override vince il calcolato", () => {
  assert.deepEqual(vpEffettivi({ vpCalcolatoA: 2, vpCalcolatoB: 0 }), { vpA: 2, vpB: 0 });
  assert.deepEqual(vpEffettivi({ vpCalcolatoA: 2, vpCalcolatoB: 0, vpOverrideA: null, vpOverrideB: null }), { vpA: 2, vpB: 0 });
});

test("vpEffettivi: l'override prevale, anche su un solo lato", () => {
  // override su entrambi
  assert.deepEqual(vpEffettivi({ vpCalcolatoA: 2, vpCalcolatoB: 0, vpOverrideA: 1, vpOverrideB: 1 }), { vpA: 1, vpB: 1 });
  // override solo su B: A resta calcolato
  assert.deepEqual(vpEffettivi({ vpCalcolatoA: 2, vpCalcolatoB: 0, vpOverrideB: 3 }), { vpA: 2, vpB: 3 });
  // override a 0 è un override valido, non "assenza"
  assert.deepEqual(vpEffettivi({ vpCalcolatoA: 2, vpCalcolatoB: 0, vpOverrideA: 0 }), { vpA: 0, vpB: 0 });
});
