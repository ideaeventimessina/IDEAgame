/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La lega: chi c'è, cosa è successo, come sta la classifica.
 *
 * È il posto dove le partite smettono di essere amichevoli e diventano una
 * stagione. Vive su disco, perché una classifica che si azzera a ogni riavvio
 * del server non è una classifica.
 *
 * Le regole di punti e ordinamento non stanno qui: stanno in
 * shared/lega/classifica.ts, così client e server la calcolano identica.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  costruisciClassifica,
  premioPer,
  type RigaClassifica,
  type Risultato,
} from '../../shared/lega/classifica.ts'
import {
  calendarioLungo,
  giornataDiOggi,
  type Giornata,
} from '../../shared/lega/calendario.ts'
import { semeDaStringa } from '../../shared/sim/rng.ts'
import { ARBITRO } from '../../shared/sim/constants.ts'
import { archivia, dimentica } from '../data/archivio.ts'
import { CALCIATORI, PER_ID } from '../../shared/dati/serieA.ts'
import { CARTELLA_DATI } from '../data/listoneSuDisco.ts'

/*
  La cartella dei dati è **una sola**, e va chiesta a chi la definisce.

  Qui se la ricalcolava per conto suo, e finché i due conti davano lo stesso
  risultato non se ne accorgeva nessuno. Poi le prove hanno spostato lo stato
  altrove per non calpestare gli account veri, i due conti si sono separati, e
  le leghe hanno continuato a scriversi dove non doveva più esserci niente.
  Due verità sullo stesso posto sono una verità che prima o poi mente.
*/
const CARTELLA = CARTELLA_DATI

interface SuDisco {
  versione: number
  membri: string[]
  risultati: Risultato[]
  crediti: Record<string, number>
  /** Quando apre l'asta, in millisecondi dall'epoca. */
  apertura?: number | null
  /** Le rose uscite dall'asta: id dei cartellini per allenatore. */
  rose?: Record<string, string[]>
  /** Crediti rimasti dopo l'asta. */
  creditiRosa?: Record<string, number>
  /** Quando l'asta si è chiusa. Finché è nullo la stagione non è cominciata. */
  astaChiusaIl?: number | null
  /** Il registro dei cartellini, per id di cartellino del calciatore. */
  cartellini?: Record<string, Disciplina>
}

/**
 * Quello che l'arbitro lascia scritto su un calciatore.
 *
 * Vive nella lega e non nell'elenco degli indisponibili del provider: un
 * cartellino preso qui non squalifica nessuno nelle altre leghe, e soprattutto
 * **le amichevoli non lasciano niente** — chi gioca per divertirsi non si porta
 * dietro le squalifiche.
 */
export interface Disciplina {
  /** Gialli accumulati da quando è scattata l'ultima squalifica. */
  gialli: number
  /** La giornata che deve saltare, se ce n'è una. */
  saltaLa: number | null
}

export class Lega {
  readonly nome: string
  private membri: string[] = []
  private risultati: Risultato[] = []
  /** Crediti vinti sul campo, che si sommano a quelli avanzati dall'asta. */
  private crediti: Record<string, number> = {}
  /**
   * L'appuntamento con l'asta. Si fissa alla creazione della lega e si può
   * spostare quante volte si vuole, ma finché non scatta l'ora nessuno compra.
   */
  private apertura: number | null = null
  private rose: Record<string, string[]> = {}
  private creditiRosa: Record<string, number> = {}
  private astaChiusaIl: number | null = null
  private cartellini: Record<string, Disciplina> = {}

  constructor(nome: string) {
    this.nome = nome
    this.carica()
  }

  get quantiMembri(): number {
    return this.membri.length
  }

  elencoMembri(): string[] {
    return [...this.membri]
  }

  iscrivi(nome: string): void {
    const pulito = nome.trim()
    if (!pulito) return
    if (this.membri.some((m) => m.toLowerCase() === pulito.toLowerCase())) return
    this.membri.push(pulito)
    this.salva()
  }

  get quandoApreLAsta(): number | null {
    return this.apertura
  }

  /** Solo il primo iscritto decide l'orario: è chi ha creato la lega. */
  eIlFondatore(nome: string): boolean {
    return this.membri[0]?.toLowerCase() === nome.trim().toLowerCase()
  }

  impostaApertura(quando: number | null): void {
    this.apertura = quando
    this.salva()
  }

  /** L'ora è arrivata? */
  get astaPuoAprirsi(): boolean {
    return this.apertura !== null && Date.now() >= this.apertura
  }

  /**
   * La stagione comincia quando l'asta si chiude.
   *
   * Prima di quel momento giornate, mercato e calcio d'inizio non hanno senso:
   * non esistono rose da schierare. Si può però entrare e giocare amichevoli
   * quante se ne vuole, contro un amico o contro il computer.
   */
  get stagioneAperta(): boolean {
    return this.astaChiusaIl !== null
  }

  /** L'asta è finita: da qui in poi la lega ha una stagione. */
  chiudiAsta(rose: Record<string, string[]>, crediti: Record<string, number>): void {
    if (this.astaChiusaIl !== null) return
    this.rose = rose
    this.creditiRosa = crediti
    this.astaChiusaIl = Date.now()
    this.salva()
  }

  rosaDi(nome: string): string[] {
    const chiave = Object.keys(this.rose).find((k) => k.toLowerCase() === nome.trim().toLowerCase())
    return chiave ? [...this.rose[chiave]!] : []
  }

  /** Crediti spendibili: quelli avanzati dall'asta più quelli vinti sul campo. */
  creditiDi(nome: string): number {
    const chiave =
      Object.keys(this.creditiRosa).find((k) => k.toLowerCase() === nome.trim().toLowerCase()) ??
      nome
    return (this.creditiRosa[chiave] ?? 0) + (this.crediti[nome] ?? 0)
  }

  /**
   * Sposta calciatori e crediti fra due allenatori.
   * Ritorna false se lo scambio non sta in piedi: chi non ha il calciatore che
   * offre, o chi non ha i crediti che promette.
   */
  eseguiScambio(
    da: string,
    a: string,
    daCartellini: string[],
    aCartellini: string[],
    daCrediti: number,
    aCrediti: number,
  ): boolean {
    const chiave = (n: string) =>
      Object.keys(this.rose).find((k) => k.toLowerCase() === n.trim().toLowerCase())
    const kDa = chiave(da)
    const kA = chiave(a)
    if (!kDa || !kA) return false

    const rosaDa = this.rose[kDa]!
    const rosaA = this.rose[kA]!

    if (!daCartellini.every((c) => rosaDa.includes(c))) return false
    if (!aCartellini.every((c) => rosaA.includes(c))) return false
    if (daCrediti < 0 || aCrediti < 0) return false
    if (this.creditiDi(kDa) < daCrediti || this.creditiDi(kA) < aCrediti) return false

    // Le rose devono restare della stessa misura: si scambia pari per pari.
    if (daCartellini.length !== aCartellini.length) return false

    this.rose[kDa] = [...rosaDa.filter((c) => !daCartellini.includes(c)), ...aCartellini]
    this.rose[kA] = [...rosaA.filter((c) => !aCartellini.includes(c)), ...daCartellini]
    this.creditiRosa[kDa] = (this.creditiRosa[kDa] ?? 0) - daCrediti + aCrediti
    this.creditiRosa[kA] = (this.creditiRosa[kA] ?? 0) - aCrediti + daCrediti

    this.salva()
    return true
  }

  /** Chi non è nella rosa di nessuno: gli svincolati. */
  svincolati(): string[] {
    const presi = new Set(Object.values(this.rose).flat())
    return CALCIATORI.filter((c) => !presi.has(c.id)).map((c) => c.id)
  }

  /**
   * Un acquisto dal mercato: entra uno svincolato, esce uno dei tuoi.
   *
   * Deve essere dello stesso ruolo: la rosa è fatta di 2 portieri, 4 difensori,
   * 3 centrocampisti e 3 attaccanti, e se si potesse scambiare un portiere con
   * un attaccante ci si ritroverebbe senza poter schierare.
   */
  acquistaSvincolato(nome: string, idEntra: string, idEsce: string): string | null {
    const chiave = Object.keys(this.rose).find(
      (k) => k.toLowerCase() === nome.trim().toLowerCase(),
    )
    if (!chiave) return 'Non hai una rosa in questa lega'

    const rosa = this.rose[chiave]!
    if (!rosa.includes(idEsce)) return 'Quel calciatore non è tuo'
    if (rosa.includes(idEntra)) return 'Ce l\'hai già'
    if (this.svincolati().indexOf(idEntra) === -1) return 'Quel calciatore è già di qualcuno'

    const entra = PER_ID.get(idEntra)
    const esce = PER_ID.get(idEsce)
    if (!entra || !esce) return 'Calciatore sconosciuto'
    if (entra.ruolo !== esce.ruolo) {
      return `Si scambia ruolo per ruolo: al posto di un ${esce.ruolo} entra un ${esce.ruolo}`
    }

    const costo = entra.prezzoBase
    if (this.creditiDi(chiave) < costo) return `Ti servono ${costo} crediti`

    this.rose[chiave] = [...rosa.filter((c) => c !== idEsce), idEntra]
    this.creditiRosa[chiave] = (this.creditiRosa[chiave] ?? 0) - costo
    this.salva()
    return null
  }

  /**
   * Cambia il nome di un membro dentro questa lega.
   *
   * Il nome non è un'etichetta: è **la chiave** con cui la lega tiene i
   * crediti, la rosa e i risultati. Cambiarlo solo nella scheda utente
   * significherebbe far sparire qualcuno dalla propria classifica lasciando i
   * suoi punti a un fantasma. Qui si sposta tutto insieme.
   */
  rinominaMembro(vecchio: string, nuovo: string): boolean {
    const i = this.membri.findIndex((m) => m.toLowerCase() === vecchio.trim().toLowerCase())
    if (i < 0) return false
    const prima = this.membri[i]!
    this.membri[i] = nuovo

    const sposta = <T,>(dove: Record<string, T>) => {
      if (prima in dove) {
        dove[nuovo] = dove[prima]!
        delete dove[prima]
      }
    }
    sposta(this.crediti)
    sposta(this.rose)
    sposta(this.creditiRosa)

    for (const r of this.risultati) {
      if (r.casa === prima) r.casa = nuovo
      if (r.ospite === prima) r.ospite = nuovo
    }
    this.salva()
    return true
  }

  eIscritto(nome: string): boolean {
    return this.membri.some((m) => m.toLowerCase() === nome.trim().toLowerCase())
  }

  /** Quante giornate sono state completate: serve a sapere a che punto è il ciclo. */
  get giornateGiocate(): number {
    if (this.risultati.length === 0) return 0
    return Math.max(...this.risultati.map((r) => r.giornata))
  }

  giornataDiOggi(): { giornata: Giornata; ciclo: number } | null {
    const esito = giornataDiOggi(this.membri, semeDaStringa(this.nome), this.giornateGiocate)
    return esito ? { giornata: esito.giornata, ciclo: esito.ciclo } : null
  }

  /**
   * Registra il risultato di una partita.
   * Ritorna i premi assegnati, così il server può dirlo ai due che hanno giocato.
   */
  registraRisultato(
    casa: string,
    ospite: string,
    golCasa: number,
    golOspite: number,
    aTavolino = false,
  ): { casa: { punti: number; crediti: number }; ospite: { punti: number; crediti: number } } | null {
    if (!this.eIscritto(casa) || !this.eIscritto(ospite)) return null
    if (casa.toLowerCase() === ospite.toLowerCase()) return null

    const giornata = this.giornateGiocate + 1
    this.risultati.push({ giornata, casa, ospite, golCasa, golOspite, aTavolino })

    const premioCasa = premioPer(golCasa, golOspite)
    const premioOspite = premioPer(golOspite, golCasa)
    this.crediti[casa] = (this.crediti[casa] ?? 0) + premioCasa.crediti
    this.crediti[ospite] = (this.crediti[ospite] ?? 0) + premioOspite.crediti

    this.salva()
    return { casa: premioCasa, ospite: premioOspite }
  }

  // ---------------------------------------------------------------- disciplina

  /**
   * Mette a registro i cartellini di una partita.
   *
   * La chiama il server solo quando il risultato conta: in amichevole non
   * succede niente, ed è giusto — le squalifiche devono pesare dove c'è una
   * classifica, non dove si gioca per provare.
   */
  registraCartellini(
    presi: ReadonlyArray<{ id: string; gialli: number; espulso: boolean }>,
  ): void {
    if (presi.length === 0) return
    const prossima = this.giornateGiocate + 1

    for (const p of presi) {
      if (p.gialli === 0 && !p.espulso) continue
      const d = this.cartellini[p.id] ?? { gialli: 0, saltaLa: null }
      d.gialli += p.gialli

      if (p.espulso) {
        // Il rosso azzera il conto: chi ha già pagato non paga due volte.
        d.saltaLa = prossima + 1
        d.gialli = 0
      } else if (d.gialli >= ARBITRO.gialliPerSqualifica) {
        d.saltaLa = prossima + 1
        d.gialli = 0
      }
      this.cartellini[p.id] = d
    }
    this.salva()
  }

  /** Chi non può essere schierato nella giornata indicata. */
  squalificatiPer(giornata: number): string[] {
    return Object.entries(this.cartellini)
      .filter(([, d]) => d.saltaLa === giornata)
      .map(([id]) => id)
  }

  /** Il registro completo, per mostrarlo in classifica. */
  disciplina(): Array<{ id: string; gialli: number; saltaLa: number | null }> {
    return Object.entries(this.cartellini)
      .filter(([, d]) => d.gialli > 0 || d.saltaLa !== null)
      .map(([id, d]) => ({ id, gialli: d.gialli, saltaLa: d.saltaLa }))
  }

  classifica(): RigaClassifica[] {
    return costruisciClassifica(this.membri, this.risultati, this.crediti)
  }

  /** Le ultime partite giocate, dalla più recente. */
  ultimiRisultati(quanti = 12): Risultato[] {
    return [...this.risultati].reverse().slice(0, quanti)
  }

  riassunto() {
    const oggi = this.giornataDiOggi()
    return {
      nome: this.nome,
      membri: this.membri,
      aperturaAsta: this.apertura,
      stagioneAperta: this.stagioneAperta,
      classifica: this.classifica(),
      risultati: this.ultimiRisultati(),
      giornata: oggi?.giornata ?? null,
      ciclo: oggi?.ciclo ?? 0,
      giornatePerCiclo: calendarioLungo(this.membri.length),
      giornateGiocate: this.giornateGiocate,
    }
  }

  // ------------------------------------------------------------- disco

  private get nomeFile(): string {
    return `lega-${this.nome.replace(/[^A-Za-z0-9_-]/g, '')}.json`
  }

  private get percorso(): string {
    return join(CARTELLA, this.nomeFile)
  }

  private salva(): void {
    try {
      mkdirSync(CARTELLA, { recursive: true })
      const dati: SuDisco = {
        versione: 1,
        membri: this.membri,
        risultati: this.risultati,
        cartellini: this.cartellini,
        crediti: this.crediti,
        apertura: this.apertura,
        rose: this.rose,
        creditiRosa: this.creditiRosa,
        astaChiusaIl: this.astaChiusaIl,
      }
      const testo = JSON.stringify(dati)
      writeFileSync(this.percorso, testo)
      archivia(this.nomeFile, testo)
    } catch (e) {
      console.error(`[lega ${this.nome}] salvataggio fallito:`, e)
    }
  }

  private carica(): void {
    try {
      if (!existsSync(this.percorso)) return
      const dati = JSON.parse(readFileSync(this.percorso, 'utf8')) as SuDisco
      this.membri = Array.isArray(dati.membri) ? dati.membri : []
      this.risultati = Array.isArray(dati.risultati) ? dati.risultati : []
      this.cartellini = dati.cartellini ?? {}
      this.crediti = dati.crediti ?? {}
      this.apertura = dati.apertura ?? null
      this.rose = dati.rose ?? {}
      this.creditiRosa = dati.creditiRosa ?? {}
      this.astaChiusaIl = dati.astaChiusaIl ?? null
    } catch (e) {
      console.error(`[lega ${this.nome}] non sono riuscito a rileggere il salvataggio:`, e)
    }
  }
}

const leghe = new Map<string, Lega>()

export function lega(nome: string): Lega {
  const chiave = nome.trim().toUpperCase().slice(0, 40)
  let l = leghe.get(chiave)
  if (!l) {
    l = new Lega(chiave)
    leghe.set(chiave, l)
  }
  return l
}

/** Le leghe di cui questa persona è membro. */
export function legheDi(nome: string): string[] {
  return [...leghe.values()].filter((l) => l.eIscritto(nome)).map((l) => l.nome)
}

/**
 * Cambia il nome di una persona in tutte le leghe.
 * Restituisce quante l'hanno effettivamente rinominata.
 */
export function rinominaOvunque(vecchio: string, nuovo: string): number {
  let quante = 0
  for (const l of leghe.values()) {
    if (l.rinominaMembro(vecchio, nuovo)) quante++
  }
  return quante
}

export function elencoLeghe(): Array<{ nome: string; membri: number; giornate: number }> {
  return [...leghe.values()]
    .map((l) => ({ nome: l.nome, membri: l.quantiMembri, giornate: l.giornateGiocate }))
    .sort((a, b) => b.membri - a.membri || a.nome.localeCompare(b.nome))
}

/**
 * Rilegge dal disco le leghe che esistono già.
 *
 * Senza, l'elenco diceva il falso dopo ogni riavvio: le leghe stanno in una
 * mappa in memoria che si riempie solo quando qualcuno **nomina** una lega,
 * quindi appena ripartito il server sembrava che non ce ne fosse nessuna. I
 * dati non si perdevano — tornavano da soli al primo che rientrava con quel
 * nome — ma la lista mentiva, e su Replit il processo riparte a ogni pubblicazione.
 */
export function caricaLegheSalvate(): void {
  try {
    if (!existsSync(CARTELLA)) return
    for (const file of readdirSync(CARTELLA)) {
      const trovato = /^lega-(.+)\.json$/.exec(file)
      if (trovato?.[1]) lega(trovato[1])
    }
  } catch (e) {
    console.error('[leghe] non sono riuscito a rileggerle dal disco:', e)
  }
}

/**
 * Cancella una lega: dalla memoria e dal disco, con tutto quello che si porta
 * dietro — classifica, rose, crediti e l'asta.
 *
 * È irreversibile e non c'è un cestino: per questo la chiama solo chi
 * amministra il club, e l'interfaccia fa scrivere il nome prima di procedere.
 *
 * L'asta la chiude chi chiama, non questa funzione: `stanzaAsta.ts` importa già
 * `lega()` da qui, e farlo al contrario chiuderebbe il cerchio fra i due moduli.
 */
export function eliminaLega(nome: string): { ok: boolean; motivo?: string } {
  const chiave = nome.trim().toUpperCase().slice(0, 40)
  if (!chiave) return { ok: false, motivo: 'Manca il nome della lega' }

  leghe.delete(chiave)

  const pulito = chiave.replace(/[^A-Za-z0-9_-]/g, '')
  let trovato = false
  for (const file of [`lega-${pulito}.json`, `asta-${pulito}.json`]) {
    const percorso = join(CARTELLA, file)
    try {
      if (existsSync(percorso)) {
        rmSync(percorso)
        trovato = true
      }
      // Va tolta anche dall'archivio, altrimenti al riavvio dopo la
      // pubblicazione la lega cancellata tornerebbe su come uno zombie.
      dimentica(file)
    } catch (e) {
      return { ok: false, motivo: e instanceof Error ? e.message : String(e) }
    }
  }
  return trovato ? { ok: true } : { ok: false, motivo: 'Questa lega non esiste' }
}
