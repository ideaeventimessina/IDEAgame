/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * L'arbitro.
 *
 * Le prove che contano davvero qui sono due, e sono di **quantità**: quanti
 * falli e quanti cartellini escono in una partita. Le regole scritte a mano
 * sembravano tutte ragionevoli e la prima misura ha dato cinquantadue falli e
 * trentadue espulsioni a gara — una rissa. Senza numeri non ce ne saremmo
 * accorti guardando.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ARBITRO, EXTRABALL, PITCH, PLAYER, TICK_HZ, ownGoalX } from '../src/shared/sim/constants.ts'
import { creaPartita } from '../src/shared/sim/stato.ts'
import { step, inCampo } from '../src/shared/sim/step.ts'
import { inputVuoto } from '../src/shared/sim/types.ts'
import type { Controllo, Input, StatoPartita } from '../src/shared/sim/types.ts'
import { formazioneDemo } from '../src/shared/dati/serieA.ts'

const CPU: [Controllo, Controllo] = ['cpu', 'cpu']
const FERMI: [Input, Input] = [inputVuoto(), inputVuoto()]

function partita(seme: number, durataTempoSec = 180): StatoPartita {
  return creaPartita({
    // Stessa formazione da entrambe le parti: isola l'arbitro dalle rose.
    formazioni: { casa: formazioneDemo(0), ospite: formazioneDemo(0) },
    controllo: CPU,
    seme,
    durataTempoSec,
  })
}

interface Conteggio {
  gol: number
  falli: number
  gialli: number
  rossi: number
  extraball: number
}

/** Gioca una partita intera contando quello che fa l'arbitro. */
function conta(seme: number): Conteggio {
  const s = partita(seme)
  const c: Conteggio = { gol: 0, falli: 0, gialli: 0, rossi: 0, extraball: 0 }
  let visti = -1
  let fase = s.fase
  while (s.fase !== 'finita') {
    step(s, FERMI, CPU)
    for (const e of s.eventi) {
      if (e.tick <= visti || e.tipo !== 'fallo' || !e.dove) continue
      c.falli++
      if (e.cartellino === 'giallo') c.gialli++
      if (e.cartellino === 'rosso') c.rossi++
    }
    visti = s.tick
    if (s.fase !== fase) {
      if (s.fase === 'extraball') c.extraball++
      fase = s.fase
    }
  }
  c.gol = s.gol[0] + s.gol[1]
  return c
}

test('una partita è una partita, non una rissa', () => {
  const N = 10
  const t: Conteggio = { gol: 0, falli: 0, gialli: 0, rossi: 0, extraball: 0 }
  for (let seme = 1; seme <= N; seme++) {
    const c = conta(seme)
    for (const k of Object.keys(t) as Array<keyof Conteggio>) t[k] += c[k]
  }
  const per = (k: keyof Conteggio) => t[k] / N
  const riepilogo =
    `${per('gol').toFixed(1)} gol · ${per('falli').toFixed(1)} falli · ` +
    `${per('gialli').toFixed(1)} gialli · ${per('rossi').toFixed(2)} rossi · ` +
    `${per('extraball').toFixed(1)} extraball`

  assert.ok(per('falli') >= 2 && per('falli') <= 14, `falli fuori scala: ${riepilogo}`)
  assert.ok(per('gialli') <= 3, `troppi gialli: ${riepilogo}`)
  assert.ok(per('rossi') <= 1, `troppe espulsioni: ${riepilogo}`)
  // E soprattutto: l'arbitro non deve stravolgere il punteggio, che era già
  // tarato e misurato prima che esistesse.
  assert.ok(per('gol') >= 4 && per('gol') <= 12, `l'arbitro ha rotto il punteggio: ${riepilogo}`)
})

test('i falli si fischiano davvero, e ogni tanto sono cartellini', () => {
  let falli = 0
  let cartellini = 0
  for (let seme = 1; seme <= 6; seme++) {
    const c = conta(seme)
    falli += c.falli
    cartellini += c.gialli + c.rossi
  }
  assert.ok(falli > 0, 'in sei partite non è stato fischiato un fallo')
  assert.ok(cartellini > 0, 'in sei partite non è uscito un cartellino')
})

/**
 * Gioca finché un fallo non accende un extraball.
 *
 * Prima qui si cercava una punizione o un rigore, e la distinzione contava
 * perché erano due cose diverse. Adesso ogni fallo che ferma il gioco produce
 * la stessa cosa, ed è questa.
 */
function finoAExtraball(seme: number): StatoPartita | null {
  const s = partita(seme)
  while (s.fase !== 'finita') {
    step(s, FERMI, CPU)
    if (s.fase === 'extraball') return s
  }
  return null
}

test("l'extraball parte dalla propria porta, con il campo sgombro", () => {
  let provate = 0
  for (let seme = 1; seme <= 12 && provate < 3; seme++) {
    const s = finoAExtraball(seme)
    if (!s) continue
    provate++

    const e = s.extraball
    assert.ok(e, "la fase è extraball ma non c'è nessun extraball in corso")
    const corridore = s.giocatori[e.attaccante]!
    const portiere = s.giocatori[e.portiere]!

    assert.equal(s.palla.portatore, corridore.id, 'la palla non è ai piedi di chi ha subito')
    assert.notEqual(corridore.posto, 0, 'a correre è finito il portiere')
    assert.equal(portiere.posto, 0, 'a difendere non è il portiere')
    assert.notEqual(portiere.team, corridore.team, 'il portiere è della stessa squadra')

    // Parte da casa sua: la distanza dalla propria porta è quella prevista.
    const daCasa = Math.abs(corridore.pos.x - ownGoalX(corridore.team))
    assert.ok(
      Math.abs(daCasa - EXTRABALL.partenza) < 0.01,
      `parte a ${daCasa.toFixed(2)}m dalla sua porta invece di ${EXTRABALL.partenza}`,
    )

    // E gli altri sei sono fuori dal campo a guardare.
    for (const g of s.giocatori) {
      if (g.id === e.attaccante || g.id === e.portiere) continue
      assert.ok(
        Math.abs(g.pos.y) > PITCH.halfWidth,
        `${g.scheda.nome} è rimasto in campo durante l'extraball`,
      )
    }
  }
  assert.ok(provate > 0, 'in dodici partite non è mai partito un extraball')
})

test("l'extraball finisce da solo e si torna a giocare in otto", () => {
  let provate = 0
  for (let seme = 1; seme <= 12 && provate < 3; seme++) {
    const s = finoAExtraball(seme)
    if (!s) continue
    provate++

    const inizio = s.tick
    while (s.fase === 'extraball') step(s, FERMI, CPU)

    const durata = (s.tick - inizio) / TICK_HZ
    assert.ok(
      durata <= EXTRABALL.attesaSec + EXTRABALL.durataMaxSec + 1,
      `l'extraball è durato ${durata.toFixed(1)}s: non si chiude più`,
    )
    assert.equal(s.extraball, null, "l'extraball è finito ma lo stato è rimasto acceso")

    // Tutti di nuovo dentro, tranne chi è fuori per espulsione.
    for (const g of s.giocatori) {
      if (!inCampo(g, s.tick)) continue
      assert.ok(
        Math.abs(g.pos.y) <= PITCH.halfWidth,
        `${g.scheda.nome} è rimasto fuori dal campo dopo l'extraball`,
      )
    }
  }
  assert.ok(provate > 0, 'in dodici partite non è mai partito un extraball')
})

// ---------------------------------------------------------------- espulsione

test('chi è espulso non è in campo: non corre, non lo comandi, non tocca la palla', () => {
  const s = partita(3)
  s.fase = 'in_gioco'
  s.tickAttesa = 0
  const espulso = s.giocatori.find((g) => g.team === 0 && g.posto === 2)!
  espulso.fuoriFinoA = s.tick + Math.round(ARBITRO.espulsioneSec * TICK_HZ)
  espulso.pos = { x: -PITCH.halfLength * 1.18, y: PITCH.halfWidth + 2.6 }
  const dove = { ...espulso.pos }

  for (let t = 0; t < 120; t++) {
    step(s, [inputVuoto(), inputVuoto()], ['umano', 'cpu'])
    assert.equal(inCampo(espulso, s.tick), false, 'è rientrato prima del tempo')
    assert.equal(espulso.comandato, false, "l'espulso viene comandato")
    assert.equal(s.palla.portatore === espulso.id, false, "l'espulso ha la palla")
    assert.equal(espulso.pos.x, dove.x, "l'espulso si è mosso")
    assert.equal(espulso.pos.y, dove.y, "l'espulso si è mosso")
  }
})

test('allo scadere del minuto rientra, e rientra dalla sua metà', () => {
  const s = partita(4)
  s.fase = 'in_gioco'
  s.tickAttesa = 0
  const espulso = s.giocatori.find((g) => g.team === 1 && g.posto === 3)!
  espulso.fuoriFinoA = s.tick + 30
  espulso.pos = { x: PITCH.halfLength * 1.18, y: PITCH.halfWidth + 2.6 }

  for (let t = 0; t < 40; t++) step(s, FERMI, CPU)

  assert.equal(inCampo(espulso, s.tick), true, 'non è mai rientrato')
  assert.ok(Math.abs(espulso.pos.x) <= PITCH.halfLength, 'è rientrato fuori dal campo')
  assert.ok(Math.abs(espulso.pos.y) <= PITCH.halfWidth, 'è rientrato fuori dal campo')
  // Dalla sua metà, non in mezzo all'area avversaria.
  assert.ok(espulso.pos.x > 0, 'è rientrato dalla parte sbagliata')
})

test('chi è in inferiorità e subisce gol torna subito in parità', () => {
  const s = partita(5)
  s.fase = 'in_gioco'
  s.tickAttesa = 0
  const espulso = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  espulso.fuoriFinoA = s.tick + Math.round(ARBITRO.espulsioneSec * TICK_HZ)

  // La squadra 1 segna: la palla entra nella porta della squadra 0, a −x.
  // Il portiere di casa si toglie di mezzo: adesso esce sui piedi di chi entra
  // in area conducendo, e qui il gol serve che arrivi — la prova è sul rientro
  // di chi era espulso, non su chi para.
  s.giocatori.find((g) => g.team === 0 && g.posto === 0)!.fuoriFinoA = s.tick + 1_000_000
  const attaccante = s.giocatori.find((g) => g.team === 1 && g.posto === 2)!
  attaccante.pos = { x: -PITCH.halfLength + 0.9, y: 0 }
  attaccante.angolo = Math.PI
  s.palla.portatore = attaccante.id
  s.palla.ultimoTocco = attaccante.id
  s.palla.pos = { x: attaccante.pos.x, y: 0 }
  s.palla.z = 0

  for (let t = 0; t < 30 && s.gol[1] === 0; t++) step(s, FERMI, CPU)
  assert.equal(s.gol[1], 1, 'il gol non è arrivato: la prova non dimostra niente')
  assert.ok(espulso.fuoriFinoA <= s.tick, "chi era in inferiorità non è tornato in parità")
})

test("l'espulsione resta scritta: serve alla lega per la squalifica", () => {
  const s = partita(6)
  const espulso = s.giocatori.find((g) => g.team === 0 && g.posto === 1)!
  assert.equal(espulso.espulso, false)
  assert.equal(espulso.gialli, 0)
  // Il campo esiste ed è per calciatore, non per squadra: è quello che permette
  // di squalificare la persona giusta alla giornata dopo.
  assert.equal(typeof espulso.espulso, 'boolean')
  assert.equal(typeof espulso.gialli, 'number')
})

test("anche il fallo in area è un extraball, e a correre è chi l'ha subito", () => {
  // Il fallo in area non si va a pescare giocando: **in venti partite l'IA non
  // ne commette uno**, perché con la palla al piede in area non ci arriva quasi
  // mai. Quindi la situazione si costruisce: un attaccante che tiene palla in
  // area e un difensore che entra, finché il caso non produce il fallo.
  //
  // Prima era la prova del rigore. Adesso il punto è l'opposto: **non esiste
  // più un posto del campo dove il fallo vale di più**, vale ovunque uguale, e
  // quello che cambia è chi si ritrova la palla fra i piedi.
  const s = partita(2, 900)
  s.fase = 'in_gioco'
  s.tickAttesa = 0

  const attaccante = s.giocatori.find((g) => g.team === 0 && g.posto === 3)!
  const difensore = s.giocatori.find((g) => g.team === 1 && g.posto === 1)!
  const dentroLArea = PITCH.halfLength - PITCH.areaDepth * 0.5

  const preme: Input = { ...inputVuoto(), azioneA: true }
  let trovato = false
  for (let t = 0; t < 30_000 && !trovato; t++) {
    if ((s.fase as string) === 'in_gioco') {
      attaccante.pos = { x: dentroLArea, y: 1 }
      attaccante.angolo = 0
      s.palla.portatore = attaccante.id
      s.palla.ultimoTocco = attaccante.id
      difensore.pos = { x: dentroLArea - 0.7, y: 1 }
      difensore.stato = difensore.stato === 'atterrato' ? 'normale' : difensore.stato
    }
    // Anche la squadra 0 è "umana" e sta ferma: se la comanda l'IA, l'attaccante
    // tira al primo tick e la palla non è più fra i suoi piedi quando il
    // difensore entra — nessun contrasto, nessun fallo, niente.
    step(s, [inputVuoto(), preme], ['umano', 'umano'])
    if ((s.fase as string) === 'extraball') trovato = true
  }

  assert.ok(trovato, 'un fallo in area non ha prodotto nessun extraball')
  const e = s.extraball!
  assert.equal(e.attaccante, attaccante.id, "a correre non è chi ha subito il fallo")
  assert.equal(e.team, 0)
  assert.equal(s.palla.portatore, attaccante.id, 'la palla non è ai suoi piedi')
  assert.equal(s.giocatori[e.portiere]!.team, 1, 'il portiere è quello sbagliato')
})


test('con l\'arbitro la simulazione resta deterministica', () => {
  const traccia = (seme: number) => {
    const s = partita(seme, 60)
    const punti: number[] = []
    while (s.fase !== 'finita') {
      step(s, FERMI, CPU)
      if (s.tick % 97 === 0) punti.push(s.palla.pos.x, s.palla.pos.y, s.gol[0], s.gol[1])
    }
    return punti.join(',')
  }
  assert.equal(traccia(11), traccia(11), 'due partite identiche hanno preso strade diverse')
})

test('un calciatore fermo non prende falli addosso a caso', () => {
  // Nessuno tocca nessuno: senza contrasti non ci devono essere falli.
  const s = partita(9, 60)
  s.fase = 'in_gioco'
  s.tickAttesa = 0
  for (const g of s.giocatori) {
    g.pos = { x: g.team === 0 ? -10 : 10, y: (g.posto - 1.5) * 3 }
    g.vel = { x: 0, y: 0 }
  }
  s.palla.pos = { x: 0, y: PITCH.halfWidth - 0.5 }
  s.palla.portatore = -1
  s.palla.vel = { x: 0, y: 0 }

  // Si guarda solo il primo mezzo secondo, prima che l'IA vada sulla palla.
  for (let t = 0; t < 20; t++) step(s, FERMI, CPU)
  assert.equal(
    s.eventi.some((e) => e.tipo === 'fallo' && e.dove),
    false,
    'è stato fischiato un fallo senza che nessuno abbia contrastato',
  )
  assert.ok(PLAYER.tackleRadius > 0)
})
