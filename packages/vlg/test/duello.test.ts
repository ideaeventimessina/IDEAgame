/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * I duelli: portiere, scivolata, acrobazie.
 *
 * La prova che conta qui è la prima, ed è una misura. Il difetto segnalato era
 * preciso: *«se parto dritto per dritto entro facile, non mi ferma, ed è sempre
 * gol»*. Aveva ragione, e il motivo era strutturale — un pallone condotto non è
 * un pallone libero, quindi non passava mai da chi raccoglie i palloni liberi, e
 * il portiere **non aveva nessun modo di intervenire** su chi arrivava palla al
 * piede. Non era tarato male: non esisteva proprio il codice.
 *
 * Quindi qui non si controlla che ci sia una funzione: si conta quante volte su
 * cento entra, e si pretende che qualche volta il portiere dica di no.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACROBAZIA, PITCH, SCIVOLATA, TICK_HZ } from '../src/shared/sim/constants.ts'
import { creaPartita } from '../src/shared/sim/stato.ts'
import { step } from '../src/shared/sim/step.ts'
import { inputVuoto } from '../src/shared/sim/types.ts'
import type { Controllo, Input, StatoPartita } from '../src/shared/sim/types.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'

const UMANO_CPU: [Controllo, Controllo] = ['umano', 'cpu']

function campoVuoto(seme: number): StatoPartita {
  const s = creaPartita({
    formazioni: { casa: formazioneDemo(0), ospite: formazioneDemo(1) },
    controllo: UMANO_CPU,
    seme,
    durataTempoSec: 60,
  })
  s.fase = 'in_gioco'
  s.tickAttesa = 0
  return s
}

/** Toglie di mezzo tutti tranne quelli che servono al duello. */
function soltanto(s: StatoPartita, resta: number[]): void {
  for (const g of s.giocatori) {
    if (resta.includes(g.id)) continue
    g.fuoriFinoA = s.tick + 1_000_000
  }
}

// ---------------------------------------------------------------- portiere

type Esito = 'gol' | 'fermato' | 'niente'

/**
 * Uno parte da centrocampo con la palla al piede e va verso la porta.
 *
 * `dritto` lo punta in linea retta — la cosa più facile da fare col pollice.
 * `taglio` entra e gli taglia davanti, che è come si salta un portiere vero.
 */
function drittoPerDritto(seme: number, stile: 'dritto' | 'taglio' = 'dritto'): Esito {
  const s = campoVuoto(seme)
  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  const portiere = s.giocatori.find((g) => g.team === 1 && g.posto === 0)!
  soltanto(s, [attaccante.id, portiere.id])

  attaccante.pos = { x: 0, y: 0 }
  attaccante.angolo = 0
  s.palla.portatore = attaccante.id
  s.palla.ultimoTocco = attaccante.id
  s.palla.pos = { x: 0.5, y: 0 }

  const lato = seme % 2 ? 1 : -1
  for (let t = 0; t < 10 * TICK_HZ; t++) {
    let avanti: Input = { ...inputVuoto(), moveX: 1, moveY: 0, sprint: true }
    if (stile === 'taglio' && attaccante.pos.x > 6) {
      avanti =
        Math.abs(attaccante.pos.y) < 3
          ? { ...avanti, moveX: 0.45, moveY: lato * 0.89 }
          : { ...avanti, moveX: 0.8, moveY: -lato * 0.6 }
    }
    step(s, [avanti, inputVuoto()], UMANO_CPU)
    if (s.gol[0] > 0) return 'gol'
    const chi = s.giocatori[s.palla.portatore]
    if (chi && chi.team === 1) return 'fermato'
    if (s.fase !== 'in_gioco') return 'niente'
  }
  return 'niente'
}

function quantiGol(stile: 'dritto' | 'taglio', n = 60): number {
  let gol = 0
  for (let seme = 1; seme <= n; seme++) if (drittoPerDritto(seme, stile) === 'gol') gol++
  return gol
}

test('dritto per dritto il portiere ti prende la palla dai piedi', () => {
  const N = 60
  const gol = quantiGol('dritto', N)
  const riepilogo = `${gol}/${N} gol`

  /*
    La misura di questa prova è tutta la storia del portiere di VLG.

    All'inizio: **60 su 60**, perché contro chi arrivava palla al piede non
    esisteva proprio il codice per intervenire. Poi 24 su 60, e non bastava
    ancora — «segno di meno ma segno ancora troppo facile». Adesso è sotto uno
    su cinque, e la ragione non è che il dado è truccato: è che andandogli
    addosso in linea retta **non stai dribblando**, e la via di fuga sparisce
    (vedi `fugaTolta` in constants.ts).
  */
  assert.ok(gol <= N * 0.22, `si passa ancora troppo facile: ${riepilogo}`)
  // E il contrario sarebbe peggio: un portiere imbattibile toglie il gioco.
  assert.ok(gol > 0, `il portiere è diventato imbattibile: ${riepilogo}`)
})

test('per saltarlo bisogna tagliargli davanti, e allora paga', () => {
  const N = 60
  const dritto = quantiGol('dritto', N)
  const taglio = quantiGol('taglio', N)
  const riepilogo = `dritto ${dritto}/${N}, taglio ${taglio}/${N}`

  // È la prova che il duello è una **scelta** e non un dado: la strada
  // difficile deve rendere di più di quella facile, altrimenti tanto vale
  // tenere premuto avanti e sperare.
  assert.ok(
    taglio > dritto,
    `tagliare non serve a niente, allora è solo fortuna: ${riepilogo}`,
  )
})

test('il portiere fermo in area non si tuffa addosso ai compagni', () => {
  const s = campoVuoto(7)
  const compagno = s.giocatori.find((g) => g.team === 1 && g.posto === 1)!
  const portiere = s.giocatori.find((g) => g.team === 1 && g.posto === 0)!
  soltanto(s, [compagno.id, portiere.id])

  compagno.pos = { x: portiere.pos.x + 0.6, y: 0 }
  s.palla.portatore = compagno.id
  s.palla.ultimoTocco = compagno.id

  for (let t = 0; t < 60; t++) step(s, [inputVuoto(), inputVuoto()], UMANO_CPU)
  assert.notEqual(portiere.stato, 'atterrato', 'si è tuffato su un compagno')
})

// ---------------------------------------------------------------- scivolata

/** Un difensore a due metri e mezzo dal portatore, che preme il tasto. */
function scivolata(seme: number): 'palla' | 'fallo' | 'niente' {
  const s = campoVuoto(seme)
  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  const difensore = s.giocatori.find((g) => g.team === 1 && g.posto === 1)!
  soltanto(s, [attaccante.id, difensore.id])

  attaccante.pos = { x: 0, y: 0 }
  attaccante.angolo = 0
  difensore.pos = { x: 2.5, y: 0 }
  difensore.angolo = Math.PI
  s.palla.portatore = attaccante.id
  s.palla.ultimoTocco = attaccante.id

  // Comanda la squadra 1 (il difensore) e preme solo il tasto acrobatico.
  const scivola: Input = { ...inputVuoto(), azioneC: true }
  for (let t = 0; t < 2 * TICK_HZ; t++) {
    step(s, [inputVuoto(), scivola], ['cpu', 'umano'])
    if (s.fase === 'extraball') return 'fallo'
    const chi = s.giocatori[s.palla.portatore]
    if (s.palla.portatore < 0 || (chi && chi.team === 1)) return 'palla'
  }
  return 'niente'
}

test('la scivolata arriva da lontano: o prende la palla, o è fallo', () => {
  let palla = 0
  let falli = 0
  let niente = 0
  for (let seme = 1; seme <= 40; seme++) {
    const e = scivolata(seme)
    if (e === 'palla') palla++
    else if (e === 'fallo') falli++
    else niente++
  }
  const riepilogo = `${palla} palle recuperate, ${falli} falli, ${niente} a vuoto`
  assert.ok(palla > 0, `la scivolata non recupera mai la palla: ${riepilogo}`)
  assert.ok(niente < 30, `la scivolata non arriva quasi mai: ${riepilogo}`)
})

test('chi ha appena scivolato resta a terra: non è un gesto gratis', () => {
  const s = campoVuoto(3)
  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  const difensore = s.giocatori.find((g) => g.team === 1 && g.posto === 1)!
  soltanto(s, [attaccante.id, difensore.id])

  attaccante.pos = { x: 0, y: 0 }
  difensore.pos = { x: 2.6, y: 0 }
  s.palla.portatore = attaccante.id
  s.palla.ultimoTocco = attaccante.id

  const scivola: Input = { ...inputVuoto(), azioneC: true }
  step(s, [inputVuoto(), scivola], ['cpu', 'umano'])
  assert.equal(difensore.stato, 'scivolata', 'il tasto non ha fatto partire la scivolata')

  // Da qui in poi non tocca più niente per un bel pezzo.
  let aTerra = 0
  for (let t = 0; t < 2 * TICK_HZ; t++) {
    step(s, [inputVuoto(), inputVuoto()], ['cpu', 'umano'])
    const st: string = difensore.stato
    if (st === 'atterrato' || st === 'scivolata') aTerra++
  }
  const secondi = aTerra / TICK_HZ
  assert.ok(
    secondi > SCIVOLATA.recuperoSec * 0.5,
    `si è rialzato dopo ${secondi.toFixed(2)}s: la scivolata non costa niente`,
  )
})

// ---------------------------------------------------------------- acrobazie

/** Mette la palla per aria vicino a un calciatore e gli fa premere il tasto. */
function pallaInAria(quota: number): { s: StatoPartita; chi: number } {
  const s = campoVuoto(11)
  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  soltanto(s, [attaccante.id])

  attaccante.pos = { x: 6, y: 0 }
  attaccante.angolo = 0
  s.palla.portatore = -1
  s.palla.ultimoTocco = -1
  s.palla.pos = { x: 6.3, y: 0 }
  s.palla.z = quota
  s.palla.vz = 0
  s.palla.vel = { x: 0, y: 0 }
  return { s, chi: attaccante.id }
}

test('col pallone alto il tasto fa la rovesciata, e parte forte', () => {
  const { s, chi } = pallaInAria(ACROBAZIA.altezzaRovesciata + 0.3)
  const g = s.giocatori[chi]!
  step(s, [{ ...inputVuoto(), azioneC: true, moveX: 1 }, inputVuoto()], UMANO_CPU)

  assert.equal(g.stato, 'acrobazia', 'non si è buttato di rovesciata')
  const velocita = Math.hypot(s.palla.vel.x, s.palla.vel.y)
  assert.ok(
    velocita >= ACROBAZIA.velocitaMin * 0.9,
    `la rovesciata è partita a ${velocita.toFixed(1)} m/s: è un passaggino`,
  )
  assert.ok(s.palla.vel.x > 0, 'la rovesciata è partita dalla parte sbagliata')
})

test("col pallone all'altezza della testa lo stesso tasto incorna", () => {
  const { s, chi } = pallaInAria(ACROBAZIA.altezzaRovesciata - 0.3)
  const g = s.giocatori[chi]!
  step(s, [{ ...inputVuoto(), azioneC: true, moveX: 1 }, inputVuoto()], UMANO_CPU)

  assert.equal(g.stato, 'stacco', 'non ha staccato di testa')
  assert.ok(Math.hypot(s.palla.vel.x, s.palla.vel.y) > 4, 'la palla è rimasta lì')
})

test('col pallone a terra il tasto acrobatico non inventa niente', () => {
  const { s, chi } = pallaInAria(0)
  const g = s.giocatori[chi]!
  step(s, [{ ...inputVuoto(), azioneC: true }, inputVuoto()], UMANO_CPU)
  assert.ok(
    g.stato === 'normale' || g.stato === 'scivolata',
    `stato inatteso con la palla a terra: ${g.stato}`,
  )
})

// ---------------------------------------------------------------- superpoteri

/**
 * L'extraball, con i superpoteri.
 *
 * Qui la prova è di **equilibrio**, ed è la ragione per cui esiste: i numeri
 * sono passati da 0 gol su 40 con qualunque gesto — un portiere che para tutto
 * non è un portiere forte, è un muro — a una scala in cui la cosa facile non
 * funziona e i colpi difficili sì.
 */
function extraballDi(
  seme: number,
  stile: 'dritto' | 'scatto' | 'rotante' | 'rovesciata',
): 'gol' | 'no' {
  const s = campoVuoto(seme)
  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  const portiere = s.giocatori.find((g) => g.team === 1 && g.posto === 0)!
  soltanto(s, [attaccante.id, portiere.id])

  attaccante.pos = { x: -13.8, y: 0 }
  attaccante.angolo = 0
  attaccante.stamina = 1
  portiere.pos = { x: 15.4, y: 0 }
  s.palla.portatore = attaccante.id
  s.palla.ultimoTocco = attaccante.id
  s.palla.pos = { x: -13.3, y: 0 }
  s.extraball = { attaccante: attaccante.id, portiere: portiere.id, team: 0, scadenza: s.tick + 900 }
  s.fase = 'extraball'
  s.tickAttesa = 0

  const lato = seme % 2 ? 1 : -1
  let usato = false
  let alzato = false
  for (let t = 0; t < 15 * TICK_HZ; t++) {
    let inp: Input = { ...inputVuoto(), moveX: 1, moveY: 0, sprint: true }
    if (stile === 'scatto' && attaccante.pos.x > 9 && !usato) {
      inp = { ...inp, azioneB: true, azioneC: true }
      usato = true
    }
    if (stile === 'rotante' && attaccante.pos.x > 1 && !usato) {
      inp = { ...inp, moveX: 0.86, moveY: lato * 0.51, azioneA: true, azioneC: true }
      usato = true
    }
    if (stile === 'rovesciata' && attaccante.pos.x > -2 && !alzato) {
      inp = { ...inp, azioneA: true, azioneB: true }
      alzato = true
    } else if (stile === 'rovesciata' && alzato && s.palla.z > ACROBAZIA.altezzaRovesciata) {
      inp = { ...inp, azioneC: true }
    }
    step(s, [inp, inputVuoto()], UMANO_CPU)
    if (s.gol[0] > 0) return 'gol'
    if (s.fase !== 'extraball') return 'no'
  }
  return 'no'
}

function golSu40(stile: 'dritto' | 'scatto' | 'rotante' | 'rovesciata'): number {
  let n = 0
  for (let seme = 1; seme <= 40; seme++) if (extraballDi(seme, stile) === 'gol') n++
  return n
}

test("nell'extraball i colpi difficili rendono, la corsa dritta no", () => {
  const dritto = golSu40('dritto')
  const scatto = golSu40('scatto')
  const rotante = golSu40('rotante')
  const rovesciata = golSu40('rovesciata')
  const riepilogo =
    `dritto ${dritto}/40 · scatto ${scatto}/40 · ` +
    `rotante ${rotante}/40 · rovesciata ${rovesciata}/40`

  // Nessuno dei tre colpi può essere una formalità: se un tasto vince da solo
  // non è un superpotere, è un interruttore (lo scatto, al primo tentativo,
  // faceva 40 gol su 40).
  for (const [nome, n] of [
    ['scatto', scatto],
    ['rotante', rotante],
    ['rovesciata', rovesciata],
  ] as const) {
    assert.ok(n >= 8, `il ${nome} non funziona mai: ${riepilogo}`)
    assert.ok(n <= 34, `il ${nome} è un interruttore, non un colpo: ${riepilogo}`)
  }
  // E devono rendere tutti più della cosa più facile che si possa fare.
  assert.ok(
    Math.min(scatto, rotante, rovesciata) > dritto,
    `tenere premuto avanti rende quanto una combo: ${riepilogo}`,
  )
})

test('il calcio rotante curva davvero, e curva verso la porta', () => {
  const s = campoVuoto(5)
  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  soltanto(s, [attaccante.id])
  attaccante.pos = { x: 1, y: 0 }
  attaccante.angolo = 0
  s.palla.portatore = attaccante.id
  s.palla.ultimoTocco = attaccante.id
  s.palla.pos = { x: 1.5, y: 0 }
  s.extraball = { attaccante: attaccante.id, portiere: 4, team: 0, scadenza: s.tick + 1200 }
  s.fase = 'extraball'
  s.tickAttesa = 0

  step(s, [{ ...inputVuoto(), moveX: 0.86, moveY: 0.51, azioneA: true, azioneC: true }, inputVuoto()], UMANO_CPU)
  const partenza = Math.atan2(s.palla.vel.y, s.palla.vel.x)
  assert.ok(s.palla.spin !== 0, 'la palla non gira')
  assert.ok(partenza > 0.1, 'non è partita larga: non c è niente da far rientrare')

  // Si segue fino alla linea di porta e si guarda dove arriva.
  let dove: number | null = null
  for (let t = 0; t < 200; t++) {
    const prima = s.palla.pos.x
    step(s, [inputVuoto(), inputVuoto()], UMANO_CPU)
    if (prima < PITCH.halfLength - 0.3 && s.palla.pos.x >= PITCH.halfLength - 0.3) {
      dove = s.palla.pos.y
      break
    }
    if (s.fase !== 'extraball') break
  }

  assert.ok(dove !== null, 'la palla non è mai arrivata sulla linea')
  const arrivo = Math.atan2(dove, PITCH.halfLength - 1.5)
  assert.ok(arrivo < partenza, `non ha curvato: parte a ${partenza.toFixed(2)}, arriva a ${arrivo.toFixed(2)}`)
  assert.ok(
    Math.abs(dove) < PITCH.goalHalfWidth,
    `è rientrata ma è finita fuori: y=${dove.toFixed(2)} su una porta di ±${PITCH.goalHalfWidth}`,
  )
})
