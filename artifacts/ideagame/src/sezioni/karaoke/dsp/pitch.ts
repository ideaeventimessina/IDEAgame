/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Motore di rilevamento dell'altezza (pitch) — SEZIONE KARAOKE ───────────
 *
 *  Portato dal motore vocale di "comecanto" (PWA palestra vocale), dove viveva
 *  inline in src/index.src.html. Qui diventa un modulo TypeScript riusabile per
 *  lo scoring vocale del Karaoke: nessuna dipendenza da DOM, AudioContext o rete,
 *  così gira sia nel telefono-controller (Web Audio reale) sia nei test (segnale
 *  sintetico).
 *
 *  Algoritmo: McLeod Pitch Method (MPM) su NSDF — Normalized Square Difference
 *  Function. È autocorrelazione normalizzata: robusta sulle voci, stabile
 *  all'ottava, con interpolazione parabolica del picco per la frequenza fine.
 *
 *  Due passi, come nell'originale:
 *    1) detectPitch(): dal blocco di campioni ai CANDIDATI di frequenza (i picchi
 *       NSDF forti), più l'indice del candidato "di base".
 *    2) PitchTracker.track(): fra i candidati sceglie quello coerente con la nota
 *       appena cantata e con l'estensione attesa della voce, filtrando i salti
 *       d'ottava e gli sbagli isolati. Lo stato del tracker è per-cantante
 *       (un'istanza per voce), non un singleton globale.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Riferimento di accordatura: La4 = 440 Hz. */
export const A4_HZ = 440;

/** Frequenza (Hz) → nota MIDI frazionaria (69 = La4). */
export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / A4_HZ);
}

/** Nota MIDI (anche frazionaria) → frequenza in Hz. */
export function midiToHz(midi: number): number {
  return A4_HZ * Math.pow(2, (midi - 69) / 12);
}

/** Scarto in cent (100 cent = 1 semitono) fra una frequenza e una nota di riferimento. */
export function centsOff(hz: number, refHz: number): number {
  return 1200 * Math.log2(hz / refHz);
}

/** Candidati di frequenza di un blocco: `c` = frequenze (Hz) dei picchi forti,
 *  `def` = indice del candidato scelto di base (il più "sicuro"). */
export interface PitchCandidates {
  c: number[];
  def: number;
}

/** Opzioni di detectPitch (tutte con i valori originali di comecanto come default). */
export interface DetectPitchOptions {
  /** RMS minimo del blocco: sotto questa soglia è silenzio → 0. Default 0.01. */
  rmsGate?: number;
  /** Chiarezza NSDF minima del picco migliore perché il blocco sia "intonato". Default 0.6. */
  clarityGate?: number;
  /** Frequenza minima accettata (Hz). Default 60. */
  minHz?: number;
  /** Frequenza massima accettata (Hz). Default 1300. */
  maxHz?: number;
}

const DEFAULTS: Required<DetectPitchOptions> = {
  rmsGate: 0.01,
  clarityGate: 0.6,
  minHz: 60,
  maxHz: 1300,
};

/**
 * Rileva l'altezza di un blocco di campioni (float −1..1 del dominio del tempo).
 *
 * Con `wantCandidates=false` ritorna la singola frequenza di base in Hz (0 = non
 * intonato / silenzio). Con `wantCandidates=true` ritorna tutti i candidati forti
 * più l'indice di base, da passare a `PitchTracker.track()`.
 */
export function detectPitch(
  buf: Float32Array | number[],
  sampleRate: number,
  wantCandidates: true,
  opts?: DetectPitchOptions,
): PitchCandidates | null;
export function detectPitch(
  buf: Float32Array | number[],
  sampleRate: number,
  wantCandidates?: false,
  opts?: DetectPitchOptions,
): number;
export function detectPitch(
  buf: Float32Array | number[],
  sampleRate: number,
  wantCandidates = false,
  opts: DetectPitchOptions = {},
): number | PitchCandidates | null {
  const { rmsGate, clarityGate, minHz, maxHz } = { ...DEFAULTS, ...opts };
  const n = buf.length;

  // Porta sul rumore: se il blocco è quasi silenzio, niente altezza.
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  if (Math.sqrt(rms / n) < rmsGate) return wantCandidates ? null : 0;

  // NSDF fino al lag che corrisponde a ~62 Hz (periodo più lungo cercato).
  const maxLag = Math.min(n >> 1, Math.floor(sampleRate / 62));
  const nsdf = new Float32Array(maxLag + 2);
  for (let tau = 1; tau <= maxLag; tau++) {
    let acf = 0, m = 0;
    for (let i = 0, L = n - tau; i < L; i++) {
      const x = buf[i], y = buf[i + tau];
      acf += x * y;
      m += x * x + y * y;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Picchi NSDF: si guarda solo DOPO il primo attraversamento di zero negativo
  // (così si evita il picco banale a lag 0) e si prende il massimo di ogni lobo positivo.
  let neg = false, best = 0, curMax = -1, curTau = 0, inPos = false;
  const peaks: Array<[number, number]> = [];
  for (let tau = 1; tau <= maxLag; tau++) {
    const v = nsdf[tau];
    if (!neg) { if (v < 0) neg = true; continue; }
    if (v > 0) {
      if (!inPos) { inPos = true; curMax = -1; }
      if (v > curMax) { curMax = v; curTau = tau; }
    } else if (inPos) {
      inPos = false;
      peaks.push([curTau, curMax]);
      if (curMax > best) best = curMax;
    }
  }
  if (inPos && curTau < maxLag) {
    peaks.push([curTau, curMax]);
    if (curMax > best) best = curMax;
  }
  if (best < clarityGate) return wantCandidates ? null : 0;

  // Candidati: tutti i picchi che valgono almeno l'80% del migliore. Per ciascuno,
  // interpolazione parabolica sul lag per la frequenza fine. Il primo picco sopra
  // il 93% del migliore diventa il candidato "di base".
  const out: number[] = [];
  let def = -1;
  for (const [tau, v] of peaks) {
    if (v >= 0.8 * best) {
      const a = nsdf[tau - 1], c = nsdf[tau + 1], d = a - 2 * v + c;
      const sh = d ? (0.5 * (a - c)) / d : 0;
      const f = sampleRate / (tau + sh);
      if (f > minHz && f < maxHz) {
        if (def < 0 && v >= 0.93 * best) def = out.length;
        out.push(f);
      }
    }
  }
  if (!out.length) return wantCandidates ? null : 0;

  const chosen = Math.max(0, def);
  return wantCandidates ? { c: out, def: chosen } : out[chosen];
}

/** Opzioni del tracker (default = valori originali di comecanto). */
export interface PitchTrackerOptions {
  /** Finestra (ms) entro cui una nota precedente è ancora "fresca" per l'aggancio. Default 450. */
  holdMs?: number;
  /** Tolleranza (semitoni) per agganciarsi alla nota precedente. Default 4. */
  lockSemitones?: number;
  /** Quanti blocchi deve confermarsi un salto prima di accettarlo. Default 3. */
  jumpConfirm?: number;
  /** Semitoni sotto il centro della voce ancora accettati (estensione in basso). Default 21. */
  rangeDown?: number;
  /** Semitoni sopra il centro della voce ancora accettati (estensione in alto). Default 7. */
  rangeUp?: number;
}

const TRK_DEFAULTS: Required<PitchTrackerOptions> = {
  holdMs: 450,
  lockSemitones: 4,
  jumpConfirm: 3,
  rangeDown: 21,
  rangeUp: 7,
};

/**
 * Inseguitore d'altezza con stato per-cantante. Fra i candidati di un blocco tiene
 * quello coerente con la nota appena cantata e con l'estensione della voce,
 * scartando i salti d'ottava e gli sbagli isolati (che devono confermarsi).
 *
 * Una istanza per voce: lo stato NON è condiviso (nell'originale era il singleton
 * globale `TRK`, inadatto a più cantanti sulla stessa pagina).
 */
export class PitchTracker {
  private readonly opts: Required<PitchTrackerOptions>;
  private prevMidi = 0;   // ultima nota MIDI accettata (0 = nessuna)
  private prevTime = 0;   // quando (ms) è stata accettata
  private jumpMidi = 0;   // nota MIDI del salto in esame
  private jumpCount = 0;  // blocchi consecutivi che confermano il salto

  constructor(opts: PitchTrackerOptions = {}) {
    this.opts = { ...TRK_DEFAULTS, ...opts };
  }

  /** Azzera lo stato (nuovo brano / nuovo cantante). */
  reset(): void {
    this.prevMidi = 0;
    this.prevTime = 0;
    this.jumpMidi = 0;
    this.jumpCount = 0;
  }

  /**
   * @param cand  candidati dal detectPitch(..., true); null = blocco non intonato.
   * @param now   tempo corrente in ms (es. performance.now()).
   * @param pitchCenter  nota MIDI centro dell'estensione attesa della voce.
   * @returns frequenza scelta in Hz, oppure 0 se nessun candidato è accettabile.
   */
  track(cand: PitchCandidates | null, now: number, pitchCenter: number): number {
    if (!cand) return 0;
    const { holdMs, lockSemitones, jumpConfirm, rangeDown, rangeUp } = this.opts;
    const M = cand.c.map((f) => hzToMidi(f));
    const lo = pitchCenter - rangeDown;
    const hi = pitchCenter + rangeUp;

    // 1) Se c'è una nota fresca, aggancia il candidato più vicino ad essa.
    if (this.prevMidi && now - this.prevTime < holdMs) {
      let b = 0;
      for (let i = 1; i < M.length; i++) {
        if (Math.abs(M[i] - this.prevMidi) < Math.abs(M[b] - this.prevMidi)) b = i;
      }
      if (Math.abs(M[b] - this.prevMidi) <= lockSemitones) {
        this.prevMidi = M[b];
        this.prevTime = now;
        this.jumpCount = 0;
        return cand.c[b];
      }
    }

    // 2) Parti dal candidato di base; se è fuori estensione, cerca il primo dentro.
    let d = cand.def;
    if (M[d] < lo || M[d] > hi) {
      const k = M.findIndex((m) => m >= lo && m <= hi);
      if (k < 0) return 0;
      d = k;
    }

    // 3) Salto vero o errore? Si accetta solo se si conferma per più blocchi.
    if (this.prevMidi && now - this.prevTime < holdMs) {
      if (this.jumpCount && Math.abs(M[d] - this.jumpMidi) <= 2) this.jumpCount++;
      else this.jumpCount = 1;
      this.jumpMidi = M[d];
      if (this.jumpCount < jumpConfirm) return 0;
    }

    this.prevMidi = M[d];
    this.prevTime = now;
    this.jumpCount = 0;
    return cand.c[d];
  }
}
