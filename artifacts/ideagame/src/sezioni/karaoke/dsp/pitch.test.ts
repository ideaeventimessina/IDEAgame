/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Test del motore pitch del Karaoke su SEGNALI SINTETICI a frequenza nota.
   Verifica che il rilevamento (NSDF/MPM) ritrovi la frequenza entro pochi cent,
   su più note, con un'armonica sovrapposta, e che silenzio/rumore diano 0.
   Logica pura: nessun AudioContext, nessun DOM.
     node --test src/sezioni/karaoke/dsp/pitch.test.ts
*/

import test from "node:test";
import assert from "node:assert/strict";
import { detectPitch, PitchTracker, hzToMidi, midiToHz, centsOff } from "./pitch.ts";

const SR = 44100;
const FRAME = 2048; // come analyser.fftSize in comecanto

/** Onda sinusoidale pura a `freq` Hz. */
function sine(freq: number, n = FRAME, sr = SR, amp = 0.6): Float32Array {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return b;
}

/** Fondamentale + 2ª/3ª armonica: più simile a una voce, tranello d'ottava. */
function voiceLike(freq: number, n = FRAME, sr = SR): Float32Array {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    b[i] =
      0.6 * Math.sin(2 * Math.PI * freq * t) +
      0.3 * Math.sin(2 * Math.PI * 2 * freq * t) +
      0.15 * Math.sin(2 * Math.PI * 3 * freq * t);
  }
  return b;
}

test("helper: Hz ↔ MIDI e cent coerenti (La4=440, La3=220 un'ottava sotto)", () => {
  assert.ok(Math.abs(hzToMidi(440) - 69) < 1e-9);
  assert.ok(Math.abs(hzToMidi(220) - 57) < 1e-9); // −12 semitoni
  assert.ok(Math.abs(midiToHz(69) - 440) < 1e-9);
  assert.ok(Math.abs(centsOff(440, 220) - 1200) < 1e-9);
});

test("detectPitch ritrova una sinusoide pura entro 5 cent (220–880 Hz)", () => {
  for (const f of [220, 261.63, 329.63, 440, 587.33, 880]) {
    const hz = detectPitch(sine(f), SR);
    assert.ok(hz > 0, `nessuna altezza rilevata a ${f} Hz`);
    const cents = Math.abs(centsOff(hz, f));
    assert.ok(cents < 5, `${f} Hz: errore ${cents.toFixed(2)} cent (rilevato ${hz.toFixed(2)} Hz)`);
  }
});

test("detectPitch non sbaglia ottava su un suono ricco di armoniche", () => {
  for (const f of [146.83, 196, 293.66, 440]) {
    const hz = detectPitch(voiceLike(f), SR);
    assert.ok(hz > 0, `nessuna altezza a ${f} Hz`);
    const cents = Math.abs(centsOff(hz, f));
    assert.ok(cents < 10, `${f} Hz: errore ${cents.toFixed(2)} cent (ottava?) rilevato ${hz.toFixed(2)} Hz`);
  }
});

test("silenzio e rumore non producono una falsa altezza", () => {
  assert.equal(detectPitch(new Float32Array(FRAME), SR), 0, "il silenzio deve dare 0");

  let seed = 12345;
  const noise = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff; // rumore deterministico
    noise[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  // Il rumore bianco non ha un periodo: o 0, o comunque chiarezza bassa → 0.
  assert.equal(detectPitch(noise, SR), 0, "il rumore bianco non deve dare un'altezza");
});

test("detectPitch con candidati espone la frequenza di base coerente", () => {
  const cand = detectPitch(voiceLike(330), SR, true);
  assert.ok(cand, "attesi candidati");
  assert.ok(cand!.c.length >= 1);
  const base = cand!.c[cand!.def];
  assert.ok(Math.abs(centsOff(base, 330)) < 10, `candidato di base lontano: ${base.toFixed(2)} Hz`);
});

test("PitchTracker segue una melodia e aggancia la nota vicina", () => {
  const trk = new PitchTracker();
  const center = hzToMidi(330); // centro estensione ~ Mi4
  let now = 0;
  const melody = [330, 349.23, 392, 440, 392, 349.23, 330];
  for (const f of melody) {
    let out = 0;
    // alcuni blocchi per nota (il tracker conferma i salti su più finestre)
    for (let k = 0; k < 6; k++) {
      const cand = detectPitch(voiceLike(f), SR, true);
      out = trk.track(cand, now, center);
      now += 23; // ~ una finestra ogni 23 ms
    }
    assert.ok(out > 0, `tracker muto su ${f} Hz`);
    assert.ok(Math.abs(centsOff(out, f)) < 15, `${f} Hz: errore ${centsOff(out, f).toFixed(1)} cent`);
  }
});

test("PitchTracker.reset azzera lo stato fra un brano e l'altro", () => {
  const trk = new PitchTracker();
  const cand = detectPitch(voiceLike(440), SR, true);
  trk.track(cand, 0, hzToMidi(440));
  trk.reset();
  // dopo il reset il primo blocco è trattato come inizio: ritorna comunque un'altezza valida
  const out = trk.track(detectPitch(voiceLike(440), SR, true), 1000, hzToMidi(440));
  assert.ok(out > 0 && Math.abs(centsOff(out, 440)) < 15);
});
