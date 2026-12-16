/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */
// Visualizzatore usa-e-getta per giudicare i modelli 3D Rodin (tavolo + stecca)
// prima dell'integrazione nella scena fisica. Rotta: /biliardo-viewer
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export default function BiliardoModelViewer() {
  const ref = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Carico i modelli…");

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const w = host.clientWidth || 1280;
    const h = host.clientHeight || 720;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#12100c");
    const pmrem = new THREE.PMREMGenerator(renderer);
    new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}biliardo/hall.jpg`, (hall) => {
      hall.mapping = THREE.EquirectangularReflectionMapping;
      hall.colorSpace = THREE.SRGBColorSpace;
      scene.environment = pmrem.fromEquirectangular(hall).texture;
      scene.background = hall;
      scene.backgroundBlurriness = 0.3;
      scene.backgroundIntensity = 0.7;
    });

    // Vista dall'alto inclinata, stile 8 Ball Pool (gioco su monitor touch)
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 200);
    camera.position.set(0, 3.4, 2.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = false;
    controls.target.set(0, 0.35, 0);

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
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.8, 0.85));
    composer.addPass(new OutputPass());

    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath(`${import.meta.env.BASE_URL}biliardo/draco/`);
    loader.setDRACOLoader(draco);
    const frame = (obj: THREE.Object3D, targetSize: number, atX: number, onFloor: boolean) => {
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
        if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
      });
    };

    loader.load(
      `${import.meta.env.BASE_URL}biliardo/models/table.glb`,
      (g) => { frame(g.scene, 3.0, 0, true); scene.add(g.scene); setStatus("Tavolo caricato"); },
      undefined,
      (e) => setStatus("Errore tavolo: " + (e as Error).message),
    );
    loader.load(
      `${import.meta.env.BASE_URL}biliardo/models/cue.glb`,
      (g) => { frame(g.scene, 3.2, 3.0, false); g.scene.position.y = 1.4; scene.add(g.scene); },
      undefined,
      () => {},
    );

    let raf = 0;
    const loop = () => { controls.update(); composer.render(); raf = requestAnimationFrame(loop); };
    loop();

    const onResize = () => {
      const ww = host.clientWidth, hh = host.clientHeight;
      renderer.setSize(ww, hh); composer.setSize(ww, hh);
      camera.aspect = ww / hh; camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      host.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#12100c" }}>
      <div ref={ref} style={{ position: "absolute", inset: 0 }} />
      <div style={{ position: "absolute", top: 12, left: 12, color: "#e9d9b8", font: "14px ui-sans-serif", background: "rgba(0,0,0,.4)", padding: "6px 12px", borderRadius: 8 }}>
        Modelli Rodin — {status} · trascina per ruotare
      </div>
    </div>
  );
}
