/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Test di INTEGRAZIONE: la fisica reale (@workspace/pool-physics) guida le
 * regole. `simulateShot` produce l'esito di un tiro vero, che viene passato al
 * motore 8-ball classico.
 *
 * Più una PARTITA COMPLETA end-to-end: spacco -> assegnazione gruppo ->
 * pulizia del gruppo -> vittoria sull'8 nella buca dichiarata.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { makeBall, type Ball } from "../../pool-physics/src/index.ts";
import {
  applyShot,
  createClassicGame,
  simulateShot,
  type GameState,
  type PocketIndex,
  type ShotOutcome,
} from "../src/index.ts";

/** Imbucata pulita (con draw) della pallina `id` nella buca alto-centro (indice 1). */
function cleanPot(id: number, calledPocket: PocketIndex | null = null): ShotOutcome {
  const table: Ball[] = [makeBall(0, 500, 180), makeBall(id, 500, 60)];
  return simulateShot(table, {
    angle: -Math.PI / 2,
    power: 0.3,
    effetto: { dy: -0.6 },
    calledPocket,
  }).outcome;
}

function buildRack(): Ball[] {
  const b: Ball[] = [makeBall(0, 250, 250)];
  let id = 1;
  const apiceX = 720.0;
  const passo = 13.5 * 2.05;
  for (let riga = 0; riga < 5; riga++) {
    for (let colonna = 0; colonna <= riga; colonna++) {
      b.push(makeBall(id, apiceX + riga * passo * 0.87, 250 - riga * passo * 0.5 + colonna * passo));
      id += 1;
    }
  }
  return b;
}

test("ponte fisica: un'imbucata pulita riporta firstContact, la palla giù e niente scratch", () => {
  const o = cleanPot(3, 1);
  assert.equal(o.firstContact, 3);
  assert.deepEqual(o.pocketed, [3]);
  assert.equal(o.cuePocketed, false);
});

test("ponte fisica: tirare nel vuoto produce 'nessun contatto' -> fallo no-contact", () => {
  const { outcome } = simulateShot([makeBall(0, 300, 250)], {
    angle: 0,
    power: 0.5,
    step: { buche: false },
  });
  assert.equal(outcome.firstContact, null);

  const open: GameState = {
    mode: "classic",
    currentPlayer: 0,
    phase: "open",
    groups: [null, null],
    pocketed: [],
    ballInHand: false,
    winner: null,
    lastFouls: [],
  };
  const { state } = applyShot(open, outcome);
  assert.ok(state.lastFouls.includes("no-contact"));
  assert.equal(state.ballInHand, true);
  assert.equal(state.currentPlayer, 1);
});

test("ponte fisica: uno spacco reale guida il motore in modo coerente", () => {
  const { outcome } = simulateShot(buildRack(), { angle: 0, power: 1.0 });
  // lo spacco reale su questo tavolo (attrito alto) manda poche palline a
  // sponda: l'esito può essere legale o fallo, ma lo stato resta coerente.
  const g = createClassicGame({ breaker: 0 });
  const { state } = applyShot(g, outcome);
  assert.notEqual(state.phase, "break", "dopo lo spacco il tavolo è aperto");
  if (state.lastFouls.length > 0) {
    assert.equal(state.ballInHand, true, "se lo spacco è fallo, l'avversario ha ball-in-hand");
    assert.equal(state.currentPlayer, 1);
  }
  assert.ok(Number.isInteger(state.currentPlayer));
});

test("PARTITA COMPLETA (pilotata dalla fisica): spacco, gruppo, pulizia, vittoria sull'8", () => {
  let g = createClassicGame({ breaker: 0 });

  // Spacco: esito scritto a mano ma LEGALE (imbuca la 1, >=4 a sponda) così il
  // giocatore 0 mantiene il turno e il tavolo si apre. (Lo spacco reale di
  // questo tavolo non raggiunge 4 sponde — vedi test precedente.)
  g = applyShot(g, { firstContact: 1, pocketed: [1], ballsToRailCount: 4, railAfterContact: true }).state;
  assert.equal(g.phase, "open");
  assert.equal(g.currentPlayer, 0);
  assert.ok(g.pocketed.includes(1));

  // Prima imbucata a tavolo aperto (FISICA): lisce assegnate al giocatore 0.
  g = applyShot(g, cleanPot(2)).state;
  assert.equal(g.phase, "assigned");
  assert.deepEqual(g.groups, ["solids", "stripes"]);
  assert.equal(g.currentPlayer, 0);

  // Pulizia del gruppo lisce (FISICA): 3,4,5,6,7.
  for (const id of [3, 4, 5, 6, 7]) {
    g = applyShot(g, cleanPot(id)).state;
    assert.equal(g.currentPlayer, 0, `dopo aver imbucato la ${id} deve continuare`);
    assert.equal(g.lastFouls.length, 0);
    assert.ok(g.pocketed.includes(id));
  }

  // Ora le lisce (1..7) sono tutte giù: l'8 è il bersaglio legale.
  // Imbucata dell'8 nella buca dichiarata (indice 1) -> VITTORIA (FISICA).
  const eight = cleanPot(8, 1);
  assert.equal(eight.eightPocket, 1, "l'8 è finita nella buca dichiarata");
  const res = applyShot(g, eight);
  assert.equal(res.state.phase, "over");
  assert.equal(res.state.winner, 0);
  assert.ok(res.events.some((e) => e.type === "win" && e.reason === "legal-eight"));
});
