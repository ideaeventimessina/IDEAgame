/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Logica pura delle classifiche Sport Arena.
     pnpm --filter @workspace/api-server test */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GIOCHI_VALIDI,
  giocoValido,
  normalizzaNome,
  ordina,
  sommaGenerale,
  LIMITE_CLASSIFICA,
} from "./sport-arena-classifica.ts";

test("giocoValido accetta solo i 6 giochi noti", () => {
  for (const g of GIOCHI_VALIDI) assert.equal(giocoValido(g), true);
  assert.equal(giocoValido("scacchi"), false);
  assert.equal(giocoValido(""), false);
  assert.equal(giocoValido(null), false);
  assert.equal(giocoValido(42), false);
});

test("normalizzaNome taglia spazi e lunghezza, rifiuta il vuoto", () => {
  assert.equal(normalizzaNome("  Andrea  "), "Andrea");
  assert.equal(normalizzaNome(""), null);
  assert.equal(normalizzaNome("   "), null);
  assert.equal(normalizzaNome(123), null);
  assert.equal(normalizzaNome("x".repeat(40)), "x".repeat(24));
});

test("ordina: vittorie decrescenti, stabile per nome, max LIMITE", () => {
  const righe = [
    { nome: "Bea", vittorie: 2 },
    { nome: "Aldo", vittorie: 5 },
    { nome: "Carla", vittorie: 2 },
  ];
  assert.deepEqual(ordina(righe), [
    { nome: "Aldo", vittorie: 5 },
    { nome: "Bea", vittorie: 2 },
    { nome: "Carla", vittorie: 2 },
  ]);

  const tanti = Array.from({ length: 30 }, (_, i) => ({ nome: "g" + i, vittorie: i }));
  const top = ordina(tanti);
  assert.equal(top.length, LIMITE_CLASSIFICA);
  assert.equal(top[0]!.vittorie, 29);
});

test("ordina non muta l'array in ingresso", () => {
  const righe = [
    { nome: "A", vittorie: 1 },
    { nome: "B", vittorie: 9 },
  ];
  const copia = [...righe];
  ordina(righe);
  assert.deepEqual(righe, copia);
});

test("sommaGenerale aggrega i nomi su tutti i giochi", () => {
  const padel = [
    { nome: "Andrea", vittorie: 3 },
    { nome: "Bea", vittorie: 1 },
  ];
  const calcio = [
    { nome: "Andrea", vittorie: 2 },
    { nome: "Carla", vittorie: 4 },
  ];
  assert.deepEqual(sommaGenerale([padel, calcio]), [
    { nome: "Andrea", vittorie: 5 },
    { nome: "Carla", vittorie: 4 },
    { nome: "Bea", vittorie: 1 },
  ]);
});

test("sommaGenerale su liste vuote torna vuoto", () => {
  assert.deepEqual(sommaGenerale([]), []);
  assert.deepEqual(sommaGenerale([[], []]), []);
});
