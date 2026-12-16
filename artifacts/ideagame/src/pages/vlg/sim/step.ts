/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il cuore di VLG: un tick di simulazione.
 *
 * Questa funzione gira identica sul client (predizione) e sul server (autorità).
 * Regole ferree: nessun Math.random, nessun accesso al DOM, nessuna data di sistema.
 * Tutto ciò che è casuale passa da stato.seme.
 */

import {
  ACROBAZIA,
  AEREO,
  ARBITRO,
  BALL,
  DT,
  EXTRABALL,
  KEEPER,
  MATCH,
  PITCH,
  PLAYER,
  SCIVOLATA,
  SUPER,
  TICK_HZ,
  attackDir,
  ownGoalX,
  targetGoalX,
} from './constants.ts'
import { clamp, daAttributo, dist, len, normalizza, ruotaVerso } from './math.ts'
import { creaRng, type Rng } from './rng.ts'
import { pensa, piuVicinoAllaPalla, scegliComandato } from './ai.ts'
import { attivo, inCampo, piazzaPerBattuta } from './stato.ts'
import type {
  Controllo,
  Evento,
  Giocatore,
  Input,
  StatoPartita,
  TeamId,
  Vec2,
} from './types.ts'
import { inputVuoto } from './types.ts'

const MAX_EVENTI = 24

// `inCampo` vive in stato.ts perché serve anche all'IA, che non può importare
// da qui senza chiudere un anello. Si riesporta: mezzo progetto la cerca qui.
export { inCampo, attivo } from './stato.ts'

function aggiungiEvento(stato: StatoPartita, e: Omit<Evento, 'tick'>): void {
  stato.eventi.push({ ...e, tick: stato.tick })
  if (stato.eventi.length > MAX_EVENTI) stato.eventi.shift()
}

/** Chi sta correndo l'extraball: gli servono gambe che in partita non ha. */
function corridoreExtraball(stato: StatoPartita, g: Giocatore): boolean {
  return stato.extraball !== null && stato.extraball.attaccante === g.id
}

function velocitaMassima(
  stato: StatoPartita,
  g: Giocatore,
  sprint: boolean,
  conPalla: boolean,
): number {
  let v = daAttributo(g.scheda.attributi.velocita, PLAYER.speedMin, PLAYER.speedMax)
  if (conPalla) v *= PLAYER.carryingSpeedMul
  if (sprint && g.stamina > PLAYER.sprintMinStamina) v *= PLAYER.sprintMul
  if (g.posto === 0) v *= KEEPER.speedBonus
  if (corridoreExtraball(stato, g)) v *= EXTRABALL.velocitaMul
  // Il portiere dell'extraball para uno che corre il doppio: deve poterlo
  // seguire, altrimenti la sua uscita è una formalità.
  if (stato.extraball !== null && stato.extraball.portiere === g.id) {
    v *= SUPER.portiereVelocitaMul
  }
  if (g.stato === 'scatto') v *= SUPER.scattoMul
  return v
}

/**
 * Nessuno esce dal campo, e il portiere non esce dalla sua area — tranne
 * quando vola: nell'extraball il tuffo lo porta anche oltre il bordo, e deve
 * poterci arrivare, sennò il super tiro all'incrocio è sempre gol.
 */
function tieniDentro(g: Giocatore, largo = 0): void {
  const bordoX = PITCH.halfLength - PLAYER.radius
  const bordoY = PITCH.halfWidth - PLAYER.radius
  g.pos.x = clamp(g.pos.x, -bordoX, bordoX)
  g.pos.y = clamp(g.pos.y, -bordoY, bordoY)

  if (g.posto === 0) {
    const linea = ownGoalX(g.team)
    const d = attackDir(g.team)
    const avanzata = clamp((g.pos.x - linea) * d, 0.4, KEEPER.maxAdvance + largo)
    g.pos.x = linea + d * avanzata
    g.pos.y = clamp(g.pos.y, -PITCH.areaHalfWidth - largo, PITCH.areaHalfWidth + largo)
  }
}

/** Di quanto il portiere può sconfinare in questo istante. */
function sconfinamento(stato: StatoPartita, g: Giocatore): number {
  const e = stato.extraball
  if (!e || e.portiere !== g.id) return 0
  return g.stato === 'tuffo' ? SUPER.portiereFuoriArea : 0
}

/** Sposta il calciatore secondo il suo input. */
function muovi(stato: StatoPartita, g: Giocatore, input: Input): void {
  if (g.cooldownCalcio > 0) g.cooldownCalcio--
  if (g.cooldownContrasto > 0) g.cooldownContrasto--
  if (g.cooldownUscita > 0) g.cooldownUscita--
  if (g.statoTick > 0) {
    g.statoTick--
    if (g.statoTick === 0) {
      // Chi ha scivolato non si rialza di scatto: finisce a terra, e quello è
      // il prezzo del gesto. Senza, la scivolata sarebbe gratis.
      if (g.stato === 'scivolata') {
        g.stato = 'atterrato'
        g.statoTick = Math.round(SCIVOLATA.recuperoSec * TICK_HZ)
      } else if (g.stato === 'tuffo') {
        // Atterra: un portiere che vola poi cade, e per un attimo è per terra.
        g.stato = 'atterrato'
        g.statoTick = Math.round(0.3 * TICK_HZ)
      } else {
        g.stato = 'normale'
      }
    }
  }

  // Lanciato: scivolata a terra o tuffo per aria, non si sterza più. Si arriva
  // dove si è puntato, e se si è puntato male si arriva dove non serviva.
  if (g.stato === 'scivolata' || g.stato === 'tuffo') {
    const frena = Math.max(0, 1 - (g.stato === 'tuffo' ? 0.9 : 2.2) * DT)
    g.vel.x *= frena
    g.vel.y *= frena
    g.pos.x += g.vel.x * DT
    g.pos.y += g.vel.y * DT
    tieniDentro(g, sconfinamento(stato, g))
    return
  }

  // In salto non si corre: si è per aria.
  const bloccato =
    g.stato === 'atterrato' ||
    g.stato === 'esultanza' ||
    g.stato === 'stacco' ||
    g.stato === 'acrobazia'
  const dir: Vec2 = bloccato ? { x: 0, y: 0 } : { x: input.moveX, y: input.moveY }
  const intensita = clamp(Math.hypot(dir.x, dir.y), 0, 1)
  const versore = normalizza(dir)

  const conPalla = stato.palla.portatore === g.id
  const sprint = input.sprint && !bloccato && g.stamina > PLAYER.sprintMinStamina
  const vMax = velocitaMassima(stato, g, sprint, conPalla)

  const bersaglio: Vec2 = { x: versore.x * vMax * intensita, y: versore.y * vMax * intensita }
  const delta: Vec2 = { x: bersaglio.x - g.vel.x, y: bersaglio.y - g.vel.y }
  const modDelta = Math.hypot(delta.x, delta.y)
  const accelerando = len(bersaglio) > len(g.vel)
  const passo = (accelerando ? PLAYER.accel : PLAYER.decel) * DT

  if (modDelta <= passo || modDelta < 1e-6) {
    g.vel.x = bersaglio.x
    g.vel.y = bersaglio.y
  } else {
    g.vel.x += (delta.x / modDelta) * passo
    g.vel.y += (delta.y / modDelta) * passo
  }

  g.pos.x += g.vel.x * DT
  g.pos.y += g.vel.y * DT
  tieniDentro(g, sconfinamento(stato, g))

  const velocita = Math.hypot(g.vel.x, g.vel.y)
  if (velocita > 0.4) {
    g.angolo = ruotaVerso(g.angolo, Math.atan2(g.vel.y, g.vel.x), PLAYER.turnRate * DT)
  }

  g.stamina = sprint
    ? clamp(g.stamina - PLAYER.sprintDrainPerSec * DT, 0, 1)
    : clamp(g.stamina + PLAYER.staminaRecoverPerSec * DT, 0, 1)
}

/** Ruota un versore di un angolo. */
function ruota(v: Vec2, angolo: number): Vec2 {
  const c = Math.cos(angolo)
  const s = Math.sin(angolo)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

/** Direzione del tiro, con un pizzico di mira assistita verso la porta. */
function direzioneTiro(g: Giocatore, input: Input): Vec2 {
  const guarda: Vec2 = { x: Math.cos(g.angolo), y: Math.sin(g.angolo) }
  const joystick = normalizza({ x: input.moveX, y: input.moveY })
  const base = Math.hypot(input.moveX, input.moveY) > 0.25 ? joystick : guarda

  const porta: Vec2 = { x: targetGoalX(g.team), y: 0 }
  const versoPorta = normalizza({ x: porta.x - g.pos.x, y: porta.y - g.pos.y })
  const allineato = base.x * versoPorta.x + base.y * versoPorta.y

  // Si assiste la mira solo se il calciatore sta già guardando dalle parti della porta.
  // Poca assistenza: chi gioca deve sentire che la palla va dove punta lui.
  if (allineato < 0.25) return base
  const assist = 0.32
  return normalizza({
    x: base.x * (1 - assist) + versoPorta.x * assist,
    y: base.y * (1 - assist) + versoPorta.y * assist,
  })
}

function calcia(stato: StatoPartita, g: Giocatore, dir: Vec2, potenza: number, alzata: number): void {
  const p = stato.palla
  p.portatore = -1
  p.ultimoTocco = g.id
  p.spin = 0
  p.vel.x = dir.x * potenza
  p.vel.y = dir.y * potenza
  p.vz = alzata
  p.pos.x = g.pos.x + dir.x * (PLAYER.radius + BALL.radius + 0.1)
  p.pos.y = g.pos.y + dir.y * (PLAYER.radius + BALL.radius + 0.1)
  g.cooldownCalcio = Math.round(PLAYER.kickCooldownSec * TICK_HZ)
}

/** Oltre questa distanza non è più un passaggio, è una speranza. */
const RAGGIO_PASSAGGIO = 13

/**
 * A chi va il passaggio.
 *
 * Volutamente generoso: si preferisce il compagno nella direzione che indichi,
 * ma se da quella parte non c'è nessuno si sceglie comunque il migliore
 * disponibile invece di calciare la palla nel vuoto. Un passaggio deve arrivare.
 */
function bersaglioPassaggio(stato: StatoPartita, g: Giocatore, dir: Vec2): Giocatore | undefined {
  let migliore: Giocatore | undefined
  let punteggioMigliore = -Infinity
  let ripiego: Giocatore | undefined
  let ripiegoDistanza = Infinity

  for (const c of stato.giocatori) {
    if (c.team !== g.team || c.id === g.id) continue
    if (c.stato === 'atterrato') continue
    const d = dist(g.pos, c.pos)
    if (d < 1.2 || d > RAGGIO_PASSAGGIO) continue

    if (d < ripiegoDistanza) {
      ripiegoDistanza = d
      ripiego = c
    }

    const versoC = normalizza({ x: c.pos.x - g.pos.x, y: c.pos.y - g.pos.y })
    const allineamento = versoC.x * dir.x + versoC.y * dir.y
    // Si scarta solo chi sta proprio alle spalle: un compagno di lato va bene.
    if (allineamento < -0.3) continue

    const liberta = Math.min(5, distanzaAvversarioPiuVicino(stato, c))
    const punteggio = allineamento * 2.6 + liberta * 0.35 - d * 0.05
    if (punteggio > punteggioMigliore) {
      punteggioMigliore = punteggio
      migliore = c
    }
  }

  return migliore ?? ripiego
}

/**
 * Dove mirare per far arrivare la palla a un compagno che sta correndo: dove
 * sarà, non dov'è. Senza questo i passaggi arrivano sistematicamente dietro.
 */
function puntoDiIncontro(da: Vec2, bersaglio: Giocatore, velocitaPalla: number): Vec2 {
  const tempoVolo = dist(da, bersaglio.pos) / Math.max(4, velocitaPalla)
  const anticipo = Math.min(tempoVolo, 0.45)
  return {
    x: bersaglio.pos.x + bersaglio.vel.x * anticipo,
    y: bersaglio.pos.y + bersaglio.vel.y * anticipo,
  }
}

/**
 * Quanto uno è costante. Da 0.7 (glaciale) a 1.35 (lunatico): moltiplica tutti
 * gli errori, così un calciatore affidabile sbaglia meno nei momenti sporchi.
 */
function costanza(g: Giocatore): number {
  return 1.35 - (g.scheda.attributi.affidabilita / 100) * 0.65
}

/** L'errore di mira di un tiro: precisione, pressione addosso, e costanza. */
function erroreDiMira(g: Giocatore, pressione: number): number {
  const disturbo = clamp(1 - pressione / 2.6, 0, 1)
  const base = (1 - g.scheda.attributi.precisione / 100) * 0.13 + disturbo * 0.1 + 0.02
  return base * costanza(g)
}

/** Distanza dall'avversario più vicino: misura quanto uno è marcato. */
function distanzaAvversarioPiuVicino(stato: StatoPartita, g: Giocatore): number {
  let minima = Infinity
  for (const a of stato.giocatori) {
    if (a.team === g.team) continue
    const d = dist(g.pos, a.pos)
    if (d < minima) minima = d
  }
  return minima
}

function risolviAzioni(stato: StatoPartita, inputs: Input[]): void {
  const rng = creaRng(stato.seme)

  // Le scivolate partite nei tick precedenti si risolvono per prime: il
  // contatto è già avvenuto, prima ancora che qualcuno decida qualcos'altro.
  if (risolviScivolate(stato, rng)) {
    stato.seme = rng.stato()
    return
  }
  uscitaPortiere(stato)

  for (const g of stato.giocatori) {
    const input = inputs[g.id] ?? inputVuoto()
    if (!attivo(stato, g)) continue
    if (g.stato === 'atterrato' || g.stato === 'esultanza') continue
    if (g.stato === 'scivolata' || g.stato === 'acrobazia') continue

    const haPalla = stato.palla.portatore === g.id

    /*
      Le combo, due tasti insieme. Vengono prima di tutto il resto, altrimenti
      il tasto singolo se le mangia: TIRA+SCIVOLA sarebbe letto come "tira".
    */
    if (input.azioneA && input.azioneC && haPalla) {
      calcioRotante(stato, g, input, rng)
      continue
    }
    if (input.azioneA && input.azioneB && haPalla) {
      if (alzata(stato, g)) continue
    }
    if (input.azioneB && input.azioneC) {
      if (scattoFulmineo(stato, g)) continue
    }

    // Il tasto acrobatico. Prima l'aria — se il pallone è alto lì attorno, si
    // stacca o ci si butta di rovesciata — poi la terra, cioè la scivolata.
    if (input.azioneC) {
      if (provaAcrobazia(stato, g, input, rng)) continue
      if (!haPalla && avviaScivolata(stato, g, input)) continue
    }

    if (haPalla) {
      if (input.azioneA) {
        // Nessun tiro è perfetto: l'errore cala con l'attributo tiro e cresce
        // se c'è un avversario addosso. È questo che rende credibile il punteggio.
        const pressione = distanzaAvversarioPiuVicino(stato, g)
        const imprecisione = erroreDiMira(g, pressione)
        const errore = (rng.next() * 2 - 1) * imprecisione
        const dir = ruota(direzioneTiro(g, input), errore)
        const base = daAttributo(
          g.scheda.attributi.potenza,
          g.posto === 0 ? KEEPER.clearanceSpeed : BALL.shotSpeedMin,
          g.posto === 0 ? KEEPER.clearanceSpeed + 4 : BALL.shotSpeedMax,
        )
        const potenza = corridoreExtraball(stato, g) ? base * EXTRABALL.tiroMul : base
        const alzata = g.posto === 0 ? KEEPER.clearanceLift : BALL.shotLift
        calcia(stato, g, dir, potenza, alzata)
        continue
      }
      if (input.azioneB) {
        const guarda: Vec2 = { x: Math.cos(g.angolo), y: Math.sin(g.angolo) }
        const joystick = normalizza({ x: input.moveX, y: input.moveY })
        const dirRichiesta = Math.hypot(input.moveX, input.moveY) > 0.25 ? joystick : guarda
        const bersaglio = bersaglioPassaggio(stato, g, dirRichiesta)
        const distanza = bersaglio ? dist(g.pos, bersaglio.pos) : 10
        const potenzaStimata = clamp(distanza * 1.35, BALL.passSpeedMin, BALL.passSpeedMax)
        const mira = bersaglio ? puntoDiIncontro(g.pos, bersaglio, potenzaStimata) : null
        const dir = mira
          ? normalizza({ x: mira.x - g.pos.x, y: mira.y - g.pos.y })
          : dirRichiesta

        // L'errore lo dà l'attributo passaggi, non quello del tiro (prima usava
        // il tiro, ed era sbagliato). Resta piccolo: chi passa male sbaglia il
        // peso, non la direzione. Un pallone che parte per la tangente non è
        // un passaggio brutto, è un passaggio rotto.
        const sbaglio = (1 - g.scheda.attributi.passaggi / 100) * 0.05 + 0.008
        const dirVera = ruota(dir, (rng.next() * 2 - 1) * sbaglio * costanza(g))

        const potenza = clamp(
          distanza * 1.35,
          BALL.passSpeedMin,
          daAttributo(g.scheda.attributi.passaggi, BALL.passSpeedMin + 2, BALL.passSpeedMax),
        )
        // Da lontano il pallone si alza: è così che nascono le palle da stacco.
        const alzata =
          distanza > BALL.distanzaPassaggioAlto ? BALL.passLiftAlto : BALL.passLift
        calcia(stato, g, dirVera, potenza, alzata)
        continue
      }
    }

    // Contrasto: solo se la palla ce l'ha un avversario, ed entro il raggio.
    if (input.azioneA && !haPalla && g.cooldownContrasto === 0) {
      const portatore = stato.giocatori[stato.palla.portatore]
      if (!portatore || portatore.team === g.team) continue
      const d = dist(g.pos, portatore.pos)
      if (d > PLAYER.tackleRadius) continue

      g.stato = 'contrasto'
      g.statoTick = Math.round(0.22 * TICK_HZ)
      g.cooldownContrasto = Math.round(PLAYER.tackleCooldownSec * TICK_HZ)

      // Rubare palla è contrasto; tenerla è dribbling più il fisico per reggere.
      const forza = daAttributo(g.scheda.attributi.contrasto, 0.28, 0.66)
      const tenuta =
        portatore.scheda.attributi.dribbling * 0.7 + portatore.scheda.attributi.potenza * 0.3
      const difesa = daAttributo(tenuta, 0.32, 0.78)
      const probabilita = forza / (forza + difesa)

      if (rng.next() < probabilita) {
        stato.palla.portatore = -1
        stato.palla.ultimoTocco = g.id
        // La palla schizza verso chi ha contrastato.
        const versoTackler = normalizza({ x: g.pos.x - portatore.pos.x, y: g.pos.y - portatore.pos.y })
        stato.palla.vel.x = versoTackler.x * 3.2
        stato.palla.vel.y = versoTackler.y * 3.2
        stato.palla.vz = 0.6
        if (rng.next() < 0.35) {
          portatore.stato = 'atterrato'
          portatore.statoTick = Math.round(0.5 * TICK_HZ)
          portatore.vel.x *= 0.2
          portatore.vel.y *= 0.2
        }
        aggiungiEvento(stato, {
          tipo: 'contrasto',
          team: g.team,
          giocatore: g.id,
          testo: `${g.scheda.nome} ruba palla a ${portatore.scheda.nome}!`,
        })
      } else if (rng.next() < probabilitaFallo(g)) {
        // Ha mancato la palla e ha preso l'uomo: è fallo. Quanto spesso capita
        // dipende dal contrasto, che così decide non solo *se* rubi palla ma
        // anche *come* ci provi.
        falloSu(stato, g, portatore)
        stato.seme = rng.stato()
        return
      } else if (rng.next() < 0.4) {
        g.stato = 'atterrato'
        g.statoTick = Math.round(0.45 * TICK_HZ)
        g.vel.x *= 0.2
        g.vel.y *= 0.2
      }
    }
  }

  stato.seme = rng.stato()
}

// ---------------------------------------------------------------- superpoteri

/**
 * Il calcio rotante: TIRA + SCIVOLA insieme.
 *
 * Il calciatore si avvita e la palla parte girando, quindi **curva** — la curva
 * la fa la fisica in `aggiornaPalla`, non una traiettoria finta disegnata qui.
 * Da che parte gira lo dice il joystick: se lo tieni a destra la palla rientra
 * da destra, e non è un dettaglio, è l'unico modo per prendere il palo lontano
 * quando il portiere ti ha chiuso il primo.
 *
 * Dentro l'extraball diventa la cosa che è nata per essere: parte a 38 metri al
 * secondo, curva il doppio, e lascia il campo bruciato dietro di sé.
 */
function calcioRotante(stato: StatoPartita, g: Giocatore, input: Input, rng: Rng): void {
  const extra = corridoreExtraball(stato, g)

  /*
    Si mira **fuori dal palo** e ci si affida alla curva.

    Il lato lo sceglie il joystick; se non lo tocchi, si va dalla parte opposta
    a dove sei, che è quasi sempre quella giusta. Il pallone parte largo di
    un metro e mezzo abbondante e rientra.
  */
  const lato =
    Math.abs(input.moveY) > 0.2 ? Math.sign(input.moveY) : g.pos.y >= 0 ? -1 : 1
  const largo = extra ? SUPER.rotanteLargoExtra : SUPER.rotanteLargo
  const mira: Vec2 = {
    x: targetGoalX(g.team),
    y: lato * (PITCH.goalHalfWidth + largo),
  }
  const dir = normalizza({ x: mira.x - g.pos.x, y: mira.y - g.pos.y })

  const potenza = daAttributo(
    g.scheda.attributi.potenza,
    (extra ? SUPER.rotanteVelocitaExtra : SUPER.rotanteVelocita) * 0.78,
    extra ? SUPER.rotanteVelocitaExtra : SUPER.rotanteVelocita,
  )

  /*
    Quanta rotazione serve: quella che, nel tempo di volo, recupera esattamente
    lo spazio di cui si è partiti larghi. Un valore fisso non poteva funzionare
    — da vicino rientrava troppo, da lontano troppo poco — e infatti in quaranta
    tentativi il tiro a giro non è mai entrato.

    Spazio percorso da un'accelerazione costante: s = ½·a·t², quindi a = 2s/t².
  */
  const distanza = dist(g.pos, mira)
  const volo = distanza / Math.max(6, potenza)
  const curva = clamp((2 * largo) / (volo * volo), 0, SUPER.curvaMax)

  const errore = (rng.next() * 2 - 1) * erroreDiMira(g, 3) * 0.55
  calcia(stato, g, ruota(dir, errore), potenza, BALL.shotLift * 0.8)
  stato.palla.spin = -lato * curva

  aggiungiEvento(stato, {
    tipo: 'stacco',
    team: g.team,
    giocatore: g.id,
    testo: extra ? `TIRO ROTANTE di ${g.scheda.nome}!` : `${g.scheda.nome}, tiro a giro!`,
  })
}

/**
 * L'alzata: TIRA + PASSA insieme.
 *
 * Il pallone va in verticale davanti a te e tu ci corri sotto. Da solo non fa
 * niente — serve a innescare la rovesciata, che senza un pallone per aria non
 * si può proprio provare. Sono due gesti in fila, ed è di gran lunga la cosa
 * più difficile che il gioco chiede di fare.
 */
function alzata(stato: StatoPartita, g: Giocatore): boolean {
  if (g.cooldownCalcio > 0) return false
  const avanti: Vec2 = { x: Math.cos(g.angolo), y: Math.sin(g.angolo) }
  const p = stato.palla
  p.portatore = -1
  p.ultimoTocco = g.id
  p.spin = 0
  p.staccoFinoA = 0
  p.pos.x = g.pos.x + avanti.x * 0.6
  p.pos.y = g.pos.y + avanti.y * 0.6
  p.z = 0.35
  p.vz = SUPER.alzataSu
  p.vel.x = avanti.x * SUPER.alzataAvanti + g.vel.x * 0.5
  p.vel.y = avanti.y * SUPER.alzataAvanti + g.vel.y * 0.5
  g.cooldownCalcio = Math.round(SUPER.alzataPausaSec * TICK_HZ)
  return true
}

/**
 * Lo scatto fulmineo: SCIVOLA + PASSA insieme, solo in extraball.
 *
 * Mezzo secondo a più del doppio della velocità, e poi due secondi di pausa. È
 * il modo per saltare il portiere che ti è uscito addosso senza toccarlo: si
 * parte prima che si tuffi, e quando si tuffa tu non sei più lì.
 */
function scattoFulmineo(stato: StatoPartita, g: Giocatore): boolean {
  if (!corridoreExtraball(stato, g)) return false
  if (g.cooldownContrasto > 0 || g.stato !== 'normale') return false

  g.stato = 'scatto'
  g.statoTick = Math.round(SUPER.scattoSec * TICK_HZ)
  g.cooldownContrasto = Math.round(SUPER.scattoPausaSec * TICK_HZ)
  aggiungiEvento(stato, {
    tipo: 'stacco',
    team: g.team,
    giocatore: g.id,
    testo: `${g.scheda.nome} scatta!`,
  })
  return true
}

/**
 * Il tuffo del portiere: solo in extraball, e fuori dai suoi confini normali.
 *
 * Legge dove passerà la palla con un secondo di anticipo e ci si butta, anche
 * oltre il bordo dell'area. Mentre vola la sua presa si allarga: è la parata
 * acrobatica, e serve perché dall'altra parte c'è uno che tira a quaranta metri
 * al secondo con la palla che curva.
 */
function tuffoPortiere(stato: StatoPartita): void {
  const e = stato.extraball
  if (!e) return
  const p = stato.giocatori[e.portiere]
  if (!p || p.stato !== 'normale' || p.cooldownUscita > 0) return

  const b = stato.palla
  if (b.portatore >= 0) return
  const versoDiNoi = -attackDir(p.team)
  const avvicina = b.vel.x * versoDiNoi
  if (avvicina < 6) return

  const tempo = (p.pos.x - b.pos.x) / b.vel.x
  if (tempo <= 0 || tempo > SUPER.previsioneSec) return

  const doveY = b.pos.y + b.vel.y * tempo
  const scarto = doveY - p.pos.y
  // Se ce l'ha già addosso non serve tuffarsi; se è irraggiungibile, nemmeno.
  if (Math.abs(scarto) < 0.4 || Math.abs(scarto) > SUPER.tuffoRaggio) return

  p.stato = 'tuffo'
  p.statoTick = Math.round(SUPER.tuffoSec * TICK_HZ)
  p.cooldownUscita = Math.round(SUPER.tuffoPausaSec * TICK_HZ)
  p.vel.x = 0
  p.vel.y = Math.sign(scarto) * SUPER.tuffoVelocita
  p.angolo = Math.sign(scarto) > 0 ? Math.PI / 2 : -Math.PI / 2

  aggiungiEvento(stato, {
    tipo: 'parata',
    team: p.team,
    giocatore: p.id,
    testo: `${p.scheda.nome} vola!`,
  })
}

// ---------------------------------------------------------------- scivolata

/**
 * Partire in scivolata.
 *
 * Si può solo verso chi ha la palla e solo da vicino — tre metri, non trenta —
 * perché è un'entrata, non un teletrasporto. La direzione la corregge il
 * joystick, ma resta agganciata all'avversario: una scivolata che parte per la
 * tangente non è una scelta di chi gioca, è un comando che non ha funzionato.
 */
function avviaScivolata(stato: StatoPartita, g: Giocatore, input: Input): boolean {
  if (g.cooldownContrasto > 0 || g.stato !== 'normale') return false
  const portatore = stato.giocatori[stato.palla.portatore]
  if (!portatore || portatore.team === g.team) return false
  if (dist(g.pos, portatore.pos) > SCIVOLATA.raggio) return false

  const versoLui = normalizza({
    x: portatore.pos.x - g.pos.x,
    y: portatore.pos.y - g.pos.y,
  })
  const joystick = normalizza({ x: input.moveX, y: input.moveY })
  const dir =
    Math.hypot(input.moveX, input.moveY) > 0.3
      ? normalizza({
          x: joystick.x * 0.45 + versoLui.x * 0.55,
          y: joystick.y * 0.45 + versoLui.y * 0.55,
        })
      : versoLui

  g.stato = 'scivolata'
  g.statoTick = Math.round(SCIVOLATA.duratoSec * TICK_HZ)
  g.cooldownContrasto = Math.round(
    (SCIVOLATA.duratoSec + SCIVOLATA.recuperoSec + SCIVOLATA.pausaSec) * TICK_HZ,
  )
  g.vel.x = dir.x * SCIVOLATA.velocita
  g.vel.y = dir.y * SCIVOLATA.velocita
  g.angolo = Math.atan2(dir.y, dir.x)
  return true
}

/**
 * Chi sta scivolando arriva addosso a chi ha la palla.
 *
 * Va meglio di un contrasto in piedi se prende il pallone, e molto peggio se
 * prende l'uomo: il fallo è due volte e mezzo più probabile, e da dietro a
 * tutta velocità è il modo più veloce che c'è per farsi espellere.
 *
 * Restituisce vero se l'arbitro ha fischiato: allora il tick finisce lì.
 */
function risolviScivolate(stato: StatoPartita, rng: Rng): boolean {
  for (const g of stato.giocatori) {
    if (g.stato !== 'scivolata') continue
    const portatore = stato.giocatori[stato.palla.portatore]
    if (!portatore || portatore.team === g.team) continue
    if (dist(g.pos, portatore.pos) > PLAYER.tackleRadius) continue

    // Il contatto consuma la scivolata, comunque vada a finire.
    g.stato = 'atterrato'
    g.statoTick = Math.round(SCIVOLATA.recuperoSec * TICK_HZ)
    g.vel.x *= 0.25
    g.vel.y *= 0.25

    const forza = daAttributo(g.scheda.attributi.contrasto, 0.28, 0.66) + SCIVOLATA.bonusForza
    const tenuta =
      portatore.scheda.attributi.dribbling * 0.7 + portatore.scheda.attributi.potenza * 0.3
    const difesa = daAttributo(tenuta, 0.32, 0.78)

    if (rng.next() < forza / (forza + difesa)) {
      stato.palla.portatore = -1
      stato.palla.ultimoTocco = g.id
      const via = normalizza({
        x: g.pos.x - portatore.pos.x,
        y: g.pos.y - portatore.pos.y,
      })
      stato.palla.vel.x = via.x * 4.2
      stato.palla.vel.y = via.y * 4.2
      stato.palla.vz = 0.8
      portatore.stato = 'atterrato'
      portatore.statoTick = Math.round(0.45 * TICK_HZ)
      portatore.vel.x *= 0.2
      portatore.vel.y *= 0.2
      aggiungiEvento(stato, {
        tipo: 'contrasto',
        team: g.team,
        giocatore: g.id,
        testo: `Scivolata di ${g.scheda.nome}, palla spazzata via!`,
      })
      return false
    }

    if (rng.next() < probabilitaFallo(g) * SCIVOLATA.moltiplicatoreFallo) {
      falloSu(stato, g, portatore)
      return true
    }
    return false
  }
  return false
}

// ---------------------------------------------------------------- acrobazia

/**
 * Testa o rovesciata.
 *
 * Stesso tasto della scivolata: quando il pallone è per aria lì attorno, il
 * gesto cambia da solo. Sotto il metro e ottanta si incorna, sopra ci si butta
 * di rovesciata — che parte più forte di qualunque tiro e va dove capita, il
 * che è esattamente il patto che si accetta quando la si prova.
 */
function provaAcrobazia(stato: StatoPartita, g: Giocatore, input: Input, rng: Rng): boolean {
  const p = stato.palla
  if (p.portatore >= 0) return false
  if (g.cooldownCalcio > 0) return false
  if (stato.tick < p.staccoFinoA) return false
  if (p.z < ACROBAZIA.altezzaMin || p.z > ACROBAZIA.altezzaMax) return false
  if (dist(g.pos, p.pos) > ACROBAZIA.raggio) return false

  const rovesciata = p.z >= ACROBAZIA.altezzaRovesciata
  g.stato = rovesciata ? 'acrobazia' : 'stacco'
  g.statoTick = Math.round((rovesciata ? ACROBAZIA.duratoSec : AEREO.duratoStaccoSec) * TICK_HZ)
  g.cooldownCalcio = Math.round((rovesciata ? ACROBAZIA.riposoSec : AEREO.riposoSec) * TICK_HZ)
  g.vel.x = 0
  g.vel.y = 0

  p.ultimoTocco = g.id
  p.staccoFinoA = stato.tick + Math.round(AEREO.riposoPallaSec * TICK_HZ)
  p.portatore = -1

  const forza = g.scheda.attributi.elevazione * 0.4 + g.scheda.attributi.potenza * 0.6
  const extra = corridoreExtraball(stato, g)
  const velocita = rovesciata
    ? daAttributo(
        forza,
        extra ? SUPER.rovesciataVelocita * 0.72 : ACROBAZIA.velocitaMin,
        extra ? SUPER.rovesciataVelocita : ACROBAZIA.velocitaMax,
      )
    : daAttributo(forza, AEREO.velocitaMin, AEREO.velocitaMax)
  const imprecisione = erroreDiMira(g, 3) * (rovesciata ? ACROBAZIA.imprecisione : 1)
  const dir = ruota(direzioneTiro(g, input), (rng.next() * 2 - 1) * imprecisione)

  p.vel.x = dir.x * velocita
  p.vel.y = dir.y * velocita
  p.vz = rovesciata ? ACROBAZIA.alzata : AEREO.alzataVersoPorta

  aggiungiEvento(stato, {
    tipo: 'stacco',
    team: g.team,
    giocatore: g.id,
    testo: rovesciata
      ? extra
        ? `SUPER ROVESCIATA di ${g.scheda.nome}!!`
        : `ROVESCIATA di ${g.scheda.nome}!`
      : `${g.scheda.nome} di testa!`,
  })
  return true
}

// ---------------------------------------------------------------- portiere

/**
 * L'uscita sui piedi.
 *
 * È il buco che il portiere aveva e che rendeva inutile tutto il resto: un
 * pallone condotto non è un pallone libero, quindi non passava mai da chi
 * raccoglie i palloni liberi, e contro chi arrivava palla al piede il portiere
 * non aveva **nessun** modo di intervenire. Bastava puntarlo dritto per dritto.
 *
 * Adesso si tuffa, ed è un duello: parata contro dribbling. Se la prende, palla
 * sua e attaccante a terra; se la sbaglia resta lui per terra con la porta
 * spalancata, che è il motivo per cui non è una parata automatica.
 */
function uscitaPortiere(stato: StatoPartita): void {
  const portatore = stato.giocatori[stato.palla.portatore]
  if (!portatore || portatore.posto === MATCH.keeperIndex) return


  for (const p of stato.giocatori) {
    if (p.posto !== MATCH.keeperIndex || p.team === portatore.team) continue
    if (!attivo(stato, p) || p.stato !== 'normale' || p.cooldownUscita > 0) continue
    if (!nellaPropriaArea(p)) continue
    if (dist(p.pos, portatore.pos) > KEEPER.uscitaRaggio) continue

    p.cooldownUscita = Math.round(KEEPER.uscitaPausaSec * TICK_HZ)

    /*
      Chi arriva **dritto per dritto** gliela mette in mano.

      È la regola che trasforma il duello da dado a scelta. Puntare il portiere
      in linea retta è la cosa più facile che ci sia da fare col pollice, e deve
      essere anche la peggiore: lui sa già dove passerai, esce e ti prende la
      palla dai piedi. Per batterlo devi tagliargli davanti — e appena la corsa
      si mette di traverso il premio si spegne da solo.
    */
    const versoPortiere = normalizza({
      x: p.pos.x - portatore.pos.x,
      y: p.pos.y - portatore.pos.y,
    })
    const corsa = len(portatore.vel)
    const allineato =
      corsa > 1
        ? (portatore.vel.x * versoPortiere.x + portatore.vel.y * versoPortiere.y) / corsa
        : 0
    // In scatto fulmineo non si è "prevedibili" anche andando dritti: si passa
    // prima che si tuffi. È l'unica risposta all'uscita, ed è per questo che il
    // gesto esiste.
    const scatta = portatore.stato === 'scatto'
    const frontale = scatta
      ? 0
      : clamp((allineato - KEEPER.frontaleDa) / (1 - KEEPER.frontaleDa), 0, 1)

    const presa =
      daAttributo(p.scheda.attributi.parata, KEEPER.presaMin, KEEPER.presaMax) +
      frontale * KEEPER.bonusFrontale
    const fuga =
      daAttributo(portatore.scheda.attributi.dribbling, KEEPER.fugaMin, KEEPER.fugaMax) *
      (1 - frontale * KEEPER.fugaTolta) *
      (scatta ? SUPER.scattoFuga : 1)

    /*
      Il dado di questa parata si tira **fuori dal filo comune**.

      L'uscita scatta su una soglia di distanza, e le posizioni viaggiano
      arrotondate al decimo di millimetro: basta un'inezia perché il portiere si
      tuffi un tick prima sul server e un tick dopo sul client. Se pescasse dal
      seme condiviso, quel tick di scarto sposterebbe **tutta** la fila dei
      numeri successivi, e da lì in poi contrasti e duelli aerei finirebbero
      diversi ovunque nel campo. Misurato: le due simulazioni si staccavano dopo
      undici tick invece di reggerne centoventi.

      Con un rivolo suo — ricavato da seme, tick e identità del portiere — un
      tick di sfasamento resta un fatto locale.
    */
    const dado = creaRng(
      (stato.seme ^ Math.imul(p.id + 1, 2654435761) ^ Math.imul(stato.tick + 1, 40503)) >>> 0,
    ).next()

    if (dado < presa / (presa + fuga)) {
      stato.palla.portatore = p.id
      stato.palla.ultimoTocco = p.id
      stato.palla.vel.x = 0
      stato.palla.vel.y = 0
      stato.palla.z = 0
      stato.palla.vz = 0
      p.cooldownCalcio = Math.round(0.35 * TICK_HZ)
      portatore.stato = 'atterrato'
      portatore.statoTick = Math.round(0.45 * TICK_HZ)
      portatore.vel.x *= 0.2
      portatore.vel.y *= 0.2
      aggiungiEvento(stato, {
        tipo: 'parata',
        team: p.team,
        giocatore: p.id,
        testo: `${p.scheda.nome} esce sui piedi e blocca!`,
      })
    } else {
      p.stato = 'atterrato'
      p.statoTick = Math.round(KEEPER.uscitaATerraSec * TICK_HZ)
      p.vel.x = 0
      p.vel.y = 0
    }
    return
  }
}

// ---------------------------------------------------------------- arbitro

/** Con che frequenza un contrasto fallito diventa fallo, per questo difensore. */
function probabilitaFallo(g: Giocatore): number {
  return daAttributo(g.scheda.attributi.contrasto, ARBITRO.falloDaScarso, ARBITRO.falloDaBravo)
}

/**
 * L'arbitro fischia.
 *
 * Tre decisioni in fila: **vantaggio** (se chi ha subito ha ancora la palla in
 * piedi non si ferma niente — in una gara da tre minuti fermare il gioco è la
 * punizione più cara che esista), **gravità** (da dietro, a tutta velocità, o
 * su chi era lanciato verso la porta), e **dove**: in area è rigore.
 */
function falloSu(stato: StatoPartita, autore: Giocatore, vittima: Giocatore): void {
  const daDietro = entrataDaDietro(autore, vittima)
  const aTutta = len(autore.vel) > PLAYER.speedMax * ARBITRO.velocitaDura
  const toglieUnGol = chiaraOccasione(stato, vittima, autore)

  autore.cooldownContrasto = Math.round(PLAYER.tackleCooldownSec * 2 * TICK_HZ)
  autore.stato = 'normale'
  autore.statoTick = 0

  // Il cartellino si dà comunque, anche se si lascia correre.
  let cartellino: 'giallo' | 'rosso' | undefined
  if (toglieUnGol) {
    cartellino = 'rosso'
  } else if (daDietro && aTutta) {
    autore.gialli += 1
    cartellino = autore.gialli >= 2 ? 'rosso' : 'giallo'
  }
  if (cartellino === 'rosso') espelli(stato, autore)

  const dove: Vec2 = { x: vittima.pos.x, y: vittima.pos.y }

  // Vantaggio: si lascia correre **solo** se chi ha subito è ancora in piedi
  // con la palla e sta andando verso la porta. Al primo tentativo bastava che
  // avesse la palla, e siccome un contrasto fallito gliela lascia quasi sempre,
  // il gioco non si fermava mai: dieci falli a partita e nemmeno una punizione.
  const inPiedi = vittima.stato !== 'atterrato' && stato.palla.portatore === vittima.id
  const lanciato = vittima.vel.x * attackDir(vittima.team) > PLAYER.speedMin * 0.55
  const vantaggio = inPiedi && lanciato && !toglieUnGol

  aggiungiEvento(stato, {
    tipo: 'fallo',
    team: autore.team,
    giocatore: autore.id,
    dove,
    ...(cartellino ? { cartellino } : {}),
    testo: motivo(autore, cartellino, daDietro, toglieUnGol, vantaggio),
  })

  if (vantaggio) return

  vittima.stato = 'atterrato'
  vittima.statoTick = Math.round(0.5 * TICK_HZ)
  vittima.vel.x *= 0.15
  vittima.vel.y *= 0.15

  // Ogni fallo che ferma il gioco diventa un extraball. Niente punizioni,
  // niente barriere: chi l'ha subito riparte dalla sua porta e se la gioca.
  avviaExtraball(stato, vittima)
}

// ---------------------------------------------------------------- extraball

/**
 * Si accende l'extraball.
 *
 * Il campo si svuota: restano chi ha subito il fallo, che parte dalla propria
 * porta con la palla al piede, e il portiere avversario. Gli altri sei vanno a
 * bordo campo a guardare, e per il motore smettono di esistere finché non
 * finisce (vedi `attivo` in stato.ts).
 */
function avviaExtraball(stato: StatoPartita, vittima: Giocatore): void {
  const team = vittima.team
  const dir = attackDir(team)
  const avversaria: TeamId = team === 0 ? 1 : 0

  // Se il fallo l'ha subito il portiere non corre lui: manderebbe la propria
  // porta sguarnita per dieci secondi. Corre chi ha le gambe migliori.
  const gambe = (g: Giocatore) => g.scheda.attributi.velocita + g.scheda.attributi.dribbling
  let corridore = vittima
  if (vittima.posto === MATCH.keeperIndex) {
    for (const g of stato.giocatori) {
      if (g.team !== team || g.posto === MATCH.keeperIndex || !inCampo(g, stato.tick)) continue
      if (corridore === vittima || gambe(g) > gambe(corridore)) corridore = g
    }
  }

  let portiere: Giocatore | undefined
  for (const g of stato.giocatori) {
    if (g.team === avversaria && g.posto === MATCH.keeperIndex) portiere = g
  }
  // Senza un portiere avversario non è un uno contro uno: si torna a giocare.
  if (!portiere || corridore.posto === MATCH.keeperIndex) {
    piazzaPerBattuta(stato, team)
    stato.fase = 'attesa'
    stato.tickAttesa = Math.round(EXTRABALL.riposoSec * TICK_HZ)
    return
  }

  for (const g of stato.giocatori) {
    g.vel = { x: 0, y: 0 }
    g.stato = 'normale'
    g.statoTick = 0
    g.cooldownCalcio = 0
    g.cooldownContrasto = 0
    g.cooldownUscita = 0

    if (g.id === corridore.id) {
      g.pos = { x: ownGoalX(team) + dir * EXTRABALL.partenza, y: 0 }
      g.angolo = dir > 0 ? 0 : Math.PI
      g.stamina = 1
    } else if (g.id === portiere.id) {
      g.pos = { x: ownGoalX(g.team) + attackDir(g.team) * 0.6, y: 0 }
      g.angolo = dir > 0 ? 0 : Math.PI
    } else {
      // A bordo campo, nella propria metà: si guarda, non si gioca.
      const lato = g.posto % 2 === 0 ? 1 : -1
      g.pos = {
        x: ownGoalX(g.team) + attackDir(g.team) * (3.5 + g.posto * 2.4),
        y: lato * (PITCH.halfWidth + 1.7),
      }
      g.angolo = lato > 0 ? -Math.PI / 2 : Math.PI / 2
    }
  }

  stato.palla = {
    pos: { x: corridore.pos.x + dir * PLAYER.dribbleOffset, y: 0 },
    vel: { x: 0, y: 0 },
    z: 0,
    vz: 0,
    portatore: corridore.id,
    ultimoTocco: corridore.id,
    spin: 0,
    staccoFinoA: 0,
  }

  stato.extraball = {
    attaccante: corridore.id,
    portiere: portiere.id,
    team,
    scadenza:
      stato.tick + Math.round((EXTRABALL.attesaSec + EXTRABALL.durataMaxSec) * TICK_HZ),
  }
  stato.fase = 'extraball'
  stato.tickAttesa = Math.round(EXTRABALL.attesaSec * TICK_HZ)

  aggiungiEvento(stato, {
    tipo: 'extraball',
    team,
    giocatore: corridore.id,
    dove: { x: corridore.pos.x, y: corridore.pos.y },
    testo: `EXTRABALL! ${corridore.scheda.nome} da solo`,
  })
}

/** L'extraball si chiude e si torna a giocare in otto, palla a chi difendeva. */
function fineExtraball(stato: StatoPartita, testo: string): void {
  const e = stato.extraball
  if (!e) return
  const difende: TeamId = e.team === 0 ? 1 : 0
  aggiungiEvento(stato, { tipo: 'extraball', team: difende, testo })
  piazzaPerBattuta(stato, difende)
  stato.fase = 'attesa'
  stato.tickAttesa = Math.round(EXTRABALL.riposoSec * TICK_HZ)
}

/**
 * Le tre condizioni che lo chiudono: **in rete** (e allora è gol come tutti gli
 * altri, se lo prende `segna`), **fuori**, oppure **il portiere l'ha presa**. In
 * più una scadenza, perché uno che gira in tondo palleggiando non può tenere in
 * ostaggio una partita da tre minuti.
 */
function controllaExtraball(stato: StatoPartita): boolean {
  const e = stato.extraball
  if (!e) return false

  if (stato.tick >= e.scadenza) {
    fineExtraball(stato, 'Tempo scaduto: si riprende')
    return true
  }

  const p = stato.palla
  if (p.portatore === e.portiere) {
    const portiere = stato.giocatori[e.portiere]
    fineExtraball(stato, portiere ? `Bloccata da ${portiere.scheda.nome}` : 'Palla al portiere')
    return true
  }

  // Fuori. Nel resto della partita le sponde rimbalzano; qui la palla che le
  // tocca è finita, ed è la fine più naturale per un uno contro uno.
  if (p.portatore < 0) {
    const limiteX = PITCH.halfLength - BALL.radius
    const limiteY = PITCH.halfWidth - BALL.radius
    if (Math.abs(p.pos.x) >= limiteX - 1e-6 || Math.abs(p.pos.y) >= limiteY - 1e-6) {
      fineExtraball(stato, 'Palla fuori: si riprende')
      return true
    }
  }
  return false
}

/** L'attaccato guardava dall'altra parte: chi è entrato è arrivato alle spalle. */
function entrataDaDietro(autore: Giocatore, vittima: Giocatore): boolean {
  const versoAutore = normalizza({ x: autore.pos.x - vittima.pos.x, y: autore.pos.y - vittima.pos.y })
  const guarda = { x: Math.cos(vittima.angolo), y: Math.sin(vittima.angolo) }
  return versoAutore.x * guarda.x + versoAutore.y * guarda.y < ARBITRO.daDietro
}

/**
 * Era un gol fatto?
 *
 * Chi ha subito era nell'ultimo terzo, con la palla, e davanti non aveva
 * nessuno tranne il portiere. Fermarlo così è rosso diretto: è l'unico caso in
 * cui si viene espulsi senza aver preso prima un giallo.
 */
function chiaraOccasione(stato: StatoPartita, vittima: Giocatore, autore: Giocatore): boolean {
  if (stato.palla.portatore !== vittima.id) return false
  // Il portiere che stende in area fa rigore, non rosso: sennò ogni uscita
  // finirebbe con la porta sguarnita.
  if (autore.posto === MATCH.keeperIndex) return false

  const dir = attackDir(vittima.team)
  const porta = targetGoalX(vittima.team)
  // Vicino alla porta davvero, e lanciato verso quella: se sta rientrando o è
  // fermo non stava per segnare.
  if (Math.abs(porta - vittima.pos.x) > PITCH.halfLength * 0.32) return false
  if (vittima.vel.x * dir < PLAYER.speedMin * 0.5) return false

  for (const d of stato.giocatori) {
    if (d.team === vittima.team || d.posto === MATCH.keeperIndex) continue
    if (!inCampo(d, stato.tick) || d.id === autore.id) continue
    // Fra lui e la porta, e non troppo largo.
    if ((d.pos.x - vittima.pos.x) * dir > 0.2 && Math.abs(d.pos.y - vittima.pos.y) < 3) return false
  }
  return true
}

/** Chi ha finito il minuto di espulsione rientra, e rientra dalla sua metà. */
function rientri(stato: StatoPartita): void {
  for (const g of stato.giocatori) {
    if (g.fuoriFinoA < 0 || g.fuoriFinoA > stato.tick) continue
    g.fuoriFinoA = -1
    g.pos = { x: ownGoalX(g.team) + attackDir(g.team) * 3.5, y: 0 }
    g.vel = { x: 0, y: 0 }
    g.stato = 'normale'
    g.statoTick = 0
    aggiungiEvento(stato, {
      tipo: 'fallo',
      team: g.team,
      giocatore: g.id,
      testo: `${g.scheda.nome} rientra: di nuovo in quattro`,
    })
  }
}

function espelli(stato: StatoPartita, g: Giocatore): void {
  g.fuoriFinoA = stato.tick + Math.round(ARBITRO.espulsioneSec * TICK_HZ)
  g.espulso = true
  g.stato = 'normale'
  g.statoTick = 0
  g.comandato = false
  g.vel = { x: 0, y: 0 }
  // Fuori dal campo, dietro la propria porta: non deve intralciare né essere colpito.
  g.pos = { x: ownGoalX(g.team) * 1.18, y: PITCH.halfWidth + 2.6 }
}

/**
 * Una riga sola, corta.
 *
 * A schermo il messaggio sta sopra il campo e occupa tre righe se lo si scrive
 * per esteso: si legge il testo invece di guardare la partita. Il nome di chi
 * ha subito si toglie — quello che serve sapere è chi ha commesso il fallo e
 * cosa ha deciso l'arbitro.
 */
function motivo(
  autore: Giocatore,
  cartellino: 'giallo' | 'rosso' | undefined,
  daDietro: boolean,
  toglieUnGol: boolean,
  vantaggio: boolean,
): string {
  const chi = autore.scheda.nome
  if (toglieUnGol) return `Rosso a ${chi}: era un gol fatto`
  if (cartellino === 'rosso') return `Secondo giallo: ${chi} espulso`
  if (cartellino === 'giallo') return `Giallo a ${chi}: ${daDietro ? 'da dietro' : 'entrata dura'}`
  if (vantaggio) return `Fallo di ${chi} — vantaggio`
  return `Fallo di ${chi}`
}

/** Fisica della palla libera, oppure conduzione se qualcuno la sta portando. */
function aggiornaPalla(stato: StatoPartita): void {
  const p = stato.palla
  const portatore = stato.giocatori[p.portatore]

  if (portatore && portatore.stato !== 'atterrato') {
    const avanti: Vec2 = { x: Math.cos(portatore.angolo), y: Math.sin(portatore.angolo) }
    p.pos.x = portatore.pos.x + avanti.x * PLAYER.dribbleOffset
    p.pos.y = portatore.pos.y + avanti.y * PLAYER.dribbleOffset
    p.vel.x = portatore.vel.x
    p.vel.y = portatore.vel.y
    p.z = 0
    p.vz = 0
    return
  }
  if (portatore && portatore.stato === 'atterrato') {
    p.portatore = -1
  }

  // Volo e rimbalzo.
  p.vz -= BALL.gravity * DT
  p.z += p.vz * DT
  if (p.z <= 0) {
    p.z = 0
    if (p.vz < -1.2) {
      p.vz = -p.vz * BALL.bounce
    } else {
      p.vz = 0
    }
  }

  /*
    L'effetto.

    Una spinta perpendicolare alla corsa, che si spegne da sola: è tutto quello
    che serve perché il calcio rotante disegni una curva invece di andare
    dritto. Sta qui e non nel tiro perché una palla che gira continua a girare
    anche dopo che l'hai calciata — è il punto della faccenda.
  */
  if (p.spin !== 0) {
    const v = Math.hypot(p.vel.x, p.vel.y)
    if (v > 0.5) {
      // La perpendicolare si prende **prima** di toccare la velocità: usando
      // la vel.x già aggiornata la curva si mangia la sua stessa direzione.
      const px = -p.vel.y / v
      const py = p.vel.x / v
      p.vel.x += px * p.spin * DT
      p.vel.y += py * p.spin * DT
    }
    p.spin *= Math.max(0, 1 - SUPER.curvaSvanisce * DT)
    if (Math.abs(p.spin) < 0.05) p.spin = 0
  }

  const attrito = p.z > 0.05 ? BALL.airFriction : BALL.groundFriction
  const fattore = Math.max(0, 1 - attrito * DT)
  p.vel.x *= fattore
  p.vel.y *= fattore

  const velocita = Math.hypot(p.vel.x, p.vel.y)
  if (velocita > BALL.maxSpeed) {
    p.vel.x = (p.vel.x / velocita) * BALL.maxSpeed
    p.vel.y = (p.vel.y / velocita) * BALL.maxSpeed
  }
  if (velocita < 0.12 && p.z === 0) {
    p.vel.x = 0
    p.vel.y = 0
  }

  p.pos.x += p.vel.x * DT
  p.pos.y += p.vel.y * DT
}

/**
 * Restituisce la squadra che ha segnato, oppure null. Gestisce anche le sponde.
 *
 * **La linea è la linea anche con la palla al piede.** Prima qui si usciva
 * subito se qualcuno stava conducendo, e allora chi entrava in porta palleggiando
 * si incastrava contro la riga senza che succedesse niente: il gol arrivava
 * due secondi dopo, quando per un motivo qualunque perdeva il pallone e la
 * palla — già oltre da un pezzo — veniva finalmente controllata.
 */
function gestisciBordi(stato: StatoPartita): TeamId | null {
  const p = stato.palla

  if (p.portatore >= 0) {
    const g = stato.giocatori[p.portatore]
    const oltreLaLinea = Math.abs(p.pos.x) > PITCH.halfLength - BALL.radius
    const nelloSpecchio = Math.abs(p.pos.y) < PITCH.goalHalfWidth && p.z < PITCH.goalHeight
    // Il portiere che tiene la palla dentro la propria area non fa autogol
    // arretrando di mezzo metro: quella palla è bloccata fra le mani, non in gioco.
    const bloccataDalPortiere =
      g !== undefined && g.posto === MATCH.keeperIndex && nellaPropriaArea(g)

    if (oltreLaLinea && nelloSpecchio && !bloccataDalPortiere) {
      p.portatore = -1
      return p.pos.x > 0 ? 0 : 1
    }

    // Se non è gol la palla resta dentro il campo, anche condotta: altrimenti
    // sarebbe l'unico oggetto che attraversa i muri. E soprattutto non resta
    // parcheggiata oltre la linea in attesa che il portiere la molli — sarebbe
    // un gol a scoppio ritardato, esattamente il difetto che si voleva togliere.
    const bordoY = PITCH.halfWidth - BALL.radius
    const bordoX = PITCH.halfLength - BALL.radius
    p.pos.y = clamp(p.pos.y, -bordoY, bordoY)
    p.pos.x = clamp(p.pos.x, -bordoX, bordoX)
    return null
  }

  const limiteY = PITCH.halfWidth - BALL.radius
  if (p.pos.y > limiteY) {
    p.pos.y = limiteY
    p.vel.y = -p.vel.y * BALL.wallBounce
  } else if (p.pos.y < -limiteY) {
    p.pos.y = -limiteY
    p.vel.y = -p.vel.y * BALL.wallBounce
  }

  const limiteX = PITCH.halfLength - BALL.radius
  if (Math.abs(p.pos.x) > limiteX) {
    const dentroLaPorta = Math.abs(p.pos.y) < PITCH.goalHalfWidth && p.z < PITCH.goalHeight
    if (dentroLaPorta) {
      // Gol nella porta a destra (+x) = punto della squadra 0.
      return p.pos.x > 0 ? 0 : 1
    }
    p.pos.x = Math.sign(p.pos.x) * limiteX
    p.vel.x = -p.vel.x * BALL.wallBounce
  }
  return null
}

/** Il calciatore è dentro la propria area? Al portiere serve saperlo: lì ha le mani. */
function nellaPropriaArea(g: Giocatore): boolean {
  const linea = ownGoalX(g.team)
  return (
    Math.abs(g.pos.x - linea) < PITCH.areaDepth &&
    Math.abs(g.pos.y) < PITCH.areaHalfWidth
  )
}

/**
 * Il duello aereo.
 *
 * Quando la palla passa all'altezza della testa, chi ci arriva se la contende: a
 * vincerla non è chi è più vicino ma chi salta più in alto. Il portiere dentro
 * l'area ha le mani, e infatti vale come se staccasse molto più su di tutti.
 */
function contendiPallaAlta(stato: StatoPartita, inputs: Input[]): void {
  const p = stato.palla
  if (p.portatore >= 0) return
  if (p.z < AEREO.altezzaMin || p.z > AEREO.altezzaMax) return
  if (stato.tick < p.staccoFinoA) return

  const candidati = stato.giocatori.filter(
    (g) =>
      attivo(stato, g) &&
      g.cooldownCalcio === 0 &&
      g.stato === 'normale' &&
      dist(g.pos, p.pos) <= AEREO.raggio,
  )
  if (candidati.length === 0) return

  const rng = creaRng(stato.seme)
  let vincitore = candidati[0]!
  let migliore = -Infinity
  for (const g of candidati) {
    const portiereInCasa = g.posto === 0 && nellaPropriaArea(g)
    const vaSu = inputs[g.id]?.azioneA === true || inputs[g.id]?.azioneC === true
    const stacco =
      g.scheda.attributi.elevazione * 0.75 +
      g.scheda.attributi.potenza * 0.25 +
      (vaSu ? AEREO.bonusStacco : 0) +
      (portiereInCasa ? AEREO.vantaggioPortiere : 0)
    // Un pizzico di caso, più largo per chi è discontinuo.
    const punteggio = stacco * (1 + (rng.next() - 0.5) * 0.35 * costanza(g))
    if (punteggio > migliore) {
      migliore = punteggio
      vincitore = g
    }
  }
  stato.seme = rng.stato()

  vincitore.stato = 'stacco'
  vincitore.statoTick = Math.round(AEREO.duratoStaccoSec * TICK_HZ)
  vincitore.cooldownCalcio = Math.round(AEREO.riposoSec * TICK_HZ)
  p.ultimoTocco = vincitore.id
  p.staccoFinoA = stato.tick + Math.round(AEREO.riposoPallaSec * TICK_HZ)

  // Il portiere in area la blocca invece di colpirla.
  if (vincitore.posto === 0 && nellaPropriaArea(vincitore)) {
    p.portatore = vincitore.id
    p.z = 0
    p.vz = 0
    p.vel.x = 0
    p.vel.y = 0
    vincitore.stato = 'normale'
    vincitore.statoTick = 0
    vincitore.cooldownCalcio = 0
    aggiungiEvento(stato, {
      tipo: 'parata',
      team: vincitore.team,
      giocatore: vincitore.id,
      testo: `${vincitore.scheda.nome} esce e fa sua la palla alta`,
    })
    return
  }

  const porta: Vec2 = { x: targetGoalX(vincitore.team), y: 0 }
  const distanzaPorta = dist(vincitore.pos, porta)
  const inZonaGol = distanzaPorta < AEREO.raggioTestaInPorta

  // Verso la porta se si è vicini, altrimenti si spazza lontano dalla propria.
  const versoPorta = normalizza({ x: porta.x - vincitore.pos.x, y: porta.y - vincitore.pos.y })
  const errore = (rng.next() * 2 - 1) * erroreDiMira(vincitore, 3) * (inZonaGol ? 1 : 2)
  const dir = ruota(versoPorta, errore)

  const forza =
    vincitore.scheda.attributi.elevazione * 0.5 + vincitore.scheda.attributi.potenza * 0.5
  const velocita = daAttributo(forza, AEREO.velocitaMin, AEREO.velocitaMax)
  const alzata = inZonaGol ? AEREO.alzataVersoPorta : AEREO.alzataSpazzata

  p.vel.x = dir.x * velocita
  p.vel.y = dir.y * velocita
  p.vz = alzata
  p.portatore = -1

  aggiungiEvento(stato, {
    tipo: 'stacco',
    team: vincitore.team,
    giocatore: vincitore.id,
    testo: inZonaGol
      ? `${vincitore.scheda.nome} di testa!`
      : `${vincitore.scheda.nome} allontana di testa`,
  })
}

/** Chi raccoglie la palla libera. Il portiere ha le mani, quindi un raggio più ampio. */
function assegnaPossesso(stato: StatoPartita): void {
  const p = stato.palla
  if (p.portatore >= 0) return
  if (p.z > 1.6) return

  let migliore: Giocatore | undefined
  let minima = Infinity
  for (const g of stato.giocatori) {
    if (!attivo(stato, g)) continue
    if (g.cooldownCalcio > 0 || g.stato === 'atterrato' || g.stato === 'esultanza') continue
    // Il portiere ha le mani: il suo raggio dipende dall'attributo parata.
    // Più forte arriva il pallone, meno se ne prende.
    const durezza = clamp(
      1 - (Math.hypot(p.vel.x, p.vel.y) - SUPER.presaDurezzaDa) / SUPER.presaDurezzaScala,
      SUPER.presaDurezzaMin,
      1,
    )
    const inExtraball = stato.extraball !== null && stato.extraball.portiere === g.id
    const raggio =
      g.posto === 0
        ? daAttributo(g.scheda.attributi.parata, KEEPER.catchRadius * 0.7, KEEPER.catchRadius * 1.25) *
          (g.stato === 'tuffo' ? SUPER.tuffoPresaMul : 1) *
          (inExtraball ? SUPER.presaExtraMul : 1) *
          durezza
        : PLAYER.controlRadius
    const d = dist(g.pos, p.pos)
    if (d > raggio) continue
    // A parità di distanza vince chi sta più vicino: ordine deterministico per id.
    if (d < minima) {
      minima = d
      migliore = g
    }
  }
  if (!migliore) return

  // Si annota la parata solo se c'era qualcosa da parare: un pallone che rotola
  // fra i piedi del portiere non è un intervento.
  const velocitaPalla = Math.hypot(p.vel.x, p.vel.y)
  if (migliore.posto === 0 && velocitaPalla > 6) {
    aggiungiEvento(stato, {
      tipo: 'parata',
      team: migliore.team,
      giocatore: migliore.id,
      testo: `Bravo ${migliore.scheda.nome}, palla bloccata!`,
    })
  }
  p.portatore = migliore.id
  p.ultimoTocco = migliore.id
  p.vz = 0
  p.z = 0
}

function segna(stato: StatoPartita, team: TeamId): void {
  stato.gol[team] += 1
  const marcatore = stato.giocatori[stato.palla.ultimoTocco]
  aggiungiEvento(stato, {
    tipo: 'gol',
    team,
    giocatore: marcatore?.id,
    testo: marcatore ? `GOL! ${marcatore.scheda.nome}` : 'GOL!',
  })
  stato.fase = 'gol'
  stato.tickAttesa = Math.round(MATCH.celebrationSec * TICK_HZ)

  // Regola del calcio a 5: chi è in inferiorità e subisce gol rientra subito in
  // parità. Senza questa, un rosso al primo minuto sarebbe una condanna.
  for (const g of stato.giocatori) {
    if (g.team !== team && g.fuoriFinoA > stato.tick) g.fuoriFinoA = stato.tick
  }
  // Ribatte chi ha subito.
  stato.battuta = team === 0 ? 1 : 0
  for (const g of stato.giocatori) {
    if (g.team === team) {
      g.stato = 'esultanza'
      g.statoTick = stato.tickAttesa
    }
  }
}

function scorriTempo(stato: StatoPartita): void {
  stato.tickRimanenti--
  if (stato.tickRimanenti > 0) return

  stato.tickRimanenti = 0
  if (stato.tempo < MATCH.halves) {
    stato.fase = 'intervallo'
    stato.tickAttesa = Math.round(3 * TICK_HZ)
    aggiungiEvento(stato, { tipo: 'fine_tempo', testo: 'Fine primo tempo' })
  } else {
    stato.fase = 'finita'
    aggiungiEvento(stato, { tipo: 'fine_partita', testo: 'Finita!' })
  }
}

function gestisciAttese(stato: StatoPartita): void {
  if (stato.tickAttesa > 0) stato.tickAttesa--
  if (stato.tickAttesa > 0) return

  switch (stato.fase) {
    case 'gol':
      piazzaPerBattuta(stato, stato.battuta)
      stato.fase = 'attesa'
      stato.tickAttesa = Math.round(1.5 * TICK_HZ)
      break
    case 'intervallo':
      stato.tempo += 1
      stato.tickRimanenti = stato.durataTempoTick
      piazzaPerBattuta(stato, 1)
      stato.fase = 'attesa'
      stato.tickAttesa = Math.round(2 * TICK_HZ)
      break
    case 'attesa':
      stato.fase = 'in_gioco'
      break
    // L'extraball non "scade" in gioco normale: finito il fermo iniziale la
    // fase resta questa e si gioca dentro di essa, perché è lì che stanno la
    // telecamera addosso, le gambe moltiplicate e il campo vuoto.
    default:
      break
  }
}

/**
 * Assistenza in fase difensiva: senza palla, il tasto B lancia il calciatore
 * addosso a chi ha la palla, a tutta velocità. Serve a rendere il gioco semplice
 * da difendere senza togliere il controllo: la direzione la puoi sempre correggere.
 */
function assistiDifesa(stato: StatoPartita, g: Giocatore, input: Input): Input {
  if (!input.azioneB || stato.palla.portatore === g.id) return input

  const portatore = stato.giocatori[stato.palla.portatore]
  const bersaglio = portatore && portatore.team !== g.team ? portatore.pos : stato.palla.pos
  const versore = normalizza({ x: bersaglio.x - g.pos.x, y: bersaglio.y - g.pos.y })

  // Il joystick resta prioritario: se lo stai spingendo, decidi tu la direzione.
  const spinta = Math.hypot(input.moveX, input.moveY)
  const dir =
    spinta > 0.35
      ? normalizza({ x: input.moveX * 0.6 + versore.x * 0.4, y: input.moveY * 0.6 + versore.y * 0.4 })
      : versore

  return { ...input, moveX: dir.x, moveY: dir.y, sprint: true, azioneB: false }
}

/**
 * Avanza la partita di un tick.
 * `inputUmani[t]` viene usato solo se `controllo[t] === 'umano'`, e solo sul
 * calciatore comandato in quel momento; tutti gli altri sono guidati dall'IA.
 */
export function step(
  stato: StatoPartita,
  inputUmani: [Input, Input],
  controllo: [Controllo, Controllo],
): void {
  stato.tick++

  // Si gioca in due casi: la partita normale, e l'extraball dopo il suo fermo
  // iniziale — che è una fase a sé proprio perché durante l'uno contro uno il
  // motore deve comportarsi diversamente.
  const siGioca =
    stato.fase === 'in_gioco' || (stato.fase === 'extraball' && stato.tickAttesa === 0)
  if (!siGioca) {
    if (stato.fase !== 'finita') gestisciAttese(stato)
    return
  }

  // Un espulso non rientra in mezzo a un extraball: aspetta la ripresa.
  if (!stato.extraball) rientri(stato)

  // Chi va sulla palla, per ciascuna squadra.
  const inseguitori: [number, number] = [
    piuVicinoAllaPalla(stato, 0)?.id ?? 1,
    piuVicinoAllaPalla(stato, 1)?.id ?? 5,
  ]

  const comandati: [number, number] = [
    controllo[0] === 'umano' ? scegliComandato(stato, 0) : -1,
    controllo[1] === 'umano' ? scegliComandato(stato, 1) : -1,
  ]

  const inputs: Input[] = []
  for (const g of stato.giocatori) {
    g.comandato = attivo(stato, g) && comandati[g.team] === g.id
    inputs[g.id] = g.comandato
      ? assistiDifesa(stato, g, inputUmani[g.team])
      : pensa(stato, g, inseguitori)
  }

  for (const g of stato.giocatori) {
    if (!attivo(stato, g)) continue
    muovi(stato, g, inputs[g.id] ?? inputVuoto())
  }

  const fasePrima = stato.fase
  risolviAzioni(stato, inputs)
  // Se l'arbitro ha fischiato, il tick finisce qui: senza questo, subito dopo
  // il fischio la palla veniva riassegnata a chi era più vicino e l'extraball
  // partiva con il pallone già in mano a qualcun altro.
  if (stato.fase !== fasePrima) return

  // Il portiere dell'extraball legge il tiro e si butta: prima che la palla si
  // muova, altrimenti reagisce sempre con un tick di ritardo.
  tuffoPortiere(stato)

  aggiornaPalla(stato)

  const golDi = gestisciBordi(stato)
  if (golDi !== null) {
    segna(stato, golDi)
    return
  }

  contendiPallaAlta(stato, inputs)
  assegnaPossesso(stato)
  if (controllaExtraball(stato)) return
  scorriTempo(stato)
}
