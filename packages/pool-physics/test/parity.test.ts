/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Suite di PARITÀ con il motore Godot (`scripts/fisica.gd`, `test_fisica.gd`,
 * `test_fisica_effetto.gd`). Gli oracoli sono:
 *  - i valori algebrici esatti del colpo di stecca, calcolati a mano dalle
 *    stesse equazioni del GDScript (parità numerica indipendente dal codice);
 *  - le asserzioni comportamentali dei test Godot, portate 1:1 (segue, retro,
 *    deviazione in sponda, invariante di energia sullo spacco);
 *  - il determinismo (nessun Math.random): due run identici, frame per frame.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  applyShot,
  makeBall,
  stepPhysics,
  qualchePallinaInMovimento,
  recordShot,
  velocitaDi,
  BALL_R,
  MAX_SPEED,
  TABLE_W,
  TABLE_H,
  CUSHION,
  type Ball,
} from "../src/index.ts";

const vicino = (a: number, b: number, eps = 1e-4): boolean => Math.abs(a - b) <= eps;

// ---------------------------------------------------------------------------
// 1. Parità algebrica del colpo di stecca (apply_shot) — oracolo calcolato a
//    mano dalle equazioni del GDScript, non dal codice.
// ---------------------------------------------------------------------------

test("apply_shot: tiro pieno frontale, nessuno spin", () => {
  const cue = makeBall(0, 300, 250);
  applyShot(cue, 0.0, 1.0);
  assert.equal(cue.vx, MAX_SPEED); // 1050 esatto
  assert.ok(vicino(cue.vy, 0));
  assert.equal(cue.wx, 0);
  assert.equal(cue.wy, 0);
  assert.equal(cue.wz, 0);
});

test("apply_shot: segue (dy=+0.8) -> wy positivo, valore esatto 93.3333", () => {
  // speed = 2100*0.6 = 1260 ; fattore = 5*1260/(2*13.5) = 233.3333 ; b = 0.4
  // wy = fattore*b*cos(0) = 93.33333 ; wx = -fattore*b*sin(0) = 0 ; wz = 0
  const cue = makeBall(0, 300, 250);
  applyShot(cue, 0.0, 0.6, { dx: 0.0, dy: 0.8 });
  assert.ok(vicino(cue.wy, 93.33333), `wy=${cue.wy}`);
  assert.ok(vicino(cue.wx, 0));
  assert.ok(vicino(cue.wz, 0));
});

test("apply_shot: retro (dy=-0.8) -> wy negativo, segno opposto al segue", () => {
  const cue = makeBall(0, 300, 250);
  applyShot(cue, 0.0, 0.6, { dx: 0.0, dy: -0.8 });
  assert.ok(vicino(cue.wy, -93.33333), `wy=${cue.wy}`);
});

test("apply_shot: effetto laterale (dx=1.0) -> wz negativo, valore esatto -194.4444", () => {
  // speed=2100 ; fattore=5*2100/27=388.8889 ; a=0.5 ; wz=-fattore*a=-194.4444
  const cue = makeBall(0, 300, 250);
  applyShot(cue, 0.0, 1.0, { dx: 1.0, dy: 0.0 });
  assert.ok(vicino(cue.wz, -194.4444, 1e-3), `wz=${cue.wz}`);
});

test("apply_shot: dx fuori scala viene clampato a 1 (come clampf del Godot)", () => {
  const a = makeBall(0, 0, 0);
  const b = makeBall(0, 0, 0);
  applyShot(a, 0.0, 1.0, { dx: 2.0 });
  applyShot(b, 0.0, 1.0, { dx: 1.0 });
  assert.ok(vicino(a.wz, b.wz, 1e-9));
});

// ---------------------------------------------------------------------------
// 2. Parità comportamentale — port 1:1 di test_fisica_effetto.gd
// ---------------------------------------------------------------------------

test("effetto: segue continua in avanti dopo urto pieno (bianca.vx > 5)", () => {
  const bianca = makeBall(0, 300.0, 250.0);
  const bersaglio = makeBall(1, 327.0, 250.0); // a contatto pieno, urto frontale
  const palline: Ball[] = [bianca, bersaglio];
  applyShot(bianca, 0.0, 0.6, { dx: 0.0, dy: 0.8 });
  for (let i = 0; i < 30; i++) stepPhysics(palline, 1.0 / 60.0, 0.5, {});
  assert.ok(bianca.vx > 5.0, `tiro 'segue': vx doveva restare positivo, vx=${bianca.vx}`);
});

test("effetto: retro inverte la direzione dopo urto pieno (bianca.vx < -5)", () => {
  const bianca = makeBall(0, 300.0, 250.0);
  const bersaglio = makeBall(1, 327.0, 250.0);
  const palline: Ball[] = [bianca, bersaglio];
  applyShot(bianca, 0.0, 0.6, { dx: 0.0, dy: -0.8 });
  for (let i = 0; i < 30; i++) stepPhysics(palline, 1.0 / 60.0, 0.5, {});
  assert.ok(bianca.vx < -5.0, `tiro 'retro': vx doveva tornare negativo, vx=${bianca.vx}`);
});

test("effetto: il laterale devia misurabilmente il rimbalzo in sponda (scarto > 5)", () => {
  const senza = makeBall(0, 400.0, 250.0);
  applyShot(senza, -Math.PI / 2.0, 0.5, { dx: 0.0, dy: 0.0 });
  for (let i = 0; i < 120; i++) stepPhysics([senza], 1.0 / 60.0, 0.5, { buche: false });

  const con = makeBall(0, 400.0, 250.0);
  applyShot(con, -Math.PI / 2.0, 0.5, { dx: 1.0, dy: 0.0 });
  for (let i = 0; i < 120; i++) stepPhysics([con], 1.0 / 60.0, 0.5, { buche: false });

  const scarto = Math.abs(senza.x - con.x);
  assert.ok(scarto > 5.0, `deviazione in sponda insufficiente: scarto=${scarto} (senza=${senza.x}, con=${con.x})`);
});

// ---------------------------------------------------------------------------
// 3. Parità sullo spacco — port di test_fisica.gd: energia mai in crescita
//    anomala, terminazione, quiete, stato finito.
// ---------------------------------------------------------------------------

function buildRack(): Ball[] {
  const palline: Ball[] = [];
  const bianca = makeBall(0, 250.0, 250.0);
  palline.push(bianca);
  let id = 1;
  const apiceX = 720.0;
  const passo = 13.5 * 2.05;
  for (let riga = 0; riga < 5; riga++) {
    for (let colonna = 0; colonna <= riga; colonna++) {
      const px = apiceX + riga * passo * 0.87;
      const py = 250.0 - riga * passo * 0.5 + colonna * passo;
      palline.push(makeBall(id, px, py));
      id += 1;
    }
  }
  return palline;
}

test("spacco: nessuna anomalia di energia, termina ed arriva in quiete", () => {
  const palline = buildRack();
  applyShot(palline[0], 0.0, 1.0);
  let passi = 0;
  let energiaPrecedente = -1.0;
  let anomalie = 0;
  while (qualchePallinaInMovimento(palline) && passi < 3000) {
    stepPhysics(palline, 1.0 / 60.0, 0.5, {});
    let energia = 0.0;
    for (const b of palline) {
      if (!b.imbucata) energia += b.vx * b.vx + b.vy * b.vy;
    }
    if (energiaPrecedente >= 0.0 && energia > energiaPrecedente * 1.15 && energia > 5000.0) {
      anomalie += 1;
    }
    energiaPrecedente = energia;
    passi += 1;
  }
  assert.equal(anomalie, 0, "l'energia totale non deve mai salire in modo anomalo tra due passi");
  assert.ok(passi < 3000, `lo spacco deve terminare, passi=${passi}`);
  for (const b of palline) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), `pallina ${b.id} con posizione non finita`);
    assert.ok(b.imbucata || velocitaDi(b) < 0.01, `pallina ${b.id} non in quiete (v=${velocitaDi(b)})`);
  }
});

test("spacco: tutte le palline in gioco restano dentro i bordi del tavolo", () => {
  const palline = buildRack();
  applyShot(palline[0], 0.0, 1.0);
  const lo = CUSHION; // i centri sono vincolati a CUSHION+BALL_R, qui un margine prudente
  let passi = 0;
  while (qualchePallinaInMovimento(palline) && passi < 3000) {
    stepPhysics(palline, 1.0 / 60.0, 0.5, {});
    for (const b of palline) {
      if (b.imbucata) continue;
      assert.ok(b.x >= lo - BALL_R && b.x <= TABLE_W - lo + BALL_R, `pallina ${b.id} fuori in x: ${b.x}`);
      assert.ok(b.y >= lo - BALL_R - 8 && b.y <= TABLE_H - lo + BALL_R + 8, `pallina ${b.id} fuori in y: ${b.y}`);
    }
    passi += 1;
  }
});

// ---------------------------------------------------------------------------
// 4. Determinismo — requisito per la moviola: due run identici bit-per-bit.
// ---------------------------------------------------------------------------

test("determinismo: due spacchi identici producono lo stesso stato finale", () => {
  const run = (): string => {
    const palline = buildRack();
    applyShot(palline[0], 0.0, 1.0);
    let passi = 0;
    while (qualchePallinaInMovimento(palline) && passi < 3000) {
      stepPhysics(palline, 1.0 / 60.0, 0.5, {});
      passi += 1;
    }
    return JSON.stringify(palline);
  };
  assert.equal(run(), run());
});

test("determinismo: recordShot produce traiettorie identiche su run ripetuti", () => {
  const mk = (): Ball[] => {
    const b = buildRack();
    applyShot(b[0], 0.2, 0.9, { dx: 0.4, dy: 0.3 });
    return b;
  };
  const a = recordShot(mk());
  const b = recordShot(mk());
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(a.length > 1, "la registrazione deve contenere piu' di un frame");
});

// ---------------------------------------------------------------------------
// 5. Hook di registrazione — non muta l'input, primo frame = stato iniziale.
// ---------------------------------------------------------------------------

test("recorder: non muta lo stato passato e cattura lo stato iniziale", () => {
  const palline = [makeBall(0, 300, 250), makeBall(1, 500, 250)];
  applyShot(palline[0], 0.0, 0.7);
  const vxIniziale = palline[0].vx;
  const frames = recordShot(palline);
  // l'input originale resta intatto
  assert.equal(palline[0].vx, vxIniziale);
  assert.equal(palline[0].x, 300);
  // il primo frame riflette lo stato iniziale
  assert.equal(frames[0].balls[0].x, 300);
  assert.equal(frames[0].balls[0].vx, vxIniziale);
  // l'ultimo frame e' in quiete
  const ultimo = frames[frames.length - 1];
  for (const b of ultimo.balls) {
    assert.ok(b.imbucata || velocitaDi(b) < 0.6, `frame finale non in quiete: v=${velocitaDi(b)}`);
  }
});

// ---------------------------------------------------------------------------
// 6. Rimbalzo in sponda senza effetto: ritorno dritto e dentro i bordi.
// ---------------------------------------------------------------------------

test("sponda: tiro dritto verso l'alto torna indietro senza deriva laterale", () => {
  const b = makeBall(0, 400.0, 250.0);
  applyShot(b, -Math.PI / 2.0, 0.6);
  const top = CUSHION + BALL_R;
  let toccato = false;
  for (let i = 0; i < 200; i++) {
    stepPhysics([b], 1.0 / 60.0, 0.5, { buche: false });
    assert.ok(b.y >= top - 1e-6, `sforato la sponda superiore: y=${b.y}`);
    if (b.vy > 0) toccato = true; // ha invertito la direzione = ha rimbalzato
  }
  assert.ok(toccato, "la pallina doveva rimbalzare sulla sponda superiore");
  assert.ok(Math.abs(b.x - 400.0) < 1.0, `senza effetto non deve derivare in x: x=${b.x}`);
});
