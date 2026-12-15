/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Shim 1:1 delle funzioni matematiche di GDScript usate da `fisica.gd`.
 * Replicano la semantica esatta di Godot 4.5 (incluso `signf(0) == 0`),
 * così il port TypeScript produce gli stessi numeri del motore originale.
 * Nessuna di queste funzioni usa Math.random: la fisica resta deterministica.
 */

/** clampf(valore, minimo, massimo) di Godot. */
export function clampf(value: number, lo: number, hi: number): number {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

/** minf di Godot. */
export function minf(a: number, b: number): number {
  return a < b ? a : b;
}

/** maxf di Godot. */
export function maxf(a: number, b: number): number {
  return a > b ? a : b;
}

/** absf di Godot. */
export function absf(a: number): number {
  return Math.abs(a);
}

/** signf di Godot: -1, 0 oppure 1 (lo zero resta zero, come in Godot). */
export function signf(a: number): number {
  if (a > 0) return 1;
  if (a < 0) return -1;
  return 0;
}

/** Vector2(x, y).length() di Godot. */
export function length2(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}
