/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/** Creazione dello stato partita e piazzamento dei calciatori. */

import { MATCH, PITCH, TICK_HZ, attackDir, ownGoalX } from './constants.ts'
import type {
  ConfigPartita,
  Giocatore,
  Schierato,
  StatoPartita,
  TeamId,
} from './types.ts'

/** Posizioni di partenza, espresse in frazioni di mezzo campo nel sistema d'attacco. */
const PIAZZAMENTO: Record<number, { x: number; y: number }> = {
  0: { x: -0.92, y: 0 }, // portiere
  1: { x: -0.55, y: 0.32 }, // difensore
  2: { x: -0.3, y: -0.36 }, // centrocampista
  3: { x: -0.1, y: 0.05 }, // attaccante
}

/** Ordina i 4 schierati mettendo il portiere al posto 0. */
function ordinaFormazione(rosa: Schierato[]): Schierato[] {
  const portiere = rosa.find((s) => s.ruolo === 'P')
  const altri = rosa.filter((s) => s !== portiere)
  const ordinati = portiere ? [portiere, ...altri] : [...rosa]
  return ordinati.slice(0, MATCH.playersPerTeam)
}

function creaGiocatore(scheda: Schierato, team: TeamId, posto: number): Giocatore {
  return {
    id: team * MATCH.playersPerTeam + posto,
    team,
    posto,
    scheda,
    pos: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    angolo: team === 0 ? 0 : Math.PI,
    stato: 'normale',
    statoTick: 0,
    stamina: 1,
    cooldownCalcio: 0,
    cooldownContrasto: 0,
    comandato: false,
    gialli: 0,
    cooldownUscita: 0,
    fuoriFinoA: -1,
    espulso: false,
  }
}

/**
 * Rimette tutti in posizione per il calcio d'inizio.
 * La squadra che batte piazza l'attaccante a ridosso della palla.
 */
export function piazzaPerBattuta(stato: StatoPartita, battuta: TeamId): void {
  // Un extraball non sopravvive a una battuta: si torna a giocare in otto.
  stato.extraball = null

  for (const g of stato.giocatori) {
    // Chi è fuori per espulsione non si rimette in campo per la battuta.
    if (g.fuoriFinoA > stato.tick) continue
    const dir = attackDir(g.team)
    const base = PIAZZAMENTO[g.posto] ?? PIAZZAMENTO[3]!
    let x = base.x * PITCH.halfLength * dir
    let y = base.y * PITCH.halfWidth

    if (g.posto === 3) {
      // L'attaccante di chi batte si mette accanto alla palla, l'altro resta indietro.
      x = g.team === battuta ? -1.1 * dir : -0.28 * PITCH.halfLength * dir
      if (g.team === battuta) y = 0.4 * dir
    }
    if (g.posto === 0) x = ownGoalX(g.team) + dir * 1.2

    g.pos = { x, y }
    g.vel = { x: 0, y: 0 }
    g.angolo = dir > 0 ? 0 : Math.PI
    g.stato = 'normale'
    g.statoTick = 0
    g.cooldownCalcio = 0
    g.cooldownContrasto = 0
    g.cooldownUscita = 0
  }

  stato.palla = {
    pos: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    z: 0,
    vz: 0,
    portatore: -1,
    ultimoTocco: -1,
    spin: 0,
    staccoFinoA: 0,
  }
  stato.battuta = battuta
}

export function creaPartita(config: ConfigPartita): StatoPartita {
  const casa = ordinaFormazione(config.formazioni.casa)
  const ospite = ordinaFormazione(config.formazioni.ospite)

  const giocatori: Giocatore[] = []
  casa.forEach((s, i) => giocatori.push(creaGiocatore(s, 0, i)))
  ospite.forEach((s, i) => giocatori.push(creaGiocatore(s, 1, i)))

  const durata = config.durataTempoSec ?? MATCH.halfDurationSec

  const stato: StatoPartita = {
    tick: 0,
    fase: 'attesa',
    tempo: 1,
    tickRimanenti: Math.round(durata * TICK_HZ),
    durataTempoTick: Math.round(durata * TICK_HZ),
    tickAttesa: Math.round(2 * TICK_HZ),
    gol: [0, 0],
    giocatori,
    palla: {
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      z: 0,
      vz: 0,
      portatore: -1,
      ultimoTocco: -1,
      spin: 0,
      staccoFinoA: 0,
    },
    battuta: 0,
    extraball: null,
    seme: config.seme >>> 0,
    eventi: [],
  }

  piazzaPerBattuta(stato, 0)
  return stato
}

/**
 * Chi è in campo adesso.
 *
 * Un espulso non c'è: non corre, non tocca la palla, non lo si comanda e non lo
 * si conta quando si cerca chi è più vicino. Non esiste panchina in un 4 contro
 * 4, quindi allo scadere del minuto rientra lui.
 */
export function inCampo(g: Giocatore, tick: number): boolean {
  return g.fuoriFinoA <= tick
}

/**
 * Chi gioca **questo** tick.
 *
 * Durante un extraball il campo è di due persone sole: chi corre e il portiere.
 * Gli altri sei sono a bordo campo a guardare, e per il motore non esistono —
 * non inseguono, non raccolgono palloni, non si comandano.
 */
export function attivo(stato: StatoPartita, g: Giocatore): boolean {
  if (!inCampo(g, stato.tick)) return false
  const e = stato.extraball
  return e === null || g.id === e.attaccante || g.id === e.portiere
}

/** Copia profonda dello stato: serve al client per la riconciliazione. */
export function clonaStato(s: StatoPartita): StatoPartita {
  return {
    ...s,
    gol: [s.gol[0], s.gol[1]],
    extraball: s.extraball ? { ...s.extraball } : null,
    palla: { ...s.palla, pos: { ...s.palla.pos }, vel: { ...s.palla.vel } },
    giocatori: s.giocatori.map((g) => ({
      ...g,
      pos: { ...g.pos },
      vel: { ...g.vel },
    })),
    eventi: s.eventi.map((e) => ({ ...e })),
  }
}
