/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Da statistiche vere ad attributi di gioco.
 *
 * Il principio: **un attributo è la posizione di un calciatore rispetto agli
 * altri del suo ruolo**, non un numero assoluto. Un difensore col 78% di
 * passaggi riusciti non è "78 di passaggi": è forte quanto lo colloca quel 78%
 * fra i difensori della Serie A. Così i valori restano verosimili anche se il
 * provider cambia il modo di contare.
 *
 * Onestà su cosa non c'è nei dati:
 * - **velocità**: nessun provider gratuito la misura. Si stima da dribbling
 *   riusciti e minuti da esterno/attaccante. È l'attributo meno solido, ed è
 *   giusto saperlo.
 * - **elevazione**: non ci sono i duelli aerei separati, quindi si usa l'altezza
 *   del calciatore insieme ai duelli vinti. Per lo stacco è un'ottima
 *   approssimazione: alto e forte nei duelli salta.
 */

import type { Attributi } from '../sim/types.ts'
import type { Fascia, Ruolo } from './serieA.ts'

/** Le statistiche grezze che ci servono, già ripulite dal provider. */
export interface StatGrezze {
  idProvider: number
  nome: string
  club: string
  ruolo: Ruolo
  /** Centimetri, se il provider ce l'ha. */
  altezzaCm: number | null
  minuti: number
  presenze: number
  /** Voto medio del provider, tipicamente 6.0-8.0. */
  voto: number | null
  gol: number
  tiri: number
  tiriInPorta: number
  passaggi: number
  precisionePassaggiPct: number | null
  dribblingTentati: number
  dribblingRiusciti: number
  duelli: number
  duelliVinti: number
  contrasti: number
  intercetti: number
  parate: number
  golSubiti: number
}

/** Posizione di un valore dentro un insieme, da 0 (ultimo) a 1 (primo). */
function percentile(valore: number, ordinati: number[]): number {
  if (ordinati.length <= 1) return 0.5
  let sotto = 0
  for (const v of ordinati) if (v < valore) sotto++
  return sotto / (ordinati.length - 1)
}

/** Dalla posizione relativa al voto di gioco: mai sotto 25, mai sopra 95. */
function daPercentile(p: number, minimo = 25, massimo = 95): number {
  return Math.round(minimo + p * (massimo - minimo))
}

function perNovanta(valore: number, minuti: number): number {
  if (minuti < 90) return 0
  return (valore * 90) / minuti
}

function rapporto(parte: number, tutto: number, seVuoto = 0): number {
  return tutto > 0 ? parte / tutto : seVuoto
}

/** Le grandezze su cui si confrontano i calciatori dello stesso ruolo. */
interface Misure {
  velocita: number
  potenza: number
  precisione: number
  passaggi: number
  dribbling: number
  contrasto: number
  elevazione: number
  affidabilita: number
  parata: number
}

function misura(s: StatGrezze): Misure {
  const dribblingPct = rapporto(s.dribblingRiusciti, s.dribblingTentati)
  const duelliPct = rapporto(s.duelliVinti, s.duelli)

  return {
    // Stimata: chi salta l'uomo spesso e in quantità è quasi sempre rapido.
    velocita: dribblingPct * 0.5 + Math.min(1, perNovanta(s.dribblingRiusciti, s.minuti) / 3) * 0.5,
    potenza: duelliPct,
    precisione: rapporto(s.tiriInPorta, s.tiri) * 0.6 + rapporto(s.gol, Math.max(1, s.tiri)) * 0.4,
    passaggi:
      (s.precisionePassaggiPct ?? 0) / 100 * 0.75 +
      Math.min(1, perNovanta(s.passaggi, s.minuti) / 70) * 0.25,
    dribbling: dribblingPct * 0.7 + Math.min(1, perNovanta(s.dribblingTentati, s.minuti) / 4) * 0.3,
    contrasto: Math.min(1, perNovanta(s.contrasti + s.intercetti, s.minuti) / 5),
    // Alto e forte nei duelli: stacca.
    elevazione:
      ((s.altezzaCm ?? 180) - 165) / 40 * 0.6 + duelliPct * 0.4,
    // Chi gioca sempre e ha un buon voto è affidabile: la costanza si vede lì.
    affidabilita:
      Math.min(1, s.minuti / 2200) * 0.55 + Math.min(1, Math.max(0, ((s.voto ?? 6) - 5.5) / 2)) * 0.45,
    parata:
      Math.min(1, perNovanta(s.parate, s.minuti) / 4) * 0.6 +
      Math.max(0, 1 - perNovanta(s.golSubiti, s.minuti) / 2.5) * 0.4,
  }
}

const CHIAVI: Array<keyof Misure> = [
  'velocita',
  'potenza',
  'precisione',
  'passaggi',
  'dribbling',
  'contrasto',
  'elevazione',
  'affidabilita',
  'parata',
]

/** I minimi per ruolo: un portiere non ha 25 di parata solo perché è il peggiore. */
const PAVIMENTO: Record<Ruolo, Partial<Record<keyof Misure, number>>> = {
  P: { parata: 55, elevazione: 50, affidabilita: 40 },
  D: { contrasto: 45, potenza: 45 },
  C: { passaggi: 45 },
  A: { precisione: 40, velocita: 45 },
}

/** I tetti: un attaccante non para, per quanto bravo sia. */
const SOFFITTO: Record<Ruolo, Partial<Record<keyof Misure, number>>> = {
  P: { precisione: 45, dribbling: 40, contrasto: 45, velocita: 60 },
  D: { parata: 18 },
  C: { parata: 18 },
  A: { parata: 16, contrasto: 60 },
}

export interface CalciatoreNormalizzato {
  idProvider: number
  nome: string
  club: string
  ruolo: Ruolo
  attributi: Attributi
  fascia: Fascia
  minuti: number
}

/**
 * Normalizza un intero listone. Il confronto è **dentro il ruolo**: i portieri
 * con i portieri, gli attaccanti con gli attaccanti.
 */
export function normalizzaListone(grezzi: StatGrezze[]): CalciatoreNormalizzato[] {
  const perRuolo = new Map<Ruolo, StatGrezze[]>()
  for (const g of grezzi) {
    const lista = perRuolo.get(g.ruolo) ?? []
    lista.push(g)
    perRuolo.set(g.ruolo, lista)
  }

  const fuori: CalciatoreNormalizzato[] = []

  for (const [ruolo, lista] of perRuolo) {
    const misurati = lista.map((s) => ({ s, m: misura(s) }))

    // Le distribuzioni del ruolo, una per attributo.
    const distribuzioni = new Map<keyof Misure, number[]>()
    for (const k of CHIAVI) {
      distribuzioni.set(
        k,
        misurati.map((x) => x.m[k]).sort((a, b) => a - b),
      )
    }

    for (const { s, m } of misurati) {
      const voto = (k: keyof Misure): number => {
        const grezzo = daPercentile(percentile(m[k], distribuzioni.get(k)!))
        const min = PAVIMENTO[ruolo][k]
        const max = SOFFITTO[ruolo][k]
        let v = grezzo
        if (min !== undefined) v = Math.max(v, min)
        if (max !== undefined) v = Math.min(v, max)
        return Math.max(5, Math.min(99, v))
      }

      const attributi: Attributi = {
        velocita: voto('velocita'),
        potenza: voto('potenza'),
        precisione: voto('precisione'),
        passaggi: voto('passaggi'),
        dribbling: voto('dribbling'),
        contrasto: voto('contrasto'),
        elevazione: voto('elevazione'),
        affidabilita: voto('affidabilita'),
        parata: voto('parata'),
      }

      fuori.push({
        idProvider: s.idProvider,
        nome: s.nome,
        club: s.club,
        ruolo,
        attributi,
        fascia: fasciaDa(s),
        minuti: s.minuti,
      })
    }
  }

  return fuori
}

/**
 * La fascia, che decide il prezzo base d'asta.
 * Conta quanto gioca e quanto è votato: un campione che non scende mai in campo
 * non vale un'asta, e un titolare fisso con voto alto sì.
 */
export function fasciaDa(s: StatGrezze): Fascia {
  const minuti = Math.min(1, s.minuti / 2400)
  const voto = Math.min(1, Math.max(0, ((s.voto ?? 6) - 5.8) / 1.4))
  const punteggio = minuti * 0.45 + voto * 0.55

  if (punteggio >= 0.82) return 5
  if (punteggio >= 0.63) return 4
  if (punteggio >= 0.42) return 3
  if (punteggio >= 0.2) return 2
  return 1
}
