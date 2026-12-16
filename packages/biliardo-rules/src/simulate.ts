/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * PONTE fisica -> regole. Esegue una simulazione deterministica con
 * `@workspace/pool-physics` e ne estrae un `ShotOutcome` da passare ai motori
 * di regole (classico/casino). Non contiene logica di regole: solo lettura
 * dell'esito fisico (prima palla colpita, imbucate, scratch, sponde dopo il
 * contatto, numero di palline a sponda per lo spacco, buca dell'8).
 *
 * L'import della fisica è RELATIVO (non via alias `@workspace/...`) per
 * funzionare sia con `tsc` sia con `node --test` senza `pnpm install`,
 * coerentemente con come la stessa pool-physics importa i suoi moduli.
 *
 * NOTA: la fisica aggancia le palline alle sponde (clamp), quindi non produce
 * mai palline "fuori dal tavolo": `cueOffTable`/`ballsOffTable` restano quindi
 * di competenza di chi orchestra tiri speciali (salti), non di questo ponte.
 */

import {
  type Ball,
  type Effetto,
  type StepOptions,
  type Vec2,
  BALL_R,
  CUSHION,
  TABLE_W,
  TABLE_H,
  applyShot as applyPhysicsShot,
  copiaBall,
  pockets,
  qualchePallinaInMovimento,
  stepPhysics,
} from "../../pool-physics/src/index.ts";

import {
  CUE_ID,
  EIGHT_ID,
  type PocketIndex,
  type ShotOutcome,
} from "./types.ts";

export interface SimulateParams {
  cueId?: number;
  /** Angolo del tiro in radianti (0 = verso +x). */
  angle: number;
  /** Potenza 0..1. */
  power: number;
  effetto?: Effetto;
  temperatura01?: number;
  /** Buca dichiarata (viene solo ricopiata nell'esito, non influenza la fisica). */
  calledPocket?: PocketIndex | null;
  step?: StepOptions;
  /** Passo fisso (s), default 1/60. */
  h?: number;
  /** Tetto di sicurezza sui frame, default 3000. */
  maxFrames?: number;
}

export interface SimulateResult {
  outcome: ShotOutcome;
  /** Stato finale delle palline (copie: l'input non viene mutato). */
  balls: Ball[];
}

/** Indice della buca piu' vicina a un punto. */
function nearestPocket(p: Vec2): PocketIndex {
  const pts = pockets();
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - p.x;
    const dy = pts[i].y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best as PocketIndex;
}

/**
 * Simula un tiro e restituisce l'esito per lo strato regole + lo stato finale.
 * `balls` NON viene mutato (si lavora su copie).
 */
export function simulateShot(balls: Ball[], params: SimulateParams): SimulateResult {
  const cueId = params.cueId ?? CUE_ID;
  const h = params.h ?? 1 / 60;
  const maxFrames = params.maxFrames ?? 3000;
  const temperatura01 = params.temperatura01 ?? 0.5;

  const live: Ball[] = balls.map(copiaBall);
  let cue: Ball | null = null;
  for (const b of live) {
    if (b.id === cueId) cue = b;
  }
  if (cue === null) {
    throw new Error(`simulateShot: nessuna bianca con id ${cueId}`);
  }

  applyPhysicsShot(cue, params.angle, params.power, params.effetto ?? null);

  const statoEffetto: { fatto?: boolean; colpita_id?: number } = { fatto: false };
  const stepOpts: StepOptions = {
    ...params.step,
    cue_id: cueId,
    stato_effetto: statoEffetto,
  };

  // sponde: bande di rimbalzo come in resolveCushions.
  const left = CUSHION + BALL_R;
  const right = TABLE_W - CUSHION - BALL_R;
  const top = CUSHION + BALL_R;
  const bottom = TABLE_H - CUSHION - BALL_R;

  const prevVx = new Map<number, number>();
  const prevVy = new Map<number, number>();
  for (const b of live) {
    prevVx.set(b.id, b.vx);
    prevVy.set(b.id, b.vy);
  }

  const pocketedOrder: number[] = [];
  const pocketedSet = new Set<number>();
  let cuePocketed = false;
  let firstContact: number | null = null;
  let firstContactFrame = -1;
  const railBallIds = new Set<number>();
  let railAfterContact = false;
  let eightPocket: PocketIndex | null = null;

  const sgn = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0);

  let frame = 0;
  // garantiamo almeno un passo anche se (per potenza 0) nulla si muove.
  let moving = true;
  while (moving && frame < maxFrames) {
    const res = stepPhysics(live, h, temperatura01, stepOpts);
    frame += 1;

    // primo contatto
    if (firstContact === null && (statoEffetto.fatto ?? false)) {
      firstContact = statoEffetto.colpita_id ?? null;
      firstContactFrame = frame;
    }

    // imbucate di questo frame
    for (const b of res.imbucate) {
      if (b.id === cueId) {
        cuePocketed = true;
      } else if (!pocketedSet.has(b.id)) {
        pocketedSet.add(b.id);
        pocketedOrder.push(b.id);
        if (b.id === EIGHT_ID) {
          eightPocket = nearestPocket({ x: b.x, y: b.y });
        }
      }
    }

    // rilevazione sponde: inversione di segno della componente normale vicino
    // alla relativa sponda.
    for (const b of live) {
      if (b.imbucata) continue;
      const pvx = prevVx.get(b.id) ?? 0;
      const pvy = prevVy.get(b.id) ?? 0;
      let hitRail = false;
      if (sgn(b.vx) !== sgn(pvx) && pvx !== 0 && (b.x <= left + 1 || b.x >= right - 1)) {
        hitRail = true;
      }
      if (sgn(b.vy) !== sgn(pvy) && pvy !== 0 && (b.y <= top + 1 || b.y >= bottom - 1)) {
        hitRail = true;
      }
      if (hitRail) {
        railBallIds.add(b.id);
        if (firstContactFrame >= 0 && frame >= firstContactFrame) {
          railAfterContact = true;
        }
      }
      prevVx.set(b.id, b.vx);
      prevVy.set(b.id, b.vy);
    }

    moving = qualchePallinaInMovimento(live);
  }

  const outcome: ShotOutcome = {
    cueId,
    firstContact,
    pocketed: pocketedOrder,
    cuePocketed,
    cueOffTable: false,
    ballsOffTable: [],
    railAfterContact,
    ballsToRailCount: railBallIds.size,
    eightPocket,
    calledPocket: params.calledPocket ?? null,
  };

  return { outcome, balls: live };
}
