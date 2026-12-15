/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { BALL_R } from "./constants.ts";

/** Birillo del gioco all'italiana — mirror di `scripts/birillo.gd`. */
export interface Pin {
  id: number;
  x: number;
  y: number;
  r: number;
  caduto: boolean;
}

/** Crea un birillo con i default di `Birillo._init` (r = BALL_R * 0.6). */
export function makePin(id = 0, x = 0, y = 0): Pin {
  return { id, x, y, r: BALL_R * 0.6, caduto: false };
}

/** Copia profonda — mirror di `Birillo.copia()`. */
export function copiaPin(p: Pin): Pin {
  return { ...p };
}
