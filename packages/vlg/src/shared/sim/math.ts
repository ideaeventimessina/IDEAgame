/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { Vec2 } from './types.ts'

export function vec(x = 0, y = 0): Vec2 {
  return { x, y }
}

export function len(v: Vec2): number {
  return Math.hypot(v.x, v.y)
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function dist2(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

export function normalizza(v: Vec2): Vec2 {
  const l = Math.hypot(v.x, v.y)
  if (l < 1e-6) return { x: 0, y: 0 }
  return { x: v.x / l, y: v.y / l }
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Avvicina `a` ad `b` di al massimo `passo`. */
export function avvicina(a: number, b: number, passo: number): number {
  const d = b - a
  if (Math.abs(d) <= passo) return b
  return a + Math.sign(d) * passo
}

/** Differenza fra due angoli, riportata in [-PI, PI]. */
export function diffAngolo(a: number, b: number): number {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

/** Ruota `da` verso `a` di al massimo `passo` radianti. */
export function ruotaVerso(da: number, a: number, passo: number): number {
  const d = diffAngolo(a, da)
  if (Math.abs(d) <= passo) return a
  return da + Math.sign(d) * passo
}

/** Mappa un attributo 0-100 sull'intervallo [min, max]. */
export function daAttributo(valore: number, min: number, max: number): number {
  return min + (clamp(valore, 0, 100) / 100) * (max - min)
}
