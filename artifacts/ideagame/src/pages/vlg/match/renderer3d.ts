/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Renderer "stadio": WebGL, tridimensionale.
 *
 * Cosa cambia davvero rispetto al 2D, e perché:
 *
 * - **corpi veri.** I calciatori sono uno scheletro di solidi con anca,
 *   ginocchio, spalla e gomito. Le gambe oscillano nel piano in cui il
 *   calciatore guarda, non su e giù per lo schermo.
 * - **e corpi diversi uno dall'altro.** Cognome e numero stampati sulla schiena,
 *   fascia al braccio nei colori del club vero, taglio di capelli, barba,
 *   incarnato, scarpe. Le spalle vengono dalla potenza e la magrezza dalla
 *   velocità: si vede che tipo di calciatore hai comprato. Vedi `aspetto.ts`.
 * - **niente tinta unita.** Le maglie hanno una texture con colletto, bordi e
 *   numero; il prato ha una mappa di normali, quindi la luce ci si appoggia
 *   sopra invece di stenderlo.
 * - **tifosi, non tabelloni.** Sugli spalti ci sono persone, con la testa e le
 *   braccia, che ondeggiano e saltano sul gol. Sono due soli `InstancedMesh`:
 *   milleduecento spettatori costano quanto due oggetti.
 * - **telecamera da diretta.** Sta dietro alla tua porta, insegue la palla con
 *   un filo di ritardo e guarda un po' più avanti di dove la palla è adesso.
 *   Sul gol scende e si avvicina per la moviola.
 *
 * Quello che non cambia: la simulazione. Qui arriva una `Posa` già pronta, e
 * niente di questo file può influenzare la partita.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { clone as clonaConScheletro } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { ACROBAZIA, AEREO, BALL, PITCH, PLAYER, SUPER, TICK_HZ } from '../sim/constants.ts'
import { coloriDi } from '../club.ts'
import { clamp } from '../sim/math.ts'
import { Particelle } from './particelle.ts'
import type { Effetto, Posa, PosaGiocatore } from './regia.ts'
import type { MotoreGrafico, OpzioniRender } from './motore.ts'
import { creaCalciatore, CORPO, type Officina, type Rig } from './calciatore.ts'

/** Ogni quanti fotogrammi si rifà il calcolo della folla: non serve a 60Hz. */
const FOLLA_OGNI = 3
const GRADINI = 8

/** Quante impronte bruciate possono esistere insieme, e quanto durano. */
const FUOCO_MAX = 220
const FUOCO_DURATA = 1.3
/** Ogni quanti metri se ne lascia una. */
const FUOCO_PASSO = 0.42
const BRACE = new THREE.Color()

/** Un calciatore vero (modello 3D riggato) addosso a un giocatore. */
interface AvatarGioc {
  radice: THREE.Group
  mixer: THREE.AnimationMixer
  idle: THREE.AnimationAction
  corsa: THREE.AnimationAction
  tiro: THREE.AnimationAction
  tuffo: THREE.AnimationAction
  scivolata: THREE.AnimationAction
  esultanza: THREE.AnimationAction
  azione: THREE.AnimationAction
  /** Orologio fino a cui dura il tiro in corso (0 = non sta tirando). */
  tiroFino: number
  /** Aveva la palla il fotogramma prima: serve a far scattare il tiro. */
  avevaPalla: boolean
}

export class RendererStadio implements MotoreGrafico, Officina {
  private renderer: THREE.WebGLRenderer
  private composer!: EffectComposer
  private bloom!: UnrealBloomPass
  private scena = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private sole: THREE.DirectionalLight
  private prato!: THREE.Mesh

  /** Canvas 2D sopra al 3D: nomi, cornice del replay. */
  private velo: HTMLCanvasElement
  private veloCtx: CanvasRenderingContext2D

  private rig: Rig[] = []

  /**
   * L'AVATAR 3D riggato (modello vero, non il manichino procedurale).
   *
   * Per ora lo indossa un giocatore solo: quello che stai comandando. Il modello
   * generato + riggato (Rodin) vive dentro `avatarRadice`, scalato ad altezza
   * uomo e col mixer che fonde idle↔corsa secondo la velocità. Quando il
   * comando passa a un altro giocatore, il manichino di quello precedente
   * torna visibile. È il primo passo per sostituire tutti i manichini.
   */
  /** Il modello base, già scalato ad altezza uomo: si clona per ogni giocatore. */
  private avatarBase: THREE.Group | null = null
  private avatarClips: THREE.AnimationClip[] = []
  /** Un avatar per giocatore (indice = id). Il portiere resta manichino. */
  private avatars: (AvatarGioc | null)[] = []
  /** Chi ha la palla in questo fotogramma: per far scattare il tiro. */
  private portatoreCorrente = -1
  /** Reti delle due porte: si nascondono quando la telecamera è a ridosso di
   * una porta, altrimenti la rete semitrasparente si spiaccica sul prato e
   * sembra un reticolo quadrato a terra davanti alla porta. */
  private portaRete: { x: number; grp: THREE.Group }[] = []
  /** Correzione di rotazione del modello (il suo davanti guarda +Z). */
  private readonly AVATAR_GIRO = 0

  private palla: THREE.Mesh
  private alonePalla: THREE.Sprite
  private lampoMesh: THREE.Mesh
  private polvere: THREE.InstancedMesh

  /** Corpi e teste della folla: stessa trasformazione, colori diversi. */
  private corpiFolla: THREE.InstancedMesh | null = null
  private testeFolla: THREE.InstancedMesh | null = null
  /** Due pose del tifoso: braccia lungo i fianchi e braccia alzate a V. Sul gol
   * si scambia la geometria dell'InstancedMesh e tutti alzano le mani. */
  private corpoGiu: THREE.BufferGeometry | null = null
  private corpoSu: THREE.BufferGeometry | null = null
  private bracciaAlzate = false
  private postiFolla = new Float32Array(0)
  private festa = 0
  private contaFotogrammi = 0

  /**
   * L'arbitro.
   *
   * Sta fuori dalla linea laterale e non esiste per la simulazione: non ha
   * collisione, non tocca niente, non può essere preso in mezzo. Entra solo per
   * fischiare — corre sul punto del fallo, alza il cartellino se c'è, e torna
   * al suo posto.
   */
  private arbitro: Rig | null = null
  private cartellino: THREE.Mesh | null = null
  private fischio: {
    x: number
    y: number
    t: number
    fase: 'entra' | 'fischia' | 'esce'
    cartellino: 'giallo' | 'rosso' | null
  } | null = null
  private arbitroPos = new THREE.Vector2(0, PITCH.halfWidth + 1.4)
  private faseArbitro = 0

  /**
   * Il campo infuocato.
   *
   * Quando il pallone viaggia sopra una certa velocità lascia dietro di sé una
   * striscia bruciata che si spegne in poco più di un secondo. Non è una scia
   * attaccata alla palla: sono impronte **appoggiate al prato**, quindi la
   * traiettoria resta scritta a terra anche dopo che il pallone è già in porta,
   * ed è quello che fa "guarda dov'è passata".
   *
   * Un `InstancedMesh` solo, additivo, senza scrittura in profondità: costa un
   * oggetto e non ne fa nascere nemmeno uno per fotogramma.
   */
  private fuoco: THREE.InstancedMesh | null = null
  private braci: Array<{ x: number; y: number; vita: number; raggio: number }> = []
  private ultimaBrace = { x: 0, y: 0, valida: false }

  private particelle = new Particelle()
  private faseCorsa: number[] = []
  private orologio = 0
  private tempoPrecedente = performance.now()
  private scossa = 0
  private lampo = 0

  private camPos = new THREE.Vector3()
  private camMira = new THREE.Vector3()
  private avviata = false
  private larghezza = 1
  private altezza = 1

  private readonly tmp = new THREE.Object3D()
  private readonly proiettato = new THREE.Vector3()
  private daButtare: Array<{ dispose(): void }> = []

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: (window.devicePixelRatio || 1) < 2,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    // Ombre MORBIDE (PCFSoft invece di PCF): il bordo dell'ombra sfuma invece di
    // frastagliarsi a scaletta — è metà dell'aria "premium" (REMATCH) sul prato.
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    // Esposizione più contenuta del vecchio 1.3: a 1.3 il campo "slavava" in un
    // paradiso piatto senza contrasto. A 1.12 i verdi restano pieni, i bianchi non
    // bruciano e le ombre hanno corpo — stadio vero, non cartolina sovraesposta.
    this.renderer.toneMappingExposure = 1.12
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    // Foschia di giornata: azzurro appena più saturo e spinto più lontano, così dà
    // aria luminosa sul fondo (torri, tribune) senza ingrigire il centrocampo.
    this.scena.fog = new THREE.Fog(0xcfe1f0, 95, 240)

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.4, 300)
    this.camera.position.set(-PITCH.halfLength - 10, 9, 0)

    // Riempimento di cielo PIÙ MISURATO (1.05 invece di 1.45): a 1.45 il cielo
    // riempiva così tanto le ombre da appiattire tutto in un "paradiso" senza
    // volume. Abbassato, le ombre tornano a dare profondità ai corpi, pur
    // restando azzurre e vive, col rimbalzo caldo-erba da terra.
    this.scena.add(new THREE.HemisphereLight(0xdfefff, 0x6f7d4e, 1.05))
    // Il sole è la CHIAVE calda e dominante: un filo più intenso (2.9) ora che il
    // riempimento è calato, così la modellazione luce/ombra è netta ma non dura.
    const sole = new THREE.DirectionalLight(0xffe9ca, 2.9)
    sole.position.set(-14, 30, 12)
    sole.castShadow = true
    // Mappa d'ombra più fitta (2048) + raggio di sfocatura: ombre nitide ma dai
    // bordi morbidi, non il gradino pixeloso di prima.
    sole.shadow.mapSize.set(2048, 2048)
    sole.shadow.radius = 4
    const c = sole.shadow.camera
    c.left = -PITCH.halfLength - 3
    c.right = PITCH.halfLength + 3
    c.top = PITCH.halfWidth + 8
    c.bottom = -PITCH.halfWidth - 8
    c.near = 4
    c.far = 70
    sole.shadow.bias = -0.0012
    sole.shadow.normalBias = 0.02
    this.scena.add(sole, sole.target)
    this.sole = sole

    // LUCE DI TAGLIO (rim): fredda, da dietro-opposto al sole. Non fa ombre: serve
    // solo ad accendere i bordi di calciatori, pallone e pali così "staccano" dal
    // prato con un filo di luce — è il trucco che dà l'aria cinematografica (REMATCH).
    // Alzata a 1.7 e resa più fredda: il contrasto chiave-calda/taglio-freddo è la
    // firma del look premium, e col riempimento calato ora si legge bene.
    const taglio = new THREE.DirectionalLight(0xaaccff, 1.7)
    taglio.position.set(16, 14, -16)
    this.scena.add(taglio, taglio.target)
    // Controluce basso dal lato opposto, tenue e caldo, per riempire l'ombra dura.
    const rimbalzo = new THREE.DirectionalLight(0xffe0bd, 0.7)
    rimbalzo.position.set(14, 6, 14)
    this.scena.add(rimbalzo, rimbalzo.target)

    this.costruisciCielo()
    this.costruisciAmbiente()
    this.costruisciCampo()
    this.costruisciPorte()
    this.costruisciTribune()
    this.costruisciFolla()
    this.caricaAvatar()

    this.palla = this.costruisciPalla()
    this.scena.add(this.palla)
    this.alonePalla = this.costruisciAlone()
    this.scena.add(this.alonePalla)

    // Un velo bianco appeso alla telecamera: è il lampo del gol.
    this.lampoMesh = new THREE.Mesh(
      this.tieni(new THREE.PlaneGeometry(4, 4)),
      this.tieni(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          depthTest: false,
        }),
      ),
    )
    this.lampoMesh.position.z = -1
    this.lampoMesh.renderOrder = 999
    this.camera.add(this.lampoMesh)
    this.scena.add(this.camera)

    this.polvere = new THREE.InstancedMesh(
      this.tieni(new THREE.SphereGeometry(1, 6, 5)),
      this.tieni(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false })),
      160,
    )
    this.polvere.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.polvere.count = 0
    this.polvere.frustumCulled = false
    this.scena.add(this.polvere)

    const fuoco = new THREE.InstancedMesh(
      this.tieni(new THREE.PlaneGeometry(1, 1)),
      this.tieni(
        new THREE.MeshBasicMaterial({
          map: this.tieni(this.texturaBrace()),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
      FUOCO_MAX,
    )
    fuoco.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    fuoco.count = 0
    fuoco.frustumCulled = false
    fuoco.renderOrder = 2
    this.scena.add(fuoco)
    this.fuoco = fuoco

    const velo = document.createElement('canvas')
    velo.className = 'campo-velo'
    velo.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1'
    canvas.parentElement?.insertBefore(velo, canvas.nextSibling)
    const vctx = velo.getContext('2d')
    if (!vctx) throw new Error('Velo 2D non disponibile')
    this.velo = velo
    this.veloCtx = vctx

    // Post-processing: il bloom accende i fari e i super-tiri con un alone vero,
    // poi l'OutputPass applica il tone-map ACES e lo spazio colore in uscita.
    // Soglia alta (0.9): brillano solo i pixel davvero luminosi, non tutto il campo.
    const rp = new RenderPass(this.scena, this.camera)
    // Soglia a 1.0: fioriscono i veri HDR — teste-faro (×2.4), riflessi del sole
    // sul pallone, lampo del gol — ma NON i bianchi solo illuminati come i pali,
    // che restano sotto 1.0. Forza e raggio un filo su per un alone più ricco.
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.55, 1.0)
    const out = new OutputPass()
    const comp = new EffectComposer(this.renderer)
    comp.addPass(rp)
    comp.addPass(bloom)
    comp.addPass(out)
    this.composer = comp
    this.bloom = bloom

    this.ridimensiona()
  }

  // ---------------------------------------------------------------- scenario

  /**
   * Il cielo.
   *
   * Senza, sopra le tribune resta una fascia nera che si vede a ogni azione e
   * fa sembrare tutto un modellino. È una cupola sola con una sfumatura da
   * notte di stadio: costa un disegno e cambia l'aria di tutto.
   */
  private costruisciCielo(): void {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 256
    const x = c.getContext('2d')!
    // Cielo di giorno: azzurro pieno in alto che schiarisce verso un orizzonte
    // bianco-caldo e luminoso. (Prima era un cielo notturno quasi nero.)
    const g = x.createLinearGradient(0, 0, 0, 256)
    // Azzurro un filo più profondo in alto: dà corpo al cielo invece di lasciarlo
    // slavato, e sfuma allo stesso orizzonte caldo-luminoso.
    g.addColorStop(0, '#3f86cf')
    g.addColorStop(0.5, '#84baea')
    g.addColorStop(0.82, '#cde4f5')
    g.addColorStop(1, '#f3f7fb')
    x.fillStyle = g
    x.fillRect(0, 0, 4, 256)

    const cupola = new THREE.Mesh(
      this.tieni(new THREE.SphereGeometry(190, 24, 16)),
      this.tieni(
        new THREE.MeshBasicMaterial({ map: this.texture(c), side: THREE.BackSide, fog: false }),
      ),
    )
    this.scena.add(cupola)
  }

  /**
   * L'ambiente notturno dello stadio come env-map: dà riflessi veri alle maglie
   * e al pallone e una luce d'atmosfera che il solo sole non sa fare. Via PMREM
   * da un panorama equirettangolare. Se il file manca, la scena resta com'è.
   */
  private costruisciAmbiente(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    new THREE.TextureLoader().load(
      `${import.meta.env.BASE_URL}vlg/stadium.jpg`,
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping
        this.scena.environment = pmrem.fromEquirectangular(tex).texture
        tex.dispose()
        pmrem.dispose()
      },
      undefined,
      () => pmrem.dispose(),
    )
  }

  /**
   * Carica il calciatore 3D vero (modello generato + riggato) e prepara il
   * mixer. È asincrono: finché non è pronto, tutti restano manichini. Se il file
   * manca non succede niente. Clip attese: idle (human_000093), sprint
   * (human_000118), tiro (human_000076).
   */
  private caricaAvatar(): void {
    // Il modello è compresso con Draco: senza il decoder il GLB non si apre.
    const draco = new DRACOLoader()
    draco.setDecoderPath(`${import.meta.env.BASE_URL}vlg/draco/`)
    const loader = new GLTFLoader()
    loader.setDRACOLoader(draco)
    loader.load(
      `${import.meta.env.BASE_URL}vlg/calciatore_rig.glb`,
      (gltf) => {
        const modello = gltf.scene
        modello.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) {
            n.castShadow = true
            ;(n as THREE.Mesh).frustumCulled = false
          }
        })
        // Scala ad altezza uomo (≈ testaY + testa). Si misura dopo un update,
        // perché uno skinned mesh in bind pose dà una scatola fuorviante.
        modello.updateWorldMatrix(true, true)
        const box = new THREE.Box3().setFromObject(modello)
        const h = box.getSize(new THREE.Vector3()).y || 1.8
        const s = (CORPO.testaY + CORPO.testaR + 0.03) / h
        modello.scale.setScalar(s)
        modello.position.set(
          -box.getCenter(new THREE.Vector3()).x * s,
          -box.min.y * s,
          -box.getCenter(new THREE.Vector3()).z * s,
        )

        // Il modello base NON entra in scena: è lo stampo da cui si clona un
        // avatar per ogni giocatore (geometria e texture restano condivise).
        const base = new THREE.Group()
        base.add(modello)
        this.avatarBase = base
        this.avatarClips = gltf.animations || []
      },
      undefined,
      () => {
        /* senza file, restano i manichini */
      },
    )
  }

  /**
   * Veste un giocatore col modello vero: clona lo stampo (scheletro compreso),
   * tinge la maglia col colore del club e prepara idle/corsa/tiro.
   */
  private costruisciAvatar(g: PosaGiocatore): AvatarGioc {
    const radice = clonaConScheletro(this.avatarBase!) as THREE.Group
    // Varietà deterministica sull'id: corporatura e incarnato diversi, così la
    // squadra non è un esercito di cloni identici. (Un solo modello, zero costo.)
    const rnd = (s: number) => {
      const x = Math.sin((g.id + 1) * 127.1 + s * 311.7) * 43758.5453
      return x - Math.floor(x)
    }
    const altezza = 0.93 + rnd(1) * 0.15 // 0.93..1.08
    const corpo = 0.95 + rnd(2) * 0.11 // 0.95..1.06
    radice.scale.set(corpo, altezza, corpo)
    const pelle = 0.8 + rnd(3) * 0.38 // 0.80..1.18 incarnato (chiaro↔scuro)

    // Colore del club reso VIVO (Inter è navy scuro, Milan rosso: li alzo in
    // saturazione e luminosità così i kit "pop" e le due squadre si distinguono).
    const club = this.coloreVivace(coloriDi(g.squadraReale).primo)
    radice.traverse((n) => {
      const mesh = n as THREE.Mesh
      if (mesh.isMesh && mesh.material) {
        // Materiale per-giocatore (le texture restano condivise), così ognuno
        // può avere la sua tinta/incarnato senza duplicare le immagini.
        const mat = (mesh.material as THREE.Material).clone() as THREE.MeshStandardMaterial
        this.tingiMaglia(mat, club, pelle)
        mesh.material = mat
      }
    })
    this.scena.add(radice)

    const clips = this.avatarClips
    const mixer = new THREE.AnimationMixer(radice)
    const trova = (re: RegExp, i: number) =>
      clips.find((c) => re.test(c.name)) || clips[i] || clips[0]!
    const idle = mixer.clipAction(trova(/093|idle/i, 1))
    const corsa = mixer.clipAction(trova(/118|sprint|run|cors/i, 2))
    const tiro = mixer.clipAction(trova(/076|kick|tiro/i, 0))
    tiro.setLoop(THREE.LoopOnce, 1)
    tiro.clampWhenFinished = true
    tiro.timeScale = 2.3
    // Stati speciali: tuffo (roll 116), scivolata/contrasto (slide tackle 154),
    // esultanza (joyful jump 030). Tuffo e scivolata una volta sola e si fermano
    // sull'ultimo fotogramma; l'esultanza fa il loop finché dura lo stato.
    const tuffo = mixer.clipAction(trova(/116|roll|dive|tuff/i, 3))
    tuffo.setLoop(THREE.LoopOnce, 1)
    tuffo.clampWhenFinished = true
    tuffo.timeScale = 1.3
    const scivolata = mixer.clipAction(trova(/154|slide|tackl|scivol/i, 4))
    scivolata.setLoop(THREE.LoopOnce, 1)
    scivolata.clampWhenFinished = true
    scivolata.timeScale = 1.2
    const esultanza = mixer.clipAction(trova(/030|joyful|jump|celebr|esult/i, 5))
    esultanza.timeScale = 1.1
    idle.play()
    return { radice, mixer, idle, corsa, tiro, tuffo, scivolata, esultanza, azione: idle, tiroFino: 0, avevaPalla: false }
  }

  /**
   * Il completo è un'unica texture (pelle + maglia + scarpe insieme): non si può
   * colorare per materiale. Allora in shader si trova il BLU della maglia e lo si
   * ruota verso il colore del club, lasciando intatti pelle e bordi bianchi.
   */
  private tingiMaglia(mat: THREE.MeshStandardMaterial, club: THREE.Color, pelle: number): void {
    // Meno PLASTICA: il modello arriva spesso lucido e metallico. Si alza la
    // ruvidezza (il tessuto diffonde, non specchia), si azzera il metallico e si
    // tiene bassa la risposta all'env-map, così la maglia sembra stoffa e non
    // vernice sotto i riflettori dello stadio.
    mat.roughness = THREE.MathUtils.clamp(mat.roughness ?? 0.6, 0.62, 1)
    mat.metalness = 0
    mat.envMapIntensity = 0.55
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uClub = { value: club }
      shader.uniforms.uPelle = { value: pelle }
      shader.fragmentShader =
        'uniform vec3 uClub;\nuniform float uPelle;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            float bluDom = clamp((diffuseColor.b - max(diffuseColor.r, diffuseColor.g)) * 4.5, 0.0, 1.0);
            float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            // Maglia: colore del club VIVO, con le pieghe/ombre dalla luminanza.
            // Niente più moltiplica secca per lum (incupiva): fondo alto così
            // anche le pieghe restano colorate e il kit resta brillante.
            vec3 tinta = uClub * clamp(0.6 + lum * 0.85, 0.0, 1.25);
            diffuseColor.rgb = mix(diffuseColor.rgb, tinta, bluDom);
            // Pelle: pixel caldi (r>b) non-maglia e non-bianchi -> incarnato
            // per-giocatore (chiaro o scuro), per rompere l'effetto cloni.
            float caldo = clamp((diffuseColor.r - diffuseColor.b) * 3.0, 0.0, 1.0);
            float pelleMask = caldo * (1.0 - bluDom);
            diffuseColor.rgb *= mix(1.0, uPelle, pelleMask);
          }`,
        )
    }
    mat.customProgramCacheKey = () => 'vlg-tingi-maglia'
    mat.needsUpdate = true
  }

  /** Alza saturazione e luminosità di un colore-squadra così il kit "pop". */
  private coloreVivace(hex: string): THREE.Color {
    const c = new THREE.Color(hex)
    const hsl = { h: 0, s: 0, l: 0 }
    c.getHSL(hsl)
    hsl.s = Math.min(1, hsl.s * 1.35 + 0.15)
    hsl.l = THREE.MathUtils.clamp(hsl.l * 0.6 + 0.4, 0.42, 0.62)
    c.setHSL(hsl.h, hsl.s, hsl.l)
    return c.convertSRGBToLinear()
  }

  /** Fonde un avatar verso l'azione giusta con una dissolvenza corta. */
  private avatarVai(av: AvatarGioc, nuova: THREE.AnimationAction): void {
    if (nuova === av.azione) return
    nuova.reset()
    nuova.enabled = true
    nuova.setEffectiveWeight(1)
    nuova.play()
    av.azione.crossFadeTo(nuova, 0.18, false)
    av.azione = nuova
  }

  /** Clip speciale per lo stato del giocatore (o null se nessuno). */
  private azioneStato(av: AvatarGioc, stato: string): THREE.AnimationAction | null {
    if (stato === 'tuffo') return av.tuffo
    if (stato === 'scivolata' || stato === 'contrasto') return av.scivolata
    if (stato === 'esultanza') return av.esultanza
    return null
  }

  private costruisciCampo(): void {
    const manto = this.texture(disegnaManto())
    manto.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())

    // La mappa delle normali è quello che toglie l'aria di linoleum: senza, il
    // prato è una tinta piatta su cui la luce non ha niente da fare.
    const rilievo = this.texture(disegnaRilievoErba(), false)
    rilievo.wrapS = THREE.RepeatWrapping
    rilievo.wrapT = THREE.RepeatWrapping
    rilievo.repeat.set(26, 14)

    const prato = new THREE.Mesh(
      this.tieni(new THREE.PlaneGeometry(PITCH.length, PITCH.width)),
      this.tieni(
        new THREE.MeshStandardMaterial({
          map: manto,
          normalMap: rilievo,
          normalScale: new THREE.Vector2(0.7, 0.7),
          roughness: 0.93,
          metalness: 0,
        }),
      ),
    )
    prato.rotation.x = -Math.PI / 2
    prato.receiveShadow = true
    this.scena.add(prato)
    this.prato = prato

    // Erba FOTOREALE: se c'è la texture vera (prato a strisce da stadio) sostituisce
    // il manto disegnato; la mappa di normali resta per il micro-rilievo dei fili.
    // Se il file manca, non succede niente: resta il manto procedurale.
    new THREE.TextureLoader().load(
      `${import.meta.env.BASE_URL}vlg/pitch.jpg`,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
        // Le strisce del taglio devono correre nel verso della LUNGHEZZA (porta a
        // porta), così la telecamera dietro la porta le sfrutta in prospettiva.
        // La texture le ha trasversali: la ruoto di 90°.
        tex.center.set(0.5, 0.5)
        tex.rotation = Math.PI / 2
        const mat = this.prato.material as THREE.MeshStandardMaterial
        mat.map = tex
        // Un filo meno ruvida (0.78) + un soffio di env-map: l'erba tagliata di
        // fresco sotto i fari ha una lucentezza anisotropa appena percettibile che
        // fa "vivere" le strisce; troppa la farebbe sembrare bagnata di plastica.
        mat.roughness = 0.78
        mat.envMapIntensity = 0.35
        mat.needsUpdate = true
      },
      undefined,
      () => {},
    )

    // Terreno attorno: senza, il campo galleggia nel vuoto.
    const attorno = new THREE.Mesh(
      this.tieni(new THREE.PlaneGeometry(240, 240)),
      this.tieni(new THREE.MeshLambertMaterial({ color: 0x16301f })),
    )
    attorno.rotation.x = -Math.PI / 2
    attorno.position.y = -0.02
    this.scena.add(attorno)

    // Sponde: è un campetto chiuso, la palla ci rimbalza contro.
    const muro = this.tieni(new THREE.MeshStandardMaterial({ color: 0x11291b, roughness: 0.8 }))
    const spessore = 0.35
    const alto = 0.55
    for (const s of [-1, 1] as const) {
      const lungo = new THREE.Mesh(
        this.tieni(new THREE.BoxGeometry(PITCH.length + spessore * 2, alto, spessore)),
        muro,
      )
      lungo.position.set(0, alto / 2, s * (PITCH.halfWidth + spessore / 2))
      lungo.castShadow = true
      lungo.receiveShadow = true
      this.scena.add(lungo)

      const corto = new THREE.Mesh(
        this.tieni(new THREE.BoxGeometry(spessore, alto, PITCH.width)),
        muro,
      )
      corto.position.set(s * (PITCH.halfLength + spessore / 2), alto / 2, 0)
      corto.castShadow = true
      corto.receiveShadow = true
      this.scena.add(corto)
    }

    this.costruisciCartelloni()
  }

  /** I cartelloni luminosi attorno al campo: è la cosa che accende lo stadio. */
  private costruisciCartelloni(): void {
    const disegno = disegnaCartellone()
    const y = 1.05
    const h = 0.85
    const fuori = 1.75

    const fai = (largo: number, ripeti: number) => {
      const t = this.texture(disegno)
      t.wrapS = THREE.RepeatWrapping
      t.repeat.set(ripeti, 1)
      return new THREE.Mesh(
        this.tieni(new THREE.PlaneGeometry(largo, h)),
        this.tieni(new THREE.MeshBasicMaterial({ map: t })),
      )
    }

    for (const s of [-1, 1] as const) {
      const lungo = fai(PITCH.length + 2, 6)
      lungo.position.set(0, y, s * (PITCH.halfWidth + fuori))
      lungo.rotation.y = s > 0 ? Math.PI : 0
      this.scena.add(lungo)

      const corto = fai(PITCH.width + 2, 3)
      corto.position.set(s * (PITCH.halfLength + fuori), y, 0)
      corto.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2
      this.scena.add(corto)
    }
  }

  private costruisciPorte(): void {
    const bianco = this.tieni(new THREE.MeshStandardMaterial({ color: 0xccd2cc, roughness: 0.55 }))
    const g = PITCH.goalHalfWidth
    const h = PITCH.goalHeight
    const prof = 1.5
    const raggio = 0.07

    const rete = this.tieni(
      new THREE.MeshBasicMaterial({
        map: this.texture(disegnaRete(), false),
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )

    for (const lato of [-1, 1] as const) {
      const x = lato * PITCH.halfLength
      const gruppo = new THREE.Group()

      for (const s of [-1, 1] as const) {
        const palo = new THREE.Mesh(
          this.tieni(new THREE.CylinderGeometry(raggio, raggio, h, 12)),
          bianco,
        )
        palo.position.set(x, h / 2, s * g)
        palo.castShadow = true
        gruppo.add(palo)
      }
      const traversa = new THREE.Mesh(
        this.tieni(new THREE.CylinderGeometry(raggio, raggio, g * 2, 12)),
        bianco,
      )
      traversa.rotation.x = Math.PI / 2
      traversa.position.set(x, h, 0)
      traversa.castShadow = true
      gruppo.add(traversa)

      // Le maglie della rete in un sotto-gruppo, così si può nascondere la rete
      // (lasciando pali e traversa) quando la telecamera le è addosso.
      const reteGrp = new THREE.Group()
      const fondo = new THREE.Mesh(this.tieni(new THREE.PlaneGeometry(g * 2, h)), rete)
      fondo.rotation.y = lato * Math.PI * 0.5
      fondo.position.set(x + lato * prof, h / 2, 0)
      reteGrp.add(fondo)

      for (const s of [-1, 1] as const) {
        const fianco = new THREE.Mesh(this.tieni(new THREE.PlaneGeometry(prof, h)), rete)
        fianco.position.set(x + (lato * prof) / 2, h / 2, s * g)
        reteGrp.add(fianco)
      }
      const tetto = new THREE.Mesh(this.tieni(new THREE.PlaneGeometry(prof, g * 2)), rete)
      tetto.rotation.x = Math.PI / 2
      tetto.rotation.z = Math.PI / 2
      tetto.position.set(x + (lato * prof) / 2, h, 0)
      reteGrp.add(tetto)
      gruppo.add(reteGrp)
      this.portaRete.push({ x, grp: reteGrp })

      this.scena.add(gruppo)
    }
  }

  /** La scalinata: blocchi pieni che partono da terra, non lastre sospese. */
  private costruisciTribune(): void {
    const struttura = this.tieni(new THREE.MeshStandardMaterial({ color: 0x2c3945, roughness: 0.9 }))
    const profondita = 1.25

    for (let g = 0; g < GRADINI; g++) {
      const { X, Z, alto } = gradino(g)
      for (const s of [-1, 1] as const) {
        const lungo = new THREE.Mesh(
          this.tieni(new THREE.BoxGeometry(X * 2 + profondita * 2, alto, profondita)),
          struttura,
        )
        lungo.position.set(0, alto / 2, s * (Z + profondita / 2))
        lungo.receiveShadow = true
        this.scena.add(lungo)

        const corto = new THREE.Mesh(
          this.tieni(new THREE.BoxGeometry(profondita, alto, Z * 2 + profondita * 2)),
          struttura,
        )
        corto.position.set(s * (X + profondita / 2), alto / 2, 0)
        corto.receiveShadow = true
        this.scena.add(corto)
      }
    }

    // Il muro che divide il campo dalla prima fila.
    const recinto = this.tieni(new THREE.MeshStandardMaterial({ color: 0x18242e, roughness: 0.85 }))
    for (const s of [-1, 1] as const) {
      const lungo = new THREE.Mesh(
        this.tieni(new THREE.BoxGeometry(PITCH.length + 4.6, 1.5, 0.2)),
        recinto,
      )
      lungo.position.set(0, 0.75, s * (PITCH.halfWidth + 2.2))
      this.scena.add(lungo)
      const corto = new THREE.Mesh(
        this.tieni(new THREE.BoxGeometry(0.2, 1.5, PITCH.width + 4.6)),
        recinto,
      )
      corto.position.set(s * (PITCH.halfLength + 2.2), 0.75, 0)
      this.scena.add(corto)
    }

    // Quattro torri faro.
    const torre = this.tieni(new THREE.MeshStandardMaterial({ color: 0x2a323a, roughness: 0.7 }))
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const x = sx * PITCH.halfLength * 0.72
        const z = sz * (PITCH.halfWidth + 15)
        const palo = new THREE.Mesh(
          this.tieni(new THREE.CylinderGeometry(0.18, 0.3, 18, 8)),
          torre,
        )
        palo.position.set(x, 9, z)
        this.scena.add(palo)

        // Testa-faro spinta oltre il bianco (colore × 2.4): in scena lineare
        // diventa un valore HDR che supera la soglia del bloom, così il riflettore
        // "fiorisce" come un faro da stadio vero invece di restare un cartoncino.
        const faro = this.tieni(new THREE.MeshBasicMaterial({ color: 0xfff6d9 }))
        faro.color.multiplyScalar(2.4)
        const testa = new THREE.Mesh(this.tieni(new THREE.BoxGeometry(3, 1.5, 0.4)), faro)
        testa.position.set(x, 18.2, z)
        testa.lookAt(0, 0, 0)
        this.scena.add(testa)
      }
    }
  }

  /**
   * I tifosi.
   *
   * Erano tabelloni colorati fermi, e si vedeva: uno stadio pieno di cartelli.
   * Adesso sono persone — testa, busto, braccia — un po' rigide come i
   * calciatori, che ondeggiano piano e saltano quando si segna. Corpi e teste
   * sono due soli `InstancedMesh`, e le matrici si ricalcolano un fotogramma su
   * tre: milleduecento spettatori non si sentono.
   */
  private costruisciFolla(): void {
    // FOLLA DIPINTA: invece dei cubetti istanziati (che sembravano Lego senza
    // braccia), quattro grandi piani-tribuna con una texture fotografica di tifosi
    // reali — sciarpe, bandiere, migliaia di persone. Dalla telecamera del TV
    // riempiono gli spalti come uno stadio vero. corpiFolla/testeFolla restano
    // null, così muoviFolla() esce subito e non costa nulla.
    const base = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}vlg/folla.jpg`)
    base.colorSpace = THREE.SRGBColorSpace
    base.anisotropy = 4
    const mat = (ripX: number): THREE.Material => {
      const t = base.clone()
      t.needsUpdate = true
      t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = THREE.RepeatWrapping
      t.wrapT = THREE.ClampToEdgeWrapping
      t.repeat.set(ripX, 1)
      t.anisotropy = 4
      // La folla non riceve luce (è dipinta): col calo d'esposizione rischiava di
      // spegnersi e sembrare "debole". Un lieve ravvivo (×1.12) la tiene piena e
      // vivida — sciarpe e bandiere restano accese — senza bruciare il fondo.
      const m = this.tieni(new THREE.MeshBasicMaterial({ map: t }))
      m.color.multiplyScalar(1.12)
      return m
    }
    const H = 7.4                       // altezza del muro di tifosi
    const yc = 1.0 + H / 2              // da y≈1 (sopra il muretto) verso l'alto
    const bersaglio = yc - 3.2         // guardano un punto più in basso → leggera pendenza all'indietro
    const zLati = PITCH.halfWidth + 3.2
    const xFondi = PITCH.halfLength + 3.2
    // due lati lunghi
    for (const s of [-1, 1] as const) {
      const pl = new THREE.Mesh(this.tieni(new THREE.PlaneGeometry(50, H)), mat(7))
      pl.position.set(0, yc, s * zLati)
      pl.lookAt(0, bersaglio, 0)
      this.scena.add(pl)
    }
    // due fondi (dietro le porte)
    for (const s of [-1, 1] as const) {
      const pl = new THREE.Mesh(this.tieni(new THREE.PlaneGeometry(34, H)), mat(5))
      pl.position.set(s * xFondi, yc, 0)
      pl.lookAt(0, bersaglio, 0)
      this.scena.add(pl)
    }
  }

  private muoviFolla(): void {
    const corpi = this.corpiFolla
    const teste = this.testeFolla
    if (!corpi || !teste) return

    // Sul gol tutta la folla alza le braccia: si scambia la geometria dei corpi.
    const vuoiSu = this.festa > 0.3
    if (vuoiSu !== this.bracciaAlzate && this.corpoSu && this.corpoGiu) {
      corpi.geometry = vuoiSu ? this.corpoSu : this.corpoGiu
      this.bracciaAlzate = vuoiSu
    }

    const p = this.postiFolla
    const quanti = p.length / 4
    this.tmp.scale.setScalar(1)
    for (let i = 0; i < quanti; i++) {
      const x = p[i * 4]!
      const y = p[i * 4 + 1]!
      const z = p[i * 4 + 2]!
      const fase = p[i * 4 + 3]!
      // Ondeggio sempre, salto quando si è appena segnato.
      const salto =
        Math.sin(this.orologio * 1.7 + fase) * 0.025 +
        (this.festa > 0
          ? Math.max(0, Math.sin(this.orologio * 9 + fase)) * this.festa * 0.46
          : 0)

      this.tmp.position.set(x, y + salto, z)
      // Guardano tutti verso il centro del campo, come è ragionevole.
      this.tmp.rotation.set(0, Math.atan2(-x, -z), 0)
      this.tmp.updateMatrix()
      corpi.setMatrixAt(i, this.tmp.matrix)

      this.tmp.position.y = y + salto + 0.63
      this.tmp.updateMatrix()
      teste.setMatrixAt(i, this.tmp.matrix)
    }
    corpi.instanceMatrix.needsUpdate = true
    teste.instanceMatrix.needsUpdate = true
    if (corpi.instanceColor) corpi.instanceColor.needsUpdate = true
    if (teste.instanceColor) teste.instanceColor.needsUpdate = true
  }

  private costruisciPalla(): THREE.Mesh {
    const palla = new THREE.Mesh(
      // Sfera più fitta: il pallone non è più sfaccettato ai bordi.
      this.tieni(new THREE.SphereGeometry(BALL.radius, 48, 32)),
      this.tieni(
        new THREE.MeshPhysicalMaterial({
          map: this.texture(disegnaPalla()), // procedurale come riserva, finché non arriva il file
          roughness: 0.42,
          metalness: 0,
          clearcoat: 0.6, // una vernice sottile: il pallone prende un riflesso di luce vero
          clearcoatRoughness: 0.35,
        }),
      ),
    )
    palla.castShadow = true
    // Pallone a PANNELLI classici (bianco/nero) se c'è la texture vera.
    new THREE.TextureLoader().load(
      `${import.meta.env.BASE_URL}vlg/palla.jpg`,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
        const mat = palla.material as THREE.MeshPhysicalMaterial
        mat.map = tex
        mat.needsUpdate = true
      },
      undefined,
      () => {},
    )
    return palla
  }

  private costruisciAlone(): THREE.Sprite {
    const s = new THREE.Sprite(
      this.tieni(
        new THREE.SpriteMaterial({
          map: this.texture(disegnaAlone(), false),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          opacity: 0,
        }),
      ),
    )
    s.scale.setScalar(1.6)
    return s
  }

  // ---------------------------------------------------------------- calciatori

  /** Il modello vive in calciatore.ts: qui si aggiunge alla scena e basta. */
  private costruisciRig(g: PosaGiocatore, arbitro = false): Rig {
    const rig = creaCalciatore(g, this, arbitro)
    if (arbitro) this.cartellino = rig.cartellino
    this.scena.add(rig.radice)
    return rig
  }

  // ---------------------------------------------------------------- ciclo

  ridimensiona(): void {
    const rect = this.canvas.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    this.larghezza = w
    this.altezza = h
    this.renderer.setSize(w, h, false)
    this.composer?.setSize(w, h)
    this.bloom?.setSize(w, h)
    this.camera.aspect = w / h
    // Su telefono in piedi l'inquadratura è strettissima: si allarga il campo
    // visivo, altrimenti si vedono due calciatori e mezzo.
    this.camera.fov = h > w ? 62 : 48
    this.camera.updateProjectionMatrix()

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.velo.width = Math.round(w * dpr)
    this.velo.height = Math.round(h * dpr)
  }

  distruggi(): void {
    this.velo.remove()
    for (const x of this.daButtare) x.dispose()
    this.daButtare = []
    this.renderer.dispose()
  }

  effetti(elenco: readonly Effetto[]): void {
    for (const e of elenco) {
      switch (e.tipo) {
        case 'gol':
          this.lampo = 1
          this.scossa = 1.2
          this.festa = 1
          this.particelle.coriandoli(e.x, e.y, e.team === 1 ? '#0a84ff' : '#ff453a')
          break
        case 'contrasto':
          this.scossa = Math.max(this.scossa, 0.4)
          this.particelle.polvere(e.x, e.y, 12)
          break
        case 'stacco':
          this.particelle.polvere(e.x, e.y, 6)
          break
        case 'parata':
          this.particelle.polvere(e.x, e.y, 9, 'rgba(255,236,180,0.9)')
          break
        case 'extraball':
          // Si accende l'uno contro uno: scossa e una vampata di scintille
          // arancioni ai piedi di chi parte.
          this.scossa = Math.max(this.scossa, 0.8)
          this.particelle.coriandoli(e.x, e.y, '#ff7a1a')
          this.particelle.polvere(e.x, e.y, 16, 'rgba(255,150,40,0.95)')
          break
        case 'tiro':
          this.particelle.tiro(e.x, e.y, e.dx ?? 0, e.dy ?? 0)
          break
        case 'fallo':
          this.scossa = Math.max(this.scossa, 0.3)
          this.fischio = { x: e.x, y: e.y, t: 0, fase: 'entra', cartellino: e.cartellino ?? null }
          break
      }
    }
  }

  disegna(posa: Posa, opz: OpzioniRender): void {
    const ora = performance.now()
    const dt = Math.min((ora - this.tempoPrecedente) / 1000, 0.05)
    this.tempoPrecedente = ora
    this.orologio += dt
    this.particelle.aggiorna(dt)
    this.scossa = Math.max(0, this.scossa - dt * 3.2)
    this.lampo = Math.max(0, this.lampo - dt * 2.4)
    this.festa = Math.max(0, this.festa - dt * 0.22)

    // Chi ha la palla ora: serve a far scattare il tiro dell'avatar giusto
    // dentro aggiornaRig (ogni avatar fa avanzare il proprio mixer lì).
    this.portatoreCorrente = posa.portatore
    for (const g of posa.giocatori) this.aggiornaRig(g, dt, opz)

    this.palla.position.set(posa.bx, BALL.radius + posa.bz, posa.by)
    const vel = Math.hypot(posa.bvx, posa.bvy)
    if (vel > 0.2) {
      // Rotolamento: attorno all'asse perpendicolare al moto.
      ASSE.set(-posa.bvy, 0, posa.bvx).normalize()
      this.palla.rotateOnWorldAxis(ASSE, (vel * dt) / BALL.radius)
    }
    this.alonePalla.position.copy(this.palla.position)
    ;(this.alonePalla.material as THREE.SpriteMaterial).opacity = clamp((vel - 9) / 16, 0, 0.55)

    // Il campo infuocato: solo sopra la velocità dei super tiri.
    this.semina(posa.bx, posa.by, vel >= SUPER.velocitaFuoco)
    if (vel >= SUPER.velocitaFuoco) {
      this.particelle.polvere(posa.bx, posa.by, 2, 'rgba(255,170,50,0.95)')
    }
    this.aggiornaFuoco(dt)

    this.muoviArbitro(dt)
    if (++this.contaFotogrammi % FOLLA_OGNI === 0) this.muoviFolla()
    this.aggiornaPolvere()
    this.muoviTelecamera(posa, opz, dt)
    ;(this.lampoMesh.material as THREE.MeshBasicMaterial).opacity = this.lampo * 0.55

    this.composer.render()
    this.disegnaVelo(posa, opz)
  }

  /**
   * La posa di un calciatore.
   *
   * Le gambe oscillano attorno all'asse X **locale**, cioè nel piano in cui il
   * calciatore guarda: è la cosa che in 2D non si poteva fare e che qui, da
   * sola, fa sembrare la corsa una corsa.
   */
  private aggiornaRig(g: PosaGiocatore, dt: number, opz: OpzioniRender): void {
    let r = this.rig[g.id]
    if (!r) {
      r = this.costruisciRig(g)
      this.rig[g.id] = r
    }

    const velocita = Math.hypot(g.vx, g.vy)
    this.faseCorsa[g.id] = (this.faseCorsa[g.id] ?? g.id) + velocita * dt * 2.6
    const fase = this.faseCorsa[g.id]!
    const amp = clamp(velocita / PLAYER.speedMax, 0, 1)
    const passo = velocita > 0.4 ? Math.sin(fase) * amp : Math.sin(this.orologio * 1.6) * 0.07

    let salto = 0
    if (g.stato === 'tuffo') {
      // Il portiere in volo: staccato da terra, disteso di lato.
      const durata = Math.max(1, Math.round(SUPER.tuffoSec * TICK_HZ))
      salto = Math.sin(clamp(1 - g.statoTick / durata, 0, 1) * Math.PI) * 0.55 + 0.25
    } else if (g.stato === 'acrobazia') {
      const durata = Math.max(1, Math.round(ACROBAZIA.duratoSec * TICK_HZ))
      salto = Math.sin(clamp(g.statoTick / durata, 0, 1) * Math.PI) * 1.05
    } else if (g.stato === 'stacco') {
      const durata = Math.max(1, Math.round(AEREO.duratoStaccoSec * TICK_HZ))
      salto = Math.sin(clamp(g.statoTick / durata, 0, 1) * Math.PI) * 0.75
    } else if (g.stato === 'esultanza') {
      salto = Math.abs(Math.sin(this.orologio * 5)) * 0.22
    }
    const rimbalzo = Math.abs(Math.cos(fase)) * amp * 0.055

    r.radice.position.set(g.x, salto + rimbalzo, g.y)
    r.corpo.rotation.y = Math.PI / 2 - g.angolo

    // Chi è a terra o in scivolata si corica: il corpo ruota attorno ai piedi.
    const coricato =
      g.stato === 'atterrato'
        ? 1.35
        : g.stato === 'scivolata'
          ? 1.15
          : g.stato === 'contrasto'
            ? 0.85
            : g.stato === 'acrobazia'
              ? -2.1
              : amp * 0.16
    r.corpo.rotation.x = coricato
    if (g.stato === 'atterrato' || g.stato === 'contrasto' || g.stato === 'scivolata') {
      r.radice.position.y = salto + 0.1
    }
    // Il tuffo non si corica in avanti: si corica **di fianco**, verso dove va.
    r.corpo.rotation.z = g.stato === 'tuffo' ? (g.vy >= 0 ? -1.25 : 1.25) : 0

    const bracciaSu =
      g.stato === 'esultanza' ||
      g.stato === 'stacco' ||
      g.stato === 'tuffo' ||
      g.stato === 'acrobazia'
    for (const [i, lato] of ([-1, 1] as const).entries()) {
      const gamba = r.gambe[i]!
      const oscilla = passo * lato
      if (g.stato === 'stacco') {
        gamba.alto.rotation.x = -0.7 + lato * 0.25
        gamba.basso.rotation.x = 0.9
      } else if (g.stato === 'contrasto') {
        gamba.alto.rotation.x = lato > 0 ? -1.1 : 0.5
        gamba.basso.rotation.x = lato > 0 ? 0.1 : 0.9
      } else {
        gamba.alto.rotation.x = oscilla * 0.9
        gamba.basso.rotation.x = Math.max(0, -oscilla) * 1.1 + 0.12
      }

      const braccio = r.braccia[i]!
      if (bracciaSu) {
        braccio.alto.rotation.x = -2.5
        braccio.alto.rotation.z = lato * 0.5
        braccio.basso.rotation.x = -0.25
      } else {
        braccio.alto.rotation.x = -oscilla * 0.85
        braccio.alto.rotation.z = lato * 0.3
        braccio.basso.rotation.x = -0.5 - Math.abs(oscilla) * 0.3
      }
    }

    // La testa resta più ferma del corpo: guarda dove va la palla, non dove
    // spinge il busto. È un dettaglio da niente e si sente.
    r.testa.rotation.x = -coricato * 0.55

    const mio = g.comandato && g.team === opz.miaSquadra
    r.anello.visible = mio
    r.freccia.visible = mio
    if (mio) {
      r.freccia.position.y = 2.25 + Math.sin(this.orologio * 4.5) * 0.08
      r.freccia.rotation.y = this.orologio * 1.6
    }

    // AVATAR 3D vero per OGNI giocatore di movimento (il portiere resta
    // manichino: ha il tuffo, che il modello non sa ancora fare). Nascondo solo
    // il corpo procedurale; freccia e cerchio-squadra restano.
    // Avatar 3D vero per TUTTI, SEMPRE. Niente più scambio col manichino durante
    // contrasti/tuffi/scivolate: quello scambio faceva "trasformare" i giocatori
    // nei vecchi manichini e cadere a terra (il conflitto segnalato). L'avatar
    // resta in piedi in idle/corsa anche in quegli stati: nessun popping.
    const puoAvatar = !!this.avatarBase
    r.corpo.visible = !puoAvatar
    const esistente = this.avatars[g.id]
    if (puoAvatar) {
      let av = esistente
      if (!av) {
        av = this.costruisciAvatar(g)
        this.avatars[g.id] = av
      }
      av.radice.visible = true
      av.radice.position.set(g.x, salto, g.y)
      av.radice.rotation.y = Math.PI / 2 - g.angolo + this.AVATAR_GIRO
      // Il tiro scatta nel momento in cui il giocatore perde la palla: l'ha
      // appena calciata. Dura un lampo, poi torna a idle o corsa.
      const hoPalla = this.portatoreCorrente === g.id
      // Gli stati speciali (tuffo/scivolata/contrasto/esultanza) hanno la priorità
      // e sostituiscono idle/corsa/tiro finché durano.
      const speciale = this.azioneStato(av, g.stato)
      if (speciale) {
        this.avatarVai(av, speciale)
        av.avevaPalla = hoPalla
      } else {
        if (av.avevaPalla && !hoPalla && this.orologio >= av.tiroFino) {
          av.tiro.reset().play()
          av.azione.crossFadeTo(av.tiro, 0.08, false)
          av.azione = av.tiro
          av.tiroFino = this.orologio + 0.42
        }
        av.avevaPalla = hoPalla
        if (this.orologio >= av.tiroFino) {
          this.avatarVai(av, velocita > 0.8 ? av.corsa : av.idle)
        }
      }
      av.mixer.update(dt)
    } else if (esistente) {
      esistente.radice.visible = false
      esistente.avevaPalla = this.portatoreCorrente === g.id
    }
  }

  /**
   * L'arbitro entra, fischia, e se ne va.
   *
   * Quattro secondi in tutto: uno per arrivare, uno e mezzo fermo col
   * cartellino, il resto per tornare a bordo campo. Il gioco riprende prima che
   * lui sia rientrato, ed è giusto così — non deve aspettare nessuno, perché
   * non c'è nessuno che possa sbatterci contro.
   */
  private muoviArbitro(dt: number): void {
    if (!this.arbitro) {
      this.arbitro = this.costruisciRig(
        {
          id: -1,
          team: 0,
          posto: 1,
          nome: 'Arbitro',
          squadraReale: '',
          potenza: 62,
          velocita: 62,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          angolo: 0,
          stato: 'normale',
          statoTick: 0,
          comandato: false,
        },
        true,
      )
      this.arbitro.radice.position.set(0, 0, PITCH.halfWidth + 1.4)
    }
    const r = this.arbitro

    // Tre momenti, e il passaggio da uno all'altro lo decide **l'arrivo**, non
    // il cronometro: a tempi fissi l'arbitro ci metteva due secondi a
    // raggiungere il punto del fallo e gliene restava mezzo per fischiare, così
    // non lo si vedeva mai.
    const casa = CASA_ARBITRO
    let meta = casa
    let fermo = false

    if (this.fischio) {
      this.fischio.t += dt
      const f = this.fischio
      meta = META_ARBITRO.set(
        clamp(f.x, -PITCH.halfLength + 1, PITCH.halfLength - 1),
        clamp(f.y - 1.3, -PITCH.halfWidth + 1, PITCH.halfWidth - 1),
      )

      if (f.fase === 'entra') {
        if (this.arbitroPos.distanceTo(meta) < 0.35 || f.t > 2.6) {
          f.fase = 'fischia'
          f.t = 0
        }
      } else if (f.fase === 'fischia') {
        fermo = true
        if (f.t > (f.cartellino ? 2.4 : 1.4)) {
          f.fase = 'esce'
          f.t = 0
        }
      } else {
        meta = casa
        if (this.arbitroPos.distanceTo(casa) < 0.4 || f.t > 4) this.fischio = null
      }
    }

    // Corsa verso la meta, a velocità da arbitro.
    const verso = VERSO_ARBITRO.copy(meta).sub(this.arbitroPos)
    const d = verso.length()
    const passo = fermo ? 0 : Math.min(d, 8.2 * dt)
    if (d > 0.02 && passo > 0) {
      verso.multiplyScalar(passo / d)
      this.arbitroPos.add(verso)
    }
    r.radice.position.set(this.arbitroPos.x, 0, this.arbitroPos.y)

    const corre = passo > 0.005
    // Fermo guarda il fallo, in corsa guarda dove sta andando.
    const guarda =
      fermo && this.fischio
        ? Math.atan2(this.fischio.y - this.arbitroPos.y, this.fischio.x - this.arbitroPos.x)
        : Math.atan2(verso.y, verso.x)
    r.corpo.rotation.y = Math.PI / 2 - guarda
    r.corpo.rotation.x = corre ? 0.16 : 0

    const fase = (this.faseArbitro += corre ? dt * 13 : 0)
    const passoGamba = corre ? Math.sin(fase) * 0.78 : 0
    for (const [i, lato] of ([-1, 1] as const).entries()) {
      const oscilla = passoGamba * lato
      r.gambe[i]!.alto.rotation.x = oscilla
      r.gambe[i]!.basso.rotation.x = Math.max(0, -oscilla) * 1.1 + 0.12
      r.braccia[i]!.alto.rotation.x = -oscilla * 0.8
      r.braccia[i]!.alto.rotation.z = lato * 0.3
      r.braccia[i]!.basso.rotation.x = -0.5
    }

    // Il braccio destro va in alto col cartellino.
    const mostra =
      this.fischio !== null && this.fischio.cartellino !== null && this.fischio.fase === 'fischia'
    if (this.cartellino) {
      this.cartellino.visible = mostra
      if (mostra && this.fischio?.cartellino) {
        ;(this.cartellino.material as THREE.MeshBasicMaterial).color.set(
          this.fischio.cartellino === 'giallo' ? 0xffd60a : 0xff453a,
        )
      }
    }
    if (mostra) {
      r.braccia[1]!.alto.rotation.x = -2.7
      r.braccia[1]!.alto.rotation.z = 0.2
      r.braccia[1]!.basso.rotation.x = -0.1
    }
  }

  /** Una macchia tonda che sfuma: la singola impronta bruciata. */
  private texturaBrace(): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 64
    const x = c.getContext('2d')!
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 31)
    g.addColorStop(0, 'rgba(255,255,220,1)')
    g.addColorStop(0.25, 'rgba(255,190,70,0.95)')
    g.addColorStop(0.6, 'rgba(255,90,20,0.45)')
    g.addColorStop(1, 'rgba(200,40,0,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }

  /**
   * Semina le braci lungo il passaggio della palla.
   *
   * Si semina per **distanza percorsa**, non per fotogramma: a sessanta
   * fotogrammi al secondo un pallone a quaranta metri al secondo fa mezzo metro
   * a frame, e seminando a frame la striscia verrebbe tratteggiata sui telefoni
   * lenti e continua sui veloci — cioè diversa a seconda del telefono.
   */
  private semina(x: number, y: number, veloce: boolean): void {
    if (!veloce) {
      this.ultimaBrace.valida = false
      return
    }
    if (this.ultimaBrace.valida) {
      const d = Math.hypot(x - this.ultimaBrace.x, y - this.ultimaBrace.y)
      if (d < FUOCO_PASSO) return
      // Riempie il vuoto fra un fotogramma e l'altro invece di saltarlo.
      const quanti = Math.min(8, Math.floor(d / FUOCO_PASSO))
      for (let i = 1; i <= quanti; i++) {
        const t = i / quanti
        this.braci.push({
          x: this.ultimaBrace.x + (x - this.ultimaBrace.x) * t,
          y: this.ultimaBrace.y + (y - this.ultimaBrace.y) * t,
          vita: 1,
          raggio: 0.9 + (i % 3) * 0.18,
        })
      }
    } else {
      this.braci.push({ x, y, vita: 1, raggio: 1 })
    }
    this.ultimaBrace = { x, y, valida: true }
    while (this.braci.length > FUOCO_MAX) this.braci.shift()
  }

  private aggiornaFuoco(dt: number): void {
    const mesh = this.fuoco
    if (!mesh) return
    let n = 0
    for (const b of this.braci) {
      b.vita -= dt / FUOCO_DURATA
      if (b.vita <= 0 || n >= FUOCO_MAX) continue
      // Si allarga spegnendosi, come una bruciatura che si allarga sull'erba.
      const larghezza = b.raggio * (1.5 - b.vita * 0.55)
      this.tmp.position.set(b.x, 0.035, b.y)
      this.tmp.rotation.set(-Math.PI / 2, 0, 0)
      this.tmp.scale.set(larghezza, larghezza, 1)
      this.tmp.updateMatrix()
      mesh.setMatrixAt(n, this.tmp.matrix)
      BRACE.setRGB(1, 0.35 + b.vita * 0.5, 0.08 + b.vita * 0.12)
      BRACE.multiplyScalar(b.vita * b.vita)
      mesh.setColorAt(n, BRACE)
      n++
    }
    this.braci = this.braci.filter((b) => b.vita > 0)
    this.tmp.rotation.set(0, 0, 0)
    this.tmp.scale.setScalar(1)
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  private aggiornaPolvere(): void {
    const elenco = this.particelle.elenco
    let n = 0
    for (let i = 0; i < elenco.length && n < 160; i++) {
      const p = elenco[i]!
      this.tmp.position.set(p.x, p.z + 0.05, p.y)
      this.tmp.rotation.set(0, 0, 0)
      const vita = clamp(p.vita / p.vitaMax, 0, 1)
      this.tmp.scale.setScalar(Math.max(0.012, p.raggio * vita * 0.4))
      this.tmp.updateMatrix()
      this.polvere.setMatrixAt(n, this.tmp.matrix)
      this.polvere.setColorAt(n, coloreDa(p.colore))
      n++
    }
    this.tmp.scale.setScalar(1)
    this.polvere.count = n
    this.polvere.instanceMatrix.needsUpdate = true
    if (this.polvere.instanceColor) this.polvere.instanceColor.needsUpdate = true
  }

  /**
   * La telecamera.
   *
   * Sta dietro alla **tua** porta e guarda verso quella avversaria, così chi
   * attacca attacca sempre verso il fondo dello schermo, come nel 2D: cambiare
   * verso a metà partita disorienta più di qualunque grafica brutta.
   */
  private muoviTelecamera(posa: Posa, opz: OpzioniRender, dt: number): void {
    const verso = opz.miaSquadra === 1 ? -1 : 1
    const replay = posa.replay

    /*
      Nell'extraball la telecamera scende addosso a chi corre. Non è un vezzo:
      è un uno contro uno, e da undici metri d'altezza un uno contro uno sembra
      identico a tutto il resto. Abbassandosi e stringendo, la stessa azione
      diventa una corsa — che è quello che è.
    */
    const extra = posa.extraball && !replay
    const distanza = replay ? 7.5 : extra ? 7.2 : 11.5
    const altezza = replay ? 2.6 : extra ? 3.1 : 7.4
    const avanti = replay ? 1.2 : extra ? 4.2 : 2.6

    const bx = clamp(posa.bx, -PITCH.halfLength + 2, PITCH.halfLength - 2)
    const bz = clamp(posa.by, -PITCH.halfWidth, PITCH.halfWidth) * 0.55

    // Quando l'azione arriva sul fondo, la telecamera arretrerebbe **dentro la
    // tribuna**: si vedeva il campo da dietro la rete, con la porta in faccia.
    // Si tiene appena fuori dalla linea, e si alza per guardarci sopra.
    const arretra = PITCH.halfLength + 3.5
    const dentroLoStadio = clamp(bx - verso * distanza, -arretra, arretra)
    const suGliUltimiMetri = Math.max(0, Math.abs(bx) - 5) * 0.34

    const voluta = VOLUTA.set(dentroLoStadio, altezza + suGliUltimiMetri, bz)
    const mira = MIRA.set(bx + verso * avanti, replay ? 0.9 : 0.6, bz * 0.8)

    // Sul replay la telecamera gira lentamente attorno all'azione.
    if (replay) {
      const giro = posa.avanzamento * 0.9 - 0.45
      voluta.x = clamp(bx - verso * Math.cos(giro) * distanza, -arretra, arretra)
      voluta.z = clamp(
        bz + Math.sin(giro) * distanza * 0.8,
        -(PITCH.halfWidth + 3),
        PITCH.halfWidth + 3,
      )
    }

    if (!this.avviata) {
      this.camPos.copy(voluta)
      this.camMira.copy(mira)
      this.avviata = true
    } else {
      // Nell'extraball la telecamera insegue più stretta: con l'inseguimento
      // morbido di sempre resterebbe indietro di mezzo campo, perché chi corre
      // va una volta e mezzo più veloce del normale.
      const k = 1 - Math.pow(replay ? 0.02 : extra ? 0.0016 : 0.008, dt)
      this.camPos.lerp(voluta, k)
      this.camMira.lerp(mira, k)
    }

    const s = this.scossa
    this.camera.position.set(
      this.camPos.x + (s > 0 ? Math.sin(this.orologio * 61) * s * 0.22 : 0),
      this.camPos.y + (s > 0 ? Math.cos(this.orologio * 47) * s * 0.18 : 0),
      this.camPos.z,
    )
    this.camera.lookAt(this.camMira)

    // Nascondi la rete della porta che la telecamera ha troppo vicina: da lì la
    // rete semitrasparente si spiaccica sul prato e sembra un reticolo a terra.
    // Pali e traversa restano sempre: la porta non sparisce.
    for (const p of this.portaRete) {
      p.grp.visible = Math.abs(this.camera.position.x - p.x) > 10
    }

    // Il sole segue l'azione: la mappa d'ombra è piccola, e se resta ferma sul
    // centro chi gioca vicino alla bandierina perde l'ombra sotto i piedi.
    this.sole.position.set(bx - 14, 26, bz + 12)
    this.sole.target.position.set(bx, 0, bz)
    this.sole.target.updateMatrixWorld()
  }

  // ---------------------------------------------------------------- velo 2D

  /** Nomi e cornice del replay: le poche cose che il 3D da solo non sa scrivere. */
  private disegnaVelo(posa: Posa, opz: OpzioniRender): void {
    const ctx = this.veloCtx
    const dpr = this.velo.width / Math.max(1, this.larghezza)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, this.larghezza, this.altezza)

    ctx.textAlign = 'center'
    for (const g of posa.giocatori) {
      if (!g.comandato && !opz.nomiSempre) continue
      const r = this.rig[g.id]
      this.proiettato.set(g.x, 2.95, g.y).project(this.camera)
      if (this.proiettato.z > 1) continue
      const testo = r ? `${r.aspetto.cognome} · ${r.aspetto.numero}` : g.nome
      ctx.font = `700 ${Math.max(10, this.altezza * 0.019)}px system-ui, -apple-system, sans-serif`
      // Il nome resta dentro allo schermo anche quando il calciatore è sul
      // bordo: tagliato a metà non si legge, e serve proprio quando è lontano.
      const meta = ctx.measureText(testo).width / 2 + 6
      const x = clamp((this.proiettato.x * 0.5 + 0.5) * this.larghezza, meta, this.larghezza - meta)
      const y = clamp((-this.proiettato.y * 0.5 + 0.5) * this.altezza, 14, this.altezza - 14)
      ctx.lineWidth = 3.5
      ctx.strokeStyle = 'rgba(0,0,0,0.75)'
      ctx.strokeText(testo, x, y)
      ctx.fillStyle = g.comandato ? '#ffe86b' : '#ffffff'
      ctx.fillText(testo, x, y)
    }

    if (!posa.replay) return

    const banda = this.altezza * 0.055
    ctx.fillStyle = 'rgba(0,0,0,0.85)'
    ctx.fillRect(0, 0, this.larghezza, banda)
    ctx.fillRect(0, this.altezza - banda, this.larghezza, banda)

    // Nella banda bassa, non in quella alta: sopra c'è il punteggio, che è
    // largo quasi quanto lo schermo, e la scritta ci finiva sotto.
    const y = this.altezza - banda / 2
    ctx.font = `800 ${Math.max(10, banda * 0.52)}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    ctx.fillText('REPLAY', this.larghezza - banda * 0.8, y + 1)
    ctx.fillStyle = '#ff453a'
    ctx.beginPath()
    ctx.arc(this.larghezza - banda * 0.42, y, banda * 0.18, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    ctx.fillRect(0, this.altezza - banda, this.larghezza * clamp(posa.avanzamento, 0, 1), 2)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
  }

  // ---------------------------------------------------------------- utilità

  tieni<T extends { dispose(): void }>(x: T): T {
    this.daButtare.push(x)
    return x
  }

  texture(c: HTMLCanvasElement, colori = true): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c)
    if (colori) t.colorSpace = THREE.SRGBColorSpace
    return this.tieni(t)
  }

}

// ---------------------------------------------------------------- pezzi

const ASSE = new THREE.Vector3()
const CASA_ARBITRO = new THREE.Vector2(0, PITCH.halfWidth + 1.4)
const META_ARBITRO = new THREE.Vector2()
const VERSO_ARBITRO = new THREE.Vector2()
const VOLUTA = new THREE.Vector3()
const MIRA = new THREE.Vector3()

function gradino(g: number): { X: number; Z: number; alto: number } {
  const fuori = 2.2 + g * 1.25
  return {
    X: PITCH.halfLength + fuori,
    Z: PITCH.halfWidth + fuori,
    alto: 0.75 + g * 0.62,
  }
}

/** Un tifoso: busto e due braccia, fusi in una geometria sola da istanziare. */
/**
 * Il corpo di un tifoso: busto + due braccia. Con `alzate` le braccia salgono a
 * V sopra la testa — è la posa dell'esultanza, che sul gol sostituisce quella a
 * riposo per tutta la folla insieme.
 */
function corpoDiTifoso(alzate = false): THREE.BufferGeometry {
  const parti: THREE.BufferGeometry[] = []
  const busto = new THREE.BoxGeometry(0.3, 0.5, 0.22)
  busto.translate(0, 0.27, 0)
  parti.push(busto)

  for (const lato of [-1, 1] as const) {
    const braccio = new THREE.BoxGeometry(0.095, 0.4, 0.095)
    if (alzate) {
      // Base del braccio all'origine (spalla), poi lo inclino verso l'alto-fuori
      // e lo attacco alla spalla: due braccia a V sopra il busto.
      braccio.translate(0, 0.2, 0)
      braccio.rotateZ(lato * -0.95)
      braccio.translate(lato * 0.17, 0.46, 0)
    } else {
      braccio.translate(lato * 0.21, 0.25, 0)
    }
    parti.push(braccio)
  }

  const insieme = mergeGeometries(parti, false)
  for (const p of parti) p.dispose()
  return insieme ?? new THREE.BoxGeometry(0.3, 0.56, 0.22)
}

const cache = new Map<string, THREE.Color>()
function coloreDa(css: string): THREE.Color {
  let c = cache.get(css)
  if (!c) {
    c = new THREE.Color(
      css.startsWith('rgba')
        ? css.replace(/rgba?\(([^)]+)\)/, (_m, v) => {
            const [r, g, b] = String(v).split(',')
            return `rgb(${r},${g},${b})`
          })
        : css,
    )
    cache.set(css, c)
  }
  return c
}

/**
 * Il manto: strisce del taglio, righe di gesso e le zone consumate.
 *
 * Farlo con la texture invece che con la geometria significa linee nitide a
 * costo zero: una mesh sola, nessun z-fighting fra il prato e le righe.
 */
function disegnaManto(): HTMLCanvasElement {
  const PX = 64 // pixel per metro
  const c = document.createElement('canvas')
  c.width = PITCH.length * PX
  c.height = PITCH.width * PX
  const x = c.getContext('2d')!

  const strisce = 12
  const passo = c.width / strisce
  for (let i = 0; i < strisce; i++) {
    x.fillStyle = i % 2 ? '#2d8250' : '#256e43'
    x.fillRect(i * passo, 0, passo + 1, c.height)
  }

  let seme = 7
  const caso = () => {
    seme = (seme * 1664525 + 1013904223) >>> 0
    return seme / 4294967296
  }

  // Righe della macchina in senso opposto: il prato vero è tagliato a scacchi.
  x.globalAlpha = 0.05
  x.fillStyle = '#ffffff'
  for (let i = 0; i < c.height; i += PX * 0.75) x.fillRect(0, i, c.width, PX * 0.36)

  // Ciuffi: un verde perfetto sembra un tappetino.
  for (let i = 0; i < 5200; i++) {
    x.fillStyle = caso() < 0.5 ? '#0d3520' : '#5fae80'
    x.globalAlpha = 0.04 + caso() * 0.05
    x.fillRect(caso() * c.width, caso() * c.height, 2 + caso() * 10, 2 + caso() * 4)
  }
  x.globalAlpha = 1

  // Zone consumate: davanti alle porte e in mezzo, dove si gioca di più. È il
  // dettaglio che fa sembrare che ci abbiano giocato davvero.
  const consuma = (cx: number, cy: number, r: number) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, 'rgba(154,136,88,0.28)')
    g.addColorStop(1, 'rgba(154,136,88,0)')
    x.fillStyle = g
    x.beginPath()
    x.arc(cx, cy, r, 0, Math.PI * 2)
    x.fill()
  }
  consuma(PX * 2.2, c.height / 2, PX * 3.4)
  consuma(c.width - PX * 2.2, c.height / 2, PX * 3.4)
  consuma(c.width / 2, c.height / 2, PX * 2.6)

  const m = (v: number) => v * PX
  x.strokeStyle = 'rgba(255,255,255,0.9)'
  x.lineWidth = Math.max(2, 0.1 * PX)
  x.lineJoin = 'round'
  const bordo = x.lineWidth / 2
  x.strokeRect(bordo, bordo, c.width - bordo * 2, c.height - bordo * 2)

  x.beginPath()
  x.moveTo(c.width / 2, 0)
  x.lineTo(c.width / 2, c.height)
  x.stroke()

  x.beginPath()
  x.arc(c.width / 2, c.height / 2, m(3.6), 0, Math.PI * 2)
  x.stroke()

  for (const lato of [0, 1]) {
    const bordoX = lato ? c.width : 0
    const dentro = lato ? -m(PITCH.areaDepth) : m(PITCH.areaDepth)
    x.beginPath()
    x.moveTo(bordoX, c.height / 2 - m(PITCH.areaHalfWidth))
    x.lineTo(bordoX + dentro, c.height / 2 - m(PITCH.areaHalfWidth))
    x.lineTo(bordoX + dentro, c.height / 2 + m(PITCH.areaHalfWidth))
    x.lineTo(bordoX, c.height / 2 + m(PITCH.areaHalfWidth))
    x.stroke()

    for (const y of [0, c.height]) {
      x.beginPath()
      x.arc(bordoX + (lato ? -m(0.7) : m(0.7)), y, m(0.7), 0, Math.PI * 2)
      x.stroke()
    }
  }

  x.fillStyle = 'rgba(255,255,255,0.9)'
  for (const px of [c.width / 2, m(PITCH.areaDepth * 0.55), c.width - m(PITCH.areaDepth * 0.55)]) {
    x.beginPath()
    x.arc(px, c.height / 2, m(0.09), 0, Math.PI * 2)
    x.fill()
  }
  return c
}

/** Mappa di normali per l'erba: fili corti orientati a caso, in blu-normale. */
function disegnaRilievoErba(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const x = c.getContext('2d')!
  x.fillStyle = 'rgb(128,128,255)'
  x.fillRect(0, 0, 128, 128)

  let seme = 991
  const caso = () => {
    seme = (seme * 1664525 + 1013904223) >>> 0
    return seme / 4294967296
  }
  x.lineWidth = 1
  for (let i = 0; i < 1400; i++) {
    const a = caso() * Math.PI * 2
    const nx = Math.round(128 + Math.cos(a) * 62)
    const ny = Math.round(128 + Math.sin(a) * 62)
    x.strokeStyle = `rgb(${nx},${ny},235)`
    const px = caso() * 128
    const py = caso() * 128
    x.beginPath()
    x.moveTo(px, py)
    x.lineTo(px + Math.cos(a) * 2.4, py + Math.sin(a) * 2.4)
    x.stroke()
  }
  return c
}

function disegnaCartellone(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 96
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 512, 0)
  g.addColorStop(0, '#0b3a22')
  g.addColorStop(0.5, '#12603a')
  g.addColorStop(1, '#0b3a22')
  x.fillStyle = g
  x.fillRect(0, 0, 512, 96)
  x.fillStyle = 'rgba(255,255,255,0.08)'
  x.fillRect(0, 0, 512, 6)
  x.fillRect(0, 90, 512, 6)

  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillStyle = '#8ef0b4'
  x.font = '800 46px system-ui, -apple-system, sans-serif'
  x.fillText('VLG', 92, 50)
  x.fillStyle = 'rgba(255,255,255,0.92)'
  x.font = '700 33px system-ui, -apple-system, sans-serif'
  x.fillText('VERSO LA GLORIA', 316, 50)
  return c
}

function disegnaRete(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const x = c.getContext('2d')!
  x.strokeStyle = 'rgba(255,255,255,0.9)'
  x.lineWidth = 2
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * 128
    x.beginPath()
    x.moveTo(p, 0)
    x.lineTo(p, 128)
    x.moveTo(0, p)
    x.lineTo(128, p)
    x.stroke()
  }
  return c
}

function disegnaPalla(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const x = c.getContext('2d')!
  x.fillStyle = '#f7f9f7'
  x.fillRect(0, 0, 256, 128)
  x.fillStyle = '#1c2620'
  const macchie: Array<[number, number, number]> = [
    [40, 40, 15],
    [128, 26, 13],
    [210, 46, 15],
    [80, 96, 14],
    [172, 100, 14],
    [246, 84, 12],
  ]
  for (const [mx, my, r] of macchie) {
    x.beginPath()
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2
      const px = mx + Math.cos(a) * r
      const py = my + Math.sin(a) * r
      if (i === 0) x.moveTo(px, py)
      else x.lineTo(px, py)
    }
    x.closePath()
    x.fill()
  }
  return c
}

function disegnaAlone(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.4, 'rgba(255,240,200,0.35)')
  g.addColorStop(1, 'rgba(255,240,200,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  return c
}
