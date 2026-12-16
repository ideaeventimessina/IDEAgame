/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Stanza di partita: qui il server fa da arbitro.
 *
 * Gira la stessa simulazione dei client, a 60 tick al secondo, usando gli input
 * che arrivano dalla rete. Ogni 3 tick manda a ciascuno un'istantanea dello stato
 * e il numero dell'ultimo input che gli ha applicato.
 *
 * Il client può predire quanto vuole: quello che conta è quello che succede qui.
 */

import type { WebSocket } from 'ws'
import { MATCH, SNAPSHOT_EVERY, TICK_HZ } from '../../shared/sim/constants.ts'
import { creaPartita } from '../../shared/sim/stato.ts'
import { step } from '../../shared/sim/step.ts'
import { inputVuoto } from '../../shared/sim/types.ts'
import type {
  Controllo,
  Input,
  Schierato,
  StatoPartita,
  TeamId,
} from '../../shared/sim/types.ts'
import { pensa, piuVicinoAllaPalla, scegliComandato } from '../../shared/sim/ai.ts'
import {
  codificaInput,
  codificaStato,
  type DalServer,
} from '../../shared/rete/protocollo.ts'
import { lega } from '../lega/lega.ts'

const CONTROLLO: [Controllo, Controllo] = ['umano', 'umano']
const MS_PER_TICK = 1000 / TICK_HZ
/** Tetto ai tick recuperati in un colpo: meglio rallentare che avvitarsi. */
const TICK_MASSIMI_PER_GIRO = 5
/**
 * Le due strade per perdere a tavolino.
 *
 * Sono valori modificabili e non costanti apposta: le prove devono poter
 * accorciare le attese, altrimenti una prova sull'inattività durerebbe trenta
 * secondi. In esercizio non li tocca nessuno.
 */
export const TAVOLINO = {
  /**
   * Chi cade dalla linea ha questo tempo per rientrare. Era due minuti, ed era
   * uno stallo: chi resta in campo aspetta senza poter fare niente.
   */
  secondiPerRientrare: 15,
  /**
   * Chi non tocca nessun comando per questo tempo perde. Serve perché un
   * telefono posato sul tavolo blocca la partita: il calciatore comandato resta
   * fermo addosso alla palla e non segna più nessuno (misurato: 5,8 gol a
   * partita fra due IA, 0,3 con un umano fermo).
   */
  secondiSenzaComandi: 30,
  /** Da quanti secondi dalla fine parte l'avviso a chi è fermo. */
  secondiDiAvviso: 10,
  /** Gol assegnati a tavolino a chi resta in campo. */
  gol: 3,
}

export interface Partecipante {
  ws: WebSocket | null
  nome: string
  /** Lega dichiarata all'ingresso, se ce n'è una. */
  lega: string | null
  formazione: Schierato[]
  ultimoSeq: number
  input: Input
  /** Tick trascorsi da quando è caduta la connessione. */
  tickAssente: number
  /** Tick trascorsi senza che abbia toccato un comando, a gioco in corso. */
  tickFermo: number
  /** Ultimo avviso mandato, per non ripeterlo sessanta volte al secondo. */
  ultimoAvviso: number
}

/** Un input che conta come "ci sono": pollice sul joystick o dito su un tasto. */
function tocca(i: Input): boolean {
  return (
    i.azioneA ||
    i.azioneB ||
    i.sprint ||
    Math.abs(i.moveX) > 0.08 ||
    Math.abs(i.moveY) > 0.08
  )
}

export type FineStanza = (stanza: Stanza) => void

/** Manda un messaggio a un collegamento, se è ancora vivo. */
function manda(ws: WebSocket, m: DalServer): void {
  if (ws.readyState !== 1) return
  ws.send(JSON.stringify(m))
}

export class Stanza {
  readonly id: string
  private posti: [Partecipante | null, Partecipante | null] = [null, null]
  private stato: StatoPartita | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private accumulo = 0
  private ultimoIstante = 0
  private eventiInviati = -1
  private conclusa = false
  private prossimoPing = 0

  /**
   * La tribuna.
   *
   * Chi guarda riceve le stesse istantanee di chi gioca e non manda input: il
   * server è già autoritativo, quindi non serve inventare niente — è un
   * collegamento in più nella lista degli invii. È anche il motivo per cui si
   * può fare adesso invece che fra un mese.
   */
  private spettatori = new Map<WebSocket, string>()

  constructor(
    id: string,
    private readonly seme: number,
    private readonly durataTempoSec: number,
    private readonly onFine: FineStanza,
  ) {
    this.id = id
  }

  get piena(): boolean {
    return this.posti[0] !== null && this.posti[1] !== null
  }

  get avviata(): boolean {
    return this.stato !== null
  }

  get terminata(): boolean {
    return this.conclusa
  }

  /** Cerca un posto per un allenatore che rientra dopo una caduta di linea. */
  postoDiRientro(nome: string): TeamId | null {
    for (const team of [0, 1] as const) {
      const p = this.posti[team]
      if (p && p.ws === null && p.nome === nome) return team
    }
    return null
  }

  entra(ws: WebSocket, nome: string, formazione: Schierato[], nomeLega: string | null = null): TeamId | null {
    const rientro = this.postoDiRientro(nome)
    if (rientro !== null) {
      const p = this.posti[rientro]!
      p.ws = ws
      p.tickAssente = 0
      // Chi rientra riparte con il conto dell'inattività azzerato: la caduta di
      // linea l'ha già pagata con i secondi di assenza, non deve pagarla due volte.
      p.tickFermo = 0
      p.ultimoAvviso = -1
      // La formazione resta quella con cui è iniziata la partita: non si cambiano
      // i calciatori rientrando.
      this.annuncia(rientro === 0 ? 1 : 0, {
        t: 'avversario',
        presente: true,
        secondiPerRientrare: 0,
      })
      if (this.stato) {
        // Rientro a partita in corso: servono sia le formazioni sia il via,
        // altrimenti il client resta a guardare senza poter muovere nulla.
        this.inviaBenvenuto(rientro)
        this.annuncia(rientro, { t: 'via', tick: this.stato.tick })
      } else {
        this.annuncia(rientro, { t: 'attesa', messaggio: "In attesa dell'avversario…" })
      }
      return rientro
    }

    const team: TeamId | null = !this.posti[0] ? 0 : !this.posti[1] ? 1 : null
    if (team === null) return null

    this.posti[team] = {
      ws,
      nome,
      lega: nomeLega,
      formazione,
      ultimoSeq: -1,
      input: inputVuoto(),
      tickAssente: 0,
      tickFermo: 0,
      ultimoAvviso: -1,
    }

    if (this.piena) this.avvia()
    else this.annuncia(team, { t: 'attesa', messaggio: "In attesa dell'avversario…" })

    return team
  }

  /** I due che giocano, se ci sono tutti e due. */
  get chiGioca(): [string, string] | null {
    const casa = this.posti[0]
    const ospite = this.posti[1]
    return casa && ospite ? [casa.nome, ospite.nome] : null
  }

  get punteggio(): [number, number] {
    const g = this.stato?.gol
    return g ? [g[0], g[1]] : [0, 0]
  }

  /** A che minuto è, per chi guarda l'elenco delle partite in corso. */
  get minuto(): number {
    const s = this.stato
    if (!s) return 0
    const giocati = (s.durataTempoTick - s.tickRimanenti) / TICK_HZ
    const primi = (s.tempo - 1) * (s.durataTempoTick / TICK_HZ)
    return Math.max(0, Math.floor((primi + giocati) / 60))
  }

  /** Chi c'è in tribuna, per nome. */
  get pubblico(): string[] {
    return [...this.spettatori.values()]
  }

  /**
   * Entra in tribuna.
   *
   * Si può guardare anche una partita non ancora cominciata: si vede il campo
   * vuoto e si aspetta insieme agli altri, che è metà del divertimento.
   */
  guarda(ws: WebSocket, nome: string): void {
    this.spettatori.set(ws, nome)
    const casa = this.posti[0]
    const ospite = this.posti[1]
    if (casa && ospite) {
      manda(ws, {
        t: 'tribuna',
        partita: this.id,
        formazioni: { casa: casa.formazione, ospite: ospite.formazione },
        nomi: [casa.nome, ospite.nome],
        seme: this.seme,
        durataTempoSec: this.durataTempoSec,
        spettatori: this.spettatori.size,
      })
    } else {
      manda(ws, { t: 'attesa', messaggio: 'La partita non è ancora cominciata' })
    }
    this.trasmetti({ t: 'spettatori', quanti: this.spettatori.size })
  }

  lasciaLaTribuna(ws: WebSocket): void {
    if (!this.spettatori.delete(ws)) return
    this.trasmetti({ t: 'spettatori', quanti: this.spettatori.size })
  }

  /**
   * Un grido dalla tribuna.
   *
   * Lo sentono tutti, **anche chi sta giocando**: se il tifo non arrivasse in
   * campo sarebbe una chat separata, non una tribuna. Si taglia a cento
   * caratteri perché è un coro, non un messaggio.
   */
  tifa(chi: string, testo: string): void {
    const pulito = testo.replace(/\s+/g, ' ').trim().slice(0, 100)
    if (!pulito) return
    this.trasmetti({ t: 'tifo', chi, testo: pulito })
  }

  esce(team: TeamId): void {
    const p = this.posti[team]
    if (!p) return
    p.ws = null
    p.tickAssente = 0
    p.input = inputVuoto()
    this.annuncia(team === 0 ? 1 : 0, {
      t: 'avversario',
      presente: false,
      secondiPerRientrare: TAVOLINO.secondiPerRientrare,
    })

    // Se non è rimasto nessuno non c'è motivo di continuare a simulare: il
    // forfait serve a premiare chi è in campo, e qui non c'è più nessuno.
    const deserta = this.posti.every((p) => !p || !p.ws)
    if (deserta) {
      if (this.stato) this.termina([this.stato.gol[0], this.stato.gol[1]], 'Partita abbandonata')
      else this.chiudi()
    }
  }

  riceviInput(team: TeamId, input: Input): void {
    const p = this.posti[team]
    if (!p) return
    // Input vecchi o duplicati: si buttano. L'ultimo arrivato è quello che vale.
    if (input.seq <= p.ultimoSeq) return
    p.ultimoSeq = input.seq
    p.input = input
  }

  // ------------------------------------------------------------- ciclo

  private avvia(): void {
    const casa = this.posti[0]!
    const ospite = this.posti[1]!
    this.stato = creaPartita({
      formazioni: { casa: casa.formazione, ospite: ospite.formazione },
      controllo: CONTROLLO,
      seme: this.seme,
      durataTempoSec: this.durataTempoSec,
    })

    this.inviaBenvenuto(0)
    this.inviaBenvenuto(1)
    this.trasmetti({ t: 'via', tick: 0 })

    this.ultimoIstante = Date.now()
    this.accumulo = 0
    this.timer = setInterval(() => this.giro(), Math.round(MS_PER_TICK))
  }

  private inviaBenvenuto(team: TeamId): void {
    const casa = this.posti[0]
    const ospite = this.posti[1]
    if (!casa || !ospite) return
    this.annuncia(team, {
      t: 'benvenuto',
      team,
      partita: this.id,
      formazioni: { casa: casa.formazione, ospite: ospite.formazione },
      nomi: [casa.nome, ospite.nome],
      seme: this.seme,
      durataTempoSec: this.durataTempoSec,
    })
  }

  private giro(): void {
    const stato = this.stato
    if (!stato || this.conclusa) return

    const ora = Date.now()
    this.accumulo += ora - this.ultimoIstante
    this.ultimoIstante = ora

    let fatti = 0
    while (this.accumulo >= MS_PER_TICK && fatti < TICK_MASSIMI_PER_GIRO) {
      this.accumulo -= MS_PER_TICK
      fatti++
      this.unTick(stato)
      if (this.conclusa) return
    }
    // Se siamo rimasti troppo indietro (server sotto sforzo) si molla il passato.
    if (this.accumulo > MS_PER_TICK * 30) this.accumulo = 0

    if (ora >= this.prossimoPing) {
      this.prossimoPing = ora + 4000
      this.trasmetti({ t: 'ping', id: ora & 0xffff })
    }
  }

  private unTick(stato: StatoPartita): void {
    const inputs: [Input, Input] = [
      this.inputDi(stato, 0),
      this.inputDi(stato, 1),
    ]
    step(stato, inputs, CONTROLLO)

    this.contaFermi(stato, inputs)
    if (this.controllaForfait()) return

    if (stato.tick % SNAPSHOT_EVERY === 0) this.inviaIstantanee(stato, inputs)

    if (stato.fase === 'finita') {
      this.inviaIstantanee(stato, inputs)
      this.termina([stato.gol[0], stato.gol[1]], 'Partita conclusa')
    }
  }

  /**
   * Input di una squadra. Se l'allenatore è caduto dalla linea, al suo posto
   * decide l'IA: la partita non si ferma, e comunque l'input finisce nelle
   * istantanee, così anche l'altro client predice la stessa cosa.
   */
  private inputDi(stato: StatoPartita, team: TeamId): Input {
    const p = this.posti[team]
    if (p && p.ws) return p.input
    if (p) p.tickAssente++

    const id = scegliComandato(stato, team)
    const g = stato.giocatori[id]
    if (!g) return inputVuoto()
    const inseguitori: [number, number] = [
      piuVicinoAllaPalla(stato, 0)?.id ?? 1,
      piuVicinoAllaPalla(stato, 1)?.id ?? MATCH.playersPerTeam + 1,
    ]
    return pensa(stato, g, inseguitori)
  }

  /**
   * Chi non tocca niente.
   *
   * Si conta solo **a gioco in corso**: durante l'esultanza dopo un gol o
   * l'attesa di una punizione nessuno tocca niente, ed è normale. E si conta
   * l'input vero, non il fatto che arrivi un pacchetto: il client ne manda uno
   * a ogni tick anche quando il pollice è fermo.
   */
  private contaFermi(stato: StatoPartita, inputs: [Input, Input]): void {
    if (stato.fase !== 'in_gioco') return
    const limite = Math.round(TAVOLINO.secondiSenzaComandi * TICK_HZ)
    const avviso = Math.round(TAVOLINO.secondiDiAvviso * TICK_HZ)

    for (const team of [0, 1] as const) {
      const p = this.posti[team]
      if (!p || !p.ws) continue

      if (tocca(inputs[team])) {
        if (p.tickFermo > avviso) this.annuncia(team, { t: 'fermo', secondi: 0 })
        p.tickFermo = 0
        p.ultimoAvviso = -1
        continue
      }

      p.tickFermo++
      const manca = limite - p.tickFermo
      if (manca > avviso) continue

      // Un avviso al secondo, non uno per tick.
      const secondi = Math.max(1, Math.ceil(manca / TICK_HZ))
      if (secondi === p.ultimoAvviso) continue
      p.ultimoAvviso = secondi
      this.annuncia(team, { t: 'fermo', secondi })
    }
  }

  private controllaForfait(): boolean {
    const assenza = Math.round(TAVOLINO.secondiPerRientrare * TICK_HZ)
    const inattivita = Math.round(TAVOLINO.secondiSenzaComandi * TICK_HZ)

    for (const team of [0, 1] as const) {
      const p = this.posti[team]
      if (!p) continue

      if (!p.ws && p.tickAssente >= assenza) {
        this.perdeATavolino(team, `${p.nome} non è rientrato: vittoria a tavolino`)
        return true
      }
      if (p.ws && p.tickFermo >= inattivita) {
        this.perdeATavolino(
          team,
          `${p.nome} è rimasto fermo ${TAVOLINO.secondiSenzaComandi} secondi: vittoria a tavolino`,
        )
        return true
      }
    }
    return false
  }

  private perdeATavolino(team: TeamId, motivo: string): void {
    const gol: [number, number] = team === 0 ? [0, TAVOLINO.gol] : [TAVOLINO.gol, 0]
    this.termina(gol, motivo, true)
  }

  private inviaIstantanee(stato: StatoPartita, inputs: [Input, Input]): void {
    const compatto = codificaStato(stato, this.eventiInviati)
    this.eventiInviati = stato.tick

    for (const team of [0, 1] as const) {
      const p = this.posti[team]
      if (!p || !p.ws) continue
      const avversario = inputs[team === 0 ? 1 : 0]
      this.annuncia(team, {
        t: 'snap',
        ack: p.ultimoSeq,
        avv: codificaInput(avversario),
        s: compatto,
      })
    }

    /*
      E alla tribuna. Chi guarda non predice niente — non ha input da rigiocare
      in avanti — quindi si limita ad applicare quello che arriva. Il numero
      d'ordine e l'input dell'avversario non gli servono, ma il formato resta
      uno solo: un secondo formato solo per gli spettatori sarebbe un secondo
      posto dove sbagliare.
    */
    if (this.spettatori.size > 0) {
      const perTutti = JSON.stringify({
        t: 'snap',
        ack: 0,
        avv: codificaInput(inputs[0]),
        s: compatto,
      })
      for (const ws of this.spettatori.keys()) {
        if (ws.readyState === 1) ws.send(perTutti)
      }
    }
  }

  private termina(gol: [number, number], motivo: string, aTavolino = false): void {
    if (this.conclusa) return
    this.conclusa = true

    const premi = this.registraInClassifica(gol, aTavolino)
    for (const team of [0, 1] as const) {
      this.annuncia(team, {
        t: 'fine',
        gol,
        motivo,
        ...(premi ? { premio: team === 0 ? premi.casa : premi.ospite } : {}),
      })
    }
    this.chiudi()
  }

  /**
   * Se i due sono iscritti alla stessa lega il risultato conta: punti e crediti
   * finiscono in classifica. Altrimenti resta un'amichevole, e va benissimo così.
   */
  private registraInClassifica(gol: [number, number], aTavolino: boolean) {
    const casa = this.posti[0]
    const ospite = this.posti[1]
    if (!casa || !ospite) return null
    if (!casa.lega || casa.lega !== ospite.lega) return null

    const l = lega(casa.lega)
    if (!l.eIscritto(casa.nome) || !l.eIscritto(ospite.nome)) return null

    // I cartellini si mettono a registro prima del risultato: `registraRisultato`
    // fa avanzare il conto delle giornate, e la squalifica deve valere per la
    // giornata **dopo** questa.
    l.registraCartellini(
      (this.stato?.giocatori ?? []).map((g) => ({
        id: g.scheda.id,
        gialli: g.gialli,
        espulso: g.espulso,
      })),
    )

    return l.registraRisultato(casa.nome, ospite.nome, gol[0], gol[1], aTavolino)
  }

  chiudi(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.onFine(this)
  }

  // ------------------------------------------------------------- invio

  private annuncia(team: TeamId, m: DalServer): void {
    const ws = this.posti[team]?.ws
    if (!ws || ws.readyState !== 1) return
    ws.send(JSON.stringify(m))
  }

  /** A tutti: i due in campo e chiunque stia guardando. */
  private trasmetti(m: DalServer): void {
    this.annuncia(0, m)
    this.annuncia(1, m)
    for (const ws of this.spettatori.keys()) manda(ws, m)
  }
}
