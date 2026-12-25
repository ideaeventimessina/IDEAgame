/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ════════════════════════════════════════════════════════════════════════════
   BILIARDO — motore di effetti sonori procedurale (Web Audio API).
   Zero file esterni, zero credito speso: ogni suono è sintetizzato dal vivo e
   la sua INTENSITÀ/TONO seguono la velocità dell'impatto, come nel biliardo vero.

   Suoni:
     • cueStrike(power 0..1)  → la stecca che colpisce la bianca (legno + gesso)
     • ballClick(speed 0..1)  → il "clack" bilia↔bilia (il suono-firma dell'avorio)
     • cushion(speed 0..1)    → il tonfo sordo sulla sponda (gomma + legno)
     • pocketDrop()           → la palla che cade in buca (clunk + rotolio)
     • rackBreak()            → lo spacco iniziale (grappolo denso)

   È un singleton: un solo AudioContext per pagina, ripreso al primo gesto utente
   (i browser sospendono l'audio finché l'utente non tocca). Chiamare unlock() da
   un handler di pointerdown/click una volta; i trigger successivi suonano subito.
   ════════════════════════════════════════════════════════════════════════════ */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  return ctx;
}

/** Da chiamare al primo tocco/click dell'utente: sblocca l'audio sospeso. */
export function unlockPoolAudio(): void {
  const c = ac();
  if (c && c.state === 'suspended') void c.resume();
}

export function setPoolMuted(m: boolean): void {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.9;
}
export function isPoolMuted(): boolean { return muted; }

/* rumore bianco breve (transiente d'attacco), filtrato */
function noiseBurst(c: AudioContext, dest: AudioNode, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1) {
  const n = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); // decadimento lineare
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(dest); src.start();
}

/* partiale tonale smorzato (il "ping" dell'avorio/legno) */
function ping(c: AudioContext, dest: AudioNode, freq: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = c.createGain();
  const t = c.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/* ── BILIA ↔ BILIA: il clack d'avorio. Tono e volume salgono con la velocità ── */
let lastClick = 0;
export function ballClick(speed: number): void {
  const c = ac(); if (!c || muted) return;
  const now = performance.now();
  if (now - lastClick < 12) return;           // anti-raffica su urti multipli nello stesso frame
  lastClick = now;
  const s = clamp01(speed);
  const v = 0.06 + s * 0.5;                    // volume
  const base = 1700 + s * 2600;                // pitch sale con l'impatto
  const dur = 0.045 + s * 0.03;
  // transiente secco + 3 partiali alti leggermente inarmonici = "clack" d'avorio
  noiseBurst(c, master!, 0.012, v * 0.7, 'highpass', 2600);
  ping(c, master!, base, dur, v * 0.9);
  ping(c, master!, base * 1.52, dur * 0.8, v * 0.5);
  ping(c, master!, base * 2.03, dur * 0.6, v * 0.28);
}

/* ── SPONDA: tonfo sordo (gomma+legno), più grave e morbido del clack ── */
export function cushion(speed: number): void {
  const c = ac(); if (!c || muted) return;
  const s = clamp01(speed);
  const v = 0.05 + s * 0.32;
  noiseBurst(c, master!, 0.03, v * 0.9, 'bandpass', 320 + s * 180, 0.9);
  ping(c, master!, 150 + s * 90, 0.09 + s * 0.04, v * 0.8, 'sine');
  ping(c, master!, 300 + s * 120, 0.05, v * 0.3, 'triangle');
}

/* ── STECCA: colpo sulla bianca, legno + gesso. power 0..1 ── */
export function cueStrike(power: number): void {
  const c = ac(); if (!c || muted) return;
  const p = clamp01(power);
  const v = 0.18 + p * 0.5;
  noiseBurst(c, master!, 0.02, v * 0.8, 'highpass', 1800);   // gesso/attrito
  ping(c, master!, 520 + p * 260, 0.06 + p * 0.03, v * 0.9, 'sine');  // legno
  ping(c, master!, 1040 + p * 420, 0.04, v * 0.4, 'triangle');
}

/* ── BUCA: la palla che cade — clunk + breve rotolio ── */
export function pocketDrop(): void {
  const c = ac(); if (!c || muted) return;
  // clunk sul fondo
  ping(c, master!, 180, 0.12, 0.28, 'sine');
  ping(c, master!, 95, 0.18, 0.22, 'sine');
  // rotolio: due piccoli tocchi ravvicinati sfalsati
  const t = c.currentTime;
  const roll = (delay: number, f: number, g: number) => {
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t + delay);
    gain.gain.exponentialRampToValueAtTime(g, t + delay + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.08);
    o.connect(gain); gain.connect(master!); o.start(t + delay); o.stop(t + delay + 0.1);
  };
  roll(0.06, 240, 0.12); roll(0.11, 210, 0.08); roll(0.16, 190, 0.05);
}

/* ── SPACCO: grappolo denso di clack per il primo tiro ── */
export function rackBreak(): void {
  const c = ac(); if (!c || muted) return;
  for (let i = 0; i < 7; i++) setTimeout(() => ballClick(0.5 + Math.random() * 0.5), i * 18 + Math.random() * 20);
}
