/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Test della matematica del denaro (crediti). Niente DB, niente rete:
 *   node --test src/lib/credits-ledger.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COSTO_SBLOCCO_SERATA_CENT,
  MARKUP_IA,
  USD_PER_EUR_DEFAULT,
  creditiPerConsumoIa,
  applicaMovimento,
  segnoMovimento,
} from "./credits-ledger.ts";

test("sblocco serata costa 2,00 euro", () => {
  assert.equal(COSTO_SBLOCCO_SERATA_CENT, 200);
});

test("consumo IA: 3x il costo, in centesimi, arrotondato per eccesso", () => {
  // $0.10 a cambio 1.08 → 0.0926 EUR; ×3 = 0.2778 EUR → 28 centesimi (ceil)
  const c = creditiPerConsumoIa(0.1, 1.08, 3);
  assert.equal(c, 28);
  // coerente con le costanti di default
  assert.equal(creditiPerConsumoIa(0.1), Math.ceil((0.1 / USD_PER_EUR_DEFAULT) * MARKUP_IA * 100));
});

test("consumo IA: frazione di centesimo non si regala (ceil)", () => {
  // un costo minuscolo deve comunque addebitare almeno 1 centesimo
  assert.equal(creditiPerConsumoIa(0.0001, 1.08, 3), 1);
});

test("consumo IA: input non validi → 0", () => {
  assert.equal(creditiPerConsumoIa(0, 1.08, 3), 0);
  assert.equal(creditiPerConsumoIa(-1, 1.08, 3), 0);
  assert.equal(creditiPerConsumoIa(0.1, 0, 3), 0);
  assert.equal(creditiPerConsumoIa(0.1, 1.08, 0), 0);
});

test("ricarica accredita, consumo addebita", () => {
  let saldo = 0;
  const r = applicaMovimento(saldo, +1000); // ricarica 10 EUR
  assert.deepEqual(r, { ok: true, saldoDopo: 1000, amountCents: 1000 });
  saldo = r.ok ? r.saldoDopo : saldo;
  const d = applicaMovimento(saldo, -200); // sblocco gioco 2 EUR
  assert.equal(d.ok, true);
  if (d.ok) assert.equal(d.saldoDopo, 800);
});

test("addebito oltre il saldo è rifiutato, saldo invariato", () => {
  const e = applicaMovimento(150, -200);
  assert.equal(e.ok, false);
  if (!e.ok) {
    assert.equal(e.motivo, "saldo_insufficiente");
    assert.equal(e.saldoPrima, 150);
    assert.equal(e.mancanoCents, 50);
  }
});

test("rosso consentito solo esplicitamente (rettifica superadmin)", () => {
  const no = applicaMovimento(100, -300);
  assert.equal(no.ok, false);
  const si = applicaMovimento(100, -300, { consentiRosso: true });
  assert.equal(si.ok, true);
  if (si.ok) assert.equal(si.saldoDopo, -200);
});

test("segno del movimento per tipo", () => {
  assert.equal(segnoMovimento("ricarica", 1000), +1000);
  assert.equal(segnoMovimento("regalo", 500), +500);
  assert.equal(segnoMovimento("rimborso", 500), +500);
  assert.equal(segnoMovimento("consumo_ia", 28), -28);
  assert.equal(segnoMovimento("sblocco_gioco", 200), -200);
  // sempre dal valore assoluto: un input negativo non inverte il verso
  assert.equal(segnoMovimento("sblocco_gioco", -200), -200);
});

test("una serata completa: ricarica, due sblocchi, consumi IA", () => {
  let saldo = 0;
  const passi: number[] = [];
  for (const amt of [+2000, -200, -200, -28, -14, -56]) {
    const e = applicaMovimento(saldo, amt);
    assert.equal(e.ok, true, `movimento ${amt} rifiutato`);
    if (e.ok) { saldo = e.saldoDopo; passi.push(saldo); }
  }
  // 2000 - 200 - 200 - 28 - 14 - 56 = 1502
  assert.equal(saldo, 1502);
  assert.deepEqual(passi, [2000, 1800, 1600, 1572, 1558, 1502]);
});
