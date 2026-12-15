/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { BALL_R } from "./constants.ts";
import { length2 } from "./gd-math.ts";

/**
 * Una pallina nello spazio fisico del tavolo (unità tavolo, non pixel).
 * Mirror di `scripts/pallina.gd`, ridotto ai SOLI campi fisici: la fisica
 * resta agnostica rispetto alle regole (colore, numero, valore, e_bianca,
 * righe restano fuori di qui — saranno gestiti dallo strato regole in F2).
 *
 * wx/wy: spin "orizzontale" che guida rotolamento/strisciamento (asse nel
 *        piano del tavolo, perpendicolare al moto).
 * wz:    spin verticale ("effetto laterale"/inglese) che sopravvive a urti
 *        e sponde.
 */
export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  wx: number;
  wy: number;
  wz: number;
  r: number;
  imbucata: boolean;
}

/** Crea una pallina con gli stessi default di `Pallina._init`. */
export function makeBall(id = 0, x = 0, y = 0): Ball {
  return {
    id,
    x,
    y,
    vx: 0,
    vy: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    r: BALL_R,
    imbucata: false,
  };
}

/** Velocità lineare scalare — `Pallina.velocita()`. */
export function velocita(b: Ball): number {
  return length2(b.vx, b.vy);
}

/** Copia profonda — mirror di `Pallina.copia()` per i campi fisici. */
export function copiaBall(b: Ball): Ball {
  return { ...b };
}
