/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Chi scende in campo.
 *
 * In campo vanno **un portiere e tre di movimento**. I tre di movimento li scegli
 * come vuoi fra difensori, centrocampisti e attaccanti: tre attaccanti sono una
 * scelta legittima, e pagarla è parte del gioco.
 *
 * Le regole stanno qui, condivise: il client le usa per non farti sbagliare, il
 * server le usa per non fidarsi del client.
 */

import type { Schierato } from '../sim/types.ts'
import { eFermo, perche } from '../dati/indisponibili.ts'

export const IN_CAMPO = 4
export const PORTIERI_IN_CAMPO = 1
export const DI_MOVIMENTO_IN_CAMPO = IN_CAMPO - PORTIERI_IN_CAMPO

export type EsitoFormazione = { ok: true } | { ok: false; motivo: string }

export function eraPortiere(s: Schierato): boolean {
  return s.ruolo === 'P'
}

/**
 * Controlla una formazione.
 * Se passi anche la rosa, verifica che i convocati siano roba tua.
 */
export function controllaFormazione(
  scelti: readonly Schierato[],
  rosa?: readonly Schierato[],
  /**
   * Squalificati della lega: chi ha preso rosso o tre gialli salta la giornata.
   * Non stanno in `indisponibili` perché quello è l'elenco del provider, uguale
   * per tutti, mentre una squalifica vale solo dentro la lega che l'ha vista.
   */
  squalificati?: ReadonlySet<string>,
): EsitoFormazione {
  if (scelti.length !== IN_CAMPO) {
    return { ok: false, motivo: `In campo vanno ${IN_CAMPO} calciatori` }
  }

  const id = scelti.map((s) => s.id)
  if (new Set(id).size !== id.length) {
    return { ok: false, motivo: 'Hai schierato due volte lo stesso calciatore' }
  }

  const portieri = scelti.filter(eraPortiere).length
  if (portieri !== PORTIERI_IN_CAMPO) {
    return {
      ok: false,
      motivo:
        portieri === 0
          ? 'Serve un portiere'
          : 'Un portiere solo: gli altri tre sono di movimento',
    }
  }

  // Un fantacalcio serio non schiera chi nella realtà è infortunato o squalificato.
  const fuori = scelti.find((s) => eFermo(s.id))
  if (fuori) {
    const f = perche(fuori.id)
    return {
      ok: false,
      motivo: `${fuori.nome} non è disponibile${f?.motivo ? `: ${f.motivo.toLowerCase()}` : ''}`,
    }
  }

  if (squalificati) {
    const punito = scelti.find((s) => squalificati.has(s.id))
    if (punito) {
      return { ok: false, motivo: `${punito.nome} è squalificato per questa giornata` }
    }
  }

  if (rosa) {
    const miei = new Set(rosa.map((s) => s.id))
    const estraneo = scelti.find((s) => !miei.has(s.id))
    if (estraneo) {
      return { ok: false, motivo: `${estraneo.nome} non è in rosa` }
    }
  }

  return { ok: true }
}

/** Quanto vale un calciatore di movimento in un 4v4: si segna e si rincorre. */
function pesoDiMovimento(s: Schierato): number {
  const a = s.attributi
  return (
    a.velocita * 0.24 +
    a.precisione * 0.18 +
    a.potenza * 0.14 +
    a.dribbling * 0.16 +
    a.passaggi * 0.12 +
    a.contrasto * 0.1 +
    a.elevazione * 0.06
  )
}

/**
 * La formazione che il gioco propone da solo: il portiere che para di più e i tre
 * di movimento più forti. È un punto di partenza, non un obbligo.
 */
export function formazioneAutomatica(rosa: readonly Schierato[]): Schierato[] {
  // Chi è fermo non viene proposto: sarebbe una formazione da rifare subito.
  const schierabili = rosa.filter((s) => !eFermo(s.id))
  const daCui = schierabili.length >= IN_CAMPO ? schierabili : rosa

  const portiere = [...daCui]
    .filter(eraPortiere)
    .sort((x, y) => y.attributi.parata - x.attributi.parata)[0]

  const movimento = [...daCui]
    .filter((s) => !eraPortiere(s))
    .sort((x, y) => pesoDiMovimento(y) - pesoDiMovimento(x))
    .slice(0, DI_MOVIMENTO_IN_CAMPO)

  return portiere ? [portiere, ...movimento] : movimento
}

/** Rimette in ordine: prima il portiere, poi i tre di movimento. */
export function ordinaPerIlCampo(scelti: readonly Schierato[]): Schierato[] {
  const portiere = scelti.filter(eraPortiere)
  const altri = scelti.filter((s) => !eraPortiere(s))
  return [...portiere, ...altri]
}
