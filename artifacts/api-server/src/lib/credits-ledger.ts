/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * IL CUORE DEL DENARO — PURO, SENZA DATABASE.
 *
 * Qui c'è solo la matematica dei crediti, così si può provare al millesimo con
 * `node --test` senza toccare né il DB né la rete. Il wiring su Drizzle
 * (tenant_wallet, credit_movement, game_unlock, invoice — vedi lo schema
 * billing-credits.ts) sta ALTROVE e si limita a chiamare queste funzioni.
 *
 * REGOLE (decise da Andrea):
 *  - Tutti gli importi in CENTESIMI DI EURO, interi.
 *  - Ricarica crediti → accredito. Regalo del superadmin → accredito.
 *  - Sbloccare un gioco costa 2,00 € (200) a serata → addebito.
 *  - Il consumo di token IA si riaddebita a 3× il NOSTRO costo → addebito.
 *  - Un addebito non può mandare il saldo sotto zero (salvo rosso esplicito).
 */

export const COSTO_SBLOCCO_SERATA_CENT = 200;

/** Quanto il cliente paga sopra il nostro costo IA. 3× = noi + due volte tanto. */
export const MARKUP_IA = 3;

/** Cambio di riferimento: quanti USD vale 1 EUR (il costo IA è in USD). */
export const USD_PER_EUR_DEFAULT = 1.08;

export type MovimentoKind =
  | "ricarica"
  | "regalo"
  | "rimborso"
  | "rettifica"
  | "consumo_ia"
  | "sblocco_gioco";

/**
 * Converte una spesa IA (in USD, come la logga ai_usage_log) nei CREDITI da
 * addebitare al cliente (centesimi di euro), applicando il markup.
 * Arrotonda PER ECCESSO: il cliente non paga mai meno del dovuto, e una
 * frazione di centesimo non si regala.
 */
export function creditiPerConsumoIa(
  costUsd: number,
  usdPerEur: number = USD_PER_EUR_DEFAULT,
  markup: number = MARKUP_IA,
): number {
  if (!(costUsd > 0) || !(usdPerEur > 0) || !(markup > 0)) return 0;
  const eur = (costUsd / usdPerEur) * markup;
  return Math.max(0, Math.ceil(eur * 100));
}

export type EsitoMovimento =
  | { ok: true; saldoDopo: number; amountCents: number }
  | { ok: false; motivo: "saldo_insufficiente"; saldoPrima: number; mancanoCents: number };

/**
 * Applica una variazione CON SEGNO al saldo (+ accredito, − addebito).
 * Un addebito che sforerebbe sotto zero viene RIFIUTATO (il saldo resta
 * invariato), a meno di `consentiRosso` (per rettifiche del superadmin).
 */
export function applicaMovimento(
  saldoPrimaCents: number,
  amountCents: number,
  opts?: { consentiRosso?: boolean },
): EsitoMovimento {
  const saldoDopo = saldoPrimaCents + amountCents;
  if (amountCents < 0 && saldoDopo < 0 && !opts?.consentiRosso) {
    return { ok: false, motivo: "saldo_insufficiente", saldoPrima: saldoPrimaCents, mancanoCents: -saldoDopo };
  }
  return { ok: true, saldoDopo, amountCents };
}

/** Il segno giusto di un movimento, dato il tipo: addebiti negativi, accrediti positivi. */
export function segnoMovimento(kind: MovimentoKind, importoAssolutoCents: number): number {
  const addebiti: MovimentoKind[] = ["consumo_ia", "sblocco_gioco"];
  const n = Math.abs(importoAssolutoCents);
  return addebiti.includes(kind) ? -n : n;
}
