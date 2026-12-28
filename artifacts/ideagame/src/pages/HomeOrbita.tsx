/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* NUOVA HOME di IDEAgame — "home-orbita" (metodo mockup-replica).
   L'AMBIENTE è il concept approvato usato come FONDALE identico (public/home-orbita-bg.png:
   cosmo, aurora, pianeti, insegne, anelli colorati, podio dorato). Sopra, SOLO l'interfaccia:
   Jonny VERO (mai ridisegnato), le icone-gioco come BOLLE 3D sgargianti che VIAGGIANO sugli
   anelli, il titolo e le 3 card famiglia. Scena Three.js pura, canvas trasparente sulla pittura.
   Contratto: docs/ART-home-orbita.md. Costruita ACCANTO alla home attuale (rotta /home-orbita). */

import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import * as THREE from 'three';
import {
  FAMIGLIE,
  giochiPerFamiglia,
  ICONE_GIOCHI,
  IMMAGINI_GIOCHI,
  isGiocoGratis,
  type FamigliaGioco,
} from '@/data/orbita-giochi';

const ORO_JONNY = '#F5C877';
const BG = `${import.meta.env.BASE_URL}home-orbita-bg.png`;
const POSE = `${import.meta.env.BASE_URL}jonny/pose`;

/** Jonny "fa le cose" dei giochi: ogni azione ha la SUA posa reale (set generato dal
 *  suo ritratto biondo). Il centro del portale fa un cross-fade tra queste pose, così
 *  Jonny le fa DAVVERO — non è più solo una didascalia di testo. */
const AZIONI: { emoji: string; txt: string; img: string }[] = [
  { emoji: '🙌', txt: 'vi accoglie',        img: `${POSE}/accoglie.webp` },
  { emoji: '🎤', txt: 'canta al microfono', img: `${POSE}/canta.webp` },
  { emoji: '💪', txt: 'fa le flessioni',     img: `${POSE}/flessioni.webp` },
  { emoji: '🎰', txt: 'punta al casinò',     img: `${POSE}/casino.webp` },
  { emoji: '❓', txt: 'risponde ai quiz',    img: `${POSE}/quiz.webp` },
  { emoji: '📱', txt: 'gioca col telefono',  img: `${POSE}/telefono.webp` },
  { emoji: '🤳', txt: 'si fa un selfie',     img: `${POSE}/selfie.webp` },
];

const ORDINE_FAMIGLIE: FamigliaGioco[] = ['app', 'tv', 'touch'];

/** Anelli in coordinate-mondo (camera ortografica: x∈[-aspect,aspect], y∈[-1,1], y in su).
 *  Centrati sul podio (in basso al centro). Tarati per sovrapporsi agli anelli DIPINTI. */
const ANELLI: Record<FamigliaGioco, { cx: number; cy: number; rx: number; ry: number; vel: number }> = {
  app:   { cx: 0, cy: -0.10, rx: 0.98, ry: 0.27, vel:  0.30 },
  tv:    { cx: 0, cy: -0.15, rx: 1.40, ry: 0.40, vel: -0.20 },
  touch: { cx: 0, cy: -0.20, rx: 1.80, ry: 0.54, vel:  0.14 },
};

interface Nodo {
  orb: THREE.Mesh;
  bloom: THREE.Sprite;
  halo: THREE.Sprite;
  glint: THREE.Sprite;
  icona: THREE.Sprite;
  etichetta: THREE.Sprite;
  famiglia: FamigliaGioco;
  angolo: number;
  base: number;
  /** istante (s) in cui la bolla finisce di entrare in scena (micro-animazione d'ingresso). */
  nasce: number;
  /** sfasamento del leggero ondeggio verticale, così non respirano tutte all'unisono. */
  fase: number;
  grow: number;
  lancia?: string;
}

function glowTextura(hex: string): THREE.CanvasTexture {
  // Falloff morbido e lungo → letto come "bloom" additivo quando scalato largo.
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, hex + 'ff');
  g.addColorStop(0.22, hex + 'cc');
  g.addColorStop(0.55, hex + '44');
  g.addColorStop(1, hex + '00');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

function iconaTextura(emoji: string): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.font = '84px "Apple Color Emoji","Segoe UI Emoji",system-ui,sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(emoji, s / 2, s / 2 + 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}

function iconaImgTextura(url: string, emoji: string): THREE.CanvasTexture {
  // Mostra subito l'emoji come fallback; quando l'immagine (badge AI) carica, ridisegna la stessa texture.
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.font = '84px "Apple Color Emoji","Segoe UI Emoji",system-ui,sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(emoji, s / 2, s / 2 + 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  if (url) {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, s, s);
      // RITAGLIO CIRCOLARE: l'icona nella bolla è TONDA (niente angoli quadrati/bianchi),
      // così combacia con l'alone circolare della bolla.
      ctx.save();
      ctx.beginPath();
      ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, 0, 0, s, s);
      ctx.restore();
      t.needsUpdate = true;
    };
    img.src = url;
  }
  return t;
}

function etichettaTextura(nome: string): THREE.CanvasTexture {
  const w = 360, h = 80;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(8,10,26,0.88)';
  ctx.beginPath(); ctx.roundRect(8, 20, w - 16, 42, 21); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#EAF0FF';
  ctx.font = '800 27px Outfit,system-ui,sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(nome, w / 2, 42);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export default function HomeOrbita() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [, navigate] = useLocation();
  const navRef = useRef(navigate);
  navRef.current = navigate;

  // Adattamento MOBILE: schermo stretto (telefono in verticale) → titolo/Accedi compatti.
  const [narrow, setNarrow] = useState(typeof window !== 'undefined' && window.innerWidth < 560);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 560);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // Quale famiglia è aperta: cliccando una card App/TV/Touch si apre la lista
  // dei suoi giochi come bottoni veri. È la via d'ingresso ovvia: le bolle che
  // orbitano restano, ma non si deve più centrare una pallina in movimento.
  const [apertaFam, setApertaFam] = useState<FamigliaGioco | null>(null);

  // Azione corrente di Jonny (gira in loop, salta se l'utente preferisce meno movimento).
  const [azione, setAzione] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setAzione((i) => (i + 1) % AZIONI.length), 2900);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new THREE.Scene();
    let aspect = 16 / 9;
    const camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, 0.1, 10);
    camera.position.z = 5;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';

    // luci per le bolle 3D lucide
    scene.add(new THREE.AmbientLight(0xaab4e0, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(1.5, 2.5, 4);
    scene.add(key);
    // controluce freddo → bordo lucido sul lato opposto (effetto vetro)
    const rim = new THREE.DirectionalLight(0x9fc0ff, 0.6);
    rim.position.set(-2, -1, 2);
    scene.add(rim);

    // Ambiente riflesso (PMREM da un gradiente dipinto): dà alle sfere metalliche
    // riflessi veri → lettura "vetro/cristallo". Non viene usato come sfondo (resta la pittura).
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 256; envCanvas.height = 128;
    const ectx = envCanvas.getContext('2d')!;
    const eg = ectx.createLinearGradient(0, 0, 0, 128);
    eg.addColorStop(0, '#39407e'); eg.addColorStop(0.5, '#171d47'); eg.addColorStop(1, '#05060f');
    ectx.fillStyle = eg; ectx.fillRect(0, 0, 256, 128);
    const spot = ectx.createRadialGradient(78, 28, 2, 78, 28, 70);
    spot.addColorStop(0, 'rgba(255,246,224,0.95)'); spot.addColorStop(1, 'rgba(255,246,224,0)');
    ectx.fillStyle = spot; ectx.fillRect(0, 0, 256, 128);
    const envSrc = new THREE.CanvasTexture(envCanvas);
    envSrc.mapping = THREE.EquirectangularReflectionMapping;
    envSrc.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromEquirectangular(envSrc);
    scene.environment = envRT.texture;
    envSrc.dispose();
    pmrem.dispose();

    // ── Nodi = bolle 3D che viaggiano sugli anelli ───────────────────────────────
    const nodi: Nodo[] = [];
    ORDINE_FAMIGLIE.forEach((fam) => {
      const giochi = giochiPerFamiglia(fam);
      giochi.forEach((gioco, idx) => {
        const angolo = (idx / giochi.length) * Math.PI * 2;
        const col = new THREE.Color(gioco.colore);
        const base = 0.082;

        // vetro lucido: molto metallico + liscio, con riflessi dall'ambiente PMREM.
        const orbMat = new THREE.MeshStandardMaterial({
          color: col, emissive: col, emissiveIntensity: 0.7,
          metalness: 0.82, roughness: 0.14, envMapIntensity: 1.35,
        });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(base, 32, 32), orbMat);
        orb.userData.idx = nodi.length;
        scene.add(orb);

        // alone largo e morbido = sanguinamento di luce colorato (bloom) sotto l'alone vivo.
        const bloom = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTextura(gioco.colore), transparent: true, depthWrite: false,
          depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.55,
        }));
        bloom.scale.set(base * 8.5, base * 8.5, 1);
        bloom.renderOrder = 0;
        scene.add(bloom);

        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTextura(gioco.colore), transparent: true, depthWrite: false,
          depthTest: false, blending: THREE.AdditiveBlending,
        }));
        halo.scale.set(base * 5, base * 5, 1);
        halo.renderOrder = 1;
        scene.add(halo);

        const icona = new THREE.Sprite(new THREE.SpriteMaterial({
          map: iconaImgTextura(IMMAGINI_GIOCHI[gioco.slug] ?? '', ICONE_GIOCHI[gioco.slug] ?? '✨'), transparent: true,
          depthWrite: false, depthTest: false,
        }));
        icona.scale.set(base * 1.7, base * 1.7, 1);
        icona.renderOrder = 4;
        scene.add(icona);

        // riflesso "vetro" in alto a sinistra → bolla lucida
        const glint = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTextura('#ffffff'), transparent: true, depthWrite: false,
          depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.95,
        }));
        glint.scale.set(base * 0.9, base * 0.9, 1);
        glint.renderOrder = 5;
        scene.add(glint);

        const etichetta = new THREE.Sprite(new THREE.SpriteMaterial({
          map: etichettaTextura(gioco.nome), transparent: true,
          depthWrite: false, depthTest: false, opacity: 0,
        }));
        etichetta.scale.set(0.62, 0.138, 1);
        etichetta.renderOrder = 8;
        scene.add(etichetta);

        const nasce = nodi.length * 0.06 + 0.15;
        nodi.push({
          orb, bloom, halo, glint, icona, etichetta, famiglia: fam, angolo, base,
          nasce, fase: nodi.length * 1.7, grow: reduceMotion ? 1 : 0,
          lancia: `/host/${gioco.slug}`,
        });
      });
    });

    /** Posiziona un nodo sul suo anello all'angolo corrente (con finta profondità + ondeggio). */
    const collocaNodo = (n: Nodo, t: number) => {
      const a = ANELLI[n.famiglia];
      // Adattamento MOBILE (portrait): le orbite sono tarate per lo schermo largo (rx fino
      // a 1.8); in verticale i pianeti uscirebbero dai bordi. Comprimo il raggio orizzontale
      // e alzo le ellissi, così i giochi orbitano attorno a Jonny e restano visibili/toccabili.
      const portrait = aspect < 1.05;
      const fx = portrait ? Math.max(0.28, aspect / 1.8) : 1;
      const fy = portrait ? 0.9 : 1;
      const cyUp = portrait ? 0.32 : 0;
      const x = a.cx + Math.cos(n.angolo) * a.rx * fx;
      // leggerissimo ondeggio verticale: la bolla "respira" sull'anello, resta viva anche da ferma.
      const bob = reduceMotion ? 0 : Math.sin(t * 0.9 + n.fase) * 0.012;
      const y = (a.cy + cyUp) + Math.sin(n.angolo) * a.ry * fy + bob;
      const vicinanza = (1 - Math.sin(n.angolo)) / 2; // 1 davanti (in basso), 0 dietro (in alto)
      const z = -Math.sin(n.angolo) * 0.1;
      const s = 0.66 + 0.72 * vicinanza; // profondità più marcata: le bolle davanti spiccano di più
      n.orb.position.set(x, y, z);
      n.bloom.position.set(x, y, z - 0.02);
      n.halo.position.set(x, y, z - 0.01);
      n.icona.position.set(x, y, z + 0.05);
      n.glint.position.set(x - n.base * s * 0.34, y + n.base * s * 0.36, z + 0.04);
      n.glint.scale.set(n.base * s * 0.95 * n.grow, n.base * s * 0.95 * n.grow, 1);
      n.etichetta.position.set(x, y + n.base * s + 0.11, z + 0.06);
      return s;
    };

    // ── Interazione ───────────────────────────────────────────────────────────────
    const puntatore = new THREE.Vector2(0, 0);
    const raycaster = new THREE.Raycaster();
    let hovered: THREE.Mesh | null = null;
    let hasPointer = false;

    const aggiornaPuntatore = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      puntatore.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      puntatore.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      hasPointer = true;
    };
    const onMove = (e: PointerEvent) => aggiornaPuntatore(e);
    const onClick = (e: PointerEvent) => {
      aggiornaPuntatore(e);
      raycaster.setFromCamera(puntatore, camera);
      const hit = raycaster.intersectObjects(nodi.map((n) => n.orb), false)[0];
      if (hit) {
        const n = nodi[(hit.object as THREE.Mesh).userData.idx as number];
        if (n?.lancia) navRef.current(n.lancia);
      }
    };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerdown', onClick);

    const resize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      aspect = w / h;
      camera.left = -aspect; camera.right = aspect; camera.top = 1; camera.bottom = -1;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, true);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // ── Loop ──────────────────────────────────────────────────────────────────────
    const clock = new THREE.Clock();
    let elapsed = 0;
    let raf = 0;
    const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);
    const tick = () => {
      const dt = clock.getDelta();
      elapsed += dt;

      nodi.forEach((n) => {
        // micro-animazione d'ingresso: la bolla cresce con un rimbalzo morbido, in cascata.
        if (!reduceMotion) n.grow = easeOut((elapsed - n.nasce) / 0.55);
        // la bolla puntata si ferma → bersaglio fermo, facile da cliccare
        if (!reduceMotion && n.orb !== hovered) n.angolo += ANELLI[n.famiglia].vel * dt;
        const s = collocaNodo(n, elapsed);
        const on = n.orb === hovered;
        const k = (on ? 1.5 : 1) * s * n.grow;
        n.orb.scale.setScalar(n.orb.scale.x + (k - n.orb.scale.x) * 0.2);
        const hs = n.base * 5 * (on ? 1.55 : 1) * s * n.grow;
        n.halo.scale.x += (hs - n.halo.scale.x) * 0.2; n.halo.scale.y = n.halo.scale.x;
        const bs = n.base * 8.5 * (on ? 1.5 : 1) * s * n.grow;
        n.bloom.scale.x += (bs - n.bloom.scale.x) * 0.15; n.bloom.scale.y = n.bloom.scale.x;
        (n.bloom.material as THREE.SpriteMaterial).opacity = (on ? 0.8 : 0.55) * n.grow;
        const is = n.base * 1.7 * s * n.grow;
        n.icona.scale.set(is, is, 1);
        (n.orb.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 1.35 : 0.7;
        const lm = n.etichetta.material as THREE.SpriteMaterial;
        lm.opacity += ((on ? 1 : 0) - lm.opacity) * 0.22;
      });

      raycaster.setFromCamera(puntatore, camera);
      const hit = hasPointer ? raycaster.intersectObjects(nodi.map((n) => n.orb), false)[0] : undefined;
      const nuovo = (hit?.object as THREE.Mesh) ?? null;
      if (nuovo !== hovered) {
        hovered = nuovo;
        renderer.domElement.style.cursor = hovered ? 'pointer' : 'default';
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerdown', onClick);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      style={{
        position: 'relative',
        background: '#060504',
        color: '#EAF0FF',
        fontFamily: "'Outfit', system-ui, sans-serif",
      }}
    >
      {/* ═══ HERO: prima schermata a tutto viewport (il portale vivo) ═══ */}
      <section
        style={{
          position: 'relative',
          height: '100vh',
          overflow: 'hidden',
          background: `#0a0a1e url(${BG}) center / cover no-repeat`,
        }}
      >
      {/* ── Atmosfera "portale" stile suite: nero caldo che smorza la pittura, puntini oro, glow ── */}
      <div
        aria-hidden
        style={{
          position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none',
          background:
            'linear-gradient(180deg, rgba(6,5,4,0.80) 0%, rgba(6,5,4,0.58) 38%, rgba(6,5,4,0.9) 100%), ' +
            'radial-gradient(120% 95% at 50% 46%, rgba(6,5,4,0) 48%, rgba(4,3,2,0.72) 100%), ' +
            'radial-gradient(110% 70% at 50% 24%, rgba(30,21,8,0.4) 0%, rgba(6,5,4,0) 70%)',
        }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none', opacity: 0.6,
          backgroundImage:
            'radial-gradient(1.6px 1.6px at 18px 24px, rgba(245,200,119,0.55), transparent 60%),' +
            'radial-gradient(1.2px 1.2px at 88px 66px, rgba(245,200,119,0.4), transparent 60%),' +
            'radial-gradient(1px 1px at 140px 120px, rgba(245,200,119,0.3), transparent 60%),' +
            'radial-gradient(1.3px 1.3px at 50px 162px, rgba(245,200,119,0.35), transparent 60%)',
          backgroundSize: '180px 200px',
          WebkitMaskImage: 'radial-gradient(120% 100% at 50% 22%, #000 38%, transparent 86%)',
          maskImage: 'radial-gradient(120% 100% at 50% 22%, #000 38%, transparent 86%)',
        }}
      />
      <div
        aria-hidden
        style={{
          position: 'absolute', left: '50%', bottom: '6%', transform: 'translateX(-50%)',
          width: 'min(960px, 128vw)', height: '72%', zIndex: 1, pointerEvents: 'none',
          background: 'radial-gradient(50% 50% at 50% 62%, rgba(245,196,81,0.20) 0%, rgba(245,196,81,0.07) 42%, rgba(245,196,81,0) 72%)',
          filter: 'blur(10px)',
        }}
      />

      {/* Canvas trasparente delle bolle (sopra la pittura, sotto Jonny) */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 2 }} />

      {/* Jonny vinyl al centro del portale: uno stack di pose reali che fanno cross-fade,
          così Jonny ESEGUE davvero l'azione (canta, flette, punta, quiz, telefono, selfie).
          Ogni posa ha podio+bokeh dorato identici; la maschera radiale ne sfuma i bordi. */}
      <div
        className="jonnyHero"
        aria-label={`Jonny ${AZIONI[azione].txt}`}
        role="img"
        style={{
          position: 'absolute',
          left: '50%',
          bottom: '13%',
          transform: 'translateX(-50%)',
          width: 'clamp(420px, 54vw, 780px)',
          aspectRatio: '960 / 536',
          zIndex: 5,
          pointerEvents: 'none',
          WebkitMaskImage: 'radial-gradient(62% 76% at 50% 47%, #000 42%, transparent 80%)',
          maskImage: 'radial-gradient(62% 76% at 50% 47%, #000 42%, transparent 80%)',
          filter: 'drop-shadow(0 18px 42px rgba(0,0,0,0.6))',
          animation: 'jonnyIdle 3.8s ease-in-out infinite',
          willChange: 'transform',
        }}
      >
        {AZIONI.map((a, i) => (
          <img
            key={a.img}
            src={a.img}
            alt=""
            aria-hidden
            draggable={false}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              transformOrigin: '50% 90%',
              opacity: i === azione ? 1 : 0,
              // La posa entrante "salta su" col rimbalzo (back-out overshoot) mentre
              // quella uscente si abbassa e svanisce: Jonny sembra fare un saltello a ogni azione.
              transform: i === azione ? 'scale(1) translateY(0)' : 'scale(0.9) translateY(12px)',
              transition: 'opacity 480ms ease, transform 640ms cubic-bezier(0.34, 1.56, 0.64, 1)',
              willChange: 'opacity, transform',
            }}
          />
        ))}
      </div>
      <style>{`
        @keyframes jonnyIdle {
          0%     { transform: translateX(-50%) translateY(0) rotate(-1.2deg); }
          30%    { transform: translateX(-50%) translateY(-17px) rotate(1.2deg); }
          55%    { transform: translateX(-50%) translateY(-8px) rotate(0.4deg); }
          80%    { transform: translateX(-50%) translateY(-14px) rotate(-0.6deg); }
          100%   { transform: translateX(-50%) translateY(0) rotate(-1.2deg); }
        }
        @keyframes azionePop {
          0%   { opacity: 0; transform: translateX(-50%) translateY(10px) scale(0.95); }
          100% { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
        }
        @keyframes scrollHint {
          0%,100% { transform: translateY(0); opacity: 0.45; }
          50%     { transform: translateY(5px); opacity: 0.9; }
        }
        @media (prefers-reduced-motion: reduce) {
          .jonnyHero { animation: none !important; }
          .jonnyHero img { transition: none !important; }
        }
      `}</style>

      {/* Didascalia-azione di Jonny: cambia in loop, "pop" a ogni cambio (key = azione). */}
      <div
        key={azione}
        aria-live="polite"
        style={{
          position: 'absolute', left: '50%', bottom: narrow ? '50%' : '63%',
          transform: 'translateX(-50%)', zIndex: 6, pointerEvents: 'none',
          display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap',
          padding: '8px 16px', borderRadius: 999,
          background: 'rgba(8,6,3,0.82)', border: `1px solid ${ORO_JONNY}77`,
          backdropFilter: 'blur(8px)', color: '#F7F1E3',
          fontFamily: "'Outfit', system-ui, sans-serif", fontWeight: 700,
          fontSize: 'clamp(13px, 1.5vw, 17px)',
          boxShadow: `0 10px 28px rgba(0,0,0,0.42), 0 0 18px ${ORO_JONNY}22`,
          animation: 'azionePop 420ms ease-out',
        }}
      >
        <span style={{ fontSize: '1.25em' }}>{AZIONI[azione].emoji}</span>
        <span><b style={{ color: ORO_JONNY }}>Jonny</b> {AZIONI[azione].txt}</span>
      </div>

      {/* Overlay HTML — titolo + 3 famiglie (UNA schermata, no scroll) */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 6, pointerEvents: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 'clamp(16px, 3vw, 40px)', color: '#EAF0FF' }}>
        <header style={{ textAlign: 'center', textShadow: '0 2px 24px rgba(0,0,0,0.7)', marginTop: narrow ? 26 : 10, padding: narrow ? '0 12px' : 0 }}>
          <div style={{ fontFamily: "'Fraunces', Georgia, serif", textTransform: 'uppercase', letterSpacing: '0.34em', fontSize: narrow ? 10 : 'clamp(11px, 1.1vw, 14px)', fontWeight: 600, color: ORO_JONNY, opacity: 0.92 }}>
            IDEAgame · IDEAeventi
          </div>
          <h1 style={{ fontFamily: "'Fraunces', Georgia, serif", fontWeight: 600, fontSize: narrow ? '30px' : 'clamp(40px, 6vw, 74px)', lineHeight: 1.02, letterSpacing: '-0.01em', margin: '8px 0 0', color: '#F7F1E3' }}>
            Il portale dell'<span style={{ color: ORO_JONNY, fontStyle: 'italic' }}>intrattenimento</span>
          </h1>
          <div style={{ fontSize: 'clamp(13px, 1.7vw, 18px)', opacity: 0.74, marginTop: 10, fontFamily: "'Outfit', system-ui, sans-serif" }}>
            Ciao, sono <b style={{ opacity: 0.95 }}>Jonny</b>. Tutti i giochi, una sola casa. Scegline uno.
          </div>
        </header>

        <footer style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'clamp(10px, 1.6vw, 18px)' }}>
          {apertaFam && (
            <div style={{ display: 'flex', gap: 'clamp(8px,1.4vw,14px)', justifyContent: 'center', flexWrap: 'wrap', width: '100%', maxWidth: 'min(1100px, 92vw)', margin: '0 auto', pointerEvents: 'auto' }}>
              {giochiPerFamiglia(apertaFam).map((g) => (
                <button
                  key={g.slug}
                  type="button"
                  onClick={() => navRef.current(`/host/${g.slug}`)}
                  title={`Apri ${g.nome}`}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderRadius: 14,
                    background: 'rgba(8,8,24,0.72)', border: `1.5px solid ${FAMIGLIE[apertaFam].tinta}88`,
                    color: '#EAF0FF', font: 'inherit', fontWeight: 800, fontSize: 'clamp(13px,1.5vw,16px)',
                    cursor: 'pointer', backdropFilter: 'blur(8px)', boxShadow: '0 8px 26px rgba(0,0,0,0.4)',
                  }}
                >
                  <img
                    src={IMMAGINI_GIOCHI[g.slug] ?? ''}
                    alt=""
                    width={28}
                    height={28}
                    style={{ width: 28, height: 28, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                  {g.nome}
                  <span style={{
                    marginLeft: 4, padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 800,
                    letterSpacing: 0.3, textTransform: 'uppercase',
                    color: isGiocoGratis(g.slug) ? '#0b1f12' : '#2a1206',
                    background: isGiocoGratis(g.slug) ? '#53e08a' : '#f5c451',
                  }}>{isGiocoGratis(g.slug) ? 'Gratis' : 'Premium'}</span>
                </button>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 'clamp(10px, 2vw, 26px)', justifyContent: 'center', flexWrap: 'wrap' }}>
          {ORDINE_FAMIGLIE.map((fam) => {
            const meta = FAMIGLIE[fam];
            const count = giochiPerFamiglia(fam).length;
            const attiva = apertaFam === fam;
            return (
              <button
                key={fam}
                type="button"
                onClick={() => setApertaFam(attiva ? null : fam)}
                style={{
                  minWidth: 168, maxWidth: 270, flex: '1 1 168px', padding: '12px 18px', borderRadius: 18,
                  background: attiva ? `${meta.tinta}26` : 'rgba(10,10,30,0.42)',
                  border: `1.5px solid ${meta.tinta}${attiva ? 'ee' : '66'}`,
                  backdropFilter: 'blur(8px)', boxShadow: `0 8px 30px rgba(0,0,0,0.35)`,
                  pointerEvents: 'auto', cursor: 'pointer', textAlign: 'left', color: '#EAF0FF',
                  font: 'inherit', transition: 'background 160ms, border-color 160ms, transform 160ms',
                  transform: attiva ? 'translateY(-3px)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 99, background: meta.tinta, boxShadow: `0 0 12px ${meta.tinta}` }} />
                  <span style={{ fontWeight: 800, fontSize: 'clamp(13px, 1.7vw, 18px)' }}>{meta.etichetta}</span>
                  <span style={{ marginLeft: 'auto', opacity: 0.6, fontSize: 13, fontWeight: 700 }}>{count}</span>
                </div>
                <div style={{ opacity: 0.66, fontSize: 'clamp(11px, 1.4vw, 13px)', marginTop: 5 }}>
                  {attiva ? 'Tocca un gioco per aprirlo ↑' : meta.tagline}
                </div>
              </button>
            );
          })}
          </div>
        </footer>
      </div>

      {/* Ingresso discreto allo STAFF/LOGIN (rotta esistente /login). In alto a destra,
          sopra il canvas (pointerEvents auto), senza alterare il layout "una schermata". */}
      <a href="/login" style={{ position: 'absolute', top: 'clamp(12px,2vw,20px)', right: 'clamp(12px,2vw,20px)', zIndex: 7, fontSize: 12, fontWeight: 700, color: 'rgba(234,240,255,0.55)', textDecoration: 'none', pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, border: '1px solid rgba(234,240,255,0.18)', background: 'rgba(10,10,30,0.42)', backdropFilter: 'blur(8px)' }}>{narrow ? '🔑' : '🔑 Accedi'}</a>

        {/* Invito a scorrere (la pagina-portale continua sotto, come la suite) */}
        <div aria-hidden style={{ position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', zIndex: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(245,200,119,0.55)', pointerEvents: 'none' }}>
          <span style={{ fontSize: 22, lineHeight: 1, animation: 'scrollHint 1.8s ease-in-out infinite' }}>⌄</span>
        </div>
      </section>

      {/* ═══ COME FUNZIONA — la serata parte da sola (stile demo suite) ═══ */}
      <section style={{ padding: 'clamp(60px,9vw,120px) clamp(20px,5vw,80px)' }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
          <div style={{ fontFamily: "'Fraunces', Georgia, serif", textTransform: 'uppercase', letterSpacing: '0.3em', fontSize: 13, fontWeight: 600, color: ORO_JONNY }}>
            Come funziona
          </div>
          <h2 style={{ fontFamily: "'Fraunces', Georgia, serif", fontWeight: 600, fontSize: 'clamp(28px,4.6vw,54px)', lineHeight: 1.04, margin: '12px 0 0', color: '#F7F1E3', maxWidth: 820 }}>
            Un gioco, i vostri telefoni,{' '}
            <span style={{ fontStyle: 'italic', color: ORO_JONNY }}>la serata parte da sola.</span>
          </h2>
          <p style={{ opacity: 0.72, maxWidth: 640, marginTop: 16, fontSize: 'clamp(14px,1.6vw,19px)', lineHeight: 1.5 }}>
            Niente da installare. Scegli un gioco, gli ospiti inquadrano il QR col telefono, e si gioca tutti insieme sul grande schermo.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'clamp(14px,2vw,24px)', marginTop: 'clamp(32px,4vw,56px)' }}>
            {[
              { n: '1', e: '🎯', t: 'Scegli il gioco', d: "Dal portale scegli l'esperienza: quiz, karaoke, casinò, biliardo, sport e molto altro." },
              { n: '2', e: '📲', t: 'Inquadra il QR', d: 'Ogni ospite entra col proprio telefono in due secondi, senza scaricare nessuna app.' },
              { n: '3', e: '🎉', t: 'Giocate insieme', d: 'Il grande schermo è il palco, Jonny conduce, e la serata si racconta da sola.' },
            ].map((s) => (
              <div key={s.n} style={{ padding: 'clamp(20px,2.4vw,30px)', borderRadius: 20, background: 'rgba(18,14,8,0.5)', border: `1px solid ${ORO_JONNY}26`, boxShadow: '0 10px 34px rgba(0,0,0,0.35)' }}>
                <div style={{ fontSize: 'clamp(28px,3vw,36px)' }}>{s.e}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 999, background: `${ORO_JONNY}22`, border: `1px solid ${ORO_JONNY}66`, color: ORO_JONNY, fontWeight: 800, fontSize: 13 }}>{s.n}</span>
                  <h3 style={{ fontFamily: "'Fraunces', Georgia, serif", fontSize: 'clamp(18px,2vw,24px)', fontWeight: 600, margin: 0, color: '#F7F1E3' }}>{s.t}</h3>
                </div>
                <p style={{ opacity: 0.68, marginTop: 10, fontSize: 'clamp(13px,1.5vw,16px)', lineHeight: 1.5 }}>{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ I MONDI — le 3 famiglie con le anteprime cliccabili dei giochi ═══ */}
      <section style={{ padding: 'clamp(10px,2vw,30px) clamp(20px,5vw,80px) clamp(30px,5vw,70px)' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto' }}>
          <div style={{ fontFamily: "'Fraunces', Georgia, serif", textTransform: 'uppercase', letterSpacing: '0.3em', fontSize: 13, fontWeight: 600, color: ORO_JONNY }}>
            I mondi di gioco
          </div>
          <h2 style={{ fontFamily: "'Fraunces', Georgia, serif", fontWeight: 600, fontSize: 'clamp(26px,4.2vw,50px)', lineHeight: 1.05, margin: '12px 0 0', color: '#F7F1E3', maxWidth: 820 }}>
            Tre modi di giocare,{' '}
            <span style={{ fontStyle: 'italic', color: ORO_JONNY }}>un solo portale.</span>
          </h2>

          {ORDINE_FAMIGLIE.map((fam) => {
            const meta = FAMIGLIE[fam];
            const list = giochiPerFamiglia(fam);
            return (
              <div key={fam} style={{ marginTop: 'clamp(28px,4vw,48px)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 'clamp(12px,1.6vw,18px)', flexWrap: 'wrap' }}>
                  <span style={{ width: 12, height: 12, borderRadius: 99, background: meta.tinta, boxShadow: `0 0 12px ${meta.tinta}` }} />
                  <h3 style={{ fontFamily: "'Fraunces', Georgia, serif", fontSize: 'clamp(18px,2.2vw,27px)', fontWeight: 600, margin: 0, color: '#F7F1E3' }}>{meta.etichetta}</h3>
                  <span style={{ opacity: 0.6, fontSize: 'clamp(12px,1.4vw,15px)' }}>· {meta.tagline}</span>
                  <span style={{ marginLeft: 'auto', opacity: 0.5, fontSize: 13, fontWeight: 700 }}>{list.length} giochi</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(clamp(132px,16vw,168px), 1fr))', gap: 'clamp(10px,1.4vw,16px)' }}>
                  {list.map((g) => (
                    <button
                      key={g.slug}
                      type="button"
                      onClick={() => navRef.current(`/host/${g.slug}`)}
                      title={`Apri ${g.nome}`}
                      style={{ textAlign: 'left', padding: 10, borderRadius: 16, cursor: 'pointer', font: 'inherit', color: '#EAF0FF', background: 'rgba(12,10,20,0.55)', border: `1px solid ${meta.tinta}33`, display: 'flex', flexDirection: 'column', gap: 9, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}
                    >
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '1', borderRadius: 12, overflow: 'hidden', background: `radial-gradient(120% 120% at 50% 30%, ${meta.tinta}2e, rgba(8,6,14,0.92))`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'clamp(30px,5vw,46px)' }}>
                        <span>{ICONE_GIOCHI[g.slug] ?? '✨'}</span>
                        <img
                          src={IMMAGINI_GIOCHI[g.slug] ?? ''}
                          alt=""
                          loading="lazy"
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                        />
                      </div>
                      <span style={{ fontWeight: 800, fontSize: 'clamp(12px,1.4vw,15px)', lineHeight: 1.15 }}>{g.nome}</span>
                      <span style={{ alignSelf: 'flex-start', padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 800, letterSpacing: 0.3, textTransform: 'uppercase', color: isGiocoGratis(g.slug) ? '#0b1f12' : '#2a1206', background: isGiocoGratis(g.slug) ? '#53e08a' : '#f5c451' }}>
                        {isGiocoGratis(g.slug) ? 'Gratis' : 'Premium'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ═══ CTA finale ═══ */}
      <section style={{ textAlign: 'center', padding: 'clamp(50px,7vw,100px) 20px clamp(80px,10vw,140px)' }}>
        <h2 style={{ fontFamily: "'Fraunces', Georgia, serif", fontWeight: 600, fontSize: 'clamp(26px,4.4vw,50px)', lineHeight: 1.08, margin: 0, color: '#F7F1E3' }}>
          La tua prossima serata può <span style={{ fontStyle: 'italic', color: ORO_JONNY }}>raccontarsi da sola.</span>
        </h2>
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          style={{ marginTop: 'clamp(22px,3vw,36px)', padding: '14px 30px', borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: "'Outfit', system-ui, sans-serif", fontWeight: 800, fontSize: 'clamp(15px,1.7vw,18px)', color: '#2a1d05', background: `linear-gradient(135deg, #ffdd9e, ${ORO_JONNY})`, boxShadow: `0 12px 34px ${ORO_JONNY}44` }}
        >
          Scegli un gioco ↑
        </button>
      </section>
    </div>
  );
}
