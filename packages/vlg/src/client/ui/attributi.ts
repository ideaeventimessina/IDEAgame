/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { Schierato } from '@shared/sim/types.ts'

/**
 * L'attributo che conta di più per quel ruolo.
 *
 * Mostrarne uno solo è una scelta: cinque numeri accanto a ogni nome sono
 * rumore, quello giusto dice a colpo d'occhio se il calciatore è forte lì.
 */
export function attributoChiave(c: Schierato): { sigla: string; valore: number } {
  switch (c.ruolo) {
    case 'P':
      return { sigla: 'PAR', valore: c.attributi.parata }
    case 'D':
      return { sigla: 'CON', valore: c.attributi.contrasto }
    case 'C':
      return { sigla: 'DRI', valore: c.attributi.dribbling }
    default:
      return { sigla: 'PRE', valore: c.attributi.precisione }
  }
}
