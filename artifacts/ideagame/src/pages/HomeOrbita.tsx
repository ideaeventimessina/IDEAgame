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
const ASSET_JONNY = `${import.meta.env.BASE_URL}jonny-master-nobg.png`;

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
  // Quale famiglia è aperta: cliccando una card App/TV/Touch si apre la lista
  // dei suoi giochi come bottoni veri. È la via d'ingresso ovvia: le bolle che
  // orbitano restano, ma non si deve più centrare una pallina in movimento.
  const [apertaFam, setApertaFam] = useState<FamigliaGioco | null>(null);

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
      const x = a.cx + Math.cos(n.angolo) * a.rx;
      // leggerissimo ondeggio verticale: la bolla "respira" sull'anello, resta viva anche da ferma.
      const bob = reduceMotion ? 0 : Math.sin(t * 0.9 + n.fase) * 0.012;
      const y = a.cy + Math.sin(n.angolo) * a.ry + bob;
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
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        background: `#0a0a1e url(${BG}) center / cover no-repeat`,
        fontFamily: "'Outfit', system-ui, sans-serif",
      }}
    >
      {/* Canvas trasparente delle bolle (sopra la pittura, sotto Jonny) */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0, zIndex: 2 }} />

      {/* Ombra di contatto sul podio: ancora Jonny al piano dorato (sotto di lui, sopra le bolle). */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: '50%',
          bottom: '16.5%',
          transform: 'translateX(-50%)',
          width: 'clamp(140px, 22vw, 360px)',
          height: 'clamp(20px, 3.4vw, 54px)',
          zIndex: 4,
          pointerEvents: 'none',
          background: 'radial-gradient(50% 50% at 50% 50%, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.32) 45%, rgba(0,0,0,0) 75%)',
          filter: 'blur(7px)',
        }}
      />

      {/* Jonny VERO sul podio (sopra le bolle: la mascotte non si copre mai).
          Piedi appoggiati sul piano del podio (~18% dal fondo), non più sospeso.
          SI MUOVE: idle dolce (ondeggia su-giù + leggero dondolio), perno sui piedi. */}
      <style>{`
        @keyframes jonnyIdle {
          0%   { transform: translateX(-50%) translateY(0)       rotate(0deg); }
          50%  { transform: translateX(-50%) translateY(-1.6%)   rotate(0.8deg); }
          100% { transform: translateX(-50%) translateY(0)       rotate(0deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .jonny-idle { animation: none !important; transform: translateX(-50%) !important; }
        }
      `}</style>
      <img
        src={ASSET_JONNY}
        alt="Jonny"
        className="jonny-idle"
        style={{
          position: 'absolute',
          left: '50%',
          bottom: '17%',
          transform: 'translateX(-50%)',
          transformOrigin: 'bottom center',
          height: '58%',
          width: 'auto',
          zIndex: 5,
          pointerEvents: 'none',
          filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.55))',
          animation: 'jonnyIdle 3.8s ease-in-out infinite',
          willChange: 'transform',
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

      <a href="/home-v4" style={{ position: 'absolute', top: 'clamp(12px,2vw,20px)', left: 'clamp(12px,2vw,20px)', zIndex: 7, fontSize: 12, fontWeight: 700, color: 'rgba(234,240,255,0.55)', textDecoration: 'none', pointerEvents: 'auto' }}>← home attuale</a>

      {/* Ingresso discreto allo STAFF/LOGIN (rotta esistente /login). In alto a destra,
          sopra il canvas (pointerEvents auto), senza alterare il layout "una schermata". */}
      <a href="/login" style={{ position: 'absolute', top: 'clamp(12px,2vw,20px)', right: 'clamp(12px,2vw,20px)', zIndex: 7, fontSize: 12, fontWeight: 700, color: 'rgba(234,240,255,0.55)', textDecoration: 'none', pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, border: '1px solid rgba(234,240,255,0.18)', background: 'rgba(10,10,30,0.42)', backdropFilter: 'blur(8px)' }}>🔑 Accedi</a>
    </div>
  );
}
