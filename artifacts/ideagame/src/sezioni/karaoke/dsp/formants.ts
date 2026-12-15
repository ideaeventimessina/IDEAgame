/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Formanti vocali (LPC) — OPZIONALE, SEZIONE KARAOKE ─────────────────────
 *
 *  Portato da comecanto/src/dsp.js. Stima le prime due formanti (F1, F2) con
 *  predizione lineare (LPC, ordine 12 via Levinson-Durbin) e, da queste, i pesi
 *  delle cinque vocali italiane. Serve al Karaoke SOLO se si vuole riconoscere la
 *  vocale cantata (bonus "dizione"): lo scoring d'intonazione vive in pitch.ts e
 *  non dipende da questo file.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Coppie (F1, F2) di riferimento in Hz per le vocali italiane. */
export const VOWEL_FORMANTS: Record<string, [number, number]> = {
  I: [290, 2250],
  E: [430, 1950],
  A: [740, 1250],
  O: [490, 900],
  U: [330, 760],
};

/**
 * Stima le prime due formanti (F1, F2) in Hz dal blocco di campioni.
 * Ritorna null se il segnale è troppo debole o non si trovano due picchi validi.
 */
export function formants(buf: Float32Array | number[], sampleRate: number): [number, number] | null {
  // Decimazione a ~11 kHz + pre-enfasi con finestra di Hamming.
  const dec = Math.max(1, Math.round(sampleRate / 11025));
  const n = Math.floor(buf.length / dec);
  const x = new Float64Array(n);
  const fs = sampleRate / dec;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < dec; j++) s += buf[i * dec + j];
    x[i] = s / dec;
  }
  for (let i = n - 1; i > 0; i--) {
    x[i] = (x[i] - 0.97 * x[i - 1]) * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)));
  }
  x[0] = 0;

  // Autocorrelazione + Levinson-Durbin (LPC ordine 12).
  const p = 12;
  const r = new Float64Array(p + 1);
  for (let k = 0; k <= p; k++) {
    let s = 0;
    for (let i = k; i < n; i++) s += x[i] * x[i - k];
    r[k] = s;
  }
  if (r[0] <= 1e-9) return null;

  const a = new Float64Array(p + 1);
  a[0] = 1;
  let e = r[0];
  for (let i = 1; i <= p; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / e;
    const t = a.slice();
    for (let j = 1; j < i; j++) a[j] = t[j] + k * t[i - j];
    a[i] = k;
    e *= 1 - k * k;
    if (e <= 0) return null;
  }

  // Inviluppo spettrale LPC su 180 punti fra 180 e 3600 Hz; picchi = formanti.
  const N = 180, f0 = 180, f1 = 3600;
  const env = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    const w = (2 * Math.PI * (f0 + ((f1 - f0) * q) / (N - 1))) / fs;
    let re = 1, im = 0;
    for (let k = 1; k <= p; k++) {
      re += a[k] * Math.cos(k * w);
      im -= a[k] * Math.sin(k * w);
    }
    env[q] = -Math.log(re * re + im * im);
  }
  const pk: number[] = [];
  for (let q = 1; q < N - 1; q++) {
    if (env[q] > env[q - 1] && env[q] >= env[q + 1]) pk.push(f0 + ((f1 - f0) * q) / (N - 1));
  }
  const F1 = pk.find((f) => f >= 220 && f <= 1150);
  if (!F1) return null;
  const F2 = pk.find((f) => f > F1 + 220 && f <= 3000);
  if (!F2) return null;
  return [F1, F2];
}

/**
 * Da (F1, F2) ai pesi normalizzati delle cinque vocali (somma = 1). `scale`
 * adatta le formanti di riferimento al tratto vocale di chi canta (dalla
 * calibrazione): 1 = voce media maschile, ~1.16 = femminile.
 */
export function vowelWeights(F: [number, number], scale = 1): Record<string, number> {
  const w: Record<string, number> = {};
  let s = 0;
  for (const v in VOWEL_FORMANTS) {
    const [rf1, rf2] = VOWEL_FORMANTS[v];
    const d1 = (F[0] - rf1 * scale) / 170;
    const d2 = (F[1] - rf2 * scale) / 420;
    w[v] = Math.exp(-(d1 * d1 + d2 * d2) / 2) + 1e-6;
    s += w[v];
  }
  for (const v in w) w[v] /= s;
  return w;
}
