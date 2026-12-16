/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La vetrina: un calciatore solo, grande, che gira.
 *
 * Serve a una cosa che dallo stadio non si può fare — **guardarlo in faccia**.
 * In partita è alto due centimetri e visto da dietro: qualunque difetto del
 * modello lì si nasconde, e infatti si è nascosto a lungo. Qui è alto mezzo
 * schermo e si gira, quindi o funziona o si vede.
 *
 * La scena è ridotta all'osso — un piano, due luci, una telecamera — proprio
 * perché quello che si guarda sia il corpo e nient'altro. Il modello è lo
 * stesso identico che scende in campo: viene da `calciatore.ts`, non è una
 * copia fatta apposta per la vetrina.
 */

import * as THREE from 'three'
import { PLAYER } from '@shared/sim/constants.ts'
import { creaCalciatore, type DatiCalciatore, type Officina, type Rig } from './calciatore.ts'

export type Posa = 'fermo' | 'corsa' | 'tiro' | 'esulta'

export class Vetrina implements Officina {
  private renderer: THREE.WebGLRenderer
  private scena = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private supporto = new THREE.Group()
  private rig: Rig | null = null
  private daButtare: Array<{ dispose(): void }> = []

  private orologio = 0
  private tempoPrecedente = performance.now()
  private giro = 0
  /** Vero mentre il dito trascina: si guarda dove si vuole, non dove capita. */
  private trascinato = false
  private rafId = 0

  posa: Posa = 'fermo'
  giraDaSolo = true
  private vicino = false

  /** Primo piano sulla testa, o figura intera. */
  guardaDaVicino(si: boolean): void {
    this.vicino = si
    this.inquadra()
  }

  constructor(
    private canvas: HTMLCanvasElement,
    dati: DatiCalciatore,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.1
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40)

    // Luce da studio: una chiave calda davanti-alto, una fredda di rimando
    // dietro. Basta a leggere i volumi senza inventarsi uno stadio.
    this.scena.add(new THREE.HemisphereLight(0xdfeaff, 0x101a14, 0.85))
    const chiave = new THREE.DirectionalLight(0xfff2e0, 2.1)
    chiave.position.set(2.2, 3.4, 3)
    chiave.castShadow = true
    chiave.shadow.mapSize.set(1024, 1024)
    chiave.shadow.camera.left = -1.5
    chiave.shadow.camera.right = 1.5
    chiave.shadow.camera.top = 2.6
    chiave.shadow.camera.bottom = -0.2
    chiave.shadow.bias = -0.0012
    this.scena.add(chiave)
    const rimando = new THREE.DirectionalLight(0x9fd4ff, 0.7)
    rimando.position.set(-2.6, 1.8, -2.4)
    this.scena.add(rimando)

    // Il pavimento: prende l'ombra e non si vede.
    const piano = new THREE.Mesh(
      this.tieni(new THREE.CircleGeometry(2.2, 40)),
      this.tieni(new THREE.ShadowMaterial({ opacity: 0.4 })),
    )
    piano.rotation.x = -Math.PI / 2
    piano.receiveShadow = true
    this.scena.add(piano)

    const cerchio = new THREE.Mesh(
      this.tieni(new THREE.RingGeometry(0.62, 0.66, 48)),
      this.tieni(
        new THREE.MeshBasicMaterial({
          color: 0x30d158,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
        }),
      ),
    )
    cerchio.rotation.x = -Math.PI / 2
    cerchio.position.y = 0.002
    this.scena.add(cerchio)

    this.scena.add(this.supporto)
    this.cambia(dati)
    this.ridimensiona()
    this.avvia()
  }

  // ---------------------------------------------------------------- officina

  tieni<T extends { dispose(): void }>(x: T): T {
    this.daButtare.push(x)
    return x
  }

  texture(c: HTMLCanvasElement, colori = true): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c)
    if (colori) t.colorSpace = THREE.SRGBColorSpace
    return this.tieni(t)
  }

  // ---------------------------------------------------------------- vita

  /** Mette in vetrina un altro calciatore, buttando il precedente. */
  cambia(dati: DatiCalciatore): void {
    if (this.rig) this.supporto.remove(this.rig.radice)
    this.rig = creaCalciatore(dati, this)
    this.rig.anello.visible = false
    this.rig.freccia.visible = false
    this.supporto.add(this.rig.radice)
  }

  /** Il dito trascina: gradi di rotazione, non pixel. */
  ruota(dx: number): void {
    this.trascinato = true
    this.giro += dx * 0.01
  }

  riprendiAGirare(): void {
    this.trascinato = false
  }

  ridimensiona(): void {
    const r = this.canvas.getBoundingClientRect()
    const w = Math.max(1, Math.round(r.width))
    const h = Math.max(1, Math.round(r.height))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()

    this.inquadra()
  }

  /**
   * Due inquadrature, e servono tutte e due: **intero** per giudicare le
   * proporzioni, **primo piano** per la testa — che è la parte che da lontano
   * si perdona e da vicino no.
   */
  private inquadra(): void {
    const stretto = Math.max(1, 1.45 / this.camera.aspect)
    if (this.vicino) {
      this.camera.position.set(0, 1.58, 1.15 * stretto)
      this.camera.lookAt(0, 1.5, 0)
    } else {
      this.camera.position.set(0, 1.0, 3.5 * stretto)
      this.camera.lookAt(0, 0.92, 0)
    }
  }

  private avvia(): void {
    const ciclo = () => {
      this.rafId = requestAnimationFrame(ciclo)
      const ora = performance.now()
      const dt = Math.min((ora - this.tempoPrecedente) / 1000, 0.05)
      this.tempoPrecedente = ora
      this.orologio += dt

      if (this.giraDaSolo && !this.trascinato) this.giro += dt * 0.55
      this.supporto.rotation.y = this.giro
      this.muovi(dt)
      this.renderer.render(this.scena, this.camera)
    }
    this.rafId = requestAnimationFrame(ciclo)
  }

  /**
   * Le pose. Sono le stesse quattro che si vedono in campo, e stanno qui perché
   * un modello va guardato **anche in movimento**: da fermo si perdona tutto.
   */
  private muovi(dt: number): void {
    const r = this.rig
    if (!r) return
    void dt

    const t = this.orologio
    const corsa = this.posa === 'corsa'
    const passo = corsa ? Math.sin(t * 7.5) : 0

    r.corpo.rotation.x = corsa ? 0.14 : 0
    r.radice.position.y = corsa ? Math.abs(Math.cos(t * 7.5)) * 0.03 : 0

    for (const [i, lato] of ([-1, 1] as const).entries()) {
      const oscilla = passo * lato
      const gamba = r.gambe[i]!
      const braccio = r.braccia[i]!

      if (this.posa === 'tiro') {
        gamba.alto.rotation.x = lato > 0 ? -1.15 : 0.35
        gamba.basso.rotation.x = lato > 0 ? 0.15 : 0.5
        braccio.alto.rotation.x = lato > 0 ? 0.6 : -1.1
        braccio.alto.rotation.z = lato * 0.55
        braccio.basso.rotation.x = -0.4
      } else if (this.posa === 'esulta') {
        const salto = Math.abs(Math.sin(t * 4)) * 0.16
        r.radice.position.y = salto
        gamba.alto.rotation.x = -salto * 1.4
        gamba.basso.rotation.x = salto * 2
        braccio.alto.rotation.x = -2.5
        braccio.alto.rotation.z = lato * 0.5
        braccio.basso.rotation.x = -0.25
      } else {
        gamba.alto.rotation.x = oscilla * 0.9
        gamba.basso.rotation.x = Math.max(0, -oscilla) * 1.1 + 0.12
        braccio.alto.rotation.x = -oscilla * 0.85
        braccio.alto.rotation.z = lato * 0.3
        braccio.basso.rotation.x = -0.5 - Math.abs(oscilla) * 0.3
      }
    }

    // La testa segue chi guarda, non il corpo: è il dettaglio che fa la
    // differenza fra un manichino e qualcuno. L'angolo va però riportato dentro
    // il giro e poi limitato — sommandolo così com'è, dopo qualche rotazione la
    // testa si era avvitata e il calciatore guardava all'indietro.
    const giroTondo = Math.atan2(Math.sin(this.giro), Math.cos(this.giro))
    r.testa.rotation.y = -Math.max(-0.45, Math.min(0.45, giroTondo * 0.35))
    r.testa.rotation.x = corsa ? -0.1 : Math.sin(t * 0.8) * 0.05
    void PLAYER
  }

  distruggi(): void {
    cancelAnimationFrame(this.rafId)
    for (const x of this.daButtare) x.dispose()
    this.daButtare = []
    this.renderer.dispose()
  }
}
