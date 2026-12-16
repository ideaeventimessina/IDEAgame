/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Test della convalida esito burraco: versionata, atomica, idempotente. Niente db,
 * niente server: un finto store con semantica TRANSAZIONALE (commit/rollback) che
 * modella `loadAttuale`, `insertVersione` (marca attuale=false il vecchio) e
 * `addToPair` (delta atomico ai totali).
 *   node --test src/routes/gestione-burraco-esiti-lib.test.ts
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { convalidaOnce, type EsitoStore, type StoredEsito, type ConvInput, type DatiEsito } from "./gestione-burraco-esiti-lib.ts";

type Riga = StoredEsito & { attuale: boolean };

/* Finto mondo: esiti di UNA manche (lista versioni) + totali delle coppie, commessi
   solo a fine transazione. `crash` fa lanciare dentro addToPair per simulare un
   guasto dopo l'insert della versione ma prima dei totali. */
function makeWorld() {
  const committed = { esiti: [] as Riga[], totali: {} as Record<string, { punti: number; vp: number }> };
  let crashAtPair = false;

  async function runTx<T>(fn: (store: EsitoStore) => Promise<T>): Promise<T> {
    const pend = {
      esiti: committed.esiti.map((e) => ({ ...e })),
      totali: Object.fromEntries(Object.entries(committed.totali).map(([k, v]) => [k, { ...v }])),
    };
    const store: EsitoStore = {
      loadAttuale: async () => {
        const a = pend.esiti.find((e) => e.attuale);
        return a ? ({ ...a } as StoredEsito) : null;
      },
      insertVersione: async (dati: DatiEsito, versione: number) => {
        for (const e of pend.esiti) e.attuale = false;
        pend.esiti.push({ ...dati, versione, attuale: true });
      },
      addToPair: async (pairId, dPunti, dVp) => {
        if (crashAtPair) throw new Error("crash prima dei totali");
        const t = pend.totali[pairId] ?? { punti: 0, vp: 0 };
        pend.totali[pairId] = { punti: t.punti + dPunti, vp: t.vp + dVp };
      },
    };
    const r = await fn(store);         // se lancia ⇒ rollback (pend scartato)
    committed.esiti = pend.esiti;
    committed.totali = pend.totali;
    return r;
  }
  return { state: committed, runTx, crash: () => { crashAtPair = true; }, heal: () => { crashAtPair = false; } };
}

const ASSIGN = { pairAId: "PA", pairBId: "PB" };

function conv(over: Partial<ConvInput>): ConvInput {
  return {
    stato: "convalidato", puntiA: 0, puntiB: 0,
    vpCalcolatoA: 0, vpCalcolatoB: 0, vpOverrideA: null, vpOverrideB: null,
    vpEffettivoA: 0, vpEffettivoB: 0, vpMotivoOverride: null, motivo: null, correzione: false,
    ...over,
  };
}

test("convalida: prima volta ⇒ versione 1, totali = risultato pieno", async () => {
  const w = makeWorld();
  const r = await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2, vpCalcolatoB: 0, vpEffettivoB: 0 })));
  assert.deepEqual(r, { tipo: "ok", versione: 1 });
  assert.deepEqual(w.state.totali["PA"], { punti: 1200, vp: 2 });
  assert.deepEqual(w.state.totali["PB"], { punti: 850, vp: 0 });
  assert.equal(w.state.esiti.length, 1);
});

test("convalida: doppio tocco con lo stesso risultato ⇒ invariato, nessun doppio conteggio", async () => {
  const w = makeWorld();
  const payload = conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2 });
  await w.runTx((s) => convalidaOnce(s, ASSIGN, payload));
  const r2 = await w.runTx((s) => convalidaOnce(s, ASSIGN, payload));
  assert.deepEqual(r2, { tipo: "invariato", versione: 1 });
  assert.deepEqual(w.state.totali["PA"], { punti: 1200, vp: 2 }); // non raddoppiato
  assert.equal(w.state.esiti.length, 1);
});

test("convalida: esito diverso senza flag correzione ⇒ serve_correzione, totali intatti", async () => {
  const w = makeWorld();
  await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2 })));
  const r = await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 900, puntiB: 900, vpCalcolatoA: 1, vpCalcolatoB: 1, vpEffettivoA: 1, vpEffettivoB: 1 })));
  assert.deepEqual(r, { tipo: "serve_correzione" });
  assert.deepEqual(w.state.totali["PA"], { punti: 1200, vp: 2 }); // invariato
  assert.equal(w.state.esiti.length, 1);
});

test("convalida: correzione con motivo ⇒ nuova versione e totali corretti per DELTA", async () => {
  const w = makeWorld();
  await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2 })));
  const r = await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({
    puntiA: 1000, puntiB: 1000, vpCalcolatoA: 1, vpCalcolatoB: 1, vpEffettivoA: 1, vpEffettivoB: 1,
    correzione: true, motivo: "errore di trascrizione",
  })));
  assert.deepEqual(r, { tipo: "corretto", versione: 2 });
  // PA: 1200→1000 punti, 2→1 vp ; PB: 850→1000 punti, 0→1 vp (applicato per differenza)
  assert.deepEqual(w.state.totali["PA"], { punti: 1000, vp: 1 });
  assert.deepEqual(w.state.totali["PB"], { punti: 1000, vp: 1 });
  assert.equal(w.state.esiti.length, 2);
  assert.equal(w.state.esiti.filter((e) => e.attuale).length, 1); // un solo attuale
});

test("convalida: override manuale dei VP finisce nei totali come vpEffettivo", async () => {
  const w = makeWorld();
  // il motore direbbe 2/0, ma la regia forza 1/1 (override)
  await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({
    puntiA: 1200, puntiB: 850,
    vpCalcolatoA: 2, vpCalcolatoB: 0, vpOverrideA: 1, vpOverrideB: 1, vpEffettivoA: 1, vpEffettivoB: 1,
    vpMotivoOverride: "decisione arbitrale",
  })));
  assert.deepEqual(w.state.totali["PA"], { punti: 1200, vp: 1 });
  assert.deepEqual(w.state.totali["PB"], { punti: 850, vp: 1 });
  const attuale = w.state.esiti.find((e) => e.attuale)!;
  assert.equal(attuale.vpCalcolatoA, 2);   // storico del calcolo conservato
  assert.equal(attuale.vpOverrideA, 1);
  assert.equal(attuale.vpEffettivoA, 1);
});

test("convalida: non disputato non assegna punti né VP", async () => {
  const w = makeWorld();
  const r = await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({
    stato: "non_disputato", puntiA: null, puntiB: null,
    vpCalcolatoA: null, vpCalcolatoB: null, vpEffettivoA: null, vpEffettivoB: null, motivo: "assenza di una coppia",
  })));
  assert.deepEqual(r, { tipo: "ok", versione: 1 });
  assert.equal(w.state.totali["PA"], undefined); // nessun contributo
  assert.equal(w.state.totali["PB"], undefined);
});

test("convalida: correggere un convalidato in non_disputato STORNA i punti già dati", async () => {
  const w = makeWorld();
  await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2 })));
  await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({
    stato: "non_disputato", puntiA: null, puntiB: null, vpCalcolatoA: null, vpEffettivoA: null,
    correzione: true, motivo: "tavolo annullato",
  })));
  assert.deepEqual(w.state.totali["PA"], { punti: 0, vp: 0 }); // stornato
  assert.deepEqual(w.state.totali["PB"], { punti: 0, vp: 0 });
});

test("convalida: crash prima dei totali ⇒ rollback, nessuna versione orfana", async () => {
  const w = makeWorld();
  w.crash();
  await assert.rejects(() => w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2 }))), /crash prima dei totali/);
  assert.equal(w.state.esiti.length, 0);          // niente versione scritta
  assert.equal(w.state.totali["PA"], undefined);  // niente totali
  // dopo il recupero, la convalida va a buon fine e conta una volta sola
  w.heal();
  const r = await w.runTx((s) => convalidaOnce(s, ASSIGN, conv({ puntiA: 1200, puntiB: 850, vpCalcolatoA: 2, vpEffettivoA: 2 })));
  assert.deepEqual(r, { tipo: "ok", versione: 1 });
  assert.deepEqual(w.state.totali["PA"], { punti: 1200, vp: 2 });
});
