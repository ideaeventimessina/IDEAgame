/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ════════════════════════════════════════════════════════════════════════════
   IPPODROMO SPRINT — SOLO / STANDALONE (single-device, da giocare DA SOLI).
   Tavolo da casinò giocabile FUORI dal casinò, SENZA QR e SENZA server: si punta
   su un cavallo prima della corsa e si guarda la gara dal vivo. Tutto in locale.

   Flusso:   PUNTATA → VIA! → corsa animata (requestAnimationFrame) → FOTO-FINISH →
             PODIO + COPPA + accredito/perdita fiche → NUOVA CORSA.

   Grafica coerente con il tavolo del casinò: clean-plate fotografico notturno
   (scenario/stadio-pulito.png) come fondo, cavalli reali dallo sprite di galoppo a
   6 frame (ui/horse-gallop.png, 1476×194 = 6×246×194) tinti per corsia, numeri
   colorati in grande sopra ogni cavallo per leggibilità su TV, camera laterale che
   segue il gruppo e fa entrare il traguardo. Nessuna rete, nessun accredito reale:
   saldo fiche puramente locale (segnapunti/demo).

   Stile: kit casinò (.cas, CAS_LOGO) + casino-ui.css. Una sola schermata, niente scroll.
   ════════════════════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { CAS_LOGO } from '@/casino-ui/kit';
import '@/casino-ui/casino-ui.css';

const BASE = (import.meta.env.BASE_URL as string) || '/';
const ASSET = `${BASE}ippodromo-sprint/`;

/* ─── Cavalli: 6 concorrenti con quote diverse. Il favorito (quota bassa) paga meno
   ma corre un po' più forte; l'outsider (quota alta) è meno probabile ma paga tanto.
   `odds` = k di "k:1": vincendo torni la posta + posta×k. `base` = velocità media m/s
   (ponderata inversamente alla quota), su cui gira un forte rumore per-frame così la
   corsa resta incerta, con sorpassi e foto-finish. `filter` = tinta manto per corsia. */
type Horse = { id: number; name: string; color: string; odds: number; base: number; filter: string };
const HORSES: Horse[] = [
  { id: 1, name: 'Fulmine',  color: '#e74747', odds: 2, base: 8.5, filter: 'saturate(1.25) hue-rotate(-8deg)' },
  { id: 2, name: 'Stella',   color: '#4597ef', odds: 3, base: 8.1, filter: 'brightness(.72) saturate(.85)' },
  { id: 3, name: 'Vento',    color: '#39bc7f', odds: 4, base: 7.8, filter: 'sepia(.4) saturate(1.5) hue-rotate(-14deg) brightness(1.05)' },
  { id: 4, name: 'Saetta',   color: '#edc449', odds: 5, base: 7.6, filter: 'sepia(.25) saturate(1.3) brightness(1.1)' },
  { id: 5, name: 'Tempesta', color: '#a580ec', odds: 7, base: 7.3, filter: 'brightness(.86) saturate(1.1)' },
  { id: 6, name: 'Luna',     color: '#f49045', odds: 9, base: 7.1, filter: 'saturate(1.35) hue-rotate(4deg) brightness(.95)' },
];

const START_BALANCE = 1000;
const RACE_M = 100;              // lunghezza gara (metri world)
const BET_MIN = 10, BET_STEP = 10;

/* ─── Geometria "palco" fissa (coordinate del clean-plate), scalata a schermo in cover. */
const STAGE_W = 1672, STAGE_H = 941;
const DIRT_TOP = 470, DIRT_BOT = 905;                     // banda di terra battuta
const N = HORSES.length;
const LANE_H = (DIRT_BOT - DIRT_TOP) / N;
const laneY = (lane: number) => DIRT_TOP + lane * LANE_H + LANE_H * 0.82;   // piede del cavallo
const SPR_FW = 246, SPR_FH = 194, SPR_FRAMES = 6, SPR_SCALE = 0.62;
const LEFT_PAD = 180;                                      // x del cancello di partenza
const VIS_M = 72;                                          // metri visibili in orizzontale
const PX_PER_M = (STAGE_W - LEFT_PAD - 120) / VIS_M;       // pista che riempie lo stage
const worldX = (m: number, camM: number) => LEFT_PAD + (m - camM) * PX_PER_M;

/* ─── Simulazione corsa (vive in un ref, aggiornata nel loop RAF; nessuna rete). */
type Runner = { m: number; v: number; rank: number | null; finishT: number | null };
type Phase = 'bet' | 'race' | 'result';

type ResultData = { order: number[]; won: boolean; payout: number; net: number };

export default function IppodromoSprintSolo() {
  const [phase, setPhase] = useState<Phase>('bet');
  const [balance, setBalance] = useState(START_BALANCE);
  const [pick, setPick] = useState<number | null>(null);
  const [bet, setBet] = useState(50);
  const [result, setResult] = useState<ResultData | null>(null);
  const [, force] = useState(0);                           // re-render HUD durante la corsa

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<Phase>('bet');
  const pickRef = useRef<number | null>(null);            // pick/bet correnti leggibili dentro il loop RAF
  const betRef = useRef(bet);
  const sim = useRef<{ runners: Runner[]; finishers: number[] }>({
    runners: HORSES.map(() => ({ m: 0, v: 0, rank: null, finishT: null })),
    finishers: [],
  });

  useEffect(() => { phaseRef.current = phase; }, [phase]);

  /* clamp della puntata quando cambia il saldo */
  useEffect(() => {
    setBet(b => Math.max(BET_MIN, Math.min(b, Math.max(BET_MIN, balance))));
  }, [balance]);

  const puntataOk = pick != null && bet >= BET_MIN && bet <= balance && balance >= BET_MIN;

  /* ── Avvio corsa ──────────────────────────────────────────────────────────── */
  const start = useCallback(() => {
    if (!puntataOk || pick == null) return;
    setBalance(b => b - bet);                              // la posta esce subito
    sim.current.runners = HORSES.map(() => ({ m: 0, v: 0, rank: null, finishT: null }));
    sim.current.finishers = [];
    setResult(null);
    setPhase('race');
  }, [puntataOk, pick, bet]);

  const nuovaCorsa = useCallback(() => {
    sim.current.runners = HORSES.map(() => ({ m: 0, v: 0, rank: null, finishT: null }));
    sim.current.finishers = [];
    setResult(null);
    setPhase('bet');
  }, []);

  const ricaricaDemo = useCallback(() => setBalance(START_BALANCE), []);

  /* ── Loop di rendering + simulazione (un solo RAF per tutta la vita) ──────────── */
  useEffect(() => {
    const canvas = canvasRef.current, wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    const bg = new Image(); let bgOk = false; bg.onload = () => { bgOk = true; }; bg.src = `${ASSET}scenario/stadio-pulito.png`;
    const horse = new Image(); let hOk = false; horse.onload = () => { hOk = true; }; horse.src = `${ASSET}ui/horse-gallop.png`;

    let w = 0, h = 0, dpr = 1;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    });
    ro.observe(wrap);

    let raf = 0, last = performance.now(), gallop = 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const ph = phaseRef.current;
      const S = sim.current;

      /* ── fisica corsa ── */
      if (ph === 'race') {
        for (let i = 0; i < N; i++) {
          const r = S.runners[i];
          if (r.rank != null) continue;
          const target = HORSES[i].base * (0.55 + Math.random() * 0.9);   // rumore forte → incertezza
          r.v += (target - r.v) * Math.min(1, dt * 3.2);
          r.m += r.v * dt;
          if (r.m >= RACE_M) {
            r.m = RACE_M;
            r.rank = S.finishers.length + 1;
            r.finishT = now;
            S.finishers.push(i);
          }
        }
        /* fine gara: appena arriva il 3° (o tutti), congela e mostra il podio */
        if (S.finishers.length >= Math.min(3, N) || S.finishers.length === N) {
          const ordered = [...S.runners.keys()].sort((a, b) =>
            (S.runners[a].rank ?? 99) - (S.runners[b].rank ?? 99) || S.runners[b].m - S.runners[a].m);
          const winner = ordered[0];
          const won = pickRef.current === HORSES[winner].id;
          const payout = won ? betRef.current * (HORSES[winner].odds + 1) : 0;
          if (won) setBalance(b => b + payout);
          setResult({ order: ordered, won, payout, net: won ? payout - betRef.current : -betRef.current });
          phaseRef.current = 'result';
          setPhase('result');
        }
      }

      gallop += (ph === 'race' ? dt * 11 : dt * 3) * (reduced ? 0 : 1);
      const frame = Math.floor(gallop) % SPR_FRAMES;

      /* camera: tiene il leader al ~68% dello schermo; a riposo parte dal cancello */
      const leadM = Math.max(...S.runners.map(r => r.m));
      const camM = ph === 'bet' ? 0 : Math.max(0, leadM - VIS_M * 0.68);

      /* ── disegno (coordinate stage, cover-fit) ── */
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const s = Math.max(w / STAGE_W, h / STAGE_H);
      ctx.translate((w - STAGE_W * s) / 2, (h - STAGE_H * s) / 2);
      ctx.scale(s, s);

      // fondo dipinto (cielo+tribune+terra); se non pronto, gradiente coerente
      if (bgOk) ctx.drawImage(bg, 0, 0, STAGE_W, STAGE_H);
      else { const g = ctx.createLinearGradient(0, 0, 0, STAGE_H); g.addColorStop(0, '#1b2b55'); g.addColorStop(.5, '#2a2340'); g.addColorStop(.5, '#6b4423'); g.addColorStop(1, '#8a5a2e'); ctx.fillStyle = g; ctx.fillRect(0, 0, STAGE_W, STAGE_H); }

      // MOTO: solchi della pista che sfilano + polvere, in coordinate camera
      const scroll = (camM * PX_PER_M);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, DIRT_TOP - 8, STAGE_W, DIRT_BOT - DIRT_TOP + 60); ctx.clip();
      ctx.strokeStyle = 'rgba(40,22,10,.28)'; ctx.lineWidth = 2;
      const gap = 46; const off = ((-scroll % gap) + gap) % gap;
      for (let x = -gap + off; x < STAGE_W + gap; x += gap) {
        ctx.beginPath(); ctx.moveTo(x, DIRT_TOP); ctx.lineTo(x - 14, DIRT_BOT + 40); ctx.stroke();
      }
      // separatori di corsia leggeri
      ctx.strokeStyle = 'rgba(255,240,210,.06)'; ctx.lineWidth = 1;
      for (let l = 1; l < N; l++) { const y = DIRT_TOP + l * LANE_H; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(STAGE_W, y); ctx.stroke(); }
      ctx.restore();

      // traguardo (entra in scena verso la fine)
      const fx = worldX(RACE_M, camM);
      if (fx < STAGE_W + 40 && fx > -40) drawFinish(ctx, fx);

      // cavalli: dal fondo (corsia alta) al davanti (corsia bassa) → sovrapposizione = profondità
      const orderDraw = [...S.runners.keys()].sort((a, b) => a - b); // lane 0..N top→bottom
      for (const i of orderDraw) {
        const r = S.runners[i];
        const x = worldX(r.m, camM);
        if (x < -200 || x > STAGE_W + 200) continue;
        const y = laneY(i);
        if (hOk) drawHorse(ctx, horse, x, y, frame + i, HORSES[i].filter, ph !== 'bet' && r.rank == null);
        else { ctx.fillStyle = HORSES[i].color; ctx.beginPath(); ctx.ellipse(x, y - 30, 60, 26, 0, 0, Math.PI * 2); ctx.fill(); }
        drawNumber(ctx, x, y - SPR_FH * SPR_SCALE - 6, HORSES[i].id, HORSES[i].color);
      }

      if (ph === 'race') force(v => (v + 1) & 1023);     // aggiorna la classifica HUD solo in gara
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* pick/bet correnti leggibili dentro il loop senza ri-creare l'effetto */
  useEffect(() => { pickRef.current = pick; }, [pick]);
  useEffect(() => { betRef.current = bet; }, [bet]);

  /* ── classifica live durante la corsa (per l'HUD) ── */
  const liveOrder = [...sim.current.runners.keys()]
    .sort((a, b) => sim.current.runners[b].m - sim.current.runners[a].m);

  return (
    <div className="cas" style={{ position: 'fixed', inset: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      {/* header compatto */}
      <header className="cashead" style={{ flex: '0 0 auto', padding: '10px clamp(14px,3vw,38px)' }}>
        <img src={CAS_LOGO} alt="IDEAeventi" style={{ width: 84 }} />
        <div>
          <small className="eyebrow">Tavolo Casinò · Solo</small>
          <h1 style={{ fontSize: 'clamp(19px,2.6vw,34px)', margin: '3px 0 0' }}>Ippodromo Sprint</h1>
        </div>
        <span className="badge" style={{ fontSize: 15, padding: '9px 16px' }}>
          🪙 {balance} <span style={{ color: 'var(--muted)', marginLeft: 6 }}>fiche</span>
        </span>
      </header>

      {/* palco corsa (sempre montato: fa da fondo vivo anche in puntata/esito) */}
      <div ref={wrapRef} style={{ position: 'relative', flex: '1 1 auto', minHeight: 0 }}>
        <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, display: 'block' }} />

        {/* HUD classifica durante la corsa */}
        {phase === 'race' && (
          <div style={hud}>
            <div style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--gold)', fontWeight: 800, marginBottom: 6 }}>In corsa</div>
            {liveOrder.map((i, p) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', opacity: p < 3 ? 1 : .6 }}>
                <b style={{ width: 16, textAlign: 'right', color: 'var(--muted)' }}>{p + 1}</b>
                <span style={{ width: 20, height: 20, borderRadius: 6, background: HORSES[i].color, display: 'inline-grid', placeItems: 'center', fontSize: 12, fontWeight: 900, color: '#10140d' }}>{HORSES[i].id}</span>
                <span style={{ flex: 1, fontWeight: pickRef.current === HORSES[i].id ? 900 : 600, color: pickRef.current === HORSES[i].id ? 'var(--gold)' : 'var(--text)' }}>
                  {HORSES[i].name}{pickRef.current === HORSES[i].id ? ' ◂ tuo' : ''}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* ── PUNTATA ──────────────────────────────────────────────────────── */}
        {phase === 'bet' && (
          <div style={overlay}>
            <div style={card}>
              <div className="eyebrow" style={{ textAlign: 'center' }}>Scegli il cavallo e punta</div>
              <h2 style={{ textAlign: 'center', color: 'var(--gold)', margin: '2px 0 12px' }}>Chi vince la corsa?</h2>

              <div className="list" style={{ gap: 6 }}>
                {HORSES.map(hrs => {
                  const sel = pick === hrs.id;
                  return (
                    <button key={hrs.id} className={'line' + (sel ? ' sel' : '')} onClick={() => setPick(hrs.id)}
                      style={{ cursor: 'pointer', textAlign: 'left', background: sel ? '#13342440' : undefined }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 30, height: 30, borderRadius: 8, background: hrs.color, display: 'inline-grid', placeItems: 'center', fontSize: 16, fontWeight: 900, color: '#10140d' }}>{hrs.id}</span>
                        <strong>{hrs.name}</strong>
                      </span>
                      <span style={{ color: sel ? 'var(--gold)' : 'var(--muted)', fontWeight: 800 }}>quota {hrs.odds}:1</span>
                    </button>
                  );
                })}
              </div>

              <div className="step" style={{ margin: '14px 0 4px' }}>
                <button className="rnd" aria-label="meno" onClick={() => setBet(b => Math.max(BET_MIN, b - BET_STEP))}>−</button>
                <span className="val">{bet}</span>
                <button className="rnd" aria-label="più" onClick={() => setBet(b => Math.min(balance, b + BET_STEP))}>+</button>
              </div>
              <div className="center" style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 10 }}>
                puntata in fiche {pick != null && <>· vincita potenziale <b style={{ color: 'var(--green)' }}>{bet * (HORSES.find(x => x.id === pick)!.odds + 1)}</b></>}
              </div>

              {balance < BET_MIN
                ? <button className="btn" onClick={ricaricaDemo} style={{ width: '100%' }}>Ricarica demo (+{START_BALANCE} fiche)</button>
                : <button className="btn" disabled={!puntataOk} aria-disabled={!puntataOk} onClick={start} style={{ width: '100%', minHeight: 54, fontSize: 17 }}>
                    {pick == null ? 'Scegli un cavallo' : `VIA! · punta ${bet} su ${HORSES.find(x => x.id === pick)!.name}`}
                  </button>}
            </div>
          </div>
        )}

        {/* ── ESITO: podio + coppa ─────────────────────────────────────────── */}
        {phase === 'result' && result && (
          <div style={overlay}>
            <div style={{ ...card, maxWidth: 560 }}>
              <div style={{ textAlign: 'center', marginBottom: 6 }}>
                <Coppa color={HORSES[result.order[0]].color} />
              </div>
              <h2 style={{ textAlign: 'center', color: 'var(--gold)', margin: '0 0 2px' }}>
                Vince {HORSES[result.order[0]].name}
              </h2>
              <div className="center" style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>Foto-finish · corsia {result.order[0] + 1}</div>

              {/* podio top 3 */}
              <div className="list" style={{ gap: 6, marginBottom: 12 }}>
                {result.order.slice(0, 3).map((i, p) => (
                  <div key={i} className={'line' + (p === 0 ? ' on' : '')}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 18 }}>{['🥇', '🥈', '🥉'][p]}</span>
                      <span style={{ width: 26, height: 26, borderRadius: 7, background: HORSES[i].color, display: 'inline-grid', placeItems: 'center', fontSize: 14, fontWeight: 900, color: '#10140d' }}>{HORSES[i].id}</span>
                      <strong>{HORSES[i].name}</strong>
                    </span>
                    <span>quota {HORSES[i].odds}:1</span>
                  </div>
                ))}
              </div>

              <div className={'status' + (result.won ? '' : ' lose')} style={{ textAlign: 'center' }}>
                {result.won
                  ? <>Hai vinto! <b style={{ color: 'var(--green)' }}>+{result.payout} fiche</b> (netto +{result.net})</>
                  : <>Niente da fare. <b style={{ color: 'var(--red)' }}>{result.net} fiche</b></>}
              </div>

              <div className="actions">
                <button className="btn" onClick={nuovaCorsa} style={{ width: '100%', minHeight: 50 }}>Nuova corsa</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   Helper di disegno
   ════════════════════════════════════════════════════════════════════════════ */

/* cavallo reale dallo sprite di galoppo, tinta manto per corsia + nuvola di polvere */
function drawHorse(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, frameN: number, filter: string, dusty: boolean) {
  const w = SPR_FW * SPR_SCALE, h = SPR_FH * SPR_SCALE;
  // ombra a terra, fuori dal filtro così resta neutra
  ctx.save();
  ctx.globalAlpha = 0.26; ctx.fillStyle = '#06140c';
  ctx.beginPath(); ctx.ellipse(x, y + 2, w * 0.3, h * 0.05, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // polvere dietro gli zoccoli durante la corsa
  if (dusty) {
    ctx.save();
    for (let k = 0; k < 5; k++) {
      ctx.globalAlpha = 0.12 + Math.random() * 0.1; ctx.fillStyle = '#caa678';
      const px = x - w * 0.5 - Math.random() * 34, py = y - 4 - Math.random() * 16, pr = 4 + Math.random() * 9;
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  const sx = (((frameN % SPR_FRAMES) + SPR_FRAMES) % SPR_FRAMES) * SPR_FW;
  const dx = Math.round(x - w * 0.6), dy = Math.round(y - h * 0.985);
  ctx.save();
  if (filter) { try { ctx.filter = filter; } catch { /* filter non supportato: manto neutro */ } }
  ctx.drawImage(img, sx, 0, SPR_FW, SPR_FH, dx, dy, w, h);
  ctx.restore();
}

/* grosso numero colorato sopra il cavallo (leggibile su TV) */
function drawNumber(ctx: CanvasRenderingContext2D, x: number, y: number, n: number, color: string) {
  const r = 24;
  ctx.save();
  ctx.fillStyle = 'rgba(6,16,12,.55)'; ctx.beginPath(); ctx.ellipse(x, y + r + 6, r * 0.9, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color; ctx.strokeStyle = '#fcf1d7'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#0d1109'; ctx.font = '900 30px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n), x, y + 1);
  ctx.restore();
}

/* traguardo a scacchi + banner ARRIVO */
function drawFinish(ctx: CanvasRenderingContext2D, x: number) {
  const top = DIRT_TOP - 20, bot = DIRT_BOT + 40, cell = 20;
  ctx.save();
  for (let yy = top, row = 0; yy < bot; yy += cell, row++) {
    ctx.fillStyle = row % 2 ? '#0d1109' : '#fcf1d7';
    ctx.fillRect(x - 14, yy, 14, cell);
    ctx.fillStyle = row % 2 ? '#fcf1d7' : '#0d1109';
    ctx.fillRect(x, yy, 14, cell);
  }
  // pali + banner
  ctx.fillStyle = '#d9b876'; ctx.fillRect(x - 20, top - 70, 10, 70); ctx.fillRect(x + 10, top - 70, 10, 70);
  ctx.fillStyle = '#122b20'; ctx.strokeStyle = '#e5c680'; ctx.lineWidth = 3;
  ctx.fillRect(x - 70, top - 74, 140, 40); ctx.strokeRect(x - 70, top - 74, 140, 40);
  ctx.fillStyle = '#e5c680'; ctx.font = '800 24px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('ARRIVO', x, top - 52);
  ctx.restore();
}

/* coppa SVG per il vincitore, tintata col colore del cavallo */
function Coppa({ color }: { color: string }) {
  return (
    <svg width="78" height="78" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="cup" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5dea5" /><stop offset="1" stopColor="#c1974d" />
        </linearGradient>
      </defs>
      <path d="M18 8h28v10a14 14 0 0 1-28 0z" fill="url(#cup)" stroke="#8a6a2e" strokeWidth="1.5" />
      <path d="M18 10H10a6 6 0 0 0 6 10M46 10h8a6 6 0 0 1-6 10" fill="none" stroke="url(#cup)" strokeWidth="4" />
      <rect x="28" y="30" width="8" height="10" fill="url(#cup)" />
      <rect x="20" y="40" width="24" height="6" rx="2" fill="url(#cup)" />
      <rect x="22" y="46" width="20" height="7" rx="2" fill={color} stroke="#8a6a2e" strokeWidth="1" />
      <circle cx="32" cy="15" r="5" fill={color} stroke="#fcf1d7" strokeWidth="1.5" />
    </svg>
  );
}

/* stili inline degli overlay (il kit copre il resto via classi .cas) */
const overlay: CSSProperties = {
  position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
  padding: 16, background: 'radial-gradient(ellipse at 50% 40%, rgba(6,17,14,.35), rgba(6,17,14,.78))',
};
const card: CSSProperties = {
  width: 'min(100%, 460px)', maxHeight: '100%', overflow: 'auto',
  border: '1px solid var(--line)', borderRadius: 18, padding: 'clamp(14px,2.4vw,26px)',
  background: 'linear-gradient(145deg, rgba(20,47,36,.97), rgba(10,28,21,.97))',
  boxShadow: '0 24px 60px rgba(0,0,0,.5)', backdropFilter: 'blur(3px)',
};
const hud: CSSProperties = {
  position: 'absolute', top: 12, right: 12, width: 200,
  border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px',
  background: 'rgba(7,22,18,.82)', backdropFilter: 'blur(3px)', fontSize: 13,
};
