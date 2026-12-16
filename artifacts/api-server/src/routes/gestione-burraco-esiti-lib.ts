/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * BURRACO — convalida dell'esito di una manche: VERSIONATA, atomica e idempotente
 * (niente express, niente db). Stesso spirito di `submitScoreOnce` dell'atomic-lib:
 * un'unica transazione che legge l'esito attuale, scrive la nuova versione e applica
 * ai totali delle coppie SOLO il DELTA rispetto all'esito precedente.
 *
 * Perché il delta e non "aggiungi e basta": gli esiti sono versionati e correggibili.
 * Alla prima convalida il delta è il risultato pieno; a una correzione è
 * (nuovo effettivo − vecchio effettivo), così i totali restano coerenti senza mai
 * ricalcolare da zero. Un doppio tocco con lo stesso risultato NON scrive nulla
 * ("invariato") → niente doppio conteggio. Una correzione richiede il flag correzione
 * e un motivo: altrimenti si rifiuta ("serve_correzione"), senza toccare i totali.
 *
 * Idempotenza/atomicità in produzione: l'adapter gira dentro `db.transaction` e
 * blocca la riga assignment con SELECT … FOR UPDATE prima di leggere l'esito attuale,
 * così due convalide concorrenti si serializzano (la seconda vede la prima). Niente
 * `await db.<query>` dentro la tx mutante (memoria `reference_casino_pool_deadlock`):
 * tutte le letture passano dal `tx` dello store.
 */

export type EsitoStato = "convalidato" | "non_disputato";

/** Dati di un esito, come li scrive lo store (una versione). */
export interface DatiEsito {
  stato: EsitoStato;
  puntiA: number | null;
  puntiB: number | null;
  vpCalcolatoA: number | null;
  vpCalcolatoB: number | null;
  vpOverrideA: number | null;
  vpOverrideB: number | null;
  vpEffettivoA: number | null;
  vpEffettivoB: number | null;
  vpMotivoOverride: string | null;
  motivo: string | null;
}

/** Esito già memorizzato (con la sua versione), come lo rilegge lo store. */
export interface StoredEsito extends DatiEsito {
  versione: number;
}

/** Persistenza minima dell'esito dentro UNA transazione (adapter Drizzle in prod). */
export interface EsitoStore {
  /** Esito 'attuale' della manche (attuale=true) o null, letto DENTRO la tx (riga lockata). */
  loadAttuale(): Promise<StoredEsito | null>;
  /** Marca attuale=false l'esito corrente e inserisce la nuova versione attuale=true. */
  insertVersione(dati: DatiEsito, versione: number): Promise<void>;
  /** Delta atomico ai totali della coppia: total_score += dPunti, total_vp += dVp. */
  addToPair(pairId: string, deltaPunti: number, deltaVp: number): Promise<void>;
}

export interface ConvInput {
  stato: EsitoStato;
  puntiA: number | null;
  puntiB: number | null;
  vpCalcolatoA: number | null;
  vpCalcolatoB: number | null;
  vpOverrideA: number | null;
  vpOverrideB: number | null;
  vpEffettivoA: number | null;
  vpEffettivoB: number | null;
  vpMotivoOverride: string | null;
  motivo: string | null;
  /** true se la regia conferma di voler SOSTITUIRE un esito già presente. */
  correzione: boolean;
}

export type ConvEsito =
  | { tipo: "ok"; versione: number }        // prima convalida
  | { tipo: "corretto"; versione: number }  // correzione di un esito esistente
  | { tipo: "invariato"; versione: number } // stesso risultato: nessuna scrittura
  | { tipo: "serve_correzione" };           // c'è già un esito e manca il flag/motivo

/** Contributo ai totali di un esito: 0 se non disputato, altrimenti punti/VP effettivi. */
function contributo(e: {
  stato: EsitoStato; puntiA: number | null; puntiB: number | null;
  vpEffettivoA: number | null; vpEffettivoB: number | null;
}): { puntiA: number; puntiB: number; vpA: number; vpB: number } {
  if (e.stato !== "convalidato") return { puntiA: 0, puntiB: 0, vpA: 0, vpB: 0 };
  return {
    puntiA: e.puntiA ?? 0, puntiB: e.puntiB ?? 0,
    vpA: e.vpEffettivoA ?? 0, vpB: e.vpEffettivoB ?? 0,
  };
}

function uguale(a: StoredEsito, b: ConvInput): boolean {
  return a.stato === b.stato
    && a.puntiA === b.puntiA && a.puntiB === b.puntiB
    && a.vpEffettivoA === b.vpEffettivoA && a.vpEffettivoB === b.vpEffettivoB
    && (a.motivo ?? null) === (b.motivo ?? null);
}

/**
 * Convalida/corregge l'esito di una manche UNA volta, in modo coerente.
 * - nessun esito precedente  → scrive versione 1, applica il risultato pieno ai totali;
 * - esito identico           → "invariato", nessuna scrittura, nessun doppio conteggio;
 * - esito diverso senza flag  → "serve_correzione", nessuna scrittura;
 * - esito diverso con flag+motivo → nuova versione, applica il DELTA ai totali.
 */
export async function convalidaOnce(
  store: EsitoStore,
  assignment: { pairAId: string | null; pairBId: string | null },
  input: ConvInput,
): Promise<ConvEsito> {
  const prev = await store.loadAttuale();

  if (prev) {
    if (uguale(prev, input)) return { tipo: "invariato", versione: prev.versione };
    const motivo = (input.motivo ?? "").trim();
    if (!input.correzione || motivo.length === 0) return { tipo: "serve_correzione" };
  }

  const nuovo = contributo(input);
  const vecchio = prev ? contributo(prev) : { puntiA: 0, puntiB: 0, vpA: 0, vpB: 0 };
  const versione = (prev?.versione ?? 0) + 1;

  await store.insertVersione(
    {
      stato: input.stato,
      puntiA: input.puntiA, puntiB: input.puntiB,
      vpCalcolatoA: input.vpCalcolatoA, vpCalcolatoB: input.vpCalcolatoB,
      vpOverrideA: input.vpOverrideA, vpOverrideB: input.vpOverrideB,
      vpEffettivoA: input.vpEffettivoA, vpEffettivoB: input.vpEffettivoB,
      vpMotivoOverride: input.vpMotivoOverride,
      motivo: input.motivo,
    },
    versione,
  );

  // Applica solo i delta non nulli: un delta 0/0 non tocca la riga coppia (meno lock).
  const dPuntiA = nuovo.puntiA - vecchio.puntiA, dVpA = nuovo.vpA - vecchio.vpA;
  const dPuntiB = nuovo.puntiB - vecchio.puntiB, dVpB = nuovo.vpB - vecchio.vpB;
  if (assignment.pairAId && (dPuntiA !== 0 || dVpA !== 0)) await store.addToPair(assignment.pairAId, dPuntiA, dVpA);
  if (assignment.pairBId && (dPuntiB !== 0 || dVpB !== 0)) await store.addToPair(assignment.pairBId, dPuntiB, dVpB);

  return { tipo: prev ? "corretto" : "ok", versione };
}
