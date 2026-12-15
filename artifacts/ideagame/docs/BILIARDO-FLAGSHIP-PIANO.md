<!-- Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M -->
# BILIARDO FLAGSHIP — Direzione tecnica e piano (per approvazione)

> Documento di PIANO. Non costruisce niente. Raccomanda il motore, l'architettura e il
> piano per i requisiti wow. Decide Andrea. Obiettivo emotivo: impressionare il padre di
> Andrea, appassionato 8-ball e avaro di complimenti.

## 0. Cosa esiste già (evidenze)

**Sorgente 1 — Godot 4.5 (clone, solo lettura `scratchpad/recon/biliardo/`)**
- `scripts/fisica.gd` (443 righe): fisica di **corpo rigido VERA**, non curve approssimate.
  - Spin 3 assi reale (wx/wy orizzontale rotolamento/strisciamento, wz verticale = effetto/inglese).
  - Attrito di Coulomb: strisciamento → rotolamento con tasso di slip (7/2)·a derivato correttamente,
    sfera piena I=(2/5)mR² (la massa si semplifica).
  - Panno "caldo/veloce" = modulazione reale della resistenza al rotolamento (`rotolamento_per_temperatura`).
  - Sponde con english che devia l'angolo + perdita tangenziale (non specchio perfetto).
  - "Throw" pallina-pallina (attrito al contatto devia la bilia colpita).
  - Colpo di stecca via impulso-momento vero: punto di battuta c=R·(-a·sinθ, a·cosθ, b), ω=(c×J)/I —
    segue/retro/laterale tutti derivati, verificati empiricamente (`test_fisica_effetto.gd`).
  - Anteprima traiettoria = **stesso** motore su cloni → la linea di mira è identica al tiro reale.
  - **DECISIVO**: `fisica.gd` non usa NIENTE di Godot. Solo `Vector2`/`Array`/`Dictionary` (dati puri).
    È matematica pura → port a TypeScript meccanico e a basso rischio.
- `scripts/tavolo_3d.gd` (1535 righe): gameplay 8-ball completo (gruppi, falli, bilia-in-mano), 12 temi,
  HUD, stecca, guida di mira, anello fantasma. **Camera FISSA quasi-dall'alto** (fov 42). La caduta in
  buca è un tween di 0.22s (scala giù + scende). **La MOVIOLA 360° NON esiste** — va costruita comunque.
- Build web: WASM **38MB** + pck **9.5MB** ≈ **47MB**. ART.md = contratto visivo "calore", circolo di
  paese caldo/signorile, oro scolpito, anti-neon-casinò.

**Sorgente 2 — Three.js casinò (nel monorepo, già integrato)**
- `artifacts/ideagame/src/pages/GestioneBiliardo.tsx` (535 righe): Three.js 0.160 reale — bilie
  MeshPhysicalMaterial clearcoat, PMREM/RoomEnvironment, ACESFilmic, ombre soffici; camera ORTHO
  agganciata 1:1 ai pixel del `tavolo.png` dipinto (compositing sul mockup approvato).
- `artifacts/api-server/src/routes/gestione-casino.ts`: motore `pool` server-AUTOREVOLE (turni/identità/fish),
  telefono + monitor 80", fish per palla + bonus rack/match, idempotenza.
- Fisica JS **APPROSSIMATA** (SPIN_FOLLOW/SIDE/CURVE euristici tarati), regole "casino veloce" semplificate.

## 1. RACCOMANDAZIONE MOTORE → **Opzione B: port della fisica Godot in TypeScript/React-Three-Fiber nel monorepo**

| Criterio wow | A) Godot WASM + bridge | B) Port TS/R3F (CONSIGLIATO) |
|---|---|---|
| Fedeltà fisica | Riusa il gioiello as-is | **Identica**: si porta `fisica.gd` (solo matematica, ~443 righe) 1:1 in TS |
| Moviola 360° | Da costruire in Godot comunque; camera fissa oggi | **Nativa**: ortho→perspective, orbita attorno alla buca; banale in Three.js |
| Dettaglio stecche/materiali | Materiali Godot, look fisso ART.md | PBR R3F (clearcoat, env, normal) già in casa; asset Blender dedicati |
| Peso/mobile (telefono controller!) | **47MB** WASM — proibitivo sul telefono | three ≈ 150KB gz + GLB compressi (Draco/KTX2) |
| Coerenza monorepo | Isola in iframe, due stack render | **Nativa** React/Vite/TS, un solo stack |
| Casinò (telefono+80", fish, server) | Bridge postMessage fragile, Godot possiede lo stato | **Riusa** l'infra `pool` esistente intatta |

**Perché B vince netto:** il valore unico del Godot è la *fisica*, ed è l'unica parte *estraibile senza
Godot* (matematica pura). Tutto il resto che servirebbe dall'opzione A (casinò telefono+80", fish,
server-autorevole, moviola, fedeltà mockup, peso mobile) è già meglio nel monorepo o va costruito
comunque. I 47MB di WASM sul *telefono-controller* e il mismatch con l'impianto casinò rendono A quasi
inaccettabile per QUESTO prodotto. B prende "il meglio dei due": fisica Godot + impianto casinò Three.js.

**Rischio chiave di B**: sostituire la fisica JS approssimata attuale con quella portata, e produrre un
tavolo 3D vero (oggi è un dipinto composito) per la moviola. Mitigato sotto.

## 2. ARCHITETTURA

```
packages/pool-physics/      (nuovo, puro TS, zero dipendenze, testabile headless)
  ├─ ball.ts                port di pallina.gd (Vec2 inline)
  ├─ physics.ts             port 1:1 di fisica.gd: step_physics, _integra_rotolamento,
  │                         collisioni, sponde, buche, applyShot (impulso-momento), anteprimaTraiettoria
  ├─ rules8ball.ts          regole dell'Americana da tavolo_3d.gd (gruppi/falli/bilia-in-mano)
  └─ __tests__/             i test Godot (test_fisica_effetto.gd ecc.) portati in Vitest = oracolo di parità

artifacts/ideagame/src/pages/GestioneBiliardo.tsx  (evoluzione)
  ├─ usa packages/pool-physics (sostituisce physStep/traceCue approssimati)
  ├─ Scena R3F: tavolo 3D vero + bilie PBR + stecca dettagliata (GLB da Blender)
  ├─ Modo GIOCO: camera quasi-overhead (fedele al mockup/ART.md)
  └─ Modo MOVIOLA: perspective chase + orbita 360° (vedi §3)

artifacts/api-server/.../gestione-casino.ts  (invariato nel contratto)
  └─ resta AUTOREVOLE su turni/identità/fish; riceve l'esito del tiro dal monitor
```

**Determinismo = chiave di tutto.** Il motore è deterministico e a timestep fisso (SUBSTEPS=4). Quindi:
- Il monitor simula il tiro, **registra la traiettoria frame-by-frame** (posizioni+rotazioni di ogni
  bilia) e la posta al server come oggi (`/pool/resolve`).
- La MOVIOLA è semplicemente il **replay di quella registrazione** con una camera diversa — nessuna
  seconda simulazione, nessun rischio di divergenza. Il telefono (fisica identica via lo stesso package)
  può mostrare l'anteprima di mira perfettamente coerente col monitor.

## 3. PIANO BUILD DEI REQUISITI WOW

**Fisica ai massimi** → è già scritta (Godot) e si porta: non si re-inventa, si TRADUCE e si blinda con i
test di parità. Panno caldo, spin 3 assi, sponde con english, throw, effetti di stecca reali: tutti dentro.

**Moviola 360° (il momento che deve far alzare il sopracciglio al padre):**
1. Durante il tiro il motore registra `frames[]` (pos+quaternione per bilia, eventi: contatti, sponde, buca).
2. A fine tiro, euristica "colpo migliore" (imbucata difficile, lunga, combo, con effetto marcato, palla 8)
   decide se lanciare la moviola.
3. Camera `PerspectiveCamera` (non più ortho): si aggancia alla bilia protagonista, la **insegue** lungo la
   sua traiettoria registrata, rallenta il tempo (0.25×–0.4×) all'avvicinarsi della buca, e fa **orbita 360°**
   attorno al punto d'imbuco mentre la bilia cade — con profondità di campo, scia/motion-trail, e la caduta
   in buca come evento 3D vero (non il tween piatto del Godot).
4. Serve un **tavolo 3D reale** (non il dipinto composito) perché la camera gira: da qui la lista asset §4.
   Il modo GIOCO può restare quasi-overhead per rispettare il mockup; la moviola sblocca il 3D pieno.
5. Libreria: camera-rig custom su `THREE.CatmullRomCurve3` per il path d'inseguimento + `damp` per le
   transizioni; opzionale postprocessing (bloom tenue sull'oro, DOF) — da tenere leggero per il monitor.

**Stecche molto dettagliate + grafica immersiva:** asset Blender dedicati (§4), materiali PBR (acero/ebano,
ghiera, cuoio della punta, intarsi oro coerenti con ART.md), illuminazione da sala (key calda ~3000K +
fill freddo basso, come ART.md). Riflessi via env map (già in uso).

## 4. ASSET 3D (Blender → GLB, Draco+KTX2 per il peso mobile)

| Asset | Dettaglio | Note produzione |
|---|---|---|
| Tavolo | letto/slate, panno con **sheen/fuzz + normal map** (non tinta piatta), sponde con profilo del naso corretto, 6 buche **con rete**, intarsio oro su legno scuro (motivo-firma ART.md) | 1 GLB; varianti tema via material swap (12 temi già definiti in `tavolo_3d.gd`) |
| Bilie | sfera + **decal numero** ad alta risoluzione, clearcoat, micro-roughness | si può evolvere dalle texture canvas attuali; 1 geo + 16 materiali |
| Stecca | asta rastremata, ghiera, **punta in cuoio**, giunto, wrap/impugnatura, calcio, intarsi; 2–3 modelli (una "di punta") | il pezzo che urla "cura"; LOD per il telefono |
| Gesso (chalk) | cubetto blu consumato | micro-prop per i primi piani/moviola |
| Triangolo | per il break / schermata racking | opzionale |

Metodo asset: skill **`mondo-3d`** + Blender MCP; fedeltà al mockup con **`mockup-replica`** per il modo
gioco; loop **visual-craft** (3 giri di screenshot guardati) + cancello **`ad-andrea-piacerebbe`** prima
di mostrare. Niente 2D piatto, niente foto stock/generate (regole globali).

## 5. RISCHI

- **R1 Parità fisica**: il port deve comportarsi identico al Godot. *Mitigazione*: portare ANCHE i test
  Godot come test di parità (oracolo); il determinismo rende il confronto esatto.
- **R2 Peso mobile**: GLB+texture possono gonfiare. *Mitigazione*: Draco/KTX2, LOD, un solo tavolo con
  material-swap, lazy-load degli asset moviola.
- **R3 Perf monitor 80"**: moviola con DOF/bloom può calare di frame. *Mitigazione*: postprocessing opzionale
  e misurato; la moviola è un replay (non sotto input), quindi può pre-renderizzare/bufferizzare.
- **R4 Fedeltà mockup vs 3D pieno**: il gioco è approvato quasi-overhead composito; il 3D vero potrebbe
  deviare. *Mitigazione*: modo-gioco resta fedele al mockup, il 3D pieno si "accende" solo in moviola.
- **R5 Doppia fisica (telefono anteprima vs monitor)**: evitata usando lo **stesso** package su entrambi.
- **R6 Regole**: oggi "casino veloce" semplificato; il flagship probabilmente vuole 8-ball vero (c'è in
  `tavolo_3d.gd`). *Da confermare con Andrea* quale set di regole per il flagship.

## 6. STIMA DI SFORZO (indicativa, agenti ECC in parallelo dove verificabile)

| Fase | Contenuto | Stima |
|---|---|---|
| F1 | Port `fisica.gd`+`pallina.gd`→`packages/pool-physics` + test di parità | 1–2 gg |
| F2 | Port regole 8-ball vere da `tavolo_3d.gd` | 1 gg |
| F3 | Innesto del package in GestioneBiliardo.tsx (sostituisce physStep/traceCue), parità telefono/monitor | 1–2 gg |
| F4 | Asset Blender (tavolo 3D, bilie, stecche di punta, rete buche) + materiali PBR | 3–5 gg |
| F5 | Modo GIOCO 3D fedele al mockup + modo MOVIOLA 360° (record/replay + camera rig) | 3–4 gg |
| F6 | Collaudo (skill `collaudo`), loop visual-craft, fish/turni live su Replit | 1–2 gg |
| **Totale** | | **~10–16 gg** uomo, comprimibile con parallelismo |

## 7. DECISIONI CHE SERVONO AD ANDREA

1. Approvare **Opzione B** (port TS/R3F).
2. Regole del flagship: 8-ball vero (dal Godot) o "casino veloce"? 
3. La moviola 360° apre il **3D pieno** nel replay, mantenendo il gioco fedele al mockup: ok?
4. Budget asset Blender (soprattutto la stecca "di punta").
