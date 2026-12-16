/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Protocollo di rete di VLG.
 *
 * Il server è l'autorità: gira la stessa simulazione dei client e decide.
 * I client mandano solo input numerati; il server risponde con istantanee dello
 * stato e con il numero dell'ultimo input che ha applicato, così ogni client sa
 * da dove ripartire per rigiocare in avanti le proprie mosse (riconciliazione).
 *
 * Lo stato viaggia in forma compatta: solo numeri, nessun nome di campo ripetuto
 * ottanta volte. Le schede dei calciatori si mandano una volta sola all'inizio.
 */

import { MATCH } from '../sim/constants.ts'
import type {
  Evento,
  FaseGara,
  Input,
  Schierato,
  StatoGiocatore,
  StatoPartita,
  TeamId,
} from '../sim/types.ts'

export const VERSIONE_PROTOCOLLO = 2

// L'ordine è il formato di rete: i nuovi valori si accodano, non si infilano in
// mezzo. `extraball` mancava all'appello insieme alle vecchie punizioni, e una
// fase che non sta in questa lista arriva al client come 'attesa': la partita
// sembrava ferma senza motivo.
const FASI: FaseGara[] = ['attesa', 'in_gioco', 'gol', 'intervallo', 'finita', 'extraball']
const STATI: StatoGiocatore[] = [
  'normale',
  'contrasto',
  'atterrato',
  'esultanza',
  'stacco',
  'scivolata',
  'acrobazia',
  'tuffo',
  'scatto',
]

/**
 * Campi per calciatore dentro l'array compatto.
 *
 * Erano 11 e ne mancavano tre che contano: la pausa dell'uscita del portiere,
 * i gialli e fino a quando uno è fuori per espulsione. Non viaggiando, client e
 * server ripartivano da stati diversi e la predizione si staccava — con
 * l'uscita del portiere lo scarto è saltato fuori subito, ma il buco sugli
 * espulsi c'era già.
 */
const CAMPI_GIOCATORE = 14
/** Quante cifre decimali si conservano: sotto il millimetro non serve nulla. */
const DECIMALI = 4

function arrotonda(v: number): number {
  const f = 10 ** DECIMALI
  return Math.round(v * f) / f
}

// ---------------------------------------------------------------- stato

export interface StatoRete {
  /**
   * tick, fase, tempo, tickRimanenti, tickAttesa, golCasa, golOspite, battuta,
   * seme, e in coda l'extraball: attaccante, portiere, squadra, scadenza
   * (attaccante −1 se non ce n'è uno in corso).
   */
  m: number[]
  /** 11 numeri per ciascuno degli 8 calciatori */
  g: number[]
  /** x, y, vx, vy, z, vz, portatore, ultimoTocco, staccoFinoA, spin */
  b: number[]
  /** eventi nati dopo l'ultima istantanea inviata */
  e: Evento[]
}

/** Comprime lo stato. `eventiDopo` evita di rispedire ogni volta gli stessi eventi. */
export function codificaStato(s: StatoPartita, eventiDopo: number): StatoRete {
  const g: number[] = new Array(s.giocatori.length * CAMPI_GIOCATORE)
  for (let i = 0; i < s.giocatori.length; i++) {
    const p = s.giocatori[i]!
    const o = i * CAMPI_GIOCATORE
    g[o] = arrotonda(p.pos.x)
    g[o + 1] = arrotonda(p.pos.y)
    g[o + 2] = arrotonda(p.vel.x)
    g[o + 3] = arrotonda(p.vel.y)
    g[o + 4] = arrotonda(p.angolo)
    g[o + 5] = STATI.indexOf(p.stato)
    g[o + 6] = p.statoTick
    g[o + 7] = arrotonda(p.stamina)
    g[o + 8] = p.cooldownCalcio
    g[o + 9] = p.cooldownContrasto
    g[o + 10] = p.comandato ? 1 : 0
    g[o + 11] = p.cooldownUscita
    g[o + 12] = p.gialli
    g[o + 13] = p.fuoriFinoA
  }

  return {
    m: [
      s.tick,
      FASI.indexOf(s.fase),
      s.tempo,
      s.tickRimanenti,
      s.tickAttesa,
      s.gol[0],
      s.gol[1],
      s.battuta,
      s.seme,
      s.extraball?.attaccante ?? -1,
      s.extraball?.portiere ?? -1,
      s.extraball?.team ?? 0,
      s.extraball?.scadenza ?? 0,
    ],
    g,
    b: [
      arrotonda(s.palla.pos.x),
      arrotonda(s.palla.pos.y),
      arrotonda(s.palla.vel.x),
      arrotonda(s.palla.vel.y),
      arrotonda(s.palla.z),
      arrotonda(s.palla.vz),
      s.palla.portatore,
      s.palla.ultimoTocco,
      s.palla.staccoFinoA,
      arrotonda(s.palla.spin),
    ],
    e: s.eventi.filter((ev) => ev.tick > eventiDopo),
  }
}

/**
 * Riporta lo stato locale a quello del server.
 * Le schede dei calciatori restano quelle che il client ha già: non viaggiano.
 */
export function applicaStato(s: StatoPartita, r: StatoRete): void {
  const m = r.m
  s.tick = m[0]!
  s.fase = FASI[m[1]!] ?? 'attesa'
  s.tempo = m[2]!
  s.tickRimanenti = m[3]!
  s.tickAttesa = m[4]!
  s.gol[0] = m[5]!
  s.gol[1] = m[6]!
  s.battuta = (m[7] === 1 ? 1 : 0) as TeamId
  s.seme = m[8]!
  s.extraball =
    (m[9] ?? -1) >= 0
      ? {
          attaccante: m[9]!,
          portiere: m[10]!,
          team: (m[11] === 1 ? 1 : 0) as TeamId,
          scadenza: m[12]!,
        }
      : null

  for (let i = 0; i < s.giocatori.length; i++) {
    const p = s.giocatori[i]!
    const o = i * CAMPI_GIOCATORE
    p.pos.x = r.g[o]!
    p.pos.y = r.g[o + 1]!
    p.vel.x = r.g[o + 2]!
    p.vel.y = r.g[o + 3]!
    p.angolo = r.g[o + 4]!
    p.stato = STATI[r.g[o + 5]!] ?? 'normale'
    p.statoTick = r.g[o + 6]!
    p.stamina = r.g[o + 7]!
    p.cooldownCalcio = r.g[o + 8]!
    p.cooldownContrasto = r.g[o + 9]!
    p.comandato = r.g[o + 10] === 1
    p.cooldownUscita = r.g[o + 11] ?? 0
    p.gialli = r.g[o + 12] ?? 0
    p.fuoriFinoA = r.g[o + 13] ?? -1
  }

  s.palla.pos.x = r.b[0]!
  s.palla.pos.y = r.b[1]!
  s.palla.vel.x = r.b[2]!
  s.palla.vel.y = r.b[3]!
  s.palla.z = r.b[4]!
  s.palla.vz = r.b[5]!
  s.palla.portatore = r.b[6]!
  s.palla.ultimoTocco = r.b[7]!
  s.palla.staccoFinoA = r.b[8] ?? 0
  s.palla.spin = r.b[9] ?? 0

  // Gli eventi si accodano: servono al client per suoni, scritte e particelle.
  for (const ev of r.e) s.eventi.push(ev)
  while (s.eventi.length > 24) s.eventi.shift()
}

// ---------------------------------------------------------------- input

/** Input in forma compatta: seq, moveX, moveY, azioneA, azioneB, azioneC, sprint. */
export type InputRete = [number, number, number, number, number, number, number]

export function codificaInput(i: Input): InputRete {
  return [
    i.seq,
    arrotonda(i.moveX),
    arrotonda(i.moveY),
    i.azioneA ? 1 : 0,
    i.azioneB ? 1 : 0,
    i.azioneC ? 1 : 0,
    i.sprint ? 1 : 0,
  ]
}

export function decodificaInput(r: InputRete): Input {
  return {
    seq: r[0],
    moveX: r[1],
    moveY: r[2],
    azioneA: r[3] === 1,
    azioneB: r[4] === 1,
    azioneC: r[5] === 1,
    sprint: r[6] === 1,
  }
}

// ---------------------------------------------------------------- messaggi

// ---------------------------------------------------------------- asta

/** Quel che serve al client per disegnare l'asta. Il registro viaggia accorciato. */
export interface AstaInRete {
  fase: string
  allenatori: Array<{ id: string; nome: string; crediti: number; rosa: string[] }>
  turno: number
  lotto: { idCartellino: string; offerta: number; miglioreOfferente: string } | null
  msRimanenti: number
  registro: string[]
}

// ---------------------------------------------------------------- mercato

export interface Proposta {
  id: number
  da: string
  a: string
  /** id dei cartellini offerti da chi propone. */
  offro: string[]
  /** id dei cartellini chiesti in cambio. */
  chiedo: string[]
  creditiOfferti: number
  creditiChiesti: number
  stato: 'aperta' | 'accettata' | 'rifiutata' | 'decaduta'
}

export interface MercatoInRete {
  lega: string
  /** Falso fuori dalla finestra 17:35–17:55: si legge ma non si tratta. */
  aperto: boolean
  io: string
  allenatori: string[]
  miaRosa: string[]
  mieiCrediti: number
  rose: Record<string, string[]>
  messaggi: Array<{ da: string; testo: string; quando: number; diServizio?: boolean }>
  proposte: Proposta[]
  /** Chi non è nella rosa di nessuno: si può comprare al prezzo base. */
  svincolati: string[]
}

export type DaClientMercato =
  | { t: 'entra-mercato'; versione: number; lega: string }
  | { t: 'scrivi'; testo: string }
  | {
      t: 'proponi'
      a: string
      offro: string[]
      chiedo: string[]
      creditiOfferti: number
      creditiChiesti: number
    }
  | { t: 'rispondi'; id: number; accetta: boolean }
  /** Prende uno svincolato e lascia andare uno dei suoi, stesso ruolo. */
  | { t: 'acquista'; entra: string; esce: string }

export type DalServerMercato =
  | { t: 'mercato'; m: MercatoInRete }
  | { t: 'mercato-errore'; messaggio: string }

export type DaClientAsta =
  | { t: 'entra-asta'; versione: number; lega: string }
  | { t: 'avvia-asta' }
  /** Fissa o sposta l'appuntamento con l'asta. Solo chi ha creato la lega. */
  | { t: 'apri-asta-il'; quando: number | null }
  | { t: 'chiama'; idCartellino: string }
  | { t: 'rilancia'; offerta: number }

export type DalServerAsta =
  | {
      t: 'asta-attesa'
      partecipanti: string[]
      io: string
      puoiAvviare: boolean
      msAllApertura: number | null
      /** L'appuntamento fissato, in millisecondi dall'epoca. */
      apreIl: number | null
      /** Vero solo per chi ha creato la lega: è lui che decide l'orario. */
      decidiTu: boolean
      /** Il server sta chiedendo al provider gli ultimi movimenti di mercato. */
      scaricandoMercato: boolean
    }
  | { t: 'asta'; s: AstaInRete; io: string }
  | { t: 'asta-tempo'; ms: number }
  | { t: 'asta-errore'; messaggio: string }

export type DaClient =
  /** Primo messaggio di ogni collegamento: senza, il server non ascolta. */
  | { t: 'accedi'; token: string }
  | {
      t: 'entra'
      versione: number
      partita: string
      /**
       * La formazione che l'allenatore porta in campo.
       * NOTA: per ora il server si fida. Quando ci saranno asta e rose sul
       * database, la formazione andrà letta lì e questo campo sparirà.
       */
      formazione: Schierato[]
      /**
       * La lega di appartenenza. Se i due che giocano sono iscritti alla stessa
       * lega, il risultato finisce in classifica; altrimenti è un'amichevole.
       */
      lega?: string
    }
  | { t: 'input'; i: InputRete }
  /**
   * Entrare in tribuna: si riceve tutto quello che riceve chi gioca, ma non si
   * manda niente. È possibile senza inventare nulla perché il server è già
   * autoritativo — chi guarda è semplicemente un collegamento in più a cui
   * arrivano le istantanee.
   */
  | { t: 'guarda'; versione: number; partita: string }
  /** Un grido dalla tribuna: lo sentono tutti, anche chi sta giocando. */
  | { t: 'tifo'; testo: string }
  | { t: 'pong'; id: number }
  | DaClientAsta
  | DaClientMercato

export type DalServer =
  | {
      t: 'benvenuto'
      team: TeamId
      partita: string
      formazioni: { casa: Schierato[]; ospite: Schierato[] }
      nomi: [string, string]
      seme: number
      durataTempoSec: number
    }
  /**
   * Benvenuto in tribuna. Come il `benvenuto` di chi gioca, ma senza squadra:
   * chi guarda non ha un calciatore da comandare, e il client lo deve sapere
   * subito per non mostrargli dei comandi che non servono a niente.
   */
  | {
      t: 'tribuna'
      partita: string
      formazioni: { casa: Schierato[]; ospite: Schierato[] }
      nomi: [string, string]
      seme: number
      durataTempoSec: number
      spettatori: number
    }
  | { t: 'tifo'; chi: string; testo: string }
  | { t: 'spettatori'; quanti: number }
  | { t: 'attesa'; messaggio: string }
  | { t: 'via'; tick: number }
  | { t: 'snap'; ack: number; avv: InputRete; s: StatoRete }
  | {
      t: 'fine'
      gol: [number, number]
      motivo: string
      /** Presente solo se la partita contava per la classifica. */
      premio?: { punti: number; crediti: number }
    }
  | { t: 'avversario'; presente: boolean; secondiPerRientrare: number }
  /**
   * Non stai toccando niente e stai per perdere a tavolino.
   * `secondi` è quanto manca; a 0 l'avviso si spegne perché ti sei mosso.
   */
  | { t: 'fermo'; secondi: number }
  | { t: 'ping'; id: number }
  | { t: 'errore'; messaggio: string }
  /** L'accesso è andato: da qui in poi il server sa chi sei. */
  | { t: 'accesso'; nome: string }
  /** Token mancante o scaduto: si torna alla schermata di accesso. */
  | { t: 'non-autorizzato' }
  | DalServerAsta
  | DalServerMercato

export function formazioneValida(f: unknown): f is Schierato[] {
  if (!Array.isArray(f) || f.length !== MATCH.playersPerTeam) return false

  const bencostruiti = f.every(
    (s) =>
      s &&
      typeof s.id === 'string' &&
      typeof s.nome === 'string' &&
      typeof s.ruolo === 'string' &&
      s.attributi &&
      typeof s.attributi.velocita === 'number',
  )
  if (!bencostruiti) return false

  // Un portiere e tre di movimento: il server non si fida del client.
  const scelti = f as Schierato[]
  if (scelti.filter((s) => s.ruolo === 'P').length !== 1) return false

  // E nessuno schiera due volte lo stesso calciatore.
  return new Set(scelti.map((s) => s.id)).size === scelti.length
}
