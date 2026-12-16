/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Suite del motore "CASINO VELOCE" (variante arcade a punti/fish).
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BONUS_CALLED,
  BONUS_COMBO,
  BONUS_MATCH,
  BONUS_RACK,
  FISH_PER_BALL,
  WIN_RACKS,
  applyCasinoShot,
  createCasinoGame,
  type CasinoState,
} from "../src/index.ts";

test("imbuca una palla: segna fish e continua", () => {
  const g = createCasinoGame({ starter: 0 });
  const { state, events } = applyCasinoShot(g, { firstContact: 3, pocketed: [3] });
  assert.equal(state.scores[0], FISH_PER_BALL);
  assert.equal(state.currentPlayer, 0, "imbuca -> continua");
  assert.ok(events.some((e) => e.type === "pocket"));
  assert.ok(events.some((e) => e.type === "continue"));
});

test("niente imbucato: passa il turno (senza fallo)", () => {
  const g = createCasinoGame({ starter: 0 });
  const { state } = applyCasinoShot(g, { firstContact: 3, pocketed: [] });
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, false);
  assert.equal(state.lastFouls.length, 0);
});

test("combo: due palline nello stesso tiro danno il bonus combo", () => {
  const g = createCasinoGame({ starter: 0 });
  const { state } = applyCasinoShot(g, { firstContact: 3, pocketed: [3, 5] });
  assert.equal(state.scores[0], FISH_PER_BALL * 2 + BONUS_COMBO);
});

test("imbucata dichiarata: bonus se la buca è dichiarata e si imbuca", () => {
  const g = createCasinoGame({ starter: 0 });
  const { state } = applyCasinoShot(g, { firstContact: 3, pocketed: [3], calledPocket: 1 });
  assert.equal(state.scores[0], FISH_PER_BALL + BONUS_CALLED);
});

test("scratch: turno all'avversario + ball-in-hand (friendly: nessuna penalità in punti)", () => {
  const g = createCasinoGame({ starter: 0 });
  const { state } = applyCasinoShot(g, { firstContact: 3, pocketed: [3], cuePocketed: true });
  assert.ok(state.lastFouls.includes("scratch"));
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, true);
  assert.equal(state.scores[0], FISH_PER_BALL, "la palla a terra vale comunque (segnapunti)");
});

test("8 anticipata (non è l'ultima palla): si rimette in gioco, nessuna penalità", () => {
  const g = createCasinoGame({ starter: 0 });
  const { state, events } = applyCasinoShot(g, { firstContact: 3, pocketed: [8] });
  assert.equal(state.winner, null);
  assert.equal(state.rackWinner, null);
  assert.ok(events.some((e) => e.type === "spot-ball"));
  assert.equal(state.currentPlayer, 1, "niente palla oggetto imbucata: passa il turno");
});

test("8 come ULTIMA palla: vince il rack + bonus rack", () => {
  const all14 = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  let g = createCasinoGame({ starter: 0 });
  // P0 imbuca tutte e 14 in un colpo, poi l'8
  g = applyCasinoShot(g, { firstContact: 1, pocketed: all14 }).state;
  const { state, events } = applyCasinoShot(g, { firstContact: 8, pocketed: [8] });
  assert.equal(state.racksWon[0], 1);
  assert.ok(events.some((e) => e.type === "rack-over" && e.winner === 0));
  // nuovo rack pronto, tavolo azzerato, tira il perdente del rack
  assert.equal(state.pocketed.length, 0);
  assert.equal(state.currentPlayer, 1);
});

test("match al meglio di 3: a WIN_RACKS rack vinti = match + bonus match", () => {
  const all14 = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  let g: CasinoState = createCasinoGame({ starter: 0 });
  for (let r = 0; r < WIN_RACKS; r++) {
    g = applyCasinoShot(g, { firstContact: 1, pocketed: all14 }).state;
    g = applyCasinoShot(g, { firstContact: 8, pocketed: [8] }).state;
    // dopo ogni rack il perdente (1) tira: lo riporto a 0 per semplicità del test
    g = { ...g, currentPlayer: 0 };
  }
  assert.equal(g.winner, 0);
  assert.equal(g.racksWon[0], WIN_RACKS);

  // punteggio atteso per rack: 14*FISH + combo(13) + bonus rack
  const perRack = 14 * FISH_PER_BALL + BONUS_COMBO * 13 + BONUS_RACK;
  const expected = perRack * WIN_RACKS + BONUS_MATCH;
  assert.equal(g.scores[0], expected, `fish totali attesi=${expected}, trovati=${g.scores[0]}`);
});

test("applyCasinoShot è PURA: non muta lo stato in ingresso", () => {
  const g = createCasinoGame({ starter: 0 });
  const before = JSON.stringify(g);
  applyCasinoShot(g, { firstContact: 3, pocketed: [3, 5], calledPocket: 1 });
  assert.equal(JSON.stringify(g), before);
});

test("dopo il match non si segna più nulla", () => {
  const all14 = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  let g: CasinoState = createCasinoGame({ starter: 0 });
  for (let r = 0; r < WIN_RACKS; r++) {
    g = applyCasinoShot(g, { firstContact: 1, pocketed: all14 }).state;
    g = applyCasinoShot(g, { firstContact: 8, pocketed: [8] }).state;
    g = { ...g, currentPlayer: 0 };
  }
  const snap = JSON.stringify(g);
  const { state } = applyCasinoShot(g, { firstContact: 3, pocketed: [3] });
  assert.equal(JSON.stringify(state), snap);
});
