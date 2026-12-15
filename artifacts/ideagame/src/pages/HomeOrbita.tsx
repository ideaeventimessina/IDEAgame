/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* NUOVA HOME di IDEAgame — "home-orbita" (metodo mockup-replica).
   L'AMBIENTE è il concept approvato usato come FONDALE identico (public/home-orbita-bg.png:
   cosmo, aurora, pianeti, insegne, anelli colorati, podio dorato). Sopra, SOLO l'interfaccia:
   Jonny VERO (mai ridisegnato), le icone-gioco come BOLLE 3D sgargianti che VIAGGIANO sugli
   anelli, il titolo e le 3 card famiglia. Scena Three.js pura, canvas trasparente sulla pittura.
   Contratto: docs/ART-home-orbita.md. Costruita ACCANTO alla home attuale (rotta /home-orbita). */

import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import * as THREE from 'three';
import {
  FAMIGLIE,
  giochiPerFamiglia,
  ICONE_GIOCHI,
  type FamigliaGioco,
} from '@/data/orbita-giochi';

const ORO_JONNY = '#F5C877';
const BG = `${import.meta.env.BASE_URL}home-orbita-bg.png`;
const ASSET_JONNY = `${import.meta.env.BASE_URL}jonny-master-nobg.png`;

const ORDINE_FAMIGLIE: FamigliaGioco[] = ['app', 'tv', 'touch'];

/** Anelli in coordinate-mondo (camera ortografica: x∈[-aspect,aspect], y∈[-1,1], y in su).
 *  Centrati sul podio (in basso al centro). Tarati per sovrapporsi agli anelli DIPINTI. */
const ANELLI: Record<FamigliaGioco, { cx: number; cy: number; rx: number; ry: number; vel: number }> = {
  app:   { cx: 0, cy: -0.10, rx: 0.98, ry: 0.27, vel:  0.22 },
  tv:    { cx: 0, cy: -0.15, rx: 1.40, ry: 0.40, vel: -0.15 },
  touch: { cx: 0, cy: -0.20, rx: 1.80, ry: 0.54, vel:  0.11 },
};

interface Nodo {
  orb: THREE.Mesh;
  halo: THREE.Sprite;
  glint: THREE.Sprite;
  icona: THREE.Sprite;
  etichetta: THREE.Sprite;
  famiglia: FamigliaGioco;
  angolo: number;
  base: number;
  lancia?: string;
}

function glowTextura(hex: string): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, hex + 'ee'); g.addColorStop(0.5, hex + '66'); g.addColorStop(1, hex + '00');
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
    scene.add(new THREE.AmbientLight(0xaab4e0, 1.05));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(1.5, 2.5, 4);
    scene.add(key);

    // ── Nodi = bolle 3D che viaggiano sugli anelli ───────────────────────────────
    const nodi: Nodo[] = [];
    ORDINE_FAMIGLIE.forEach((fam) => {
      const giochi = giochiPerFamiglia(fam);
      giochi.forEach((gioco, idx) => {
        const angolo = (idx / giochi.length) * Math.PI * 2;
        const col = new THREE.Color(gioco.colore);
        const base = 0.082;

        const orbMat = new THREE.MeshStandardMaterial({
          color: col, emissive: col, emissiveIntensity: 0.6, metalness: 0.55, roughness: 0.1,
        });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(base, 32, 32), orbMat);
        orb.userData.idx = nodi.length;
        scene.add(orb);

        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTextura(gioco.colore), transparent: true, depthWrite: false,
          depthTest: false, blending: THREE.AdditiveBlending,
        }));
        halo.scale.set(base * 5, base * 5, 1);
        halo.renderOrder = 1;
        scene.add(halo);

        const icona = new THREE.Sprite(new THREE.SpriteMaterial({
          map: iconaTextura(ICONE_GIOCHI[gioco.slug] ?? '✨'), transparent: true,
          depthWrite: false, depthTest: false,
        }));
        icona.scale.set(base * 1.7, base * 1.7, 1);
        icona.renderOrder = 4;
        scene.add(icona);

        // riflesso "vetro" in alto a sinistra → bolla lucida
        const glint = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTextura('#ffffff'), transparent: true, depthWrite: false,
          depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.85,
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

        nodi.push({ orb, halo, glint, icona, etichetta, famiglia: fam, angolo, base, lancia: `/host/${gioco.slug}` });
      });
    });

    /** Posiziona un nodo sul suo anello all'angolo corrente (con finta profondità). */
    const collocaNodo = (n: Nodo) => {
      const a = ANELLI[n.famiglia];
      const x = a.cx + Math.cos(n.angolo) * a.rx;
      const y = a.cy + Math.sin(n.angolo) * a.ry;
      const vicinanza = (1 - Math.sin(n.angolo)) / 2; // 1 davanti (in basso), 0 dietro (in alto)
      const z = -Math.sin(n.angolo) * 0.1;
      const s = 0.72 + 0.6 * vicinanza; // le bolle davanti sono più grandi
      n.orb.position.set(x, y, z);
      n.halo.position.set(x, y, z - 0.01);
      n.icona.position.set(x, y, z + 0.05);
      n.glint.position.set(x - n.base * s * 0.34, y + n.base * s * 0.36, z + 0.04);
      n.glint.scale.set(n.base * s * 0.95, n.base * s * 0.95, 1);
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
    let raf = 0;
    const tick = () => {
      const dt = clock.getDelta();

      nodi.forEach((n) => {
        // la bolla puntata si ferma → bersaglio fermo, facile da cliccare
        if (!reduceMotion && n.orb !== hovered) n.angolo += ANELLI[n.famiglia].vel * dt;
        const s = collocaNodo(n);
        const on = n.orb === hovered;
        const k = (on ? 1.5 : 1) * s;
        n.orb.scale.setScalar(n.orb.scale.x + (k - n.orb.scale.x) * 0.2);
        const hs = n.base * 5 * (on ? 1.5 : 1) * s;
        n.halo.scale.x += (hs - n.halo.scale.x) * 0.2; n.halo.scale.y = n.halo.scale.x;
        const is = n.base * 1.7 * s;
        n.icona.scale.set(is, is, 1);
        (n.orb.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 1.0 : 0.6;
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
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        background: `#0a0a1e url(${BG}) center / cover no-repeat`,
        fontFamily: "'Outfit', system-ui, sans-serif",
      }}
    >
      {/* Canvas trasparente delle bolle (sopra la pittura, sotto Jonny) */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 2 }} />

      {/* Jonny VERO sul podio (sopra le bolle: la mascotte non si copre mai) */}
      <img
        src={ASSET_JONNY}
        alt="Jonny"
        style={{
          position: 'absolute',
          left: '50%',
          bottom: '13%',
          transform: 'translateX(-50%)',
          height: '58%',
          width: 'auto',
          zIndex: 5,
          pointerEvents: 'none',
          filter: 'drop-shadow(0 12px 30px rgba(0,0,0,0.5))',
        }}
      />

      {/* Overlay HTML — titolo + 3 famiglie (UNA schermata, no scroll) */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 6, pointerEvents: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 'clamp(16px, 3vw, 40px)', color: '#EAF0FF' }}>
        <header style={{ textAlign: 'center', textShadow: '0 2px 20px rgba(0,0,0,0.6)' }}>
          <div style={{ fontSize: 'clamp(24px, 4.2vw, 46px)', fontWeight: 900, letterSpacing: '-0.02em' }}>
            La casa dei giochi di <span style={{ color: ORO_JONNY }}>IDEAeventi</span>
          </div>
          <div style={{ fontSize: 'clamp(12px, 1.6vw, 17px)', opacity: 0.72, marginTop: 6 }}>
            Un planetario di giochi · al centro c'è Jonny
          </div>
        </header>

        <footer style={{ display: 'flex', gap: 'clamp(10px, 2vw, 26px)', justifyContent: 'center', flexWrap: 'wrap' }}>
          {ORDINE_FAMIGLIE.map((fam) => {
            const meta = FAMIGLIE[fam];
            const count = giochiPerFamiglia(fam).length;
            return (
              <div key={fam} style={{ minWidth: 168, maxWidth: 270, flex: '1 1 168px', padding: '12px 18px', borderRadius: 18, background: 'rgba(10,10,30,0.42)', border: `1.5px solid ${meta.tinta}66`, backdropFilter: 'blur(8px)', boxShadow: `0 8px 30px rgba(0,0,0,0.35)` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 99, background: meta.tinta, boxShadow: `0 0 12px ${meta.tinta}` }} />
                  <span style={{ fontWeight: 800, fontSize: 'clamp(13px, 1.7vw, 18px)' }}>{meta.etichetta}</span>
                  <span style={{ marginLeft: 'auto', opacity: 0.6, fontSize: 13, fontWeight: 700 }}>{count}</span>
                </div>
                <div style={{ opacity: 0.66, fontSize: 'clamp(11px, 1.4vw, 13px)', marginTop: 5 }}>{meta.tagline}</div>
              </div>
            );
          })}
        </footer>
      </div>

      <a href="/home-v4" style={{ position: 'absolute', top: 'clamp(12px,2vw,20px)', left: 'clamp(12px,2vw,20px)', zIndex: 7, fontSize: 12, fontWeight: 700, color: 'rgba(234,240,255,0.55)', textDecoration: 'none', pointerEvents: 'auto' }}>← home attuale</a>
    </div>
  );
}
