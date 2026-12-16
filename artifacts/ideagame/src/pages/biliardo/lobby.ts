/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * SCENA LOBBY del biliardo flagship: la VISTA ANGOLATA (3/4) usata come SFONDO
 * della schermata d'avvio, prima della partita. Riusa l'impostazione del
 * BiliardoModelViewer — tavolo Rodin (table.glb) + stecca (cue.glb) compressi
 * DRACO, `hall.jpg` come ambiente equirettangolare, bloom tenue — con una
 * lenta orbita automatica che dà vita alla scena mentre l'overlay HTML mostra
 * i bottoni di scelta modalità.
 *
 * NON usa la fisica né le buche allineate: è puro arredo per la lobby. Il
 * tavolo Rodin è un singolo mesh ~1.6:1 (non 2:1 regolamentare), perciò resta
 * confinato qui e NON entra mai nel gioco a picco (vedi note in scene.ts).
 *
 * Espone solo `dispose()`: il loop rAF, il resize e tutte le risorse GPU vivono
 * dentro e vengono liberati alla smontatura (passaggio lobby → gioco).
 */

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export interface LobbyScene {
  dispose(): void;
}

/** Monta la scena-vetrina angolata dentro `container`. */
export function createLobbyScene(container: HTMLElement): LobbyScene {
  const w0 = container.clientWidth || window.innerWidth || 1280;
  const h0 = container.clientHeight || window.innerHeight || 720;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w0, h0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#12100c");
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const texLoader = new THREE.TextureLoader();
  texLoader.load(`${import.meta.env.BASE_URL}biliardo/hall.jpg`, (hall) => {
    hall.mapping = THREE.EquirectangularReflectionMapping;
    hall.colorSpace = THREE.SRGBColorSpace;
    scene.environment = pmrem.fromEquirectangular(hall).texture;
    scene.background = hall;
    scene.backgroundBlurriness = 0.3;
    scene.backgroundIntensity = 0.75;
  });

  // Camera a 3/4, come il viewer: inquadratura angolata del tavolo.
  const camera = new THREE.PerspectiveCamera(38, w0 / h0, 0.05, 200);
  const camTarget = new THREE.Vector3(0, 0.35, 0);
  const camRadius = 4.1;
  const camHeight = 3.4;
  camera.position.set(0, camHeight, camRadius);
  camera.lookAt(camTarget);

  scene.add(new THREE.AmbientLight(0xffe8cc, 0.5));
  const key = new THREE.DirectionalLight(0xffe4b8, 2.0);
  key.position.set(4, 7, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.5);
  fill.position.set(-4, 3, -2);
  scene.add(fill);

  // pavimento ricevi-ombra invisibile
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ opacity: 0.35 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w0, h0), 0.35, 0.8, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env.BASE_URL}biliardo/draco/`);
  loader.setDRACOLoader(draco);

  const frame = (
    obj: THREE.Object3D,
    targetSize: number,
    atX: number,
    onFloor: boolean,
  ) => {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const s = targetSize / maxDim;
    obj.scale.setScalar(s);
    obj.position.sub(center.multiplyScalar(s));
    if (onFloor) {
      const b2 = new THREE.Box3().setFromObject(obj);
      obj.position.y -= b2.min.y;
    }
    obj.position.x += atX;
    obj.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
  };

  let disposed = false;
  loader.load(`${import.meta.env.BASE_URL}biliardo/models/table.glb`, (g) => {
    if (disposed) return;
    frame(g.scene, 3.0, 0, true);
    scene.add(g.scene);
  });
  loader.load(`${import.meta.env.BASE_URL}biliardo/models/cue.glb`, (g) => {
    if (disposed) return;
    frame(g.scene, 3.2, 2.6, false);
    g.scene.position.y = 1.25;
    g.scene.rotation.y = 0.35;
    scene.add(g.scene);
  });

  // lenta orbita automatica: la scena "respira" sotto l'overlay.
  const clock = new THREE.Clock();
  let raf = 0;
  const loop = () => {
    const t = clock.getElapsedTime();
    const ang = t * 0.12; // giro lentissimo
    camera.position.set(
      Math.sin(ang) * camRadius,
      camHeight + Math.sin(t * 0.25) * 0.18,
      Math.cos(ang) * camRadius,
    );
    camera.lookAt(camTarget);
    composer.render();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const onResize = () => {
    const ww = container.clientWidth || window.innerWidth;
    const hh = container.clientHeight || window.innerHeight;
    renderer.setSize(ww, hh);
    composer.setSize(ww, hh);
    bloom.setSize(ww, hh);
    camera.aspect = ww / hh;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", onResize);
  const ro = new ResizeObserver(onResize);
  ro.observe(container);

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = (m as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
      composer.dispose();
      pmrem.dispose();
      draco.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
