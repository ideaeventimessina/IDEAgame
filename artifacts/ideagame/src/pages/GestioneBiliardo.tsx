/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ════════════════════════════════════════════════════════════════════════════
   BILIARDO CLUB — nuovo tavolo del casinò IDEAgame. 8-ball "casino veloce": 2
   giocatori, al meglio di 3 rack; OGNI palla imbucata accredita fish (palla +
   bonus rack + bonus partita). Giocabile da MONITOR 80" touch e da TELEFONO.
   Server AUTOREVOLE su turno/identità/fish (routes /gestione/casino/pool/*); la
   FISICA gira sul monitor che riporta l'esito con /pool/resolve.

   FEDELTÀ (metodo mockup-replica): il TAVOLO è l'asset dipinto approvato
   (biliardo/tavolo.png), le BILIE+stecca sono 3D (Three.js ortografica 1:1 coi
   pixel) sopra un canvas trasparente; la barra comandi è il chrome dipinto del
   mockup (biliardo/barra-bottom.png) con overlay vivi.

   Viste (dispatch in GestioneCasino.tsx):
     monitor 80"  → ?pool=CODE
     telefono     → ?poolplay=CODE
   ════════════════════════════════════════════════════════════════════════════ */
import { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { QRCodeSVG } from 'qrcode.react';
import { useTableMusic } from '@/audio/useTableMusic';
import { ScreenFit } from '@/components/ScreenFit';
import { CasPhone, Hero } from '../casino-ui/kit';
import { useRiposo, useSerataCasinoFerma } from '@/hooks/useRiposo';
import { ballClick, cushion, pocketDrop, cueStrike, unlockPoolAudio, setPoolMuted } from './biliardo/pool-audio';
// FUSIONE: palline con la grafica del FLAGSHIP (fascia sfumata, dischi numero con anello,
// font Outfit) — stesso materiale PBR già in uso qui. Il tavolo "casinò" resta il suo.
import { ballTexture } from './biliardo/appearance';

const BASE = (import.meta.env.BASE_URL as string) || '/';
const API = BASE + 'api';
const ASSET = BASE + 'biliardo/';
const ORIGIN = window.location.origin + BASE;
const api = (path: string, body?: unknown) =>
  fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then(r => r.json());

/* ── geometria (px del tavolo dipinto) — IDENTICA al server ── */
const CW = 1536, CH = 1024, BR = 23, BX0 = 132, BX1 = 1404, BY0 = 200, BY1 = 784, CAP = 42;
const POCKETS: [number, number][] = [[164, 103], [770, 116], [1372, 85], [177, 926], [768, 937], [1363, 930]];

/* FUSIONE stecca: stecca premium nello stile del FLAGSHIP (rastremata: punta di cuoio
   azzurra + ghiera avorio, asta d'acero, giunto in ottone, calcio scuro) nella scala del
   casinò. Sostituisce l'asta grezza con la punta blu piatta. La punta è vicino all'origine. */
function buildCasinoCue(): THREE.Group {
  const g = new THREE.Group(); g.visible = false;
  const seg = (geo: THREE.CylinderGeometry, mat: THREE.Material, x: number, shadow = false) => {
    const m = new THREE.Mesh(geo, mat); m.rotation.z = Math.PI / 2; m.position.x = x; if (shadow) m.castShadow = true; g.add(m);
  };
  const leather = new THREE.MeshStandardMaterial({ color: '#6f93c4', roughness: 0.85, metalness: 0 });
  const ferrule = new THREE.MeshStandardMaterial({ color: '#efe7d2', roughness: 0.3, metalness: 0 });
  const maple = new THREE.MeshStandardMaterial({ color: '#e7cd94', roughness: 0.34, metalness: 0 });
  const brass = new THREE.MeshStandardMaterial({ color: '#c69a46', roughness: 0.25, metalness: 0.9 });
  const butt = new THREE.MeshStandardMaterial({ color: '#241711', roughness: 0.42, metalness: 0 });
  seg(new THREE.CylinderGeometry(7, 7, 10, 20), leather, -6);            // punta (cuoio)
  seg(new THREE.CylinderGeometry(7.2, 7.6, 16, 20), ferrule, -19);       // ghiera (avorio)
  seg(new THREE.CylinderGeometry(7.6, 11, 470, 24), maple, -262, true);  // asta (acero)
  seg(new THREE.CylinderGeometry(11.4, 11.4, 14, 24), brass, -504);      // giunto (ottone)
  seg(new THREE.CylinderGeometry(11, 13.5, 240, 24), butt, -631, true);  // calcio (scuro)
  return g;
}
const DT = 1 / 240, DECEL = 900, E_CUSH = 0.75, E_BALL = 0.94, MAXV = 4800, STOPV = 8;
/* EFFETTO (spin): follow/draw al contatto, effetto laterale su sponda, curva (swerve), throw sulla bilia colpita */
const SPIN_FOLLOW = 0.62, SPIN_SIDE = 0.40, SPIN_CURVE = 0.5, SPIN_SLIDE = 0.85, SPIN_THROW = 0.06;
const SPIN_EDGE = 0.8;   // intensità dell'effetto al bordo della bilia (9 punti) — stesso clamp del server

type Ball = { id: number; x: number; y: number; in: boolean };
type Seat = { playerId: string | null; nickname: string | null; avatarUrl: string | null; fish: number; cpu?: boolean };
type PoolPending = { by: 0 | 1; angle: number; power: number; spinX: number; spinY: number; id: string; seq: number } | null;
type PoolTbl = {
  id: string; name: string; displayCode: string; status: 'lobby' | 'playing' | 'finished';
  turn: 0 | 1; rack: number; wins: [number, number]; winner: 0 | 1 | null;
  seats: { 0: Seat; 1: Seat }; balls: Ball[]; pending: PoolPending; suspended: boolean; winRacks: number; local?: boolean; serverTime: number;
};
type PoolState = { table: PoolTbl; sessionId: string };

function usePool(code: string, ms = 400): PoolState | null {
  const [st, setSt] = useState<PoolState | null>(null);
  // Riposo: conta la serata intera (hooks/useRiposo.ts) e, dato che qui si gioca anche
  // contro la CPU senza iscritti, il tavolo non deve avere una partita aperta.
  const serataFerma = useSerataCasinoFerma(st?.sessionId);
  useRiposo(serataFerma && !!st && st.table.status !== 'playing');
  useEffect(() => {
    let on = true;
    const load = () => fetch(`${API}/gestione/casino/pool/${code}`).then(r => r.ok ? r.json() : null).then(d => { if (on && d?.table) setSt(d); }).catch(() => {});
    load(); const t = setInterval(load, ms); return () => { on = false; clearInterval(t); };
  }, [code, ms]);
  return st;
}

/* texture sferica bilia (colore + numero) */
/* ════════════════════════════════════════════════ MONITOR 80" ═══════════════ */
export function BiliardoMonitor({ displayCode, monitorKey = '' }: { displayCode: string; monitorKey?: string }) {
  useTableMusic('casino', 'lobby_loop');
  const st = usePool(displayCode, 400);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<PoolState | null>(null);
  const [dim, setDim] = useState({ w: typeof window !== 'undefined' ? window.innerWidth : 1280, h: typeof window !== 'undefined' ? window.innerHeight : 800 });
  const [aimPow, setAimPow] = useState<number | null>(null);   // potenza mostrata durante la mira (null = a riposo)
  useEffect(() => { stateRef.current = st; }, [st]);
  useEffect(() => { const r = () => setDim({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener('resize', r); return () => window.removeEventListener('resize', r); }, []);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(CW, CH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.14).texture;
    const cam = new THREE.OrthographicCamera(-CW / 2, CW / 2, CH / 2, -CH / 2, -2000, 2000);
    cam.position.set(0, 600, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
    const wx = (px: number) => px - CW / 2, wz = (py: number) => py - CH / 2;
    scene.add(new THREE.HemisphereLight('#fff3e0', '#20362a', 1.1));
    const key = new THREE.DirectionalLight('#fff2db', 2.2); key.position.set(60, 900, 120); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -900; key.shadow.camera.right = 900; key.shadow.camera.top = 600; key.shadow.camera.bottom = -600;
    key.shadow.camera.near = 1; key.shadow.camera.far = 2000; key.shadow.radius = 4; key.shadow.bias = -0.0005; scene.add(key);
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), new THREE.ShadowMaterial({ opacity: 0.33 }));
    shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.receiveShadow = true; scene.add(shadowPlane);

    const ballGeo = new THREE.SphereGeometry(BR, 48, 32);
    const meshes = new Map<number, THREE.Mesh>();
    // spinF: follow(+)/draw(−) · spinS: effetto laterale dx(+)/sx(−) · slide: finestra in cui l'effetto è vivo · hx/hy: heading pre-urto
    type B = { id: number; x: number; y: number; vx: number; vy: number; in: boolean; spinF: number; spinS: number; slide: number; hx: number; hy: number };
    const balls: B[] = [];
    for (let n = 0; n <= 15; n++) {
      const mat = new THREE.MeshPhysicalMaterial({ map: ballTexture(n), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, metalness: 0, envMapIntensity: 1.9 });
      const m = new THREE.Mesh(ballGeo, mat); m.castShadow = true; m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); meshes.set(n, m);
      balls.push({ id: n, x: 0, y: 0, vx: 0, vy: 0, in: false, spinF: 0, spinS: 0, slide: 0, hx: 1, hy: 0 });
    }
    // stecca + guida mira
    const cueGrp = buildCasinoCue();
    cueGrp.position.y = BR; scene.add(cueGrp);
    const aim = new THREE.Mesh(new THREE.PlaneGeometry(1, 3), new THREE.MeshBasicMaterial({ color: '#eef3e0', transparent: true, opacity: 0.6 })); aim.rotation.x = -Math.PI / 2; aim.position.y = 1; aim.visible = false; scene.add(aim);
    const ghost = new THREE.Mesh(new THREE.TorusGeometry(BR, 3, 8, 24), new THREE.MeshBasicMaterial({ color: '#eef3e0', transparent: true, opacity: 0.85 })); ghost.rotation.x = -Math.PI / 2; ghost.position.y = 2; ghost.visible = false; scene.add(ghost);

    const cueBall = () => balls[0]!;
    const moving = () => balls.some(b => b.in && (b.vx * b.vx + b.vy * b.vy) > STOPV * STOPV);
    // sincronizza le bilie locali con lo snapshot del server (quando fermo)
    function syncFromServer() {
      const t = stateRef.current?.table; if (!t) return;
      for (const sb of t.balls) { const b = balls[sb.id]; if (!b) continue; b.x = sb.x; b.y = sb.y; b.in = sb.in; b.vx = 0; b.vy = 0; }
    }
    function physStep(dt: number) {
      for (const b of balls) { if (!b.in) continue;
        const sp = Math.hypot(b.vx, b.vy);
        if (b.id === 0 && sp > 1) {                               // solo la battente porta l'effetto
          b.hx = b.vx / sp; b.hy = b.vy / sp;                     // heading aggiornato (serve a follow/draw al contatto)
          if (b.slide > 0) {                                      // effetto laterale → curva, solo durante lo scivolamento
            b.slide = Math.max(0, b.slide - dt);
            const c = b.spinS * SPIN_CURVE * dt;
            b.vx += -b.hy * c * sp; b.vy += b.hx * c * sp;
          }
        }
        if (sp > 0) { const ns = Math.max(0, sp - DECEL * dt), k = ns / sp; b.vx *= k; b.vy *= k; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        for (const [px, py] of POCKETS) if (Math.hypot(b.x - px, b.y - py) < CAP) { b.in = false; pocketedThisShot.current.push(b.id); pocketDrop(); break; }
        if (!b.in) continue;
        // sponde: con effetto laterale la battente cambia angolo di rimbalzo (+ tonfo udibile)
        if (b.x < BX0) { cushion(Math.abs(b.vx) / 2200); b.x = BX0; b.vx = Math.abs(b.vx) * E_CUSH; if (b.id === 0) { b.vy += b.spinS * SPIN_SIDE * Math.abs(b.vx); b.spinS *= 0.5; } }
        else if (b.x > BX1) { cushion(Math.abs(b.vx) / 2200); b.x = BX1; b.vx = -Math.abs(b.vx) * E_CUSH; if (b.id === 0) { b.vy -= b.spinS * SPIN_SIDE * Math.abs(b.vx); b.spinS *= 0.5; } }
        if (b.y < BY0) { cushion(Math.abs(b.vy) / 2200); b.y = BY0; b.vy = Math.abs(b.vy) * E_CUSH; if (b.id === 0) { b.vx -= b.spinS * SPIN_SIDE * Math.abs(b.vy); b.spinS *= 0.5; } }
        else if (b.y > BY1) { cushion(Math.abs(b.vy) / 2200); b.y = BY1; b.vy = -Math.abs(b.vy) * E_CUSH; if (b.id === 0) { b.vx += b.spinS * SPIN_SIDE * Math.abs(b.vy); b.spinS *= 0.5; } }
      }
      for (let i = 0; i < balls.length; i++) { const a = balls[i]!; if (!a.in) continue;
        for (let j = i + 1; j < balls.length; j++) { const b = balls[j]!; if (!b.in) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), mn = 2 * BR;
          if (d > 0 && d < mn) { const nx = dx / d, ny = dy / d, ov = (mn - d) / 2; a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
            const av = a.vx * nx + a.vy * ny, bv = b.vx * nx + b.vy * ny;
            if (bv - av < 0) { const im = (av - bv) * E_BALL; a.vx -= im * nx; a.vy -= im * ny; b.vx += im * nx; b.vy += im * ny;
              ballClick((av - bv) / 2200);   // clack d'avorio: volume/tono dalla velocità di chiusura
              // effetto al contatto battente↔bilia: follow/draw lungo l'heading + throw sulla colpita
              const cue = a.id === 0 ? a : b.id === 0 ? b : null, obj = a.id === 0 ? b : b.id === 0 ? a : null;
              if (cue && (cue.spinF !== 0 || cue.spinS !== 0)) {
                const closing = Math.abs(av - bv);
                cue.vx += cue.hx * cue.spinF * SPIN_FOLLOW * closing; cue.vy += cue.hy * cue.spinF * SPIN_FOLLOW * closing;
                if (obj) { const tt = cue.spinS * SPIN_THROW, co = Math.cos(tt), si = Math.sin(tt), ox = obj.vx, oy = obj.vy; obj.vx = ox * co - oy * si; obj.vy = ox * si + oy * co; }
                cue.spinF = 0; cue.spinS *= 0.3; cue.slide = 0;
              }
            } }
        } }
    }
    function syncMeshes(dt: number) {
      for (const b of balls) { const m = meshes.get(b.id)!; m.visible = b.in; if (!b.in) continue; m.position.set(wx(b.x), BR, wz(b.y));
        const sp = Math.hypot(b.vx, b.vy); if (sp > 1) { const ax = -b.vy / sp, az = b.vx / sp; m.rotateOnWorldAxis(new THREE.Vector3(ax, 0, az), sp * dt / BR); } }
    }

    // stato-macchina tiro
    let simulating = false;
    const pocketedThisShot = { current: [] as number[] };
    let playedSeq = -1, resolving = false, shotBy: 0 | 1 = 0;
    function startShot(angle: number, power: number, by: 0 | 1, spinX = 0, spinY = 0) {
      syncFromServer(); const cb = cueBall(); if (!cb.in) { cb.in = true; cb.x = BX0 + 150; cb.y = (BY0 + BY1) / 2; }
      cb.vx = Math.cos(angle) * MAXV * power; cb.vy = Math.sin(angle) * MAXV * power;
      cb.spinF = spinY; cb.spinS = spinX; cb.slide = SPIN_SLIDE; cb.hx = Math.cos(angle); cb.hy = Math.sin(angle);
      pocketedThisShot.current = []; shotBy = by; simulating = true;
      cueStrike(power);   // colpo di stecca sulla bianca
      cueGrp.visible = aim.visible = ghost.visible = false; setAimPow(null);
    }
    async function finishShot() {
      simulating = false;
      const snapshot = balls.map(b => ({ id: b.id, x: Math.round(b.x), y: Math.round(b.y), in: b.in }));
      const pocketed = pocketedThisShot.current.slice();
      const shotId = stateRef.current?.table.pending?.id || `m${Date.now()}`;
      resolving = true;
      try { await api('/gestione/casino/pool/resolve', { displayCode, monitorKey, shotId, pocketed, balls: snapshot, by: shotBy }); }
      finally { resolving = false; }
    }
    // CPU: sceglie il tiro più facile (pallino → buca con taglio minore) e tira da sola
    function cpuShoot() {
      const cb = cueBall(); if (!cb.in) { cb.in = true; cb.x = BX0 + 150; cb.y = (BY0 + BY1) / 2; }
      let best: { angle: number; dist: number } | null = null, bestScore = -Infinity;
      for (const b of balls) {
        if (!b.in || b.id === 0) continue;
        for (const [px, py] of POCKETS) {
          const tpx = px - b.x, tpy = py - b.y, dP = Math.hypot(tpx, tpy) || 1;
          const dirx = tpx / dP, diry = tpy / dP;                 // pallino → buca
          const gx = b.x - dirx * 2 * BR, gy = b.y - diry * 2 * BR; // ghost ball
          const cgx = gx - cb.x, cgy = gy - cb.y, dG = Math.hypot(cgx, cgy) || 1;
          const dot = (cgx / dG) * dirx + (cgy / dG) * diry;       // 1 = tiro dritto, 0 = taglio impossibile
          if (dot <= 0.15) continue;
          const score = dot * 2 - (dP + dG) / 2600;                // preferisci dritto + vicino
          if (score > bestScore) { bestScore = score; best = { angle: Math.atan2(cgy, cgx), dist: dG + dP }; }
        }
      }
      let angle: number, power: number;
      if (best) { angle = best.angle; power = Math.min(0.92, 0.5 + best.dist / 3600); }
      else { // nessun tiro pulito: colpisci il pallino più vicino
        let nb: typeof balls[number] | null = null, nd = 1e9;
        for (const b of balls) { if (!b.in || b.id === 0) continue; const d = Math.hypot(b.x - cb.x, b.y - cb.y); if (d < nd) { nd = d; nb = b; } }
        if (!nb) return; angle = Math.atan2(nb.y - cb.y, nb.x - cb.x); power = 0.62;
      }
      angle += (Math.random() - 0.5) * 0.035;   // imprecisione "umana"
      startShot(angle, power, 1);
    }

    // input mira (host sul monitor touch)
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BR);
    let aiming = false, aimAng = 0, aimPower = 0;
    function toTable(cx: number, cy: number) { const r = canvas!.getBoundingClientRect(); const nd = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1)); ray.setFromCamera(nd, cam); const p = new THREE.Vector3(); ray.ray.intersectPlane(plane, p); return { x: p.x + CW / 2, y: p.z + CH / 2 }; }
    const canShootNow = () => { const t = stateRef.current?.table; return !!t && t.status === 'playing' && !t.pending && !simulating && !resolving && !t.suspended; };
    function updateAim(p: { x: number; y: number }) {
      const cb = cueBall(); const dx = p.x - cb.x, dy = p.y - cb.y, d = Math.hypot(dx, dy) || 1; aimAng = Math.atan2(dy, dx); aimPower = Math.min(1, d / ((BX1 - BX0) * 0.6));
      cueGrp.position.set(wx(cb.x), BR, wz(cb.y)); cueGrp.rotation.y = -aimAng + Math.PI; (cueGrp.children[0] as THREE.Mesh).position.x = -300 - aimPower * 120; cueGrp.visible = true;
      let hitT = 900; for (const b of balls) { if (!b.in || b.id === 0) continue; const ox = b.x - cb.x, oy = b.y - cb.y, pr = ox * Math.cos(aimAng) + oy * Math.sin(aimAng); if (pr <= 0) continue; const pp = Math.abs(-ox * Math.sin(aimAng) + oy * Math.cos(aimAng)); if (pp < 2 * BR) { const tt = pr - Math.sqrt(Math.max(0, (2 * BR) ** 2 - pp * pp)); if (tt < hitT && tt > 0) hitT = tt; } }
      aim.visible = true; aim.scale.y = hitT; aim.rotation.z = -aimAng + Math.PI / 2; aim.position.set(wx(cb.x + Math.cos(aimAng) * hitT / 2), 1, wz(cb.y + Math.sin(aimAng) * hitT / 2));
      ghost.visible = true; ghost.position.set(wx(cb.x + Math.cos(aimAng) * hitT), 2, wz(cb.y + Math.sin(aimAng) * hitT));
      setAimPow(aimPower);
    }
    const onDown = (e: PointerEvent) => { unlockPoolAudio(); if (!canShootNow()) return; aiming = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* */ } updateAim(toTable(e.clientX, e.clientY)); };
    const onMove = (e: PointerEvent) => { if (aiming) updateAim(toTable(e.clientX, e.clientY)); };
    const onUp = () => { if (aiming && aimPower > 0.05 && canShootNow()) startShot(aimAng, aimPower, stateRef.current!.table.turn); else { cueGrp.visible = aim.visible = ghost.visible = false; setAimPow(null); } aiming = false; };
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp);
    // TIRA dal monitor: spara la mira corrente
    const tiraBtn = document.getElementById('pool-tira');
    const onTira = () => { if (aimPower > 0.05 && canShootNow()) startShot(aimAng, aimPower, stateRef.current!.table.turn); };
    tiraBtn?.addEventListener('click', onTira);

    let raf = 0, acc = 0, last = performance.now(), was = false, inited = false, cpuTimer = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now; acc += dt;
      const t = stateRef.current?.table;
      if (t && !inited) { syncFromServer(); inited = true; }
      // avvia un tiro inviato dal telefono (pending nuovo non ancora giocato)
      if (t?.pending && t.pending.seq > playedSeq && !simulating && !resolving && !moving()) { playedSeq = t.pending.seq; startShot(t.pending.angle, t.pending.power, t.pending.by, t.pending.spinX || 0, t.pending.spinY || 0); }
      // CPU: al suo turno (partita locale vs CPU) tira da sola, con una pausa "di studio"
      if (t?.local && t.seats[1]?.cpu && t.turn === 1 && canShootNow() && !aiming && !cpuTimer) {
        cpuTimer = window.setTimeout(() => { cpuTimer = 0; const tt = stateRef.current?.table; if (tt?.local && tt.seats[1]?.cpu && tt.turn === 1 && canShootNow()) cpuShoot(); }, 1400);
      }
      // quando fermo e nessun tiro in corso, allinea alle posizioni del server
      if (t && !simulating && !resolving && !moving() && !aiming) syncFromServer();
      while (acc >= DT) { if (simulating && moving()) physStep(DT); acc -= DT; }
      syncMeshes(dt);
      const mv = moving();
      if (was && !mv && simulating) void finishShot();
      was = mv;
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); if (cpuTimer) clearTimeout(cpuTimer);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp);
      tiraBtn?.removeEventListener('click', onTira);
      renderer.dispose(); pmrem.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayCode]);

  const scale = Math.min(dim.w / CW, dim.h / CH);
  const t = st?.table;
  const joinUrl = `${ORIGIN}gestione/casino?poolplay=${displayCode}`;
  const racks = (n: number) => Array.from({ length: Math.max(5, (t?.winRacks ?? 2)) }, (_, i) => i < n);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#05100b', overflow: 'hidden' }}>
      <style>{`@font-face{font-family:"CinzelB";src:url(${ASSET}Cinzel-Variable.ttf) format("truetype");font-weight:400 900;font-display:swap}`}</style>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: CW, height: CH, transform: `translate(-50%,-50%) scale(${scale})`, transformOrigin: 'center center', fontFamily: '"CinzelB",Georgia,serif' }}>
        {/* TAVOLO dipinto (asset approvato, identico) */}
        <img src={`${ASSET}tavolo.png`} alt="" style={{ position: 'absolute', inset: 0, width: CW, height: CH, display: 'block', zIndex: 1 }} draggable={false} />
        {/* BILIE + stecca 3D */}
        <canvas ref={canvasRef} width={CW} height={CH} style={{ position: 'absolute', inset: 0, width: CW, height: CH, zIndex: 2 }} />
        {/* TOP BAR (dinamica) */}
        <div style={{ position: 'absolute', left: 0, top: 0, width: CW, height: 95, zIndex: 3, background: 'linear-gradient(180deg,#141b16,#0a0f0a)', display: 'flex', alignItems: 'center' }}>
          <img src={`${ASSET}logo-originale.png`} alt="IDEA EVENTI" style={{ height: 74, marginLeft: 16, filter: 'drop-shadow(0 2px 4px #000)' }} />
          <PlayerPanel seat={t?.seats[0]} side="l" active={t?.turn === 0} wins={racks(t?.wins?.[0] ?? 0)} />
          <div style={{ position: 'absolute', left: '50%', top: 24, transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap' }}>
            <span style={{ color: '#caa24a', fontSize: 15, margin: '0 14px' }}>◆</span>
            <b style={{ fontSize: 33, letterSpacing: '.16em', background: 'linear-gradient(180deg,#fff6d2,#e9c061 55%,#b9842a)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>BILIARDO CLUB</b>
            <span style={{ color: '#caa24a', fontSize: 15, margin: '0 14px' }}>◆</span>
          </div>
          <PlayerPanel seat={t?.seats[1]} side="r" active={t?.turn === 1} wins={racks(t?.wins?.[1] ?? 0)} />
        </div>
        {/* BARRA COMANDI = chrome dipinto + overlay vivi */}
        <div style={{ position: 'absolute', left: 0, bottom: 0, width: CW, height: 124, zIndex: 3, background: `url(${ASSET}barra-bottom.png) 0 0/${CW}px 124px no-repeat` }} />
        {/* Potenza SEMPRE renderizzata (copre il "62%" dipinto nel chrome; a riposo mostra 0%). */}
        <div style={{ position: 'absolute', left: 540, top: 934, width: 392, height: 28, background: '#0a0f0a', borderRadius: 14, zIndex: 4 }} />
        <div style={{ position: 'absolute', left: 544, top: 938, height: 20, width: (aimPow ?? 0) * 388, borderRadius: 10, background: 'linear-gradient(90deg,#caa24a,#ffe49a 70%,#fff6d2)', boxShadow: aimPow != null ? '0 0 10px #e8c87966' : 'none', zIndex: 5 }} />
        <div style={{ position: 'absolute', left: 900, top: 916, width: 152, height: 46, background: '#0a0f0a', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f3e4b6', font: '700 30px/1 "CinzelB",serif', zIndex: 5 }}>{Math.round((aimPow ?? 0) * 100)}%</div>
        <div id="pool-tira" style={{ position: 'absolute', left: 1250, top: 918, width: 272, height: 92, zIndex: 5, cursor: 'pointer' }} title="TIRA" />

        {/* LOBBY: QR per entrare */}
        {t?.status === 'lobby' && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 6, display: 'grid', placeItems: 'center', background: 'rgba(4,16,10,.72)' }}>
            <div style={{ textAlign: 'center', color: '#f3e4b6' }}>
              <div style={{ background: '#fff', padding: 16, borderRadius: 14, display: 'inline-block', boxShadow: '0 0 0 3px #caa24a' }}><QRCodeSVG value={joinUrl} size={240} /></div>
              <div style={{ fontSize: 34, marginTop: 18 }}>Inquadra e gioca dal telefono</div>
              <div style={{ fontSize: 22, color: '#cdbf86', marginTop: 6, letterSpacing: '.2em' }}>CODICE TAVOLO <b style={{ color: '#ffe9a6' }}>{displayCode}</b></div>
              <div style={{ fontSize: 20, color: '#9fe0b4', marginTop: 14 }}>Giocatori: {((t.seats[0].playerId ? 1 : 0) + (t.seats[1].playerId ? 1 : 0))} / 2 · servono 2 giocatori</div>
              {monitorKey && (
                <div style={{ marginTop: 30 }}>
                  <div style={{ fontSize: 17, color: '#8f8a6e', letterSpacing: '.3em', marginBottom: 16 }}>— OPPURE GIOCA SUL TAVOLO —</div>
                  <div style={{ display: 'flex', gap: 20, justifyContent: 'center' }}>
                    <button onClick={() => api('/gestione/casino/pool/start-local', { displayCode, monitorKey, mode: '2p' }).catch(() => {})}
                      style={{ padding: '18px 30px', borderRadius: 16, border: '3px solid #e9c766', background: 'linear-gradient(180deg,#ffe694,#d59a34)', color: '#231503', font: '700 26px/1.1 "CinzelB",serif', cursor: 'pointer', boxShadow: '0 6px 18px #0008' }}>👥 2 GIOCATORI<br /><span style={{ fontSize: 15, fontWeight: 400 }}>a turni sul tavolo</span></button>
                    <button onClick={() => api('/gestione/casino/pool/start-local', { displayCode, monitorKey, mode: 'cpu' }).catch(() => {})}
                      style={{ padding: '18px 30px', borderRadius: 16, border: '3px solid #4a7fb0', background: 'linear-gradient(180deg,#bfe0ff,#4a7fb0)', color: '#06233b', font: '700 26px/1.1 "CinzelB",serif', cursor: 'pointer', boxShadow: '0 6px 18px #0008' }}>🤖 vs CPU<br /><span style={{ fontSize: 15, fontWeight: 400 }}>gioca da solo</span></button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {/* VITTORIA */}
        {t?.status === 'finished' && t.winner != null && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 7, display: 'grid', placeItems: 'center', background: 'rgba(4,16,10,.8)' }}>
            <div style={{ textAlign: 'center', padding: '34px 70px', borderRadius: 24, border: '5px solid #e9c766', background: 'radial-gradient(ellipse at 50% 20%,#0d3321,#061a10)' }}>
              <h2 style={{ margin: 0, font: '800 60px/1 "CinzelB",serif', color: '#f0ca68' }}>VINCE {(t.seats[t.winner].nickname ?? '—').toUpperCase()}</h2>
              <div style={{ color: '#f3e4b6', fontSize: 34, marginTop: 14 }}>{t.seats[0].nickname ?? 'G1'} {t.wins[0]} — {t.wins[1]} {t.seats[1].nickname ?? 'G2'}</div>
              <button onClick={() => api('/gestione/casino/pool/new', { displayCode, monitorKey })} style={{ marginTop: 22, padding: '16px 44px', borderRadius: 16, border: '3px solid #e9c766', background: 'linear-gradient(180deg,#ffe694,#d59a34)', color: '#231503', font: '700 30px/1 "CinzelB",serif', cursor: 'pointer' }}>↻ RIVINCITA</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PlayerPanel({ seat, side, active, wins }: { seat?: Seat; side: 'l' | 'r'; active?: boolean; wins: boolean[] }) {
  const av = (
    <div style={{ width: 62, height: 62, borderRadius: '50%', overflow: 'hidden', border: `3px solid ${active ? (side === 'l' ? '#1f9d55' : '#d23b3b') : '#5a5440'}`, background: '#10140f', boxShadow: '0 2px 8px #000', flex: 'none' }}>
      {seat?.avatarUrl ? <img src={seat.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#8aa', fontSize: 26 }}>👤</div>}
    </div>
  );
  const dots = <div style={{ display: 'flex', gap: 9 }}>{wins.map((on, i) => <span key={i} style={{ width: 17, height: 17, borderRadius: '50%', border: '2px solid #7a6327', background: on ? 'radial-gradient(circle at 38% 32%,#ffe9a0,#c79a35)' : '#0c0f0a' }} />)}</div>;
  const nm = <div style={{ display: 'flex', flexDirection: 'column', gap: 4, opacity: active ? 1 : 0.7 }}>
    <div style={{ fontWeight: 700, fontSize: 28, letterSpacing: '.04em', color: '#f3e4b6', textShadow: '0 2px 4px #000' }}>{(seat?.nickname ?? 'In attesa').toUpperCase()}</div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{dots}<span style={{ color: '#e9c766', fontSize: 16, fontWeight: 700 }}>🐟 {seat?.fish ?? 0}</span></div>
  </div>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, ...(side === 'l' ? { marginLeft: 20 } : { marginLeft: 'auto', marginRight: 18, flexDirection: 'row-reverse' }) }}>
      {av}{nm}
    </div>
  );
}

/* ════════════════════════════════════════════════ TELEFONO (3D orizzontale) ══
   Il telefono è ora un TAVOLO 3D a tutto schermo in orizzontale, come il monitor:
   stesso asset dipinto + bilie/stecca 3D + stessa fisica e stessi SUONI. Si mira
   con il PULL-BACK (si tira la stecca indietro: più tiri, più potenza — col
   potenziometro a schermo) e le palle si animano QUI, sul telefono. Il server
   resta autorevole: /shoot invia il tiro, il monitor lo convalida e assegna i
   punti; il telefono mostra la propria simulazione (deterministica = identica) e
   si riallinea allo snapshot del server a palle ferme.
   ══════════════════════════════════════════════════════════════════════════ */
const PHONE_CSS = `
@font-face{font-family:"CinzelB";src:url(${ASSET}Cinzel-Variable.ttf) format("truetype");font-weight:400 900;font-display:swap}
.bpL{position:fixed;inset:0;overflow:hidden;background:#05100b;display:grid;place-items:center;font-family:"CinzelB",Georgia,serif;touch-action:none}
.bpL .rotate{position:fixed;inset:0;z-index:40;display:grid;place-items:center;background:#05100b;color:#f3e4b6;text-align:center;font:700 22px/1.4 "CinzelB",serif;padding:30px}
.bpL .rotate .ico{font-size:64px;margin-bottom:16px;animation:bpRot 1.6s ease-in-out infinite}
@keyframes bpRot{0%,100%{transform:rotate(0)}50%{transform:rotate(90deg)}}
`;

/* I 9 punti d'attacco sulla bilia (come una stecca da biliardo vera): riga alta = colpo
   alto (follow), centrale = pieno, bassa = colpo basso (draw); colonne = effetto sx/centro/dx.
   cx/cy sono la posizione in % sulla faccia della bilia; sx/sy l'effetto inviato (−0.8..0.8). */
const GRID9 = [
  { cx: 26, cy: 26, sx: -SPIN_EDGE, sy: SPIN_EDGE }, { cx: 50, cy: 22, sx: 0, sy: SPIN_EDGE }, { cx: 74, cy: 26, sx: SPIN_EDGE, sy: SPIN_EDGE },
  { cx: 22, cy: 50, sx: -SPIN_EDGE, sy: 0 }, { cx: 50, cy: 50, sx: 0, sy: 0 }, { cx: 78, cy: 50, sx: SPIN_EDGE, sy: 0 },
  { cx: 26, cy: 74, sx: -SPIN_EDGE, sy: -SPIN_EDGE }, { cx: 50, cy: 78, sx: 0, sy: -SPIN_EDGE }, { cx: 74, cy: 74, sx: SPIN_EDGE, sy: -SPIN_EDGE },
];

export function BiliardoPhone({ displayCode }: { displayCode: string }) {
  const st = usePool(displayCode, 600);
  const [playerCode] = useState<string>(() => { try { return localStorage.getItem('casino_player') || ''; } catch { return ''; } });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [spin, setSpin] = useState({ x: 0, y: 0 });   // x: effetto laterale dx(+)/sx(−) · y: follow(+)/draw(−)
  const [aimPow, setAimPow] = useState<number | null>(null);  // potenziometro durante il pull-back
  const [muted, setMuted] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [dim, setDim] = useState({ w: typeof window !== 'undefined' ? window.innerWidth : 800, h: typeof window !== 'undefined' ? window.innerHeight : 400 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const t = st?.table;
  const mineRef = useRef<Set<string>>(new Set());
  const isMine = (pid: string | null) => mineRef.current.has(pid || '');
  const me: 0 | 1 | null = t ? (t.seats[0].playerId && isMine(t.seats[0].playerId) ? 0 : t.seats[1].playerId && isMine(t.seats[1].playerId) ? 1 : null) : null;

  // refs letti dalla scena 3D (sempre aggiornati)
  const stateRef = useRef<PoolState | null>(null); useEffect(() => { stateRef.current = st; }, [st]);
  const meRef = useRef<0 | 1 | null>(null); useEffect(() => { meRef.current = me; }, [me]);
  const spinRef = useRef(spin); useEffect(() => { spinRef.current = spin; }, [spin]);
  const codeRef = useRef(playerCode); useEffect(() => { codeRef.current = playerCode; }, [playerCode]);

  const join = useCallback(async () => {
    setBusy(true); setErr(''); unlockPoolAudio();
    try {
      const r = await api('/gestione/casino/pool/join', { displayCode, playerCode });
      if (r?.error) { setErr(r.error); return; }
      if (r?.you?.playerId) { mineRef.current.add(r.you.playerId); }
    } finally { setBusy(false); }
  }, [displayCode, playerCode]);

  useEffect(() => { setPoolMuted(muted); }, [muted]);
  useEffect(() => {
    const r = () => { setDim({ w: window.innerWidth, h: window.innerHeight }); setPortrait(window.innerHeight > window.innerWidth * 1.05); };
    r(); window.addEventListener('resize', r); window.addEventListener('orientationchange', r);
    return () => { window.removeEventListener('resize', r); window.removeEventListener('orientationchange', r); };
  }, []);

  const inPlay = me != null && !!t && t.status !== 'finished';

  /* ── SCENA 3D del telefono (stesso motore del monitor + pull-back) ── */
  useEffect(() => {
    if (!inPlay) return;
    const canvas = canvasRef.current; if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(CW, CH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.14).texture;
    const cam = new THREE.OrthographicCamera(-CW / 2, CW / 2, CH / 2, -CH / 2, -2000, 2000);
    cam.position.set(0, 600, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
    const wx = (px: number) => px - CW / 2, wz = (py: number) => py - CH / 2;
    scene.add(new THREE.HemisphereLight('#fff3e0', '#20362a', 1.1));
    const key = new THREE.DirectionalLight('#fff2db', 2.2); key.position.set(60, 900, 120); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -900; key.shadow.camera.right = 900; key.shadow.camera.top = 600; key.shadow.camera.bottom = -600;
    key.shadow.camera.near = 1; key.shadow.camera.far = 2000; key.shadow.radius = 4; key.shadow.bias = -0.0005; scene.add(key);
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), new THREE.ShadowMaterial({ opacity: 0.33 }));
    shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.receiveShadow = true; scene.add(shadowPlane);

    const ballGeo = new THREE.SphereGeometry(BR, 48, 32);
    const meshes = new Map<number, THREE.Mesh>();
    type B = { id: number; x: number; y: number; vx: number; vy: number; in: boolean; spinF: number; spinS: number; slide: number; hx: number; hy: number };
    const balls: B[] = [];
    for (let n = 0; n <= 15; n++) {
      const mat = new THREE.MeshPhysicalMaterial({ map: ballTexture(n), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, metalness: 0, envMapIntensity: 1.9 });
      const m = new THREE.Mesh(ballGeo, mat); m.castShadow = true; m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); meshes.set(n, m);
      balls.push({ id: n, x: 0, y: 0, vx: 0, vy: 0, in: false, spinF: 0, spinS: 0, slide: 0, hx: 1, hy: 0 });
    }
    const cueGrp = buildCasinoCue();
    cueGrp.position.y = BR; scene.add(cueGrp);
    const aim = new THREE.Mesh(new THREE.PlaneGeometry(1, 3), new THREE.MeshBasicMaterial({ color: '#eef3e0', transparent: true, opacity: 0.6 })); aim.rotation.x = -Math.PI / 2; aim.position.y = 1; aim.visible = false; scene.add(aim);
    const ghost = new THREE.Mesh(new THREE.TorusGeometry(BR, 3, 8, 24), new THREE.MeshBasicMaterial({ color: '#eef3e0', transparent: true, opacity: 0.85 })); ghost.rotation.x = -Math.PI / 2; ghost.position.y = 2; ghost.visible = false; scene.add(ghost);

    const cueBall = () => balls[0]!;
    const moving = () => balls.some(b => b.in && (b.vx * b.vx + b.vy * b.vy) > STOPV * STOPV);
    function syncFromServer() {
      const tb = stateRef.current?.table; if (!tb) return;
      for (const sb of tb.balls) { const b = balls[sb.id]; if (!b) continue; b.x = sb.x; b.y = sb.y; b.in = sb.in; b.vx = 0; b.vy = 0; }
    }
    const pocketedThisShot = { current: [] as number[] };
    function physStep(dt: number) {
      for (const b of balls) { if (!b.in) continue;
        const sp = Math.hypot(b.vx, b.vy);
        if (b.id === 0 && sp > 1) { b.hx = b.vx / sp; b.hy = b.vy / sp;
          if (b.slide > 0) { b.slide = Math.max(0, b.slide - dt); const c = b.spinS * SPIN_CURVE * dt; b.vx += -b.hy * c * sp; b.vy += b.hx * c * sp; } }
        if (sp > 0) { const ns = Math.max(0, sp - DECEL * dt), k = ns / sp; b.vx *= k; b.vy *= k; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        for (const [px, py] of POCKETS) if (Math.hypot(b.x - px, b.y - py) < CAP) { b.in = false; pocketedThisShot.current.push(b.id); pocketDrop(); break; }
        if (!b.in) continue;
        if (b.x < BX0) { cushion(Math.abs(b.vx) / 2200); b.x = BX0; b.vx = Math.abs(b.vx) * E_CUSH; if (b.id === 0) { b.vy += b.spinS * SPIN_SIDE * Math.abs(b.vx); b.spinS *= 0.5; } }
        else if (b.x > BX1) { cushion(Math.abs(b.vx) / 2200); b.x = BX1; b.vx = -Math.abs(b.vx) * E_CUSH; if (b.id === 0) { b.vy -= b.spinS * SPIN_SIDE * Math.abs(b.vx); b.spinS *= 0.5; } }
        if (b.y < BY0) { cushion(Math.abs(b.vy) / 2200); b.y = BY0; b.vy = Math.abs(b.vy) * E_CUSH; if (b.id === 0) { b.vx -= b.spinS * SPIN_SIDE * Math.abs(b.vy); b.spinS *= 0.5; } }
        else if (b.y > BY1) { cushion(Math.abs(b.vy) / 2200); b.y = BY1; b.vy = -Math.abs(b.vy) * E_CUSH; if (b.id === 0) { b.vx += b.spinS * SPIN_SIDE * Math.abs(b.vy); b.spinS *= 0.5; } }
      }
      for (let i = 0; i < balls.length; i++) { const a = balls[i]!; if (!a.in) continue;
        for (let j = i + 1; j < balls.length; j++) { const b = balls[j]!; if (!b.in) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), mn = 2 * BR;
          if (d > 0 && d < mn) { const nx = dx / d, ny = dy / d, ov = (mn - d) / 2; a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
            const av = a.vx * nx + a.vy * ny, bv = b.vx * nx + b.vy * ny;
            if (bv - av < 0) { const im = (av - bv) * E_BALL; a.vx -= im * nx; a.vy -= im * ny; b.vx += im * nx; b.vy += im * ny;
              ballClick((av - bv) / 2200);
              const cue = a.id === 0 ? a : b.id === 0 ? b : null, obj = a.id === 0 ? b : b.id === 0 ? a : null;
              if (cue && (cue.spinF !== 0 || cue.spinS !== 0)) {
                const closing = Math.abs(av - bv);
                cue.vx += cue.hx * cue.spinF * SPIN_FOLLOW * closing; cue.vy += cue.hy * cue.spinF * SPIN_FOLLOW * closing;
                if (obj) { const tt = cue.spinS * SPIN_THROW, co = Math.cos(tt), si = Math.sin(tt), ox = obj.vx, oy = obj.vy; obj.vx = ox * co - oy * si; obj.vy = ox * si + oy * co; }
                cue.spinF = 0; cue.spinS *= 0.3; cue.slide = 0;
              }
            } }
        } }
    }
    function syncMeshes(dt: number) {
      for (const b of balls) { const m = meshes.get(b.id)!; m.visible = b.in; if (!b.in) continue; m.position.set(wx(b.x), BR, wz(b.y));
        const sp = Math.hypot(b.vx, b.vy); if (sp > 1) { const ax = -b.vy / sp, az = b.vx / sp; m.rotateOnWorldAxis(new THREE.Vector3(ax, 0, az), sp * dt / BR); } }
    }

    let simulating = false, playedSeq = -1;
    function startShot(angle: number, power: number, spinX = 0, spinY = 0) {
      syncFromServer(); const cb = cueBall(); if (!cb.in) { cb.in = true; cb.x = BX0 + 150; cb.y = (BY0 + BY1) / 2; }
      cb.vx = Math.cos(angle) * MAXV * power; cb.vy = Math.sin(angle) * MAXV * power;
      cb.spinF = spinY; cb.spinS = spinX; cb.slide = SPIN_SLIDE; cb.hx = Math.cos(angle); cb.hy = Math.sin(angle);
      pocketedThisShot.current = []; simulating = true; cueStrike(power);
      cueGrp.visible = aim.visible = ghost.visible = false; setAimPow(null);
    }

    // ── PULL-BACK: si tira la stecca INDIETRO; la bianca parte nel verso opposto ──
    const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BR);
    let aiming = false, shotAng = 0, pw = 0;
    function toTable(cx: number, cy: number) { const r = canvas!.getBoundingClientRect(); const nd = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1)); ray.setFromCamera(nd, cam); const p = new THREE.Vector3(); ray.ray.intersectPlane(plane, p); return { x: p.x + CW / 2, y: p.z + CH / 2 }; }
    const canShoot = () => { const tb = stateRef.current?.table; return !!tb && tb.status === 'playing' && !tb.pending && !simulating && !moving() && meRef.current != null && tb.turn === meRef.current && !tb.suspended; };
    const MAXPULL = (BX1 - BX0) * 0.55;
    function updateAim(p: { x: number; y: number }) {
      const cb = cueBall(); const px = p.x - cb.x, py = p.y - cb.y, d = Math.hypot(px, py) || 1;
      shotAng = Math.atan2(-py, -px);            // tiro opposto al trascinamento (pull-back)
      pw = Math.min(1, d / MAXPULL);
      cueGrp.position.set(wx(cb.x), BR, wz(cb.y)); cueGrp.rotation.y = -shotAng + Math.PI; (cueGrp.children[0] as THREE.Mesh).position.x = -300 - pw * 170; cueGrp.visible = true;
      let hitT = 1100; for (const b of balls) { if (!b.in || b.id === 0) continue; const ox = b.x - cb.x, oy = b.y - cb.y, pr = ox * Math.cos(shotAng) + oy * Math.sin(shotAng); if (pr <= 0) continue; const pp = Math.abs(-ox * Math.sin(shotAng) + oy * Math.cos(shotAng)); if (pp < 2 * BR) { const tt = pr - Math.sqrt(Math.max(0, (2 * BR) ** 2 - pp * pp)); if (tt < hitT && tt > 0) hitT = tt; } }
      aim.visible = true; aim.scale.y = hitT; aim.rotation.z = -shotAng + Math.PI / 2; aim.position.set(wx(cb.x + Math.cos(shotAng) * hitT / 2), 1, wz(cb.y + Math.sin(shotAng) * hitT / 2));
      ghost.visible = true; ghost.position.set(wx(cb.x + Math.cos(shotAng) * hitT), 2, wz(cb.y + Math.sin(shotAng) * hitT));
      setAimPow(pw);
    }
    const onDown = (e: PointerEvent) => { unlockPoolAudio(); if (!canShoot()) return; aiming = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* */ } updateAim(toTable(e.clientX, e.clientY)); };
    const onMove = (e: PointerEvent) => { if (aiming) updateAim(toTable(e.clientX, e.clientY)); };
    const onUp = () => {
      if (aiming && pw > 0.06 && canShoot()) {
        const sp = spinRef.current; const a = shotAng, p = pw;
        startShot(a, p, sp.x, sp.y);   // simulazione locale immediata (feel)
        void api('/gestione/casino/pool/shoot', { displayCode, playerCode: codeRef.current, angle: a, power: p, spinX: sp.x, spinY: sp.y, commandId: `${displayCode}-${Date.now()}` });
      } else { cueGrp.visible = aim.visible = ghost.visible = false; setAimPow(null); }
      aiming = false;
    };
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp);

    let raf = 0, acc = 0, last = performance.now(), was = false, inited = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now; acc += dt;
      const tb = stateRef.current?.table;
      if (tb && !inited) { syncFromServer(); inited = true; }
      // gioca un tiro presente sul server (il mio già animato in locale → solo avanzo playedSeq; l'avversario → animo)
      if (tb?.pending && tb.pending.seq > playedSeq && !simulating && !moving()) {
        playedSeq = tb.pending.seq;
        if (tb.pending.by !== meRef.current) startShot(tb.pending.angle, tb.pending.power, tb.pending.spinX || 0, tb.pending.spinY || 0);
      }
      // a palle ferme e SENZA tiro pendente, riallinea allo snapshot autorevole del server
      if (tb && !tb.pending && !simulating && !moving() && !aiming) syncFromServer();
      while (acc >= DT) { if (simulating && moving()) physStep(DT); acc -= DT; }
      syncMeshes(dt);
      const mv = moving(); if (was && !mv && simulating) simulating = false; was = mv;
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp);
      renderer.dispose(); pmrem.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayCode, inPlay]);

  /* ── schede semplici (attesa / accesso / esito) ── */
  const Card = (label: string, body: React.ReactNode, badge?: React.ReactNode) => (
    <CasPhone eyebrow="Casinò · Giocatore" title="Biliardo Club" footer={<footer className="foot">IDEAeventi · Biliardo Club — 8-ball, imbuca e incassa</footer>}>
      <Hero label={label} badge={badge} />
      {err && <div className="err">{err}</div>}
      {body}
    </CasPhone>
  );
  if (!t) return Card('Attendi', <section className="panel"><p>Carico il tavolo…</p></section>);
  if (me == null) return Card('Accesso',
    <section className="panel">
      <h2>Prendi un posto</h2>
      <div className="list"><div className="line"><strong>Giocatori</strong><span>{(t.seats[0].playerId ? 1 : 0) + (t.seats[1].playerId ? 1 : 0)} / 2</span></div></div>
      <p>Serve essere giocatori della serata (accesso dal QR della serata).</p>
      <div className="actions"><button className="btn" disabled={busy} onClick={join}>Prendi un posto ›</button></div>
    </section>
  );
  if (t.status === 'finished') return Card('Esito',
    <section className="panel center">
      <h2 style={{ color: t.winner === me ? 'var(--green)' : 'var(--red)' }}>{t.winner === me ? 'Hai vinto 🏆' : 'Hai perso'}</h2>
      <small className="eyebrow">Risultato</small>
      <div className="metric">{t.wins[0]} – {t.wins[1]}</div>
      <div className="list" style={{ marginTop: 12, textAlign: 'left' }}>
        <div className="line"><strong>{t.seats[0].nickname ?? 'G1'}</strong><span>{t.wins[0]} rack</span></div>
        <div className="line"><strong>{t.seats[1].nickname ?? 'G2'}</strong><span>{t.wins[1]} rack</span></div>
        <div className="line"><strong>I tuoi punti</strong><span>{t.seats[me].fish}</span></div>
      </div>
    </section>,
    `${t.seats[me].fish} punti`
  );

  /* ── TAVOLO 3D A TUTTO SCHERMO (orizzontale) ── */
  const scale = Math.min(dim.w / CW, dim.h / CH);
  const myTurn = me === t.turn && t.status === 'playing' && !t.pending;
  const maxRacks = Math.max(5, t.winRacks ?? 2);
  const racks = (n: number) => Array.from({ length: maxRacks }, (_, i) => i < n);
  const turnName = t.seats[t.turn].nickname ?? (t.turn === 0 ? 'G1' : 'G2');
  const status = t.status === 'lobby' ? 'In attesa del 2° giocatore'
    : t.pending ? 'Tiro in corso…'
    : myTurn ? 'Tira la stecca indietro e rilascia'
    : `Turno di ${turnName}`;

  return (
    <div className="bpL">
      <style>{PHONE_CSS}</style>
      {portrait && <div className="rotate"><div className="ico">📱</div>Ruota il telefono<br />per giocare a biliardo</div>}
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: CW, height: CH, transform: `translate(-50%,-50%) scale(${scale})`, transformOrigin: 'center center', fontFamily: '"CinzelB",Georgia,serif' }}>
        <img src={`${ASSET}tavolo.png`} alt="" style={{ position: 'absolute', inset: 0, width: CW, height: CH, display: 'block', zIndex: 1 }} draggable={false} />
        <canvas ref={canvasRef} width={CW} height={CH} style={{ position: 'absolute', inset: 0, width: CW, height: CH, zIndex: 2 }} />

        {/* TOP BAR: i due giocatori col turno evidenziato + fish + rack */}
        <div style={{ position: 'absolute', left: 0, top: 0, width: CW, height: 95, zIndex: 3, background: 'linear-gradient(180deg,#141b16ee,#0a0f0a00)', display: 'flex', alignItems: 'center' }}>
          <PlayerPanel seat={t.seats[0]} side="l" active={t.turn === 0} wins={racks(t.wins[0])} />
          <div style={{ position: 'absolute', left: '50%', top: 20, transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap' }}>
            <b style={{ fontSize: 30, letterSpacing: '.12em', background: 'linear-gradient(180deg,#fff6d2,#e9c061 55%,#b9842a)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>BILIARDO CLUB</b>
            <div style={{ color: myTurn ? '#8bf0b0' : '#cdbf86', fontSize: 22, marginTop: 4, fontWeight: 700 }}>{status}</div>
          </div>
          <PlayerPanel seat={t.seats[1]} side="r" active={t.turn === 1} wins={racks(t.wins[1])} />
        </div>

        {/* AUDIO on/off */}
        <button onClick={() => setMuted(m => !m)} style={{ position: 'absolute', right: 18, top: 104, zIndex: 6, width: 72, height: 72, borderRadius: 16, border: '2px solid #caa84f66', background: '#0a0f0acc', color: '#f3e4b6', font: '700 30px/1 serif', cursor: 'pointer' }} title="Audio">{muted ? '🔇' : '🔊'}</button>

        {/* SPIN: i 9 punti d'attacco sulla bilia */}
        <div style={{ position: 'absolute', left: 26, bottom: 26, zIndex: 5, textAlign: 'center' }}>
          <div style={{ color: '#cdbf86', font: '700 18px/1 "CinzelB",serif', letterSpacing: '.1em', marginBottom: 8 }}>EFFETTO</div>
          <div style={{ position: 'relative', width: 150, height: 150, borderRadius: '50%', background: 'radial-gradient(circle at 38% 32%,#fff,#f3ecd6 58%,#d2c8aa)', border: '3px solid #caa84f88', boxShadow: 'inset 0 4px 14px #0003,0 3px 10px #0007' }}>
            {GRID9.map((g, i) => {
              const sel = Math.abs(spin.x - g.sx) < 0.01 && Math.abs(spin.y - g.sy) < 0.01;
              return <button key={i} type="button" onClick={() => setSpin({ x: g.sx, y: g.sy })} aria-label={`punto ${i + 1}`}
                style={{ position: 'absolute', left: `${g.cx}%`, top: `${g.cy}%`, width: 34, height: 34, borderRadius: '50%', transform: 'translate(-50%,-50%)', cursor: 'pointer', border: sel ? '2px solid #fff' : '2px solid transparent', background: sel ? 'radial-gradient(circle at 38% 32%,#ff7a5f,#c0392b)' : '#8a7a5533', boxShadow: sel ? '0 0 0 3px #ffffff55' : 'none' }} />;
            })}
          </div>
        </div>

        {/* POTENZIOMETRO: si riempie mentre tiri la stecca indietro */}
        {aimPow != null && <>
          <div style={{ position: 'absolute', left: 540, bottom: 40, width: 420, height: 34, background: '#0a0f0acc', borderRadius: 17, border: '2px solid #caa84f55', zIndex: 4 }} />
          <div style={{ position: 'absolute', left: 546, bottom: 46, height: 22, width: aimPow * 408, borderRadius: 11, background: 'linear-gradient(90deg,#caa24a,#ffe49a 60%,#ff7a4a)', boxShadow: '0 0 12px #e8c87988', zIndex: 5 }} />
          <div style={{ position: 'absolute', left: 980, bottom: 36, width: 120, textAlign: 'center', color: '#f3e4b6', font: '700 34px/1 "CinzelB",serif', zIndex: 5 }}>{Math.round(aimPow * 100)}%</div>
        </>}
        {aimPow == null && myTurn && <div style={{ position: 'absolute', left: 540, bottom: 42, width: 456, textAlign: 'center', color: '#9fe0b4', font: '700 24px/1.2 "CinzelB",serif', zIndex: 4 }}>Tocca dietro la bianca e trascina indietro</div>}

        {/* LOBBY: QR per il 2° giocatore */}
        {t.status === 'lobby' && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 7, display: 'grid', placeItems: 'center', background: 'rgba(4,16,10,.74)' }}>
            <div style={{ textAlign: 'center', color: '#f3e4b6' }}>
              <div style={{ fontSize: 40, fontWeight: 800 }}>Sei al tavolo, {t.seats[me].nickname ?? 'giocatore'}!</div>
              <div style={{ fontSize: 26, color: '#9fe0b4', marginTop: 12 }}>Serve il 2° giocatore — inquadra dal grande schermo</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
