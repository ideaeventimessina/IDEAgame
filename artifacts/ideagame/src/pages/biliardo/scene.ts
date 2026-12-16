/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Scena 3D del biliardo flagship (Three.js 0.160, self-hosted).
 *
 * Costruisce il tavolo vero (letto in feltro, sponde, cornice in legno con
 * trim oro, 6 buche con rete), le 16 palline PBR (clearcoat + decal numero),
 * la stecca dettagliata, la linea di mira e la pallina-fantasma. Espone la
 * mappatura coordinate-fisica -> mondo 3D (`toWorld`) e le pose camera per il
 * modo GIOCO (quasi-overhead) e per la MOVIOLA (perspective libera).
 *
 * Tutto il rendering vive qui; la logica (fisica/regole) resta fuori e usa
 * questo modulo solo per disegnare lo stato. Deterministico lato grafica: le
 * texture procedurali non usano Math.random.
 */

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  BALL_R,
  CUSHION,
  POCKET_R,
  TABLE_H,
  TABLE_W,
  pockets,
} from "../../../../../packages/pool-physics/src/index.ts";
import {
  TEMA_CIRCOLO_DI_NINO,
  ballTexture,
  clothTexture,
  type TableTheme,
} from "./appearance.ts";

/** Fattore di scala coordinate-tavolo -> unità mondo 3D. */
export const WORLD_SCALE = 0.01;
/** Raggio pallina nel mondo 3D. */
export const BALL_R_W = BALL_R * WORLD_SCALE;

export interface Scene3D {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Mesh delle palline per numero (0 = bianca). */
  ballMeshes: Map<number, THREE.Mesh>;
  cueStick: THREE.Group;
  aimLine: THREE.Line;
  ghostBall: THREE.Mesh;
  /** Posizioni 3D delle 6 buche (centro bocca). */
  pocketsWorld: THREE.Vector3[];
  /** Converte coordinate fisiche (x,y) nel piano del tavolo in mondo 3D. */
  toWorld(x: number, y: number, yUp?: number): THREE.Vector3;
  /** Posa quasi-overhead per il modo gioco. */
  gameCameraPose(): { pos: THREE.Vector3; target: THREE.Vector3 };
  setSize(w: number, h: number): void;
  render(): void;
  dispose(): void;
}

/** Costruisce l'intera scena dentro `container`. */
export function createScene3D(
  container: HTMLElement,
  theme: TableTheme = TEMA_CIRCOLO_DI_NINO,
): Scene3D {
  const halfW = TABLE_W / 2;
  const halfH = TABLE_H / 2;

  const toWorld = (x: number, y: number, yUp = 0): THREE.Vector3 =>
    new THREE.Vector3((x - halfW) * WORLD_SCALE, yUp, (y - halfH) * WORLD_SCALE);

  // ── Renderer ────────────────────────────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  // ── Scena + ambiente (riflessi su clearcoat) ─────────────────────────────
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#050609");
  // nebbia tenue: il tavolo è nel cono di luce, tutto il resto sprofonda nel buio
  scene.fog = new THREE.Fog("#050609", 16, 34);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // ── Camera ────────────────────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 100);
  const gameCameraPose = () => ({
    pos: new THREE.Vector3(0, 13.0, 4.6),
    target: new THREE.Vector3(0, 0, 0),
  });
  const pose = gameCameraPose();
  camera.position.copy(pose.pos);
  camera.lookAt(pose.target);

  // ── Luci: LAMPADA DA SALA sospesa sul tavolo (il cono di luce è il motivo-firma)
  // Ambiente volutamente basso: il tavolo sta nella pozza di luce, il resto nel buio.
  scene.add(new THREE.AmbientLight(0xffffff, 0.12));

  // Cono di luce da sala calato sul panno: pozza calda al centro, buio ai bordi.
  // Niente paralume visibile: da questa camera quasi a piombo occluderebbe il gioco;
  // la "lampada" è la luce stessa (il bagliore vero arriva col bloom, passo dopo).
  const lamp = new THREE.SpotLight(0xffe8c4, 10, 0, 0.82, 0.45, 0);
  lamp.position.set(0, 9.5, 0.3);
  lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.near = 1;
  lamp.shadow.camera.far = 20;
  lamp.shadow.bias = -0.0004;
  scene.add(lamp);
  scene.add(lamp.target);

  // Key calda radente (dà rilievo a sponde e cornice) + fill freddo bassissimo.
  const key = new THREE.DirectionalLight(0xffe4b8, 1.1);
  key.position.set(2.5, 9, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.bias = -0.0004;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fb8ff, 0.22);
  fill.position.set(-4, 5, -4);
  scene.add(fill);

  // ── Tavolo ────────────────────────────────────────────────────────────────
  const tableGroup = new THREE.Group();
  scene.add(tableGroup);

  const playHalfWW = halfW * WORLD_SCALE; // 5.0
  const playHalfHW = halfH * WORLD_SCALE; // 2.5
  const cushionW = CUSHION * WORLD_SCALE; // 0.34

  // letto in feltro (superficie a y=0)
  // feltro: velluto vero → sheen (peluria), non plastica opaca
  const clothMat = new THREE.MeshPhysicalMaterial({
    map: clothTexture(theme.panno),
    roughness: 0.92,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(theme.panno).multiplyScalar(1.15),
  });
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(playHalfWW * 2, 0.12, playHalfHW * 2),
    clothMat,
  );
  bed.position.y = -0.06;
  bed.receiveShadow = true;
  tableGroup.add(bed);

  // cornice in legno attorno al letto
  // legno della cornice: verniciato lucido → clearcoat
  const woodMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(theme.legno),
    roughness: 0.45,
    metalness: 0.0,
    clearcoat: 0.7,
    clearcoatRoughness: 0.25,
  });
  const frameOuterX = playHalfWW + cushionW + 0.35;
  const frameOuterZ = playHalfHW + cushionW + 0.35;
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(frameOuterX * 2, 0.34, frameOuterZ * 2),
    woodMat,
  );
  frame.position.y = -0.17;
  frame.receiveShadow = true;
  frame.castShadow = true;
  tableGroup.add(frame);

  // trim oro: cornice sottile (4 barre) sul bordo del legno, SENZA coprire il
  // feltro (motivo-firma ART.md). Sta appena sopra l'apron di legno.
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.trim),
    roughness: 0.3,
    metalness: 0.9,
  });
  const trimY = 0.012;
  const trimThick = 0.12;
  const trimInnerX = playHalfWW + cushionW; // bordo interno del trim (fuori dalle sponde)
  const trimInnerZ = playHalfHW + cushionW;
  const barLongX = new THREE.BoxGeometry(frameOuterX * 2, 0.03, trimThick);
  const barLongZ = new THREE.BoxGeometry(trimThick, 0.03, trimInnerZ * 2);
  for (const sz of [-1, 1]) {
    const bar = new THREE.Mesh(barLongX, trimMat);
    bar.position.set(0, trimY, sz * (trimInnerZ + trimThick / 2));
    tableGroup.add(bar);
  }
  for (const sx of [-1, 1]) {
    const bar = new THREE.Mesh(barLongZ, trimMat);
    bar.position.set(sx * (trimInnerX + trimThick / 2), trimY, 0);
    tableGroup.add(bar);
  }

  // sponde: 6 segmenti (interrotti alle buche), con naso inclinato verso il panno
  const cushionMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.sponda),
    roughness: 0.8,
    metalness: 0.0,
  });
  const cushionH = BALL_R_W * 1.5;
  const pocketGapW = POCKET_R * WORLD_SCALE * 1.6; // apertura alle buche
  const addCushion = (
    cx: number,
    cz: number,
    lenX: number,
    lenZ: number,
  ) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(lenX, cushionH, lenZ),
      cushionMat,
    );
    m.position.set(cx, cushionH / 2, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    tableGroup.add(m);
  };
  const railThick = cushionW;
  // due sponde lunghe superiori/inferiori, ciascuna spezzata in 2 dalla buca centrale
  const longSeg = playHalfWW - pocketGapW; // da buca d'angolo a buca centrale
  for (const sz of [-1, 1]) {
    const z = sz * (playHalfHW + railThick / 2);
    addCushion(-playHalfWW / 2 - pocketGapW / 2 + pocketGapW / 2, z, longSeg, railThick);
    addCushion(-(playHalfWW + pocketGapW) / 2, z, longSeg, railThick);
    addCushion((playHalfWW + pocketGapW) / 2, z, longSeg, railThick);
  }
  // sponde corte sinistra/destra (intere, solo buche d'angolo)
  for (const sx of [-1, 1]) {
    const x = sx * (playHalfWW + railThick / 2);
    addCushion(x, 0, railThick, (playHalfHW - pocketGapW) * 2);
  }

  // ── Buche + rete ────────────────────────────────────────────────────────
  const pocketsWorld: THREE.Vector3[] = [];
  const pocketMat = new THREE.MeshStandardMaterial({
    color: 0x070707,
    roughness: 1.0,
    metalness: 0.0,
  });
  const netMat = new THREE.MeshStandardMaterial({
    color: 0x1a1a1a,
    roughness: 0.9,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  const pocketRW = POCKET_R * WORLD_SCALE;
  for (const p of pockets()) {
    const w = toWorld(p.x, p.y, 0);
    pocketsWorld.push(w.clone());
    // bocca scura
    const mouth = new THREE.Mesh(
      new THREE.CircleGeometry(pocketRW * 0.92, 24),
      pocketMat,
    );
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.set(w.x, 0.012, w.z);
    tableGroup.add(mouth);
    // rete (cono rovescio sotto il piano)
    const net = new THREE.Mesh(
      new THREE.ConeGeometry(pocketRW * 0.95, pocketRW * 2.0, 16, 1, true),
      netMat,
    );
    net.position.set(w.x, -pocketRW, w.z);
    tableGroup.add(net);
  }

  // ── Palline ────────────────────────────────────────────────────────────────
  const ballMeshes = new Map<number, THREE.Mesh>();
  const ballGeo = new THREE.SphereGeometry(BALL_R_W, 48, 48);
  for (let n = 0; n <= 15; n++) {
    const mat = new THREE.MeshPhysicalMaterial({
      map: ballTexture(n),
      roughness: 0.12,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.1,
    });
    const mesh = new THREE.Mesh(ballGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.position.y = BALL_R_W;
    mesh.visible = false;
    ballMeshes.set(n, mesh);
    scene.add(mesh);
  }

  // ── Stecca dettagliata ────────────────────────────────────────────────────
  const cueStick = buildCueStick();
  scene.add(cueStick);

  // ── Linea di mira + pallina fantasma ──────────────────────────────────────
  const aimMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
  });
  const aimGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const aimLine = new THREE.Line(aimGeom, aimMat);
  aimLine.renderOrder = 10;
  scene.add(aimLine);

  const ghostBall = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R_W, 24, 24),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
    }),
  );
  ghostBall.visible = false;
  scene.add(ghostBall);

  // ── API ──────────────────────────────────────────────────────────────────
  const setSize = (w: number, h: number) => {
    const ww = Math.max(1, Math.floor(w));
    const hh = Math.max(1, Math.floor(h));
    camera.aspect = ww / hh;
    camera.updateProjectionMatrix();
    renderer.setSize(ww, hh, true);
  };

  const render = () => renderer.render(scene, camera);

  const dispose = () => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    pmrem.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    renderer,
    scene,
    camera,
    ballMeshes,
    cueStick,
    aimLine,
    ghostBall,
    pocketsWorld,
    toWorld,
    gameCameraPose,
    setSize,
    render,
    dispose,
  };
}

/**
 * Disegna uno stato (frame) sulle mesh: posiziona ogni pallina, nasconde le
 * imbucate e fa ROTOLARE la sfera in base allo spostamento (feel reale: la
 * pallina rotola, non scivola). Lo spin vero (wx/wy/wz) resta nella fisica;
 * qui ne approssimiamo l'effetto visivo dal delta di posizione.
 */
export function applyFrame(
  s3d: Scene3D,
  frame: { balls: { id: number; x: number; y: number; imbucata: boolean }[] },
): void {
  for (const b of frame.balls) {
    const mesh = s3d.ballMeshes.get(b.id);
    if (!mesh) continue;
    if (b.imbucata) {
      mesh.visible = false;
      mesh.userData.lastPos = undefined;
      continue;
    }
    mesh.visible = true;
    const w = s3d.toWorld(b.x, b.y, BALL_R_W);
    const last = mesh.userData.lastPos as THREE.Vector3 | undefined;
    if (last) {
      const dx = w.x - last.x;
      const dz = w.z - last.z;
      const dlen = Math.hypot(dx, dz);
      if (dlen > 1e-5) {
        // asse di rotolamento = perpendicolare (nel piano) alla direzione del moto
        const axis = new THREE.Vector3(dz, 0, -dx).normalize();
        const ang = dlen / BALL_R_W;
        mesh.rotateOnWorldAxis(axis, ang);
      }
    }
    mesh.position.copy(w);
    mesh.userData.lastPos = w.clone();
  }
}

/** Azzera lo stato di rotolamento accumulato (es. prima di un nuovo rack). */
export function resetRolling(s3d: Scene3D): void {
  s3d.ballMeshes.forEach((m) => {
    m.userData.lastPos = undefined;
    m.rotation.set(0, 0, 0);
  });
}

/** Costruisce una stecca rastremata: calcio scuro, giunto, asta chiara, ghiera, punta cuoio. */
function buildCueStick(): THREE.Group {
  const g = new THREE.Group();
  const len = 5.0; // mondo 3D
  // l'asta punta lungo -X del gruppo (la punta tocca cue a x locale ~0)
  const butt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.045, len * 0.45, 20),
    new THREE.MeshStandardMaterial({ color: 0x3a1d10, roughness: 0.45, metalness: 0.12 }),
  );
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.03, len * 0.55, 20),
    new THREE.MeshStandardMaterial({ color: 0xd9c08a, roughness: 0.35, metalness: 0.05 }),
  );
  const ferrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.018, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.25, metalness: 0.0 }),
  );
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.016, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: 0x2a6fb0, roughness: 0.8, metalness: 0.0 }),
  );
  // orienta i cilindri lungo X
  for (const m of [butt, shaft, ferrule, tip]) {
    m.rotation.z = Math.PI / 2;
    m.castShadow = true;
  }
  // posizioni lungo X: tip vicino a x=0 (cue ball), calcio lontano (+X)
  tip.position.x = 0.02;
  ferrule.position.x = 0.08;
  shaft.position.x = 0.08 + len * 0.275;
  butt.position.x = 0.08 + len * 0.55 + len * 0.225;
  g.add(butt, shaft, ferrule, tip);
  g.visible = false;
  return g;
}
