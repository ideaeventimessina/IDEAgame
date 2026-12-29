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
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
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
  cueLine: THREE.Line;
  ghostBall: THREE.Mesh;
  /** Posizioni 3D delle 6 buche (centro bocca). */
  pocketsWorld: THREE.Vector3[];
  /** Converte coordinate fisiche (x,y) nel piano del tavolo in mondo 3D. */
  toWorld(x: number, y: number, yUp?: number): THREE.Vector3;
  /** Posa quasi-overhead per il modo gioco. */
  gameCameraPose(): { pos: THREE.Vector3; target: THREE.Vector3 };
  /** Camera di GIOCO: FOV stretto (near-ortho) → tavolo PIATTO 2D a picco. */
  applyGameCamera(): void;
  /** Camera MOVIOLA: FOV ampio (3D) per la ripresa cinematografica. */
  applyCinemaCamera(): void;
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
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  // ── Scena + ambiente: SALA VERA (immagine fotoreale generata) ────────────
  // Club del biliardo caldo (legno, lampade ambra, bancone, camino): dà riflessi
  // veri su bilie/legno/oro E la stanza visibile dietro il tavolo. Ancora: Pure Pool.
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#120d07"); // fallback caldo finché carica la sala
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  new THREE.TextureLoader().load(
    `${import.meta.env.BASE_URL}biliardo/hall.jpg`,
    (hall) => {
      hall.mapping = THREE.EquirectangularReflectionMapping;
      hall.colorSpace = THREE.SRGBColorSpace;
      // La sala serve SOLO come ambiente (riflessi veri su palline/oro). Lo SFONDO
      // resta il velluto verde del mockup: vista a picco pulita, non il pub dietro.
      scene.environment = pmrem.fromEquirectangular(hall).texture;
    },
  );

  // ── Camera ────────────────────────────────────────────────────────────────
  // IN PARTITA: perpendicolare al tavolo (a picco), come 8 Ball Pool su monitor
  // touch. L'asse lungo del tavolo (x, 10 unità) orizzontale → up lungo -Z.
  // Il tavolo-mockup misura TABLE_PLANE_W×TABLE_PLANE_H in mondo; la telecamera a
  // picco calcola l'altezza che lo fa entrare TUTTO (sponde corte comprese) a
  // QUALUNQUE aspect del riquadro → niente più bordi tagliati su schermi non-16:9.
  const TABLE_PLANE_W = 1536 * (9.32 / 1355); // ≈10.56 (larghezza mockup in mondo)
  const TABLE_PLANE_H = 1024 * (9.32 / 1355); // ≈7.04 (altezza mockup in mondo)
  // FOV STRETTO in partita → prospettiva quasi nulla: il tavolo si legge PIATTO
  // (2D) mentre si mira (richiesta Andrea 2026-12-29). Il 3D vero resta alla
  // MOVIOLA, che alza il FOV (applyCinemaCamera) per la camera che insegue la palla.
  const GAME_FOV = 8;
  const CINEMA_FOV = 42;
  const camera = new THREE.PerspectiveCamera(GAME_FOV, 16 / 9, 0.05, 100);
  camera.up.set(0, 0, -1);
  const gameCameraPose = () => {
    const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
    const aspect = camera.aspect || 16 / 9;
    const margin = 1.05; // un filo d'aria attorno al tavolo
    const t = 2 * Math.tan(halfFov);
    const yForH = (TABLE_PLANE_H * margin) / t;        // per far entrare l'altezza
    const yForW = (TABLE_PLANE_W * margin) / aspect / t; // per far entrare la larghezza
    return {
      pos: new THREE.Vector3(0, Math.max(yForH, yForW), 0),
      target: new THREE.Vector3(0, 0, 0),
    };
  };
  // GIOCO (aim/strike/anim): FOV stretto a picco → 2D piatto, nessun rilievo 3D.
  // A FOV 8 la camera sta MOLTO in alto: near/far stretti attorno al tavolo per
  // la precisione di profondità (niente z-fighting bilie/sponde).
  const applyGameCamera = () => {
    camera.fov = GAME_FOV;
    camera.up.set(0, 0, -1);
    const gp = gameCameraPose(); // usa camera.fov (già GAME_FOV)
    camera.position.copy(gp.pos);
    const dist = gp.pos.y;
    camera.near = Math.max(0.05, dist * 0.55);
    camera.far = dist * 1.6;
    camera.updateProjectionMatrix();
    camera.lookAt(gp.target);
  };
  // MOVIOLA: FOV ampio + up verticale → la cornice 3D (rail, castings) si vede.
  const applyCinemaCamera = () => {
    camera.fov = CINEMA_FOV;
    camera.up.set(0, 1, 0);
    camera.near = 0.05;
    camera.far = 100;
    camera.updateProjectionMatrix();
  };
  applyGameCamera(); // posa iniziale: GIOCO 2D piatto

  // ── Luci: SALA CALDA ILLUMINATA (ancora: Pure Pool Pro, non un vuoto nero).
  // Ambiente caldo di base (la stanza è viva), poi lampada calata sul tavolo
  // che lo fa risaltare, key radente per il rilievo di sponde e cornice.
  // LUCE OMOGENEA: l'ambiente (uguale da ogni direzione) domina → il feltro è
  // dello STESSO verde dai bordi al centro, senza pozze. Le direzionali sotto
  // sono tenui e servono solo alle ombre morbide delle bilie.
  scene.add(new THREE.AmbientLight(0xfff2e0, 1.35));
  scene.add(new THREE.HemisphereLight(0xfff4e4, 0x2a211a, 0.45));

  // VISTA A PICCO: illuminazione PIATTA e UNIFORME (stile 8 Ball Pool). Una
  // DIREZIONALE dall'alto (raggi paralleli → nessuna pozza di luce come faceva
  // lo spotlight) illumina tutto il feltro in modo even e proietta le ombre
  // morbide delle bilie. Il feltro resta leggibile dai bordi al centro.
  const lamp = new THREE.DirectionalLight(0xfff0d6, 0.45);
  lamp.position.set(0.6, 16, 0.4);
  lamp.target.position.set(0, 0, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.near = 1;
  lamp.shadow.camera.far = 24;
  lamp.shadow.camera.left = -6;
  lamp.shadow.camera.right = 6;
  lamp.shadow.camera.top = 3.5;
  lamp.shadow.camera.bottom = -3.5;
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.04;
  scene.add(lamp);
  scene.add(lamp.target);

  // Key calda radente (rilievo di sponde e cornice) + fill caldo morbido.
  const key = new THREE.DirectionalLight(0xffe4b8, 0.3);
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
  key.shadow.normalBias = 0.18;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffd8a8, 0.5);
  fill.position.set(-4, 5, -4);
  scene.add(fill);

  // ── Tavolo ────────────────────────────────────────────────────────────────
  const tableGroup = new THREE.Group();
  scene.add(tableGroup);

  // Buche SEMPRE visibili: stanno fuori dal tavolo procedurale (che viene
  // nascosto dal modello Rodin), così i fori che il giocatore vede e mira sono
  // ESATTAMENTE quelli della fisica, sopra il modello. Allineamento garantito.
  const pocketMarkers = new THREE.Group();
  scene.add(pocketMarkers);

  // NOTA TAVOLO DI GIOCO (vista a picco): si usa il tavolo PROCEDURALE qui sotto,
  // costruito ESATTAMENTE sulla fisica (letto 10×5, sponde, buche ai nasi) e con
  // texture fotoreali vere (feltro + legno). È l'unico modo per avere le buche
  // allineate al 100%. Il modello Rodin (table.glb) è UN SOLO mesh ~1.6:1 (non
  // 2:1 regolamentare): forzarlo al campo 2:1 distorce le buche in ellissi e non
  // le allinea mai → lo teniamo per lo SFONDO ANGOLATO della lobby
  // (BiliardoModelViewer), non per il gioco.

  const playHalfWW = halfW * WORLD_SCALE; // 5.0
  const playHalfHW = halfH * WORLD_SCALE; // 2.5
  const cushionW = CUSHION * WORLD_SCALE; // 0.34

  // Texture fotoreali generate (feltro + legno veri): sostituiscono le procedurali.
  const tl = new THREE.TextureLoader();
  const feltTex = tl.load(`${import.meta.env.BASE_URL}biliardo/tex/felt.jpg`);
  feltTex.wrapS = feltTex.wrapT = THREE.RepeatWrapping;
  feltTex.repeat.set(2, 1);
  feltTex.colorSpace = THREE.SRGBColorSpace;
  feltTex.anisotropy = 16;
  feltTex.minFilter = THREE.LinearMipmapLinearFilter;
  feltTex.generateMipmaps = true;
  const woodTex = tl.load(`${import.meta.env.BASE_URL}biliardo/tex/wood.jpg`);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.repeat.set(5, 1);
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.anisotropy = 16;

  // letto in feltro: NON illuminato (MeshBasic) → verde IDENTICO su tutto il
  // piano, dai bordi al centro, senza pozze né sheen (richiesta: "illuminazione
  // omogenea"). Le ombre delle bilie arrivano da un piano cattura-ombre sopra.
  const clothMat = new THREE.MeshBasicMaterial({ map: feltTex });
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(playHalfWW * 2, 0.12, playHalfHW * 2),
    clothMat,
  );
  bed.position.y = -0.06;
  tableGroup.add(bed);
  // piano trasparente che riceve SOLO le ombre delle bilie (le appoggia al
  // feltro senza scurirlo in modo disomogeneo).
  const shadowCatcher = new THREE.Mesh(
    new THREE.PlaneGeometry(playHalfWW * 2, playHalfHW * 2),
    new THREE.ShadowMaterial({ opacity: 0.28 }),
  );
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.y = 0.002;
  shadowCatcher.receiveShadow = true;
  tableGroup.add(shadowCatcher);

  // cornice in legno attorno al letto
  // legno della cornice: verniciato lucido → clearcoat
  const woodMat = new THREE.MeshPhysicalMaterial({
    map: woodTex,
    color: new THREE.Color(theme.legno),
    emissive: new THREE.Color(theme.legno).multiplyScalar(0.5), // apron legno sempre leggibile
    emissiveMap: woodTex,
    roughness: 0.4,
    metalness: 0.0,
    clearcoat: 0.8,
    clearcoatRoughness: 0.22,
  });
  const frameOuterX = playHalfWW + cushionW + 0.35;
  const frameOuterZ = playHalfHW + cushionW + 0.35;
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(frameOuterX * 2, 0.34, frameOuterZ * 2),
    woodMat,
  );
  // la cima dell'apron sta SOTTO la superficie del feltro (−0.07 < 0): così il
  // legno NON copre il panno (bug "tavolo nero": la cima a y=0 occludeva il letto).
  frame.position.y = -0.24;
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
  const trimY = BALL_R_W * 1.875 + 0.008; // intarsio oro sulla CIMA del rail rialzato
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
    emissive: new THREE.Color(theme.sponda).multiplyScalar(0.45), // sponde verdi sempre leggibili
    roughness: 0.8,
    metalness: 0.0,
  });
  const cushionH = BALL_R_W * 1.5;
  // buche più strette (richiesta "troppo grandi"): DEVE coincidere con BUCA_MUL
  // di engine.ts, così il foro/apertura visivi = la cattura reale.
  const BUCA_MUL = 0.8;
  const pocketRWv = POCKET_R * WORLD_SCALE * BUCA_MUL;
  const pocketGapW = pocketRWv * 2.0; // apertura alle buche (un filo > diametro del foro)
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
  // LINEA DEI NASI = dove la fisica rimbalza E dove stanno le buche: ±(halfW-CUSHION)
  // in mondo = playHalfWW - cushionW. Le sponde vanno QUI, non sul bordo del feltro,
  // così le aperture coincidono con i fori (bug "buche storte/non centrate").
  const noseX = playHalfWW - cushionW; // 4.66
  const noseZ = playHalfHW - cushionW; // 2.16
  // due sponde lunghe (sopra/sotto), ciascuna spezzata in 2 dalla buca centrale.
  // Segmento d'angolo→centro: da (-noseX+gap/2) a (-gap/2) → centro -noseX/2, lung. noseX-gap.
  const longSeg = noseX - pocketGapW;
  for (const sz of [-1, 1]) {
    const z = sz * (noseZ + railThick / 2);
    addCushion(-noseX / 2, z, longSeg, railThick);
    addCushion(noseX / 2, z, longSeg, railThick);
  }
  // sponde corte sinistra/destra (un segmento, interrotto solo dalle buche d'angolo):
  // da (-noseZ+gap/2) a (+noseZ-gap/2) → centro 0, lunghezza 2*noseZ-gap.
  for (const sx of [-1, 1]) {
    const x = sx * (noseX + railThick / 2);
    addCushion(x, 0, railThick, 2 * noseZ - pocketGapW);
  }

  // ── GANASCE angolate: a ogni bocca le sponde si aprono a imbuto verso il foro.
  // Agli angoli = canale diagonale a 45°; ai lati = una V. Danno alla buca la
  // forma vera "da sala", non due teste tozze con un buco in mezzo.
  const SQ = Math.SQRT1_2; // cos45 = sin45
  const jawLen = pocketGapW * 0.8;
  const addJaw = (ix: number, iz: number, dx: number, dz: number) => {
    // ix,iz = estremo INTERNO (attaccato alla testa della sponda); dx,dz = verso
    const jaw = new THREE.Mesh(
      new THREE.BoxGeometry(jawLen, cushionH, railThick * 0.95),
      cushionMat,
    );
    jaw.position.set(ix + dx * jawLen * 0.5, cushionH / 2, iz + dz * jawLen * 0.5);
    jaw.rotation.y = Math.atan2(-dz, dx);
    jaw.castShadow = true;
    jaw.receiveShadow = true;
    tableGroup.add(jaw);
  };
  // buche d'angolo: due ganasce parallele lungo la diagonale (sx,sz)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      addJaw(sx * (noseX - pocketGapW / 2), sz * noseZ, sx * SQ, sz * SQ); // testa sponda lunga
      addJaw(sx * noseX, sz * (noseZ - pocketGapW / 2), sx * SQ, sz * SQ); // testa sponda corta
    }
  }
  // buche centrali (lato lungo, x≈0): due ganasce a V che si aprono verso il campo
  for (const sz of [-1, 1] as const) {
    addJaw(-pocketGapW / 2, sz * noseZ, -SQ, sz * SQ);
    addJaw(pocketGapW / 2, sz * noseZ, SQ, sz * SQ);
  }

  // ── CORNICE PREMIUM: rail rialzato con bevel + castings in ottone ────────
  //  "bordi esterni molto più curati" (Andrea 2026-12-29). Legno scolpito sul
  //  bordo ESTERNO (dal bordo del feltro verso fuori): un rail rialzato con
  //  cima smussata che cattura la key calda radente → rilievo 3D "da sala"
  //  (Pure Pool). Il foro interno sta AL bordo del feltro: lo smusso ricade sul
  //  bordo delle sponde, MAI sul campo visibile (dentro i nasi), così il panno
  //  non viene mai coperto (anti bug "tavolo nero"). La fisica non cambia:
  //  rimbalzi e buche restano sui nasi/POCKETS, indipendenti da questa cornice.
  const apronTopY = frame.position.y + 0.17; // cima dell'apron esistente (−0.07)
  const railTopY = cushionH * 1.25; // cima rail: appena sopra le sponde
  {
    const outX = frameOuterX, outZ = frameOuterZ;
    const inX = playHalfWW, inZ = playHalfHW; // foro interno = bordo del feltro
    const ring = new THREE.Shape();
    ring.moveTo(-outX, -outZ); ring.lineTo(outX, -outZ);
    ring.lineTo(outX, outZ); ring.lineTo(-outX, outZ);
    ring.lineTo(-outX, -outZ);
    const hole = new THREE.Path();
    hole.moveTo(-inX, -inZ); hole.lineTo(-inX, inZ);
    hole.lineTo(inX, inZ); hole.lineTo(inX, -inZ);
    hole.lineTo(-inX, -inZ);
    ring.holes.push(hole);
    const bev = 0.06;
    const railH = Math.max(0.14, railTopY - apronTopY);
    const railGeo = new THREE.ExtrudeGeometry(ring, {
      depth: Math.max(0.02, railH - bev), bevelEnabled: true,
      bevelThickness: bev, bevelSize: bev, bevelSegments: 2, steps: 1, curveSegments: 1,
    });
    railGeo.rotateX(-Math.PI / 2); // estrude lungo +Y
    const rail = new THREE.Mesh(railGeo, woodMat);
    rail.position.y = apronTopY; // base sull'apron, cima ≈ railTopY
    rail.castShadow = true;
    rail.receiveShadow = true;
    tableGroup.add(rail);

    // castings in ottone: 4 angoli + 2 buche centrali (dettaglio del corpo)
    const castMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.trim), roughness: 0.26, metalness: 0.95,
    });
    const capY = railTopY + 0.004;
    const capW = cushionW * 1.5;
    const cornerGeo = new THREE.BoxGeometry(capW, 0.05, capW);
    for (const sx of [-1, 1] as const) for (const sz of [-1, 1] as const) {
      const cap = new THREE.Mesh(cornerGeo, castMat);
      cap.position.set(sx * (outX - capW * 0.44), capY, sz * (outZ - capW * 0.44));
      cap.castShadow = true;
      tableGroup.add(cap);
    }
    const sideGeo = new THREE.BoxGeometry(capW * 1.3, 0.05, cushionW * 0.95);
    for (const sz of [-1, 1] as const) {
      const cap = new THREE.Mesh(sideGeo, castMat);
      cap.position.set(0, capY, sz * (outZ - cushionW * 0.5));
      cap.castShadow = true;
      tableGroup.add(cap);
    }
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
  const pocketRW = POCKET_R * WORLD_SCALE * BUCA_MUL; // raggio di CATTURA (fisica)
  const holeRW = pocketRW * 1.08; // foro visivo ~ cattura (pulito, non gigante)
  // CUOIO della buca: bordo in rilievo (toro schiacciato) che incornicia il foro
  // e COPRE le teste tozze delle sponde → la buca sembra vera, non un adesivo
  // nero piatto sul feltro (feedback: "sembrano adesivi").
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x17100a,
    roughness: 0.5,
    metalness: 0.08,
    envMapIntensity: 0.7,
  });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 1 });
  for (const p of pockets()) {
    const w = toWorld(p.x, p.y, 0);
    pocketsWorld.push(w.clone());
    // anello di cuoio in rilievo (il "bumper" della buca): preso dalla luce della
    // sala, dà un filo di lucido in cima → legge come pelle, non come disco piatto
    const cap = new THREE.Mesh(
      new THREE.TorusGeometry(holeRW * 0.98, holeRW * 0.46, 16, 30),
      leatherMat,
    );
    cap.rotation.x = Math.PI / 2;
    cap.position.set(w.x, cushionH * 0.42, w.z);
    cap.castShadow = true;
    cap.receiveShadow = true;
    pocketMarkers.add(cap);
    // foro scuro netto, appena sotto il bordo del cuoio
    const hole = new THREE.Mesh(new THREE.CircleGeometry(holeRW * 1.02, 32), pocketMat);
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(w.x, cushionH * 0.18, w.z);
    pocketMarkers.add(hole);
    // gola verticale sotto il foro (profondità)
    const liner = new THREE.Mesh(
      new THREE.CylinderGeometry(holeRW * 1.02, holeRW * 0.72, BALL_R_W * 2.4, 24, 1, true),
      linerMat,
    );
    liner.position.set(w.x, cushionH * 0.18 - BALL_R_W * 1.2, w.z);
    pocketMarkers.add(liner);
    // sacca (cono sotto il piano)
    const net = new THREE.Mesh(
      new THREE.ConeGeometry(holeRW * 0.95, pocketRW * 2.4, 18, 1, true),
      netMat,
    );
    net.position.set(w.x, cushionH * 0.18 - BALL_R_W * 2.6, w.z);
    pocketMarkers.add(net);
  }

  // ── TAVOLO = IL MOCKUP (mockup-replica) ─────────────────────────────────────
  // Il tavolo È il mockup fotoreale public/biliardo/tavolo.png usato come piano-
  // texture. Nascondo TUTTA la geometria procedurale qui sopra (feltro, sponde,
  // ganasce, buche, legno, oro): la "pittura" è il tavolo, il 3D vivo (palline,
  // stecca, mira, ombre) ci sta SOPRA. La scala è calibrata sulle 6 buche del
  // mockup (misurate: |dx|≈595.75px→|x|=4.66, |dy|≈416.75px→|z|=2.16 su 1536×1024)
  // = le 6 buche della fisica → cattura e grafica coincidono al pixel.
  tableGroup.visible = false;
  pocketMarkers.visible = false;
  const mockGroup = new THREE.Group();
  scene.add(mockGroup);
  const MOCK_W = 1536, MOCK_H = 1024;
  // Misure della SUPERFICIE DI GIOCO nel mockup (px) e del CAMPO FISICO (mondo).
  const PLAY_W_PX = 1355, PLAY_H_PX = 662; // 2.05:1 (tavolo ~2:1)
  const PLAY_CX = 767, PLAY_CY = 491;      // centro superficie di gioco
  const NOSE_W = 2 * 4.66;                  // larghezza campo fisico (sponde) = 9.32
  // SCALA UNIFORME (uguale su X e Z) → il mockup NON si schiaccia. Aggancio la
  // larghezza di gioco al campo fisico; l'immagine resta nelle sue proporzioni 3:2.
  const MK = NOSE_W / PLAY_W_PX;
  void PLAY_H_PX;
  const mockImg = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}biliardo/tavolo.png`);
  mockImg.colorSpace = THREE.SRGBColorSpace;
  mockImg.anisotropy = 16;
  const mockTop = new THREE.Mesh(
    new THREE.PlaneGeometry(MOCK_W * MK, MOCK_H * MK),
    new THREE.MeshBasicMaterial({ map: mockImg }), // non illuminato: resa = mockup
  );
  mockTop.rotation.x = -Math.PI / 2;
  mockTop.position.set((MOCK_W / 2 - PLAY_CX) * MK, 0, (MOCK_H / 2 - PLAY_CY) * MK);
  mockGroup.add(mockTop);
  // piano cattura-ombre: appoggia le ombre delle bilie sul panno del mockup
  const mockShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(MOCK_W * MK, MOCK_H * MK),
    new THREE.ShadowMaterial({ opacity: 0.3 }),
  );
  mockShadow.rotation.x = -Math.PI / 2;
  mockShadow.position.y = 0.004;
  mockShadow.receiveShadow = true;
  mockGroup.add(mockShadow);
  // sfondo = velluto verde scuro del mockup (attorno al tavolo nella vista a picco)
  scene.background = new THREE.Color(0x12241a);

  // ── Palline ────────────────────────────────────────────────────────────────
  const ballMeshes = new Map<number, THREE.Mesh>();
  const ballGeo = new THREE.SphereGeometry(BALL_R_W, 48, 48);
  for (let n = 0; n <= 15; n++) {
    const mat = new THREE.MeshPhysicalMaterial({
      map: ballTexture(n),
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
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

  // ── Linee di mira ──────────────────────────────────────────────────────────
  // BIANCA (il "pallino") → linea TRATTEGGIATA: dove andrà la biglia bianca.
  const cueMat = new THREE.LineDashedMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    dashSize: BALL_R_W * 0.9,
    gapSize: BALL_R_W * 0.7,
  });
  const cueGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const cueLine = new THREE.Line(cueGeom, cueMat);
  cueLine.renderOrder = 10;
  cueLine.visible = false;
  scene.add(cueLine);

  // COLPITA (la palla che sto per colpire) → linea CONTINUA: dove andrà lei.
  const aimMat = new THREE.LineBasicMaterial({
    color: 0xffe08a,
    transparent: true,
    opacity: 0.92,
  });
  const aimGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const aimLine = new THREE.Line(aimGeom, aimMat);
  aimLine.renderOrder = 11;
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

  // ── Postprocessing: compositore con bloom (accende oro, cuoio, highlight) ──
  // Il bloom è tenue e a soglia alta: fa brillare i metalli e i punti speculari
  // delle bilie senza slavare il resto. Tone mapping ACES applicato da OutputPass.
  const startSize = renderer.getSize(new THREE.Vector2());
  // Render target HDR (HalfFloat): senza, il gradiente morbido di luce sul panno
  // viene quantizzato a 8 bit → bande orizzontali. Con HalfFloat la sfumatura è pulita.
  const composerRT = new THREE.WebGLRenderTarget(
    Math.max(2, startSize.x), Math.max(2, startSize.y),
    { type: THREE.HalfFloatType },
  );
  const composer = new EffectComposer(renderer, composerRT);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(startSize.x || 1920, startSize.y || 1080),
    0.12, // forza (leggera: niente blowout a picco)
    0.6, // raggio
    1.1, // soglia ALTA: solo oro/cuoio/riflessi bilie fioriscono, MAI il feltro
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ── API ──────────────────────────────────────────────────────────────────
  const setSize = (w: number, h: number) => {
    const ww = Math.max(1, Math.floor(w));
    const hh = Math.max(1, Math.floor(h));
    camera.aspect = ww / hh;
    camera.updateProjectionMatrix();
    // riadatta l'altezza della camera al nuovo aspect, così il tavolo intero
    // (sponde corte comprese) resta sempre inquadrato. La moviola, se attiva,
    // riprende il controllo al frame successivo.
    const gp = gameCameraPose();
    camera.position.copy(gp.pos);
    camera.lookAt(gp.target);
    renderer.setSize(ww, hh, true);
    composer.setSize(ww, hh);
    bloom.setSize(ww, hh);
  };

  const render = () => composer.render();

  const dispose = () => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    composer.dispose();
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
    cueLine,
    ghostBall,
    pocketsWorld,
    toWorld,
    gameCameraPose,
    applyGameCamera,
    applyCinemaCamera,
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
  // raggi ~1.4× dell'originale: la stecca si LEGGE dall'alto (richiesta "più evidente").
  const butt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.063, len * 0.45, 20),
    new THREE.MeshStandardMaterial({ color: 0x3a1d10, roughness: 0.45, metalness: 0.12 }),
  );
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.042, len * 0.55, 20),
    new THREE.MeshStandardMaterial({ color: 0xd9c08a, roughness: 0.35, metalness: 0.05 }),
  );
  const ferrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.025, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.25, metalness: 0.0 }),
  );
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.021, 0.022, 0.04, 16),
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
