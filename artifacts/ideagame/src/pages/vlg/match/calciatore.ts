/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il calciatore: il modello, e basta.
 *
 * Sta in un file suo perché è la cosa che si ritocca più spesso e che si deve
 * poter **guardare da vicino** senza costruirci attorno uno stadio: la vetrina
 * (`Vetrina.tsx`) usa esattamente questo, con una scena di tre oggetti, e quello
 * che vedi lì è identico a quello che scende in campo.
 *
 * Le misure sono in metri e sommate fanno un calciatore di 1,80.
 */

import * as THREE from 'three'
import { MATCH, PLAYER } from '../sim/constants.ts'
import { aspettoDi, type Aspetto } from './aspetto.ts'

/** Quel poco che serve per costruire un corpo: nome, club, e due attributi. */
export interface DatiCalciatore {
  id: number
  team: 0 | 1
  posto: number
  nome: string
  squadraReale: string
  potenza: number
  velocita: number
}

/**
 * Chi tiene il conto di geometrie e materiali da buttare via.
 *
 * Il modello non sa dove finirà — in una partita o in una vetrina — e non deve
 * saperlo: chiede solo a chi lo costruisce di ricordarsi cosa liberare quando
 * la schermata si chiude.
 */
export interface Officina {
  tieni<T extends { dispose(): void }>(x: T): T
  texture(c: HTMLCanvasElement, colori?: boolean): THREE.CanvasTexture
}

function pezzo(o: Officina, geometria: THREE.BufferGeometry, materiale: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(o.tieni(geometria), materiale)
  m.castShadow = true
  return m
}

/** Misure del corpo, in metri. Sommate fanno un calciatore di 1,80. */
export const CORPO = {
  coscia: 0.42,
  gamba: 0.4,
  anca: 0.86,
  busto: 0.54,
  spalle: 1.42,
  braccio: 0.3,
  avambraccio: 0.28,
  testaR: 0.142,
  testaY: 1.685,
  raggioFianchi: 0.16,
  raggioSpalle: 0.21,
} as const

/**
 * Il completo.
 *
 * **La maglia è quella del club vero**: colori sociali e disegno, gli stessi
 * dello stemma nelle liste. Da lì nasce però un problema serio — se i tuoi
 * quattro vengono da quattro squadre diverse, e altrettanto i suoi, capire al
 * volo chi è tuo diventa difficile. Per questo **calzoncini e calzettoni
 * restano della lega**, rosso o blu, e sotto i piedi c'è un cerchietto del
 * colore della squadra: dall'alto sono le due cose che si vedono sempre.
 */
export const KIT = {
  calzoncini: [0x8e1710, 0x083f7a],
  calzettoni: [0xe03a30, 0x0b6fd6],
  cerchio: [0xff2d20, 0x2a9bff],
  portiere: '#ffd60a',
  bordoPortiere: '#7d6406',
  calzonciniPortiere: 0x4a3c04,
  calzettoniPortiere: 0xc9a208,
}

/** Un arto: due segmenti incernierati, così il ginocchio piega davvero. */
export interface Arto {
  alto: THREE.Group
  basso: THREE.Group
}

export interface Rig {
  radice: THREE.Group
  /** Tutto il corpo, ruotato secondo dove guarda e inclinato quando cade. */
  corpo: THREE.Group
  gambe: [Arto, Arto]
  braccia: [Arto, Arto]
  testa: THREE.Group
  freccia: THREE.Mesh
  anello: THREE.Mesh
  /** Solo l'arbitro ce l'ha. */
  cartellino: THREE.Mesh | null
  /** Da chi dipende com'è fatto: si calcola una volta sola. */
  aspetto: Aspetto
}


/**
 * Il corpo di un calciatore, costruito addosso al suo aspetto.
 *
 * Si fa alla prima posa e non nel costruttore, perché prima non si sa chi
 * scende in campo: nome, club e attributi arrivano con la partita.
 */
export function creaCalciatore(g: DatiCalciatore, o: Officina, arbitro = false): Rig {
  const a = aspettoDi(g)
  const portiere = !arbitro && g.posto === MATCH.keeperIndex

  const opaco = (c: number | string, ruvidezza = 0.75) =>
    o.tieni(new THREE.MeshStandardMaterial({ color: c, roughness: ruvidezza, metalness: 0 }))

  // Il portiere no: nel calcio vero il portiere è l'unico che non indossa la
  // maglia della squadra, ed è anche l'unico che si deve riconoscere a colpo
  // d'occhio in mezzo all'area.
  const coloreMaglia = arbitro ? '#1c1c1e' : portiere ? KIT.portiere : a.club.primo
  const coloreBordo = arbitro ? '#ffd60a' : portiere ? KIT.bordoPortiere : a.club.secondo
  // Ruvidezza da tessuto (0.66): a 0.5 la maglia, con l'env-map dello stadio,
  // specchiava i fari e sembrava plastica lucida. Più alta diffonde la luce come
  // stoffa sintetica vera, pur tenendo un filo di lucentezza sotto il sole.
  const maglia = o.tieni(
    new THREE.MeshStandardMaterial({
      map: o.texture(disegnaMaglia(a, portiere, arbitro)),
      roughness: 0.66,
    }),
  )
  const magliaPiena = opaco(coloreMaglia, 0.64)
  const magliaBordo = opaco(coloreBordo, 0.64)
  const calzoncini = opaco(
    arbitro ? 0x121214 : portiere ? KIT.calzonciniPortiere : KIT.calzoncini[g.team]!,
    0.58,
  )
  const calzettoni = opaco(
    arbitro ? 0x1c1c1e : portiere ? KIT.calzettoniPortiere : KIT.calzettoni[g.team]!,
    0.62,
  )
  const pelle = opaco(a.pelle, 0.72)
  const capelli = opaco(a.capelli, 0.95)
  // I vertici bassi dello scarpino sono dipinti scuri: è così che si fa la
  // suola senza attaccare un secondo pezzo sotto al piede.
  const scarpe = o.tieni(
    new THREE.MeshStandardMaterial({
      color: a.scarpe,
      roughness: 0.35,
      metalness: 0,
      vertexColors: true,
    }),
  )

  const S = a.statura
  const L = a.corporatura
  const radice = new THREE.Group()
  const corpo = new THREE.Group()
  corpo.scale.set(1, S, 1)
  radice.add(corpo)

  // ---- gambe
  //
  // Coscia e polpaccio sono **rastremati**: grossi in alto, sottili in basso.
  // Con le capsule a raggio costante la gamba era un tubo, e due tubi attaccati
  // non fanno una gamba nemmeno da lontano.
  const gambe: Arto[] = []
  for (const lato of [-1, 1] as const) {
    const alto = new THREE.Group()
    alto.position.set(lato * 0.115 * L, CORPO.anca, 0)
    alto.add(pezzo(o, tronco(0.1 * L, 0.072 * L, CORPO.coscia), pelle))

    const basso = new THREE.Group()
    basso.position.y = -CORPO.coscia
    // Il polpaccio si gonfia sotto il ginocchio e si stringe alla caviglia: è
    // la differenza fra una gamba e un manico di scopa.
    basso.add(pezzo(o, tronco(0.086 * L, 0.05 * L, CORPO.gamba), calzettoni))

    const scarpa = new THREE.Mesh(o.tieni(scarpino()), scarpe)
    scarpa.position.y = -CORPO.gamba + 0.012
    scarpa.castShadow = true
    basso.add(scarpa)

    alto.add(basso)
    corpo.add(alto)
    gambe.push({ alto, basso })
  }

  // ---- calzoncini: stretti in vita, larghi sulla coscia.
  const bacino = new THREE.Mesh(
    o.tieni(new THREE.CylinderGeometry(0.185 * L, 0.2 * L, 0.24, 20)),
    calzoncini,
  )
  bacino.position.y = CORPO.anca + 0.09
  bacino.scale.z = 0.68
  bacino.castShadow = true
  corpo.add(bacino)

  // ---- busto
  //
  // Era un cilindro con due calotte incollate, e da vicino si vedeva: una
  // lattina. Adesso è un profilo fatto girare — stretto in vita, che si apre
  // salendo fino alla linea delle spalle e poi rientra verso il collo. È la V
  // del torso, la cosa che un cilindro per definizione non può avere.
  const rSpalle = CORPO.raggioSpalle * L
  const rFianchi = CORPO.raggioFianchi * L
  const yVita = CORPO.anca + 0.08

  // Larghezza in frazioni del raggio dei fianchi, altezza in frazioni del busto.
  // L'ultimo tratto rientra piano e non di colpo: se il busto si chiude troppo
  // in fretta le braccia sembrano attaccate con due bottoni.
  const profiloBusto: Array<[number, number]> = [
    [0.92, 0.0],
    [0.97, 0.1],
    [1.03, 0.22],
    [1.1, 0.35],
    [1.18, 0.48],
    [1.25, 0.6],
    [1.3, 0.71],
    [1.33, 0.8],
    [1.32, 0.87],
    [1.24, 0.92],
    [1.04, 0.96],
    [0.68, 0.99],
    [0.36, 1.01],
  ]

  const geoBusto = new THREE.LatheGeometry(
    profiloBusto.map(([r, t]) => new THREE.Vector2(r * rFianchi, t * CORPO.busto)),
    30,
  )
  /*
    Le UV verticali le rifacciamo noi. Il tornio le distribuisce **per punto del
    profilo**, e siccome i punti si infittiscono sulle spalle (lì la curva gira)
    il disegno della maglia si stirerebbe proprio dove ci sono cognome e numero.
    Ricalcolate sull'altezza vera, la texture sta addosso come sta una maglia.
  */
  const uvBusto = geoBusto.attributes.uv!
  const posBusto = geoBusto.attributes.position!
  const altoBusto = profiloBusto[profiloBusto.length - 1]![1] * CORPO.busto
  for (let i = 0; i < uvBusto.count; i++) {
    uvBusto.setY(i, posBusto.getY(i) / altoBusto)
  }

  const busto = new THREE.Mesh(o.tieni(geoBusto), maglia)
  busto.position.y = yVita
  busto.scale.z = 0.66
  busto.castShadow = true
  corpo.add(busto)

  // ---- braccia
  const braccia: Arto[] = []
  for (const lato of [-1, 1] as const) {
    const alto = new THREE.Group()
    alto.position.set(lato * (rSpalle + 0.014), CORPO.spalle, 0)
    alto.add(pezzo(o, tronco(0.068 * L, 0.05 * L, CORPO.braccio), magliaPiena))

    // La spalla: senza, il braccio spuntava da uno spigolo. Sta attaccata al
    // braccio e non al busto, come il deltoide — così quando il braccio si
    // alza, si alza anche lei. Bassa e schiacciata: tonda e grossa diventava
    // una spallina imbottita.
    const spalla = new THREE.Mesh(
      o.tieni(new THREE.SphereGeometry(0.066 * L, 14, 10)),
      magliaPiena,
    )
    spalla.position.y = -0.012
    spalla.scale.set(1, 0.82, 0.92)
    spalla.castShadow = true
    alto.add(spalla)

    const basso = new THREE.Group()
    basso.position.y = -CORPO.braccio
    basso.add(
      pezzo(
        o,
        tronco(0.056 * L, 0.041 * L, CORPO.avambraccio),
        a.manicheLunghe ? magliaPiena : pelle,
      ),
    )

    // La mano: era una pallina. Adesso è piatta, con il polso e il pollice
    // dalla parte giusta — quel poco che serve perché sia una mano.
    basso.add(mano(o, pelle, lato, 1))
    if (portiere) basso.add(mano(o, opaco(0xf2f4f6, 0.6), lato, 1.42))

    // Bordo manica nel secondo colore del club: chiude la manica invece di
    // farla finire di netto sulla pelle.
    const bordoManica = new THREE.Mesh(
      o.tieni(new THREE.CylinderGeometry(0.06 * L, 0.057 * L, 0.045, 16, 1, true)),
      magliaBordo,
    )
    bordoManica.position.y = -CORPO.braccio * 0.94
    alto.add(bordoManica)

    alto.add(basso)
    corpo.add(alto)
    braccia.push({ alto, basso })
  }

  // ---- collo e testa
  // Un collo vero: prima era un mozzicone dentro le spalle, e senza collo la
  // testa non sembra attaccata — sembra posata.
  const collo = new THREE.Mesh(
    o.tieni(new THREE.CylinderGeometry(0.062, 0.084, 0.17, 14)),
    pelle,
  )
  collo.position.y = CORPO.spalle + 0.09
  corpo.add(collo)

  const testa = costruisciTesta(o, a, pelle, capelli)
  corpo.add(testa)

  // Il cerchietto della squadra: con le maglie dei club addosso, è quello che
  // dice a chi appartiene un calciatore senza doverci pensare.
  if (!arbitro) {
  const squadra = new THREE.Mesh(
    o.tieni(new THREE.RingGeometry(PLAYER.radius * 0.72, PLAYER.radius * 1.02, 24)),
    o.tieni(
      new THREE.MeshBasicMaterial({
        color: KIT.cerchio[g.team]!,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  )
  squadra.rotation.x = -Math.PI / 2
  squadra.position.y = 0.02
  radice.add(squadra)
  }

  // ---- indicatori del calciatore comandato
  const anello = new THREE.Mesh(
    o.tieni(new THREE.RingGeometry(PLAYER.radius * 1.3, PLAYER.radius * 1.6, 28)),
    o.tieni(
      new THREE.MeshBasicMaterial({
        color: 0xffe05a,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    ),
  )
  anello.rotation.x = -Math.PI / 2
  anello.position.y = 0.03
  anello.visible = false
  radice.add(anello)

  const freccia = new THREE.Mesh(
    o.tieni(new THREE.ConeGeometry(0.17, 0.3, 4)),
    o.tieni(new THREE.MeshBasicMaterial({ color: 0xffe05a })),
  )
  freccia.rotation.x = Math.PI
  freccia.position.y = 2.2
  freccia.visible = false
  radice.add(freccia)

  let cartellino: THREE.Mesh | null = null
  if (arbitro) {
    // Il cartellino sta in mano destra e si accende solo quando serve.
    const carta = new THREE.Mesh(
      o.tieni(new THREE.PlaneGeometry(0.11, 0.16)),
      o.tieni(new THREE.MeshBasicMaterial({ color: 0xffd60a, side: THREE.DoubleSide })),
    )
    carta.position.set(0, -CORPO.avambraccio - 0.11, 0.02)
    carta.visible = false
    braccia[1]!.basso.add(carta)
    cartellino = carta
  }

  return {
    radice,
    corpo,
    gambe: [gambe[0]!, gambe[1]!],
    braccia: [braccia[0]!, braccia[1]!],
    testa,
    freccia,
    anello,
    cartellino,
    aspetto: a,
  }
}



/**
 * Un segmento d'arto: appeso al proprio estremo alto — così ruotandolo oscilla
 * come un braccio o una gamba — e **rastremato**, più grosso sopra che sotto.
 *
 * La rastrematura è tutta la differenza: una capsula ha lo stesso raggio dalla
 * spalla al polso, e un corpo fatto di capsule sembra montato con i tubi
 * dell'idraulico. Le estremità restano tonde perché ginocchio e gomito devono
 * poter piegare senza aprire un buco.
 */
function tronco(rSu: number, rGiu: number, lunghezza: number): THREE.BufferGeometry {
  const punti: THREE.Vector2[] = []
  const N = 4

  // Dal basso verso l'alto: il verso conta, il tornio ci ricava le normali.
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * (Math.PI / 2)
    punti.push(new THREE.Vector2(Math.sin(t) * rGiu, -lunghezza - Math.cos(t) * rGiu * 0.8))
  }
  // Il fianco, con due punti in mezzo: senza, la sfumatura si vede a scalini.
  for (const f of [0.66, 0.33]) {
    punti.push(new THREE.Vector2(rGiu + (rSu - rGiu) * (1 - f), -lunghezza * f))
  }
  for (let i = N; i >= 0; i--) {
    const t = (i / N) * (Math.PI / 2)
    punti.push(new THREE.Vector2(Math.sin(t) * rSu, Math.cos(t) * rSu * 0.8))
  }

  return new THREE.LatheGeometry(punti, 16)
}

/**
 * Lo scarpino.
 *
 * Era una sfera schiacciata: da lontano passava, da vicino era un sasso. Un
 * piede però non è un solido di rotazione — ha un profilo — quindi qui si
 * disegna quel profilo di lato (tacco, collo, punta) e lo si **estrude** in
 * larghezza, con lo spigolo smussato perché la pelle di una scarpa non ha
 * angoli vivi.
 *
 * La suola si ottiene colorando i vertici più bassi invece di attaccarci un
 * altro pezzo: costa niente e non lascia la fessura che lascerebbe una
 * piastrella incollata sotto.
 */
function scarpino(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  // Profilo di lato, in metri: x avanti, y su, la caviglia nell'origine.
  s.moveTo(-0.058, -0.042)
  s.lineTo(0.104, -0.042)
  s.quadraticCurveTo(0.138, -0.04, 0.138, -0.014)
  s.quadraticCurveTo(0.13, 0.004, 0.084, 0.012)
  s.lineTo(0.03, 0.022)
  s.quadraticCurveTo(0.008, 0.03, 0.002, 0.054)
  s.lineTo(-0.028, 0.058)
  s.quadraticCurveTo(-0.058, 0.052, -0.062, 0.006)
  s.closePath()

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.058,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 6,
  })

  // L'estrusione nasce guardando avanti lungo z: la si gira perché la punta
  // guardi dove guarda il calciatore, e la si centra sul piede.
  g.rotateY(-Math.PI / 2)
  g.translate(0.023, 0, 0)

  // La suola: scura, e presa per altezza invece che per faccia.
  const pos = g.attributes.position!
  const colori = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const scuro = pos.getY(i) < -0.038 ? 0.3 : 1
    colori[i * 3] = scuro
    colori[i * 3 + 1] = scuro
    colori[i * 3 + 2] = scuro
  }
  g.setAttribute('color', new THREE.BufferAttribute(colori, 3))

  return g
}

/**
 * La mano.
 *
 * Una sfera non è una mano: è una pallina infilata sul polso, e in vetrina si
 * vedeva solo quello. Una mano vera è **piatta** — larga davanti-dietro,
 * sottile di fianco quando il braccio pende — ha un polso più stretto del palmo
 * e ha il pollice davanti. Sono tre pezzi, e bastano.
 */
function mano(o: Officina, materiale: THREE.Material, lato: -1 | 1, quanto: number): THREE.Group {
  const g = new THREE.Group()
  g.position.y = -CORPO.avambraccio - 0.012

  const polso = new THREE.Mesh(
    o.tieni(new THREE.CylinderGeometry(0.032 * quanto, 0.038 * quanto, 0.035, 12)),
    materiale,
  )
  polso.position.y = 0.012
  polso.scale.z = 0.85
  g.add(polso)

  const palmo = new THREE.Mesh(o.tieni(new THREE.SphereGeometry(0.052 * quanto, 12, 10)), materiale)
  palmo.position.y = -0.032
  palmo.scale.set(0.46, 1.25, 0.82)
  palmo.castShadow = true
  g.add(palmo)

  // Il pollice sta davanti e verso l'interno: è l'unico dettaglio che dice da
  // che parte è girata la mano.
  const pollice = new THREE.Mesh(
    o.tieni(new THREE.SphereGeometry(0.022 * quanto, 8, 6)),
    materiale,
  )
  pollice.position.set(-lato * 0.012, -0.026, 0.034 * quanto)
  pollice.scale.set(0.8, 1.5, 0.9)
  pollice.rotation.x = 0.5
  g.add(pollice)

  return g
}

/**
 * La testa.
 *
 * Era una sfera con sopra una calotta di capelli, e da vicino non c'era verso
 * di farla sembrare una testa: la sfera non ha mascella, e la calotta finiva con
 * un bordo netto a metà cranio — un coperchio.
 *
 * Adesso il cranio è un profilo fatto girare: largo alle tempie, che si
 * restringe verso il mento. E la faccia non è geometria ma **disegno** — occhi,
 * sopracciglia e bocca dipinti su una texture. È come si fanno le facce nei
 * giochi a pochi poligoni: costa un disegno invece di dieci solidi appiccicati,
 * e si legge a qualunque distanza.
 */
function costruisciTesta(
  o: Officina,
  a: Aspetto,
  pelle: THREE.Material,
  capelli: THREE.Material,
): THREE.Group {
  const testa = new THREE.Group()
  testa.position.y = CORPO.testaY
  const R = CORPO.testaR

  // Il profilo, dal mento alla nuca, in frazioni di R. Il punto più largo sta
  // all'altezza delle tempie, non a metà come in una sfera.
  const profilo: Array<[number, number]> = [
    [0.02, -0.92],
    [0.26, -0.88],
    [0.52, -0.74],
    [0.74, -0.5],
    [0.9, -0.2],
    [0.98, 0.1],
    [1.0, 0.34],
    [0.94, 0.58],
    [0.78, 0.78],
    [0.5, 0.93],
    [0.2, 1.0],
    [0.02, 1.02],
  ]

  const faccia = o.texture(disegnaFaccia(a))
  faccia.wrapS = THREE.RepeatWrapping
  // Il giro del profilo parte da davanti: spostando di mezzo giro, il centro
  // del disegno — dove stanno occhi e bocca — cade esattamente sulla faccia.
  faccia.offset.x = 0.5

  const geoCranio = new THREE.LatheGeometry(
    profilo.map(([x, y]) => new THREE.Vector2(Math.max(0.001, x * R), y * R)),
    28,
  )
  /*
    Anche qui le UV verticali vanno rifatte sull'altezza vera. Il tornio le
    distribuisce per punto del profilo, e i punti sono fitti dove la curva gira
    — mento e nuca: risultato, la faccia finiva stampata **sulla fronte**,
    nascosta sotto i capelli. Da fuori sembrava semplicemente che non ci fosse.
  */
  const uvCranio = geoCranio.attributes.uv!
  const posCranio = geoCranio.attributes.position!
  const mento = profilo[0]![1] * R
  const cima = profilo[profilo.length - 1]![1] * R
  for (let i = 0; i < uvCranio.count; i++) {
    uvCranio.setY(i, (posCranio.getY(i) - mento) / (cima - mento))
  }

  const cranio = new THREE.Mesh(
    o.tieni(geoCranio),
    o.tieni(new THREE.MeshStandardMaterial({ map: faccia, roughness: 0.85 })),
  )
  cranio.scale.z = 0.94
  cranio.castShadow = true
  testa.add(cranio)

  // Orecchie: piccole, schiacciate, all'altezza degli occhi.
  for (const lato of [-1, 1] as const) {
    const orecchio = new THREE.Mesh(o.tieni(new THREE.SphereGeometry(R * 0.2, 10, 8)), pelle)
    orecchio.position.set(lato * R * 0.9, R * 0.04, -R * 0.02)
    orecchio.scale.set(0.42, 1, 0.7)
    testa.add(orecchio)
  }

  // Il naso: un cuneo minuscolo. Costa niente e toglie l'aria da manichino più
  // di qualunque altra cosa.
  const naso = new THREE.Mesh(o.tieni(new THREE.ConeGeometry(R * 0.15, R * 0.28, 6)), pelle)
  naso.rotation.x = Math.PI / 2.3
  naso.position.set(0, -R * 0.05, R * 0.87)
  testa.add(naso)

  for (const p of capigliatura(a, R)) {
    const materiale = p.fascia
      ? o.tieni(new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.7 }))
      : capelli
    const m = new THREE.Mesh(o.tieni(p.geometria), materiale)
    m.position.set(p.x, p.y, p.z)
    if (p.scala) m.scale.set(p.scala[0], p.scala[1], p.scala[2])
    m.rotation.x = p.fascia ? 0 : -0.16
    testa.add(m)
  }

  return testa
}

/**
 * La faccia, dipinta.
 *
 * Il profilo del cranio gira attorno all'asse: la texture si srotola in
 * orizzontale (u = il giro) e in verticale segue il profilo dal mento alla
 * nuca. Quindi il disegno va messo in mezzo — lì cade la faccia — e ai lati
 * resta la pelle liscia delle guance e della nuca.
 */
function disegnaFaccia(a: Aspetto): HTMLCanvasElement {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!

  const carne = `#${a.pelle.toString(16).padStart(6, '0')}`
  x.fillStyle = carne
  x.fillRect(0, 0, W, H)

  // Un po' di colore sulle guance e ombra sotto: senza, la pelle è plastica.
  const guance = x.createRadialGradient(W / 2, H * 0.58, 10, W / 2, H * 0.58, W * 0.2)
  guance.addColorStop(0, 'rgba(190,90,70,0.14)')
  guance.addColorStop(1, 'rgba(190,90,70,0)')
  x.fillStyle = guance
  x.fillRect(0, 0, W, H)

  // La barba si dipinge, non si costruisce: fatta di geometria era una calotta
  // attorno a mezza testa — un passamontagna. Disegnata segue la mascella.
  if (a.barba !== 'niente') {
    const piena = a.barba === 'piena'
    x.save()
    // Segue la mascella e lascia scoperte guance e labbro: una macchia tonda
    // grande metà faccia non era una barba, era una maschera.
    x.globalAlpha = piena ? 0.42 : 0.2
    x.fillStyle = `#${a.capelli.toString(16).padStart(6, '0')}`
    x.beginPath()
    x.ellipse(W / 2, H * 0.78, W * 0.072, H * (piena ? 0.12 : 0.085), 0, 0, Math.PI * 2)
    x.fill()
    x.restore()
  }

  const cx = W / 2
  /*
    Dove cadono gli occhi non è una scelta di gusto: è un conto. Il disegno si
    srotola sull'altezza vera della testa, dal mento (in basso) alla nuca (in
    alto), quindi la linea degli occhi — che su una testa sta a metà — cade
    poco sopra il centro del disegno, e la bocca due terzi più giù.

    È l'errore che ho fatto due volte: la prima mettendo la bocca sopra gli
    occhi, la seconda lasciando che fosse il tornio a spartire l'altezza. In
    entrambi i casi la faccia finiva sulla fronte, sotto i capelli, e da fuori
    sembrava che il calciatore non avesse la faccia.
  */
  const occhiY = H * 0.51
  const distanza = W * 0.045

  for (const lato of [-1, 1] as const) {
    const ox = cx + lato * distanza

    // Il bianco dell'occhio, poi l'iride: due ellissi, niente di più.
    x.fillStyle = 'rgba(252,252,250,0.97)'
    x.beginPath()
    x.ellipse(ox, occhiY, W * 0.023, H * 0.03, 0, 0, Math.PI * 2)
    x.fill()

    x.fillStyle = '#241811'
    x.beginPath()
    x.ellipse(ox, occhiY + H * 0.003, W * 0.013, H * 0.022, 0, 0, Math.PI * 2)
    x.fill()

    // Il punto di luce: su un incarnato scuro l'occhio senza riflesso sparisce.
    x.fillStyle = 'rgba(255,255,255,0.9)'
    x.beginPath()
    x.ellipse(ox + W * 0.005, occhiY - H * 0.007, W * 0.004, H * 0.007, 0, 0, Math.PI * 2)
    x.fill()

    // Sopracciglio: una virgola spessa, inclinata verso il centro.
    x.strokeStyle = `#${a.capelli.toString(16).padStart(6, '0')}`
    x.lineWidth = H * 0.022
    x.lineCap = 'round'
    x.beginPath()
    x.moveTo(ox - lato * W * 0.026, occhiY - H * 0.075)
    x.lineTo(ox + lato * W * 0.022, occhiY - H * 0.062)
    x.stroke()
  }

  // La bocca: una linea appena curva. Un sorriso disegnato su otto pixel
  // diventa una smorfia, quindi meglio seria.
  x.strokeStyle = 'rgba(90,42,36,0.75)'
  x.lineWidth = H * 0.018
  x.beginPath()
  x.moveTo(cx - W * 0.032, occhiY + H * 0.185)
  x.quadraticCurveTo(cx, occhiY + H * 0.2, cx + W * 0.032, occhiY + H * 0.185)
  x.stroke()

  return c
}

interface PezzoCapelli {
  geometria: THREE.BufferGeometry
  x: number
  y: number
  z: number
  scala?: [number, number, number]
  fascia?: boolean
}

/**
 * Il taglio di capelli.
 *
 * Serve a una cosa sola: che otto calciatori non sembrino otto copie. Non
 * pretende di somigliare a nessuno — quello non lo possiamo sapere — ma è
 * sempre lo stesso per lo stesso calciatore, e questo basta a riconoscerlo.
 */
function capigliatura(a: Aspetto, R: number): PezzoCapelli[] {
  const calotta = (raggio: number, quanto: number) =>
    new THREE.SphereGeometry(raggio, 20, 14, 0, Math.PI * 2, 0, Math.PI * quanto)

  switch (a.taglio) {
    case 'pelato':
      return []
    case 'rasato':
      return [{ geometria: calotta(R * 0.99, 0.36), x: 0, y: R * 0.12, z: 0, scala: [0.97, 1, 0.99] }]
    case 'corti':
      return [
        { geometria: calotta(R * 1.03, 0.42), x: 0, y: R * 0.1, z: -R * 0.04, scala: [0.97, 1.05, 1] },
      ]
    case 'ricci':
      return [{ geometria: calotta(R * 1.14, 0.46), x: 0, y: R * 0.12, z: -R * 0.05, scala: [0.97, 1, 1] }]
    case 'lunghi':
      return [
        { geometria: calotta(R * 1.05, 0.46), x: 0, y: R * 0.1, z: -R * 0.03, scala: [0.97, 1.05, 1] },
        {
          geometria: new THREE.SphereGeometry(R * 0.78, 16, 12),
          x: 0,
          y: -R * 0.42,
          z: -R * 0.6,
          scala: [1.1, 1.25, 0.7],
        },
      ]
    case 'codino':
      return [
        { geometria: calotta(R * 1.01, 0.4), x: 0, y: R * 0.11, z: -R * 0.02, scala: [0.97, 1.03, 1] },
        {
          geometria: new THREE.SphereGeometry(R * 0.42, 14, 10),
          x: 0,
          y: R * 0.1,
          z: -R * 1.08,
          scala: [1, 1, 1.5],
        },
      ]
    case 'fascia':
      return [
        { geometria: calotta(R * 1.01, 0.4), x: 0, y: R * 0.1, z: -R * 0.02, scala: [0.97, 1.03, 1] },
        {
          // Sottile: una fascia alta mezza testa sembrava un casco.
          geometria: new THREE.CylinderGeometry(R * 1.02, R * 1.03, R * 0.16, 22, 1, true),
          x: 0,
          y: R * 0.5,
          z: 0,
          scala: [0.98, 1, 0.99],
          fascia: true,
        },
      ]
  }
}

// ---------------------------------------------------------------- texture

/**
 * La maglia.
 *
 * Due cose insieme. La prima: il cilindro del busto ha le UV prevedibili —
 * `u = 0` guarda davanti, `u = 0,5` guarda dietro — quindi cognome e numero si
 * stampano a metà texture e finiscono esattamente sulla schiena, dove li cerca
 * l'occhio. La seconda: il disegno è quello vero del club, con la stessa
 * grammatica dello stemma nelle liste (tinta unita, strisce, metà e metà).
 *
 * Il colore della scritta non è scelto a mano: si guarda quanto è chiaro il
 * fondo e si prende il contrario, col contorno nell'altro colore. Su una maglia
 * a strisce il numero cade metà su una e metà sull'altra, e senza contorno
 * sparirebbe su una delle due.
 */
function disegnaMaglia(a: Aspetto, portiere: boolean, arbitro = false): HTMLCanvasElement {
  const W = 768
  const H = 384
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!

  const primo = arbitro ? '#1c1c1e' : portiere ? '#ffd60a' : a.club.primo
  const secondo = arbitro ? '#ffd60a' : portiere ? '#7d6406' : a.club.secondo
  const disegno = portiere || arbitro ? 'pieno' : a.club.disegno

  x.fillStyle = primo
  x.fillRect(0, 0, W, H)

  if (disegno === 'strisce') {
    // Dieci bande attorno al corpo: dal davanti se ne vedono cinque, che è la
    // quantità giusta perché una maglia a strisce si legga come tale.
    x.fillStyle = secondo
    for (let i = 0; i < 10; i += 2) x.fillRect((i / 10) * W, 0, W / 10, H)
  } else if (disegno === 'meta') {
    // u da 0 a 0,5 è mezzo corpo, da 0,5 a 1 è l'altro: il taglio cade dove
    // cade sulla maglia vera.
    x.fillStyle = secondo
    x.fillRect(W / 2, 0, W / 2, H)
  }

  // Sfumatura verticale: la tinta piatta è quello che fa "pupazzo".
  const ombra = x.createLinearGradient(0, 0, 0, H)
  ombra.addColorStop(0, 'rgba(255,255,255,0.16)')
  ombra.addColorStop(0.45, 'rgba(255,255,255,0)')
  ombra.addColorStop(1, 'rgba(0,0,0,0.24)')
  x.fillStyle = ombra
  x.fillRect(0, 0, W, H)

  // Colletto e fascia in vita, nel secondo colore.
  x.fillStyle = secondo
  x.fillRect(0, 0, W, H * 0.075)
  x.fillRect(0, H * 0.925, W, H * 0.075)

  // L'arbitro non ha né nome né numero sulla schiena.
  if (arbitro) return c

  const chiaro = chiarezza(disegno === 'pieno' ? primo : mescola(primo, secondo)) > 0.55

  // Lo scudetto sul petto: sta appena a lato del centro davanti, dove sta sulle
  // maglie vere. Piccolo — è un accenno, non un logo.
  x.save()
  x.translate(W * 0.055, H * 0.3)
  x.fillStyle = secondo
  x.strokeStyle = chiaro ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.7)'
  x.lineWidth = W * 0.004
  x.beginPath()
  x.moveTo(-W * 0.018, -H * 0.05)
  x.lineTo(W * 0.018, -H * 0.05)
  x.lineTo(W * 0.018, H * 0.015)
  x.quadraticCurveTo(W * 0.018, H * 0.055, 0, H * 0.06)
  x.quadraticCurveTo(-W * 0.018, H * 0.055, -W * 0.018, H * 0.015)
  x.closePath()
  x.fill()
  x.stroke()
  x.restore()

  /*
    Dietro: cognome sopra, numero sotto — ma **più in alto di quanto verrebbe
    naturale**. I calzoncini coprono i primi tre decimi del busto, e un numero
    centrato sulla texture finiva mezzo dentro i pantaloncini: si leggeva "1"
    al posto di "18". Qui tutto sta fra la vita dei calzoncini e il colletto.
  */
  const centro = W * 0.5
  x.textAlign = 'center'
  x.lineJoin = 'round'
  x.fillStyle = chiaro ? '#14181c' : '#ffffff'
  x.strokeStyle = chiaro ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.55)'

  x.font = `800 ${H * 0.115}px system-ui, -apple-system, sans-serif`
  x.lineWidth = H * 0.03
  x.strokeText(a.cognome.toUpperCase().slice(0, 12), centro, H * 0.3)
  x.fillText(a.cognome.toUpperCase().slice(0, 12), centro, H * 0.3)

  x.font = `900 ${H * 0.34}px system-ui, -apple-system, sans-serif`
  x.lineWidth = H * 0.05
  x.strokeText(String(a.numero), centro, H * 0.68)
  x.fillText(String(a.numero), centro, H * 0.68)

  return c
}

/** Quanto è chiaro un colore esadecimale, da 0 a 1. */
function chiarezza(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 0.5
  const n = parseInt(m[1]!, 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function mescola(a: string, b: string): string {
  const leggi = (hex: string) => parseInt(/^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? '808080', 16)
  const x = leggi(a)
  const y = leggi(b)
  const c = (s: number) => Math.round(((((x >> s) & 255) + ((y >> s) & 255)) / 2))
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`
}

