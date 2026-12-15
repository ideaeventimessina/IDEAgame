/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Hook di registrazione della traiettoria frame-by-frame. La fisica è
 * deterministica (nessun Math.random), quindi una registrazione può essere
 * rigiocata identica: è la base della moviola 360° (F3). `stepPhysics` resta
 * puro come in Godot; la registrazione avviene qui, dallo strato chiamante.
 */

import type { Ball } from "./ball.ts";
import { copiaBall } from "./ball.ts";
import type { Pin } from "./pin.ts";
import { copiaPin } from "./pin.ts";
import { qualchePallinaInMovimento, stepPhysics } from "./physics.ts";
import type { StepOptions } from "./physics.ts";

/** Istantanea di un singolo frame della simulazione. */
export interface Frame {
  t: number;
  balls: Ball[];
  pins: Pin[];
}

export interface RecordOptions {
  /** Passo fisso (s). Default 1/60: va in coppia con il replay a 60 fps. */
  h?: number;
  /** Tetto di sicurezza sui frame registrati. Default 3000 (~50 s a 60 fps). */
  maxFrames?: number;
  temperatura01?: number;
  step?: StepOptions;
}

/** Copia profonda deterministica di uno stato (per snapshot e replay). */
export function snapshot(balls: Ball[], pins: Pin[] = [], t = 0): Frame {
  return {
    t,
    balls: balls.map(copiaBall),
    pins: pins.map(copiaPin),
  };
}

/**
 * Simula a passo fisso dallo stato dato fino alla quiete (o a maxFrames) e
 * restituisce ogni frame. `balls` e `pins` NON vengono mutati: si lavora su
 * copie, così la registrazione è riproducibile.
 */
export function recordShot(
  balls: Ball[],
  options: RecordOptions = {},
): Frame[] {
  const h = options.h ?? 1 / 60;
  const maxFrames = options.maxFrames ?? 3000;
  const temperatura01 = options.temperatura01 ?? 0.5;

  const liveBalls = balls.map(copiaBall);
  const livePins = (options.step?.pins ?? []).map(copiaPin);
  const stepOpts: StepOptions = { ...options.step };
  if (options.step?.pins !== undefined) {
    stepOpts.pins = livePins;
  }

  const frames: Frame[] = [snapshot(liveBalls, livePins, 0)];
  let n = 0;
  while (qualchePallinaInMovimento(liveBalls) && n < maxFrames) {
    stepPhysics(liveBalls, h, temperatura01, stepOpts);
    n += 1;
    frames.push(snapshot(liveBalls, livePins, n * h));
  }
  return frames;
}
