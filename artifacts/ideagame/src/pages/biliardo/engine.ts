/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Collante GIOCO: unisce la fisica reale (`@workspace/pool-physics`) e le
 * regole reali (`@workspace/biliardo-rules`) per il tavolo 3D.
 *
 * - `creaRack()` dispone la bianca + il rack all'americana (8 al centro).
 * - `eseguiTiro()` fa UNA simulazione deterministica e ne ricava DUE cose
 *   coerenti: i `frames[]` per l'animazione/moviola (via `recordShot`) e
 *   l'`outcome` per le regole (via `simulateShot`). Essendo lo stesso motore
 *   deterministico, le due simulazioni coincidono: nessun rischio di divergenza.
 * - `anteprima()` espone la linea di mira usando lo stesso motore su cloni.
 * - `scegliMoviola()` è l'euristica "colpo migliore" che decide se e su quale
 *   pallina lanciare la moviola 360°.
 *
 * Gli import della fisica/regole sono RELATIVI (non via alias `@workspace/...`)
 * così `tsc` e il bundler risolvono senza dipendere da un install nel worktree,
 * coerentemente con come biliardo-rules importa pool-physics.
 */

import {
  type Ball,
  type Effetto,
  type Frame,
  type StepOptions,
  BALL_R,
  TABLE_H,
  TABLE_W,
  applyShot as applyPhysicsShot,
  copiaBall,
  makeBall,
  pockets,
  recordShot,
} from "../../../../../packages/pool-physics/src/index.ts";
import { anteprimaTraiettoria } from "../../../../../packages/pool-physics/src/physics.ts";
import {
  type ShotOutcome,
  EIGHT_ID,
  simulateShot,
} from "../../../../../packages/biliardo-rules/src/index.ts";

export const CUE_ID = 0;

/** Posizione d'appoggio della bianca (come nel Godot). */
export const CUE_SPOT = { x: 250.0, y: TABLE_H / 2.0 };

export interface TiroParams {
  angle: number;
  power: number; // 0..1
  effetto?: Effetto; // english (dx,dy in -1..1)
  temperatura01?: number; // panno caldo/veloce
  calledPocket?: number | null;
}

export interface TiroRisultato {
  /** Frame-by-frame per l'animazione e la moviola. */
  frames: Frame[];
  /** Esito per lo strato regole. */
  outcome: ShotOutcome;
  /** Stato finale a riposo (autorevole). */
  finalBalls: Ball[];
}

/**
 * Rack all'americana: bianca a sinistra + triangolo con l'8 al centro.
 * Numerazione deterministica, angoli posteriori misti (liscia/striscia).
 */
export function creaRack(): Ball[] {
  const balls: Ball[] = [];
  balls.push(makeBall(CUE_ID, CUE_SPOT.x, CUE_SPOT.y));

  const apiceX = 720.0;
  const passo = BALL_R * 2.05;
  // ordine degli slot del triangolo (riga,colonna) -> numero pallina
  const numeri = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 7, 13, 6, 14, 15];
  let slot = 0;
  for (let riga = 0; riga < 5; riga++) {
    for (let colonna = 0; colonna <= riga; colonna++) {
      const px = apiceX + riga * passo * 0.87;
      const py = TABLE_H / 2.0 - riga * passo * 0.5 + colonna * passo;
      balls.push(makeBall(numeri[slot], px, py));
      slot++;
    }
  }
  return balls;
}

/**
 * Buche più strette del default fisico (richiesta: "le buche sono troppo grandi").
 * NON tocca la costante POCKET_R della fisica (oracolo di parità 1:1 con Godot):
 * stringe la cattura solo in QUESTO gioco via `raggio_buca_mul`. Lo stesso valore
 * è usato per il foro/apertura visivi in scene.ts (BUCA_MUL) → ciò che vedi = ciò che cattura.
 */
export const BUCA_MUL = 0.8;

/** Opzioni tavolo di default: buche attive (più strette), nessun birillo (8-ball). */
function stepBase(): StepOptions {
  return { buche: true, raggio_buca_mul: BUCA_MUL };
}

/**
 * Esegue un tiro deterministico. `balls` NON viene mutato.
 * Produce frames (animazione) + outcome (regole) + stato finale.
 */
export function eseguiTiro(balls: Ball[], p: TiroParams): TiroRisultato {
  const temperatura01 = p.temperatura01 ?? 0.5;
  const step = stepBase();

  // 1) frames per l'animazione: applico il tiro ai cloni e registro.
  const moving = balls.map(copiaBall);
  const cue = moving.find((b) => b.id === CUE_ID);
  if (cue) applyPhysicsShot(cue, p.angle, p.power, p.effetto ?? null);
  const frames = recordShot(moving, {
    h: 1 / 60,
    temperatura01,
    step: { ...step },
  });

  // 2) outcome + stato finale per le regole (stesso motore, stesso passo).
  const { outcome, balls: finalBalls } = simulateShot(balls, {
    cueId: CUE_ID,
    angle: p.angle,
    power: p.power,
    effetto: p.effetto,
    temperatura01,
    calledPocket: (p.calledPocket ?? null) as ShotOutcome["calledPocket"],
    h: 1 / 60,
    step: { ...step },
  });

  return { frames, outcome, finalBalls };
}

/** Anteprima della traiettoria (linea di mira) sullo stesso motore. */
export function anteprima(
  balls: Ball[],
  p: TiroParams,
): { bianca: { x: number; y: number }[]; colpita: { x: number; y: number }[] } {
  const r = anteprimaTraiettoria(
    balls,
    CUE_ID,
    p.angle,
    p.power,
    p.effetto ?? {},
    p.temperatura01 ?? 0.5,
    stepBase(),
  );
  return { bianca: r.bianca, colpita: r.colpita };
}

export interface MoviolaPlan {
  /** Pallina protagonista da inseguire. */
  ballId: number;
  /** Frame in cui entra in buca. */
  pocketFrame: number;
  /** Indice (0..5) della buca d'arrivo. */
  pocketIndex: number;
  /** Punteggio di "spettacolarità" (per soglia/priorità). */
  score: number;
}

/** Indice della buca piu' vicina a (x,y). */
function bucaPiuVicina(x: number, y: number): number {
  const pts = pockets();
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Euristica "colpo migliore": sceglie se lanciare la moviola e su quale
 * pallina. Protagonista = ultima pallina oggetto imbucata (l'8 ha priorità).
 * Lo score premia: imbuca dell'8, combo (piu' palle), tiri lunghi, potenza.
 */
export function scegliMoviola(
  frames: Frame[],
  outcome: ShotOutcome,
  power: number,
): MoviolaPlan | null {
  const pocketed = outcome.pocketed ?? [];
  if (pocketed.length === 0) return null;

  // protagonista: l'8 se c'è, altrimenti l'ultima imbucata
  const ballId = pocketed.includes(EIGHT_ID)
    ? EIGHT_ID
    : pocketed[pocketed.length - 1];

  // trova il frame in cui la protagonista diventa imbucata + traiettoria
  let pocketFrame = -1;
  let startXY: { x: number; y: number } | null = null;
  let lastXY: { x: number; y: number } | null = null;
  for (let i = 0; i < frames.length; i++) {
    const b = frames[i].balls.find((bb) => bb.id === ballId);
    if (!b) continue;
    if (startXY === null && !b.imbucata) startXY = { x: b.x, y: b.y };
    if (!b.imbucata) lastXY = { x: b.x, y: b.y };
    if (b.imbucata) {
      pocketFrame = i;
      break;
    }
  }
  if (pocketFrame < 0 || lastXY === null) return null;

  const pocketIndex = bucaPiuVicina(lastXY.x, lastXY.y);

  // distanza percorsa dalla protagonista (tiro "lungo")
  let dist = 0;
  if (startXY) {
    dist = Math.hypot(lastXY.x - startXY.x, lastXY.y - startXY.y);
  }
  const diagonale = Math.hypot(TABLE_W, TABLE_H);
  let score = 1;
  if (ballId === EIGHT_ID) score += 5;
  if (pocketed.length >= 2) score += pocketed.length; // combo
  score += (dist / diagonale) * 3; // lunghezza
  score += power * 1.5; // potenza

  return { ballId, pocketFrame, pocketIndex, score };
}
