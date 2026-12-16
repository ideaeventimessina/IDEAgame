/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * BURRACO — motore dei VP (punti vittoria), puro e testabile (niente express, niente db).
 *
 * Direttiva di Andrea: i VP sono AUTOMATICI, calcolati dal motore dal risultato della
 * manche, CON possibilità di override manuale del regista che, se impostato, prevale
 * sul calcolato. Qui vivono:
 *   - calcolaVp(): il calcolo automatico dai punti di gioco, secondo le regole di lega;
 *   - vpEffettivi(): la regola di prevalenza override ?? calcolato, lato per lato.
 *
 * ATTENZIONE (da confermare con Andrea): lo standalone NON aveva una tabella VP
 * federale ("nessuna tabella federale è stata dedotta" — README §Decisioni aperte),
 * i VP erano inseriti a mano dalla regia. Qui li rendiamo automatici con una formula
 * PARAMETRICA e un default onesto. I NUMERI esatti (quale modalità, le soglie, il
 * totale) vanno confermati dal circolo di Andrea: sono raccolti in VpRegole e
 * modificabili per serata, non cablati.
 */

export type VpModo = "vittoria" | "differenza";

export interface VpRegole {
  /** 'vittoria' = 2/1/0 stile campionato; 'differenza' = scala a gradini sul margine. */
  modo: VpModo;
  // ── modo 'vittoria' ──
  vpVittoria: number;    // VP al vincitore della manche (default 2)
  vpPareggio: number;    // VP a testa in caso di pareggio (default 1)
  vpSconfitta: number;   // VP al perdente (default 0)
  sogliaPareggio: number; // |puntiA - puntiB| <= soglia ⇒ pareggio (default 0 = pareggio solo a parità esatta)
  // ── modo 'differenza' ──
  vpTotale: number;      // VP totali distribuiti tra le due coppie (default 20)
  /** Gradini ordinati per margine minimo crescente: il vincitore prende vpVincitore,
      il perdente vpTotale - vpVincitore. Il primo gradino copre il margine minimo. */
  soglie: { minDiff: number; vpVincitore: number }[];
}

/** Default onesto e dichiaratamente provvisorio (da confermare con Andrea). */
export const VP_REGOLE_DEFAULT: VpRegole = {
  modo: "vittoria",
  vpVittoria: 2,
  vpPareggio: 1,
  vpSconfitta: 0,
  sogliaPareggio: 0,
  vpTotale: 20,
  soglie: [
    { minDiff: 1, vpVincitore: 11 },
    { minDiff: 100, vpVincitore: 13 },
    { minDiff: 300, vpVincitore: 15 },
    { minDiff: 600, vpVincitore: 17 },
    { minDiff: 1000, vpVincitore: 19 },
    { minDiff: 1500, vpVincitore: 20 },
  ],
};

/** Fonde regole parziali (da session.config.vpRegole) sul default, validando i gradini. */
export function regoleDa(parz?: Partial<VpRegole> | null): VpRegole {
  const r: VpRegole = { ...VP_REGOLE_DEFAULT, ...(parz ?? {}) };
  if (!Array.isArray(r.soglie) || r.soglie.length === 0) r.soglie = VP_REGOLE_DEFAULT.soglie;
  // Ordina i gradini per margine crescente così la scansione è deterministica.
  r.soglie = [...r.soglie].sort((a, b) => a.minDiff - b.minDiff);
  return r;
}

/**
 * Calcolo AUTOMATICO dei VP dai punti di gioco della manche. Puro: stessi input,
 * stesso output. Ritorna i VP calcolati per la coppia A e per la coppia B.
 */
export function calcolaVp(puntiA: number, puntiB: number, regole: VpRegole = VP_REGOLE_DEFAULT): { vpA: number; vpB: number } {
  const diff = Math.round(puntiA) - Math.round(puntiB);
  const abs = Math.abs(diff);

  if (regole.modo === "vittoria") {
    if (abs <= Math.max(0, regole.sogliaPareggio)) return { vpA: regole.vpPareggio, vpB: regole.vpPareggio };
    return diff > 0
      ? { vpA: regole.vpVittoria, vpB: regole.vpSconfitta }
      : { vpA: regole.vpSconfitta, vpB: regole.vpVittoria };
  }

  // modo 'differenza': scala a gradini sul margine, somma fissa vpTotale.
  if (abs === 0) {
    const meta = Math.round(regole.vpTotale / 2);
    return { vpA: meta, vpB: regole.vpTotale - meta };
  }
  const soglie = [...regole.soglie].sort((a, b) => a.minDiff - b.minDiff);
  let vpVinc = soglie[0]!.vpVincitore;
  for (const s of soglie) if (abs >= s.minDiff) vpVinc = s.vpVincitore;
  const vpPerd = regole.vpTotale - vpVinc;
  return diff > 0 ? { vpA: vpVinc, vpB: vpPerd } : { vpA: vpPerd, vpB: vpVinc };
}

/**
 * VP EFFETTIVI = regola di prevalenza, lato per lato: l'override manuale del regista,
 * se impostato (non null/undefined), PREVALE sul calcolato; altrimenti vince il
 * calcolato. Si decide in modo indipendente per A e per B (la regia può forzare un
 * solo lato). Un override null/undefined significa "nessun override su quel lato".
 */
export function vpEffettivi(args: {
  vpCalcolatoA: number; vpCalcolatoB: number;
  vpOverrideA?: number | null; vpOverrideB?: number | null;
}): { vpA: number; vpB: number } {
  const usa = (override: number | null | undefined, calcolato: number) =>
    override === null || override === undefined ? calcolato : Math.round(override);
  return {
    vpA: usa(args.vpOverrideA, args.vpCalcolatoA),
    vpB: usa(args.vpOverrideB, args.vpCalcolatoB),
  };
}
