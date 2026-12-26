/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Motore fisico del biliardo — port 1:1 di `scripts/fisica.gd` (Godot 4.5).
 *
 * Dinamica di corpo rigido vera (sfera piena, I = 2/5 mR^2) con attrito di
 * Coulomb: velocità di slittamento al punto di contatto, transizione
 * strisciamento->rotolamento, resistenza al rotolamento del panno
 * ("temperatura"), sponde con english, throw pallina-pallina, colpo di
 * stecca via impulso->momento (follow/draw/side).
 *
 * Deterministico: timestep fisso a sotto-passi, ZERO Math.random. Gli stessi
 * input producono sempre gli stessi output, requisito per registrare e
 * rigiocare la traiettoria nella moviola.
 *
 * Agnostico rispetto alle regole: nessuna logica 8-ball/casino qui (F2).
 */

import type { Ball } from "./ball.ts";
import { copiaBall } from "./ball.ts";
import type { Pin } from "./pin.ts";
import { copiaPin } from "./pin.ts";
import {
  absf,
  clampf,
  length2,
  maxf,
  minf,
  signf,
} from "./gd-math.ts";
import {
  ATTRITO_TANGENTE_SPONDA,
  BALL_R,
  CUSHION,
  G,
  MAX_SPEED,
  MU_PALLINA,
  MU_ROTOLAMENTO,
  MU_SPIN,
  MU_SPONDA_TANGENTE,
  MU_STRISCIAMENTO,
  POCKET_R,
  RESTITUTION_BIRILLO,
  RESTITUTION_CUSHION,
  RESTITUTION_PALLINA,
  SLIP_EPS,
  STOP_EPS,
  SUBSTEPS,
  TABLE_H,
  TABLE_W,
  VELOCITA_ABBATTIMENTO,
} from "./constants.ts";

export interface Vec2 {
  x: number;
  y: number;
}

/** Stato di tracciamento del primo contatto della pallina di spunto. */
export interface StatoEffetto {
  fatto?: boolean;
  colpita_id?: number;
}

/** Opzioni di `stepPhysics` — mirror del Dictionary `opzioni` di Godot. */
export interface StepOptions {
  buche?: boolean;
  raggio_buca_mul?: number;
  pins?: Pin[];
  cue_id?: number;
  stato_effetto?: StatoEffetto;
}

export interface StepResult {
  imbucate: Ball[];
  birilli_caduti: Pin[];
  /** Id delle palline che hanno rimbalzato su una sponda in questo passo
   *  (registrate dentro i sotto-passi, dove avviene il rimbalzo). Non cambia
   *  la fisica: serve al conteggio robusto dello spacco legale. */
  sponde: Set<number>;
}

/** Scarto del punto di battuta della stecca, in frazione del raggio. */
export interface Effetto {
  dx?: number;
  dy?: number;
}

/**
 * Il "tavolo veloce/lento" (temperatura) cambia solo la resistenza al
 * rotolamento; la fase di strisciamento resta invariata.
 */
export function rotolamentoPerTemperatura(temperatura01: number): number {
  const lento = MU_ROTOLAMENTO * 1.6;
  const veloce = MU_ROTOLAMENTO * 0.55;
  return lento + (veloce - lento) * clampf(temperatura01, 0.0, 1.0);
}

/** Posizioni delle sei buche — mirror di `pockets()`. */
export function pockets(): Vec2[] {
  const l = CUSHION;
  const r = TABLE_W - CUSHION;
  const t = CUSHION;
  const b = TABLE_H - CUSHION;
  return [
    { x: l, y: t },
    { x: TABLE_W / 2, y: t - 6 },
    { x: r, y: t },
    { x: l, y: b },
    { x: TABLE_W / 2, y: b + 6 },
    { x: r, y: b },
  ];
}

/** Velocità scalare di una pallina — `velocita_di`. */
export function velocitaDi(b: Ball): number {
  return length2(b.vx, b.vy);
}

/** True se almeno una pallina è in movimento — `qualche_pallina_in_movimento`. */
export function qualchePallinaInMovimento(palline: Ball[]): boolean {
  for (const b of palline) {
    if (!b.imbucata && (velocitaDi(b) > 0.5 || absf(b.wz) > 0.05)) {
      return true;
    }
  }
  return false;
}

/**
 * Avanza la simulazione di `dt` secondi, con sotto-passi fissi per stabilità.
 * Ritorna {imbucate, birilli_caduti} in questo passo. Mirror di `step_physics`.
 */
export function stepPhysics(
  palline: Ball[],
  dt: number,
  temperatura01: number,
  opzioni: StepOptions = {},
): StepResult {
  const h = dt / SUBSTEPS;
  const muRotolamento = rotolamentoPerTemperatura(temperatura01);
  const imbucateInQuestoPasso: Ball[] = [];
  const birilliCadutiInQuestoPasso: Pin[] = [];
  const spondeInQuestoPasso = new Set<number>();
  const conBuche: boolean = opzioni.buche ?? true;
  const raggioBuca: number = POCKET_R * (opzioni.raggio_buca_mul ?? 1.0);

  for (let s = 0; s < SUBSTEPS; s++) {
    for (const b of palline) {
      if (b.imbucata) continue;
      integraRotolamento(b, h, muRotolamento);
      b.x += b.vx * h;
      b.y += b.vy * h;
    }

    resolveBallCollisions(palline, opzioni);
    resolveCushions(palline, spondeInQuestoPasso);
    if (conBuche) {
      resolvePockets(palline, imbucateInQuestoPasso, raggioBuca);
    }
    if (opzioni.pins !== undefined) {
      resolvePins(palline, opzioni.pins, birilliCadutiInQuestoPasso);
    }
  }

  return {
    imbucate: imbucateInQuestoPasso,
    birilli_caduti: birilliCadutiInQuestoPasso,
    sponde: spondeInQuestoPasso,
  };
}

/**
 * Cuore della fisica vera: velocità di slittamento al punto di contatto,
 * attrito di Coulomb finché non si slitta più, poi resistenza al rotolamento.
 * Mirror di `_integra_rotolamento`.
 */
function integraRotolamento(b: Ball, h: number, muRotolamento: number): void {
  // velocità del punto di contatto = v_centro + omega x r_contatto, r=(0,0,-R)
  const slipX = b.vx - b.wy * b.r;
  const slipY = b.vy + b.wx * b.r;
  const slip = Math.sqrt(slipX * slipX + slipY * slipY);

  if (slip > SLIP_EPS) {
    // fase di strisciamento: l'attrito riduce |slip| a ritmo (7/2)*acc
    const acc = MU_STRISCIAMENTO * G;
    const ax = -acc * (slipX / slip);
    const ay = -acc * (slipY / slip);
    const tassoSlip = 3.5 * acc; // (7/2)*acc
    // non superare lo zero di slittamento in un solo sotto-passo
    const hSlide = minf(h, slip / tassoSlip);
    b.vx += ax * hSlide;
    b.vy += ay * hSlide;
    // dwx/dt = (5/2R)*a_y ; dwy/dt = -(5/2R)*a_x
    const fattoreSfera = 5.0 / (2.0 * b.r);
    b.wx += fattoreSfera * ay * hSlide;
    b.wy += -fattoreSfera * ax * hSlide;
    if (hSlide < h) {
      // lo slittamento si esaurisce a metà sotto-passo: il resto è rotolamento puro
      frenaRotolamento(b, h - hSlide, muRotolamento);
      b.wy = b.vx / b.r;
      b.wx = -b.vy / b.r;
    }
  } else {
    // rotolamento puro: resistenza debole, spin agganciato alla condizione di rotolamento
    frenaRotolamento(b, h, muRotolamento);
    b.wy = b.vx / b.r;
    b.wx = -b.vy / b.r;
  }

  // lo spin verticale (effetto) decade per attrito di perno, più lento
  const decelSpin = (5.0 * MU_SPIN * G) / (2.0 * b.r);
  if (absf(b.wz) > 0.001) {
    const segno = signf(b.wz);
    b.wz -= segno * decelSpin * h;
    if (signf(b.wz) !== segno) {
      b.wz = 0.0;
    }
  }
  // stop definitivo solo se NON sta anche slittando (slip è il valore iniziale)
  if (velocitaDi(b) <= STOP_EPS && absf(b.wz) < 0.05 && slip <= SLIP_EPS) {
    b.vx = 0.0;
    b.vy = 0.0;
  }
}

/** Resistenza al rotolamento puro — mirror di `_frena_rotolamento`. */
function frenaRotolamento(b: Ball, h: number, muRotolamento: number): void {
  const sp = velocitaDi(b);
  if (sp <= 0.001) return;
  const drop = muRotolamento * G * h;
  const newSp = maxf(0.0, sp - drop);
  if (newSp <= STOP_EPS) {
    b.vx = 0.0;
    b.vy = 0.0;
  } else {
    const k = newSp / sp;
    b.vx *= k;
    b.vy *= k;
  }
}

/** Urti pallina-pallina con throw — mirror di `_resolve_ball_collisions`. */
function resolveBallCollisions(palline: Ball[], opzioni: StepOptions): void {
  for (let i = 0; i < palline.length; i++) {
    const a = palline[i];
    if (a.imbucata) continue;
    for (let j = i + 1; j < palline.length; j++) {
      const b = palline[j];
      if (b.imbucata) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = a.r + b.r;
      if (dist > 0 && dist < minDist) {
        // separa le palline sovrapposte lungo la normale
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        // urto quasi elastico, masse uguali: scambio della componente normale
        const avn = a.vx * nx + a.vy * ny;
        const bvn = b.vx * nx + b.vy * ny;
        if (avn - bvn > 0) {
          const preAx = a.vx;
          const preAy = a.vy;
          const preBx = b.vx;
          const preBy = b.vy;
          const e = RESTITUTION_PALLINA;
          const avtX = a.vx - avn * nx;
          const avtY = a.vy - avn * ny;
          const bvtX = b.vx - bvn * nx;
          const bvtY = b.vy - bvn * ny;
          a.vx = avtX + bvn * nx * e;
          a.vy = avtY + bvn * ny * e;
          b.vx = bvtX + avn * nx * e;
          b.vy = bvtY + avn * ny * e;

          // "throw": l'attrito al contatto devia la pallina colpita
          const tx = -ny;
          const ty = nx; // tangente al contatto
          let vrelT = (preAx - preBx) * tx + (preAy - preBy) * ty;
          vrelT += (a.wz + b.wz) * a.r;
          const impulsoNormale = absf(avn - bvn) * (1.0 + e) * 0.5;
          const impulsoTang =
            clampf(-vrelT, -impulsoNormale, impulsoNormale) * MU_PALLINA;
          a.vx += impulsoTang * tx;
          a.vy += impulsoTang * ty;
          b.vx -= impulsoTang * tx;
          b.vy -= impulsoTang * ty;
          const fattoreSfera = 5.0 / (2.0 * a.r);
          a.wz -= impulsoTang * fattoreSfera * 0.5;
          b.wz -= impulsoTang * fattoreSfera * 0.5;

          // primo contatto della pallina tracciata (per regole/anteprima)
          const statoContatto = opzioni.stato_effetto;
          if (
            statoContatto !== undefined &&
            Object.keys(statoContatto).length > 0 &&
            !(statoContatto.fatto ?? false)
          ) {
            let tracciata: Ball | null = null;
            const cueId = opzioni.cue_id ?? -1;
            if (a.id === cueId) {
              tracciata = a;
            } else if (b.id === cueId) {
              tracciata = b;
            }
            if (tracciata !== null) {
              statoContatto.fatto = true;
              statoContatto.colpita_id = tracciata === a ? b.id : a.id;
            }
          }
        }
      }
    }
  }
}

/** Sponde con english — mirror di `_resolve_cushions`. */
function resolveCushions(palline: Ball[], bounced?: Set<number>): void {
  const left = CUSHION + BALL_R;
  const right = TABLE_W - CUSHION - BALL_R;
  const top = CUSHION + BALL_R;
  const bottom = TABLE_H - CUSHION - BALL_R;

  for (const b of palline) {
    if (b.imbucata) continue;
    if (b.x < left) {
      b.x = left;
      b.vx = -b.vx * RESTITUTION_CUSHION;
      b.vy += b.wz * b.r * MU_SPONDA_TANGENTE;
      b.vy *= ATTRITO_TANGENTE_SPONDA;
      b.wz *= 0.7;
      bounced?.add(b.id);
    }
    if (b.x > right) {
      b.x = right;
      b.vx = -b.vx * RESTITUTION_CUSHION;
      b.vy -= b.wz * b.r * MU_SPONDA_TANGENTE;
      b.vy *= ATTRITO_TANGENTE_SPONDA;
      b.wz *= 0.7;
      bounced?.add(b.id);
    }
    if (b.y < top) {
      b.y = top;
      b.vy = -b.vy * RESTITUTION_CUSHION;
      b.vx -= b.wz * b.r * MU_SPONDA_TANGENTE;
      b.vx *= ATTRITO_TANGENTE_SPONDA;
      b.wz *= 0.7;
      bounced?.add(b.id);
    }
    if (b.y > bottom) {
      b.y = bottom;
      b.vy = -b.vy * RESTITUTION_CUSHION;
      b.vx += b.wz * b.r * MU_SPONDA_TANGENTE;
      b.vx *= ATTRITO_TANGENTE_SPONDA;
      b.wz *= 0.7;
      bounced?.add(b.id);
    }
  }
}

/** Imbucamento — mirror di `_resolve_pockets`. */
function resolvePockets(palline: Ball[], out: Ball[], raggioBuca: number): void {
  const pts = pockets();
  for (const b of palline) {
    if (b.imbucata) continue;
    for (const p of pts) {
      if (length2(b.x - p.x, b.y - p.y) < raggioBuca) {
        b.imbucata = true;
        b.vx = 0.0;
        b.vy = 0.0;
        out.push(b);
        break;
      }
    }
  }
}

/** Abbattimento birilli — mirror di `_resolve_pins`. */
function resolvePins(palline: Ball[], pins: Pin[], out: Pin[]): void {
  for (const pin of pins) {
    if (pin.caduto) continue;
    for (const b of palline) {
      if (b.imbucata) continue;
      const dx = b.x - pin.x;
      const dy = b.y - pin.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = b.r + pin.r;
      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        b.x += nx * overlap;
        b.y += ny * overlap;
        const impatto = velocitaDi(b);
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 2 * vn * nx * RESTITUTION_BIRILLO;
          b.vy -= 2 * vn * ny * RESTITUTION_BIRILLO;
        }
        if (impatto > VELOCITA_ABBATTIMENTO) {
          pin.caduto = true;
          out.push(pin);
        }
      }
    }
  }
}

/**
 * Imposta la velocità iniziale della bianca da angolo (radianti) e potenza
 * 0..1, più lo spin vero dal punto di battuta della stecca.
 * Mirror di `apply_shot`.
 */
export function applyShot(
  cue: Ball,
  angle: number,
  power01: number,
  effetto: Effetto | null = null,
): void {
  const speed = MAX_SPEED * clampf(power01, 0.0, 1.0);
  cue.vx = Math.cos(angle) * speed;
  cue.vy = Math.sin(angle) * speed;
  // battuta al centro: nessuno spin (tiro "stop" pulito)
  cue.wx = 0.0;
  cue.wy = 0.0;
  cue.wz = 0.0;
  if (effetto === null || (effetto.dx === undefined && effetto.dy === undefined)) {
    return;
  }
  const a = clampf(effetto.dx ?? 0.0, -1.0, 1.0) * 0.5;
  const b = clampf(effetto.dy ?? 0.0, -1.0, 1.0) * 0.5;
  if (a === 0.0 && b === 0.0) {
    return;
  }
  const costheta = Math.cos(angle);
  const sintheta = Math.sin(angle);
  const fattore = (5.0 * speed) / (2.0 * cue.r);
  // impulso-momento: c = R*(-a*sinθ, a*cosθ, b), J lungo (cosθ,sinθ,0),
  // ω = (c × J)/I con I = (2/5)mR².
  cue.wx = -fattore * b * sintheta;
  cue.wy = fattore * b * costheta;
  cue.wz = -fattore * a;
}

/**
 * Anteprima della traiettoria usando lo stesso motore su copie delle palline.
 * Mirror di `anteprima_traiettoria`.
 */
export function anteprimaTraiettoria(
  palline: Ball[],
  cueId: number,
  angolo: number,
  potenza01: number,
  effetto: Effetto,
  temperatura01: number,
  opzioniTavolo: StepOptions,
): { bianca: Vec2[]; colpita: Vec2[]; impatto?: Vec2; indice_impatto: number } {
  const cloni: Ball[] = [];
  let cue: Ball | null = null;
  for (const b of palline) {
    if (b.imbucata) continue;
    const c = copiaBall(b);
    cloni.push(c);
    if (c.id === cueId) cue = c;
  }
  if (cue === null) {
    return { bianca: [], colpita: [], indice_impatto: 0 };
  }
  applyShot(cue, angolo, potenza01, effetto);
  const statoEffetto: StatoEffetto = { fatto: false };
  const puntiBianca: Vec2[] = [{ x: cue.x, y: cue.y }];
  const puntiColpita: Vec2[] = [];
  const h = 1.0 / 45.0;
  const pinsClonati: Pin[] = [];
  if (opzioniTavolo.pins !== undefined) {
    for (const p of opzioniTavolo.pins) pinsClonati.push(copiaPin(p));
  }
  const opz: StepOptions = { ...opzioniTavolo };
  opz.pins = pinsClonati;
  opz.cue_id = cueId;
  opz.stato_effetto = statoEffetto;

  let passi = 0;
  const MAX_PASSI = 240;
  while (
    velocitaDi(cue) > STOP_EPS &&
    !cue.imbucata &&
    !(statoEffetto.fatto ?? false) &&
    passi < MAX_PASSI
  ) {
    stepPhysics(cloni, h, temperatura01, opz);
    puntiBianca.push({ x: cue.x, y: cue.y });
    passi += 1;
  }
  const puntoImpatto: Vec2 | undefined = (statoEffetto.fatto ?? false)
    ? { x: cue.x, y: cue.y }
    : undefined;
  const indiceImpatto = puntiBianca.length - 1;

  if ((statoEffetto.fatto ?? false) && statoEffetto.colpita_id !== undefined) {
    let colpita: Ball | null = null;
    for (const c of cloni) {
      if (c.id === statoEffetto.colpita_id) {
        colpita = c;
        break;
      }
    }
    if (colpita !== null) {
      puntiColpita.push({ x: colpita.x, y: colpita.y });
      let passiExtra = 0;
      const MAX_PASSI_EXTRA = 50;
      while (passiExtra < MAX_PASSI_EXTRA) {
        const biancaFerma = cue.imbucata || velocitaDi(cue) <= STOP_EPS;
        const colpitaFerma = colpita.imbucata || velocitaDi(colpita) <= STOP_EPS;
        if (biancaFerma && colpitaFerma) break;
        stepPhysics(cloni, h, temperatura01, opz);
        if (!biancaFerma) puntiBianca.push({ x: cue.x, y: cue.y });
        if (!colpitaFerma) puntiColpita.push({ x: colpita.x, y: colpita.y });
        passiExtra += 1;
      }
    }
  }

  return {
    bianca: puntiBianca,
    colpita: puntiColpita,
    impatto: puntoImpatto,
    indice_impatto: indiceImpatto,
  };
}
