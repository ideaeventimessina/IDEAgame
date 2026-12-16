# Ricetta "Arcade pulito" — Sport Arena (rif. Nintendo Switch Sports)

Come portare un gioco Three.js di Sport Arena dallo stile "notturno/scuro" allo stile
**arcade pulito**: giornata limpida, colori vivi, superfici pulite, ombre soffici.
Template di riferimento gia' convertito: `giochi/calcio/index.html`. Gli altri 5 seguono
questi passi (i valori numerici sono punti di partenza, si tarano a occhio per gioco).

## 1. Renderer (invariato rispetto al setup gia' presente)
```js
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // ombre morbide
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // tono cinematografico
renderer.toneMappingExposure = 1.0;                 // scena gia' chiara: niente boost
```

## 2. Cielo e nebbia chiari (niente fondo nero)
Gradiente azzurro->bianco come `scene.background` (texture canvas 16x256, `SRGBColorSpace`),
e una nebbia **chiara e lontana** dello stesso colore dell'orizzonte: fa sparire i bordi
del mondo in modo arioso invece che nel buio.
```js
scena.background = cieloArcade();                    // azzurro in alto, bianco all'orizzonte
scena.fog = new THREE.Fog(0xe6f4ff, 34, 72);         // chiara, inizia oltre il campo
```

## 3. Luce: IBL morbida + cielo/terreno + sole
Tre sorgenti, nessun faretto notturno:
```js
// a) IBL da RoomEnvironment: riflesso tenue e uniforme = "plastica premium"
const pmrem = new THREE.PMREMGenerator(renderer);
scena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scena.environmentIntensity = 0.55;
pmrem.dispose();

// b) HemisphereLight: riempie le ombre di azzurro (alto) e verde erba (basso), mai nero
scena.add(new THREE.HemisphereLight(0xdcf1ff, 0x59963f, 1.15));

// c) Sole: key calda, ombre soffici (il blur lo da' gia' PCFSoft)
const sole = new THREE.DirectionalLight(0xfff1d6, 2.2);
sole.position.set(-9, 18, 10);
sole.castShadow = true;
sole.shadow.mapSize.set(2048, 2048);
sole.shadow.bias = -0.0006; sole.shadow.normalBias = 0.02; // niente acne/peter-panning
scena.add(sole, sole.target);
```
Import richiesto (gia' self-hostato, niente CDN):
`import { RoomEnvironment } from '/sport-arena/vendor/three/jsm/environments/RoomEnvironment.js';`

## 4. Materiali vivaci e puliti
- Texture dei colori (campo, ecc.): **imposta sempre** `tex.colorSpace = THREE.SRGBColorSpace`
  cosi' i colori escono come li hai scelti; aggiungi `anisotropy` per linee nette in prospettiva.
- Campo: verdi brillanti alternati (`#36b259`/`#2ea24e`), linee bianco pieno `rgba(255,255,255,.96)`,
  materiale `roughness 0.82, metalness 0`.
- Contorno (apron): prato chiaro `0x8fd98a`, non piu' nero: riempie oltre il campo.
- Elementi vari (tribune, ecc.): toni chiari e puliti, `metalness 0`.
- Palla/oggetto: in pieno giorno **abbassa l'emissive** (0.5 -> ~0.12) e il bagliore sprite
  (opacity ~0.3): deve brillare appena, non fare da lampada notturna.

## 5. HUD e veli chiari
- Fondo `body` e veli (`.velo`) con gradiente azzurro->bianco, non radiale nero.
- Testo su chiaro: inchiostro scuro `#0b2a3a`, accento brand `#0e8bb0`; bottoni a pillola
  (`border-radius:999px`) con ombra morbida. Niente testo chiaro "invisibile" su fondo chiaro.

## 6. Regole ferree da non rompere
- **Three self-hostato**, mai CDN (importmap -> `/sport-arena/vendor/three/...`).
- **Una schermata, no scroll** (`overflow:hidden`, canvas `inset:0`).
- Niente emoji come contenuto.
- La **logica di gioco/fisica non si tocca**: qui cambia solo il look (luci, materiali, cielo, HUD).

## 7. Bloom (il "pop" da Switch Sports) — ora disponibile
I moduli postprocessing sono stati vendorizzati (three r160, `vendor/three/jsm/postprocessing/`
+ `shaders/`). Catena: RenderPass -> UnrealBloom -> OutputPass (il tone-map ACES passa qui).
```js
import { EffectComposer } from '/sport-arena/vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass }     from '/sport-arena/vendor/three/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '/sport-arena/vendor/three/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass }      from '/sport-arena/vendor/three/jsm/postprocessing/OutputPass.js';
// dopo scena+camera+renderer:
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scena, camera));
// forza BASSA e soglia ALTA: in pieno giorno brilla solo linee/cielo/lucido, non slava
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.5, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
composer.setSize(innerWidth, innerHeight);
// nel loop: composer.render()  (al posto di renderer.render)
// nel resize: composer.setSize(innerWidth, innerHeight)
```

## Stato
- `calcio`: convertito + **bloom cablato**, verificato a schermo (start + gameplay, nessun errore console).
- Da fare con la STESSA ricetta (incluso bloom §7): `padel`, `basket`, `nuoto`, `equitazione`, `ostacoli`.
- Texture AI (erba/superfici fotoreali, stile VLG): disponibili se si vuole più ricchezza di
  superficie, ma per l'arcade pulito le texture procedurali crisp sono spesso preferibili.
