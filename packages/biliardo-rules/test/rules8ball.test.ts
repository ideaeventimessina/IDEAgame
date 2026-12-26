/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Suite esaustiva del motore 8-ball CLASSICO. Gli esiti dei tiri (ShotOutcome)
 * sono scritti a mano: così ogni regola è verificata in isolamento,
 * deterministicamente, senza dipendere dalla fisica.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  applyShot,
  createClassicGame,
  type GameEvent,
  type GameState,
  type ShotOutcome,
} from "../src/index.ts";

function openState(overrides: Partial<GameState> = {}): GameState {
  return {
    mode: "classic",
    currentPlayer: 0,
    phase: "open",
    groups: [null, null],
    pocketed: [],
    ballInHand: false,
    winner: null,
    lastFouls: [],
    ...overrides,
  };
}

function assignedState(overrides: Partial<GameState> = {}): GameState {
  return openState({ phase: "assigned", groups: ["solids", "stripes"], ...overrides });
}

const hasEvent = (events: GameEvent[], type: GameEvent["type"]): boolean =>
  events.some((e) => e.type === type);

// --- SPACCO -----------------------------------------------------------------

test("spacco: legale con una palla imbucata -> resta aperto, continua lo spaccatore", () => {
  const g = createClassicGame({ breaker: 0 });
  const { state, events } = applyShot(g, { firstContact: 1, pocketed: [1], railAfterContact: true });
  assert.equal(state.phase, "open");
  assert.equal(state.currentPlayer, 0, "potando una palla lo spaccatore continua");
  assert.deepEqual(state.groups, [null, null], "lo spacco NON assegna i gruppi");
  assert.ok(state.pocketed.includes(1));
  assert.equal(state.lastFouls.length, 0);
  assert.ok(hasEvent(events, "continue"));
});

test("spacco: legale con >=1 pallina a sponda, nessuna imbucata -> passa il turno", () => {
  const g = createClassicGame({ breaker: 0 });
  const { state } = applyShot(g, { firstContact: 1, pocketed: [], ballsToRailCount: 1, railAfterContact: true });
  assert.equal(state.phase, "open");
  assert.equal(state.currentPlayer, 1, "nessuna imbucata: turno all'altro");
  assert.equal(state.ballInHand, false);
  assert.equal(state.lastFouls.length, 0);
});

test("spacco: illegale (nulla imbucato, nessuna pallina a sponda) -> fallo + ball-in-hand", () => {
  const g = createClassicGame({ breaker: 0 });
  const { state, events } = applyShot(g, { firstContact: 1, pocketed: [], ballsToRailCount: 0, railAfterContact: false });
  assert.ok(state.lastFouls.includes("illegal-break"));
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, true);
  assert.ok(hasEvent(events, "ball-in-hand"));
});

test("spacco: scratch della bianca -> fallo, le palline imbucate restano giù", () => {
  const g = createClassicGame({ breaker: 0 });
  const { state } = applyShot(g, { firstContact: 1, pocketed: [1], ballsToRailCount: 4, cuePocketed: true });
  assert.ok(state.lastFouls.includes("scratch"));
  assert.ok(state.pocketed.includes(1), "le palline oggetto restano imbucate anche su fallo");
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, true);
});

test("spacco: l'8 imbucata sullo spacco si rimette in gioco (niente vittoria/sconfitta)", () => {
  const g = createClassicGame({ breaker: 0 });
  const { state, events } = applyShot(g, { firstContact: 1, pocketed: [8], ballsToRailCount: 4, railAfterContact: true });
  assert.equal(state.winner, null);
  assert.notEqual(state.phase, "over");
  assert.ok(!state.pocketed.includes(8), "l'8 non resta giù: viene rimessa");
  assert.ok(hasEvent(events, "spot-ball"));
});

// --- TAVOLO APERTO / ASSEGNAZIONE GRUPPI ------------------------------------

test("aperto: imbucando SOLO lisce il giocatore prende le lisce, l'altro le strisciate", () => {
  const { state, events } = applyShot(openState(), { firstContact: 3, pocketed: [3], railAfterContact: true });
  assert.equal(state.phase, "assigned");
  assert.deepEqual(state.groups, ["solids", "stripes"]);
  assert.equal(state.currentPlayer, 0, "continua chi ha imbucato");
  assert.ok(hasEvent(events, "group-assigned"));
});

test("aperto: imbucando una strisciata il giocatore prende le strisciate", () => {
  const { state } = applyShot(openState(), { firstContact: 9, pocketed: [9], railAfterContact: true });
  assert.deepEqual(state.groups, ["stripes", "solids"]);
});

test("aperto: imbucando palline di ENTRAMBI i gruppi il tavolo resta aperto", () => {
  const { state } = applyShot(openState(), { firstContact: 3, pocketed: [3, 9], railAfterContact: true });
  assert.equal(state.phase, "open", "scelta non 'pulita': nessuna assegnazione");
  assert.deepEqual(state.groups, [null, null]);
  assert.equal(state.currentPlayer, 0, "ha comunque imbucato: continua");
  assert.ok(state.pocketed.includes(3) && state.pocketed.includes(9));
});

test("aperto: colpire per prima l'8 è fallo (l'8 non è palla legale a tavolo aperto)", () => {
  const { state } = applyShot(openState(), { firstContact: 8, pocketed: [], railAfterContact: true });
  assert.ok(state.lastFouls.includes("wrong-first-ball"));
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, true);
});

test("aperto: imbucare l'8 in anticipo = sconfitta", () => {
  const { state, events } = applyShot(openState(), { firstContact: 3, pocketed: [8], railAfterContact: true });
  assert.equal(state.phase, "over");
  assert.equal(state.winner, 1);
  assert.ok(events.some((e) => e.type === "win" && e.reason === "early-eight"));
});

// --- FALLI A GRUPPI ASSEGNATI -----------------------------------------------

test("assegnato: colpire per prima una palla del gruppo avversario è fallo", () => {
  const { state } = applyShot(assignedState(), { firstContact: 9, pocketed: [], railAfterContact: true });
  assert.ok(state.lastFouls.includes("wrong-first-ball"));
  assert.equal(state.ballInHand, true);
});

test("assegnato: nessuna sponda dopo il contatto e niente imbucato = fallo", () => {
  const { state } = applyShot(assignedState(), { firstContact: 3, pocketed: [], railAfterContact: false });
  assert.ok(state.lastFouls.includes("no-rail"));
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, true);
});

test("assegnato: nessuna palla colpita = fallo", () => {
  const { state } = applyShot(assignedState(), { firstContact: null, pocketed: [] });
  assert.ok(state.lastFouls.includes("no-contact"));
  assert.equal(state.ballInHand, true);
});

test("assegnato: scratch imbucando una propria palla -> fallo, palla resta giù", () => {
  const { state } = applyShot(assignedState(), { firstContact: 3, pocketed: [3], cuePocketed: true });
  assert.ok(state.lastFouls.includes("scratch"));
  assert.ok(state.pocketed.includes(3));
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.ballInHand, true);
});

test("assegnato: imbucare una propria palla legalmente -> si continua", () => {
  const { state, events } = applyShot(assignedState(), { firstContact: 3, pocketed: [3], railAfterContact: true });
  assert.equal(state.currentPlayer, 0);
  assert.equal(state.lastFouls.length, 0);
  assert.ok(hasEvent(events, "continue"));
});

test("assegnato: imbucare SOLO una palla avversaria (colpo legale) non dà continuazione", () => {
  const { state } = applyShot(assignedState(), { firstContact: 3, pocketed: [9], railAfterContact: true });
  assert.equal(state.lastFouls.length, 0, "colpo legale: ha colpito per prima la propria");
  assert.equal(state.currentPlayer, 1, "non ha imbucato una propria: passa il turno");
  assert.equal(state.ballInHand, false);
  assert.ok(state.pocketed.includes(9), "la palla avversaria resta giù");
});

// --- FINALE SULL'8 ----------------------------------------------------------

test("8: vittoria imbucando l'8 nella buca dichiarata dopo aver pulito il gruppo", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6, 7] });
  const { state, events } = applyShot(s, { firstContact: 8, pocketed: [8], eightPocket: 2, calledPocket: 2 });
  assert.equal(state.phase, "over");
  assert.equal(state.winner, 0);
  assert.ok(events.some((e) => e.type === "win" && e.reason === "legal-eight"));
});

test("8: imbucata in buca DIVERSA da quella dichiarata = sconfitta", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6, 7] });
  const { state } = applyShot(s, { firstContact: 8, pocketed: [8], eightPocket: 3, calledPocket: 2 });
  assert.equal(state.winner, 1);
});

test("8: senza buca dichiarata, con call obbligatorio = sconfitta", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6, 7] });
  const { state } = applyShot(s, { firstContact: 8, pocketed: [8], eightPocket: 2, calledPocket: null });
  assert.equal(state.winner, 1);
});

test("8: con requireCallOnEight=false la buca non serve -> vittoria", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6, 7] });
  const { state } = applyShot(
    s,
    { firstContact: 8, pocketed: [8], eightPocket: 4, calledPocket: null },
    { requireCallOnEight: false },
  );
  assert.equal(state.winner, 0);
});

test("8: scratch mentre si imbuca l'8 (gruppo pulito) = sconfitta", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6, 7] });
  const { state, events } = applyShot(s, { firstContact: 8, pocketed: [8], eightPocket: 2, calledPocket: 2, cuePocketed: true });
  assert.equal(state.winner, 1);
  assert.ok(events.some((e) => e.type === "win" && e.reason === "foul-on-eight"));
});

test("8: mandare l'8 fuori dal tavolo = sconfitta", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6, 7] });
  const { state, events } = applyShot(s, { firstContact: 8, pocketed: [], ballsOffTable: [8], railAfterContact: true });
  assert.equal(state.winner, 1);
  assert.ok(events.some((e) => e.type === "win" && e.reason === "eight-off-table"));
});

test("8: pulire l'ultima propria palla E l'8 nello stesso tiro = sconfitta (vanno separati)", () => {
  const s = assignedState({ pocketed: [1, 2, 3, 4, 5, 6] }); // manca la 7
  const { state, events } = applyShot(s, { firstContact: 7, pocketed: [7, 8], eightPocket: 2, calledPocket: 2 });
  assert.equal(state.winner, 1, "l'8 va imbucata in un tiro SUCCESSIVO alla pulizia del gruppo");
  assert.ok(events.some((e) => e.type === "win" && e.reason === "early-eight"));
});

test("8: colpire l'8 per prima col gruppo NON pulito = fallo (non si mira ancora all'8)", () => {
  const s = assignedState({ pocketed: [1, 2, 3] });
  const { state } = applyShot(s, { firstContact: 8, pocketed: [], railAfterContact: true });
  assert.ok(state.lastFouls.includes("wrong-first-ball"));
  assert.equal(state.winner, null);
});

// --- INVARIANTI -------------------------------------------------------------

test("partita finita: ulteriori tiri non hanno effetto", () => {
  const s = openState({ phase: "over", winner: 0 });
  const { state } = applyShot(s, { firstContact: 1, pocketed: [1] });
  assert.equal(state.winner, 0);
  assert.equal(state.phase, "over");
});

test("ball-in-hand viene consumata al tiro successivo", () => {
  const s = assignedState({ ballInHand: true });
  const { state } = applyShot(s, { firstContact: 3, pocketed: [3], railAfterContact: true });
  assert.equal(state.ballInHand, false);
});

test("applyShot è PURA: non muta lo stato in ingresso", () => {
  const s = assignedState({ pocketed: [1, 2] });
  const before = JSON.stringify(s);
  applyShot(s, { firstContact: 3, pocketed: [3, 9], cuePocketed: true, railAfterContact: true });
  assert.equal(JSON.stringify(s), before);
});

test("ShotOutcome con esito vuoto { firstContact:null } non lancia e produce fallo", () => {
  const outcome: ShotOutcome = { firstContact: null, pocketed: [] };
  const { state } = applyShot(assignedState(), outcome);
  assert.ok(state.lastFouls.includes("no-contact"));
});
