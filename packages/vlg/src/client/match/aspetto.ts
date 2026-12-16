/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * L'aspetto di un calciatore: cosa lo rende riconoscibile in campo.
 *
 * Il problema da risolvere è questo: otto pupazzi identici colorati di rosso e
 * blu non sono calciatori, sono pedine. Ma **non abbiamo i visi**: il provider
 * dà statistiche, non capelli e barba, e inventarsi che Lookman ha le trecce
 * sarebbe una bugia messa in faccia a una persona vera.
 *
 * Quello che si può fare onestamente è due cose:
 *
 * 1. **Scrivere chi è.** Cognome e numero sulla schiena, come sulla maglia
 *    vera. È il segno distintivo più forte che esista, e non è inventato.
 * 2. **Vestire la squadra vera.** La maglia ha i colori sociali e il disegno del
 *    club — tinta unita, strisce, metà e metà — esattamente come lo stemma nelle
 *    liste. Chi ha comprato Bastoni vede scendere in campo uno vestito da Inter.
 *
 * Tutto il resto — taglio, barba, incarnato, scarpe — è **variazione**, non
 * ritratto: serve a non vedere otto cloni. Viene da un'impronta del nome, quindi
 * è arbitraria ma **stabile**: lo stesso calciatore ha sempre la stessa faccia,
 * su ogni telefono e in ogni partita. Un aspetto che cambia a ogni gara si nota
 * subito e dà più fastidio di otto pupazzi uguali.
 *
 * La corporatura invece non è arbitraria: viene dagli attributi. Chi ha potenza
 * è più largo di spalle, chi ha velocità è più asciutto. Guardando la partita si
 * capisce con che tipo di calciatore si ha a che fare.
 */

import { MATCH } from '@shared/sim/constants.ts'
import { coloriDi, type ColoriClub } from '../ui/club.ts'
import { cognome, numeroMaglia } from './nomi.ts'

export type Taglio = 'rasato' | 'corti' | 'ricci' | 'lunghi' | 'pelato' | 'fascia' | 'codino'
export type Barba = 'niente' | 'ombra' | 'piena'

export interface Aspetto {
  pelle: number
  capelli: number
  taglio: Taglio
  barba: Barba
  scarpe: number
  manicheLunghe: boolean
  /** Moltiplicatore dell'altezza, da 0,95 a 1,05. */
  statura: number
  /** Quanto è largo di spalle, da 0,92 a 1,12. */
  corporatura: number
  numero: number
  cognome: string
  /** I colori sociali veri: sono la maglia che il calciatore indossa in campo. */
  club: ColoriClub
}

/**
 * Toni di incarnato: una scala, non una categoria.
 *
 * Sono volutamente più scuri di quanto sembrino giusti a occhio nudo: la luce
 * dello stadio più il tone mapping li schiariscono parecchio, e con la scala
 * chiara i calciatori venivano fuori color cera.
 */
const PELLE = [0xd9ab84, 0xc99870, 0xb07c53, 0x96633d, 0x7a4c2c, 0x5d3720, 0x42261a]
// Quasi tutti scuri: il grigio chiaro faceva sembrare la calotta un caschetto
// d'argento, e in Serie A i capelli bianchi non li ha praticamente nessuno.
const CAPELLI = [0x0d0a09, 0x131010, 0x1b1512, 0x241a14, 0x33231a, 0x4a3220, 0x7d5c2b]
const SCARPE = [0xf5f7f6, 0x141416, 0xff9f0a, 0x30d158, 0xff375f, 0x0a84ff, 0xbf5af2]

/**
 * I tagli, pesati. Con la lista semplice un calciatore su sette era pelato, e
 * in una squadra da quattro se ne vedevano sempre uno o due: sembravano uova.
 */
const TAGLI: Taglio[] = [
  'corti',
  'corti',
  'corti',
  'rasato',
  'rasato',
  'ricci',
  'ricci',
  'lunghi',
  'codino',
  'fascia',
  'pelato',
]

/** Impronta stabile di una stringa: stesso nome, stesso numero, per sempre. */
function impronta(testo: string): number {
  let h = 2166136261
  for (let i = 0; i < testo.length; i++) {
    h ^= testo.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Estrae una cifra dall'impronta senza consumare sempre gli stessi bit. */
function pesca(h: number, giro: number, quanti: number): number {
  return (impronta(String(h) + ':' + giro) % quanti + quanti) % quanti
}

export interface DaCuiRicavare {
  nome: string
  posto: number
  squadraReale: string
  /** 0-100, dagli attributi reali. */
  potenza: number
  velocita: number
}

export function aspettoDi(g: DaCuiRicavare): Aspetto {
  const h = impronta(g.nome)
  const club = coloriDi(g.squadraReale)
  const portiere = g.posto === MATCH.keeperIndex

  // Spalle dalla potenza, magrezza dalla velocità: chi è forte è largo, chi
  // corre è asciutto. Il portiere è sempre un po' più alto, come nella realtà.
  const corporatura = 0.92 + (g.potenza / 100) * 0.2 - (g.velocita / 100) * 0.06
  const statura = 0.97 + (portiere ? 0.035 : 0) + (pesca(h, 9, 100) / 100) * 0.05

  return {
    pelle: PELLE[pesca(h, 1, PELLE.length)]!,
    capelli: CAPELLI[pesca(h, 2, CAPELLI.length)]!,
    taglio: TAGLI[pesca(h, 3, TAGLI.length)]!,
    barba: (['niente', 'niente', 'ombra', 'piena'] as Barba[])[pesca(h, 4, 4)]!,
    scarpe: SCARPE[pesca(h, 5, SCARPE.length)]!,
    manicheLunghe: pesca(h, 6, 4) === 0,
    statura,
    corporatura: Math.min(1.14, Math.max(0.9, corporatura)),
    numero: numeroMaglia(g),
    cognome: cognome(g.nome),
    club,
  }
}
