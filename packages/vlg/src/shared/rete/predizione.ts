/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Predizione e riconciliazione lato client.
 *
 * Il problema: se aspettassi la risposta del server per muovere il mio calciatore,
 * sentirei mezzo decimo di secondo di ritardo a ogni tocco e il gioco sarebbe
 * ingiocabile su rete mobile. Quindi il client muove subito, e quando arriva
 * l'istantanea del server torna indietro a quel punto e rigioca in avanti tutti
 * gli input che il server non aveva ancora ricevuto.
 *
 * Funziona solo perché la simulazione è deterministica: stesso stato + stessi
 * input = stesso risultato, sul telefono come sul server.
 */

import { step } from '../sim/step.ts'
import { inputVuoto } from '../sim/types.ts'
import type { Controllo, Input, StatoPartita, TeamId } from '../sim/types.ts'
import { applicaStato, type StatoRete } from './protocollo.ts'

/**
 * In rete entrambe le squadre sono "umane" anche quando una è momentaneamente
 * guidata dal server (avversario disconnesso): il server manda comunque un input
 * per quella squadra, così client e server restano allineati.
 */
const CONTROLLO: [Controllo, Controllo] = ['umano', 'umano']

/** Quanti input teniamo da parte: quattro secondi bastano e avanzano. */
const STORICO_MASSIMO = 240

export class Predittore {
  private storico: Input[] = []
  private avversario: Input = inputVuoto()
  /** Quanti tick abbiamo dovuto rigiocare all'ultima correzione: utile a capire la salute della rete. */
  private ultimoRigioco = 0

  stato: StatoPartita
  private team: TeamId

  constructor(stato: StatoPartita, team: TeamId) {
    this.stato = stato
    this.team = team
  }

  get tickRigiocati(): number {
    return this.ultimoRigioco
  }

  get inputInAttesa(): number {
    return this.storico.length
  }

  private coppia(mio: Input): [Input, Input] {
    return this.team === 0 ? [mio, this.avversario] : [this.avversario, mio]
  }

  /** Un tick locale: si muove subito, senza aspettare nessuno. */
  avanza(mio: Input): void {
    this.storico.push(mio)
    if (this.storico.length > STORICO_MASSIMO) this.storico.shift()
    step(this.stato, this.coppia(mio), CONTROLLO)
  }

  /**
   * Arriva l'istantanea del server: si riparte da lì e si rigiocano gli input
   * che il server non aveva ancora applicato quando l'ha scattata.
   */
  riconcilia(ack: number, avversario: Input, rete: StatoRete): void {
    applicaStato(this.stato, rete)
    this.avversario = avversario

    // Tutto quello che il server ha già visto non serve più.
    this.storico = this.storico.filter((i) => i.seq > ack)
    this.ultimoRigioco = this.storico.length

    for (const i of this.storico) {
      step(this.stato, this.coppia(i), CONTROLLO)
    }
  }
}
