/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Registro delle stanze e smistamento dei client.
 *
 * Oggi una stanza nasce dal codice che i due amici si scambiano. Quando ci sarà
 * il ciclo giornaliero, le stanze verranno create dal calendario alle 18:00 e
 * questo modulo si limiterà a far entrare le persone nella partita già fissata.
 */

import type { WebSocket } from 'ws'
import { MATCH } from '../../shared/sim/constants.ts'
import { semeDaStringa } from '../../shared/sim/rng.ts'
import { Stanza } from './stanza.ts'
import type { TeamId } from '../../shared/sim/types.ts'
import type { Schierato } from '../../shared/sim/types.ts'

export class Gestore {
  private stanze = new Map<string, Stanza>()

  private readonly durataTempoSec: number

  constructor(durataTempoSec?: number) {
    this.durataTempoSec = durataTempoSec ?? MATCH.halfDurationSec
  }

  get quante(): number {
    return this.stanze.size
  }

  /**
   * Spegne tutte le stanze.
   *
   * Serve allo spegnimento del server: una partita in corso ha un `setInterval`
   * a 60Hz, e finché gira il processo non muore. Nelle prove significava una
   * suite che non finisce mai.
   */
  chiudiTutte(): void {
    for (const s of [...this.stanze.values()]) s.chiudi()
    this.stanze.clear()
  }

  /**
   * Le partite che si possono guardare.
   *
   * Prima diceva solo se una stanza era piena e avviata, che basta a chi
   * amministra e non basta a chi vuole andare in tribuna: per decidere se
   * entrare servono i **nomi** e come sta andando. Le partite finite non
   * compaiono, e nemmeno quelle in cui non è ancora sceso nessuno.
   */
  elenco(): Array<{
    id: string
    piena: boolean
    avviata: boolean
    nomi: [string, string] | null
    gol: [number, number]
    minuto: number
    spettatori: number
  }> {
    return [...this.stanze.values()]
      .filter((s) => !s.terminata)
      .map((s) => ({
        id: s.id,
        piena: s.piena,
        avviata: s.avviata,
        nomi: s.chiGioca,
        gol: s.punteggio,
        minuto: s.minuto,
        spettatori: s.pubblico.length,
      }))
  }

  /** Entra in tribuna. Non crea stanze: si guarda quello che c'è. */
  guarda(idPartita: string, ws: WebSocket, nome: string): Stanza | { errore: string } {
    const stanza = this.stanze.get(idPartita)
    if (!stanza || stanza.terminata) return { errore: 'Questa partita non è in corso.' }
    stanza.guarda(ws, nome)
    return stanza
  }

  entra(
    idPartita: string,
    ws: WebSocket,
    nome: string,
    formazione: Schierato[],
    nomeLega: string | null = null,
  ): { stanza: Stanza; team: TeamId } | { errore: string } {
    let stanza = this.stanze.get(idPartita)

    if (stanza?.terminata) {
      this.stanze.delete(idPartita)
      stanza = undefined
    }

    if (!stanza) {
      stanza = new Stanza(
        idPartita,
        semeDaStringa(idPartita),
        this.durataTempoSec,
        (s) => this.stanze.delete(s.id),
      )
      this.stanze.set(idPartita, stanza)
    }

    const team = stanza.entra(ws, nome, formazione, nomeLega)
    if (team === null) {
      return { errore: 'La partita ha già due allenatori in campo.' }
    }
    return { stanza, team }
  }
}
