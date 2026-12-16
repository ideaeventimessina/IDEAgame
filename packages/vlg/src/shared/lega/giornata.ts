/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il ritmo della giornata VLG (vedi docs/REGOLE.md).
 *
 *   17:30 → 17:35  designazione delle partite
 *   17:35 → 17:55  mercato: chat, proposte, scambi
 *   17:55 → 18:00  formazione
 *   18:00          calcio d'inizio, tutti insieme
 *
 * Tutto in ora locale: la lega è fra amici che vivono nello stesso fuso.
 * Nessuna dipendenza dal DOM, così il server può usare le stesse regole.
 */

export type FaseGiornata =
  | 'riposo'
  | 'designazione'
  | 'mercato'
  | 'formazione'
  | 'in_campo'

export interface Tappa {
  fase: FaseGiornata
  /** Minuti dall'inizio del giorno. */
  inizio: number
  titolo: string
  /** Che cosa puoi fare adesso, in una riga. */
  descrizione: string
}

const M = (ore: number, minuti: number) => ore * 60 + minuti

export const TAPPE: Tappa[] = [
  {
    fase: 'designazione',
    inizio: M(17, 30),
    titolo: 'Designazione',
    descrizione: 'Si scopre chi affronti oggi',
  },
  {
    fase: 'mercato',
    inizio: M(17, 35),
    titolo: 'Mercato',
    descrizione: 'Scambi e offerte con gli altri allenatori',
  },
  {
    fase: 'formazione',
    inizio: M(17, 55),
    titolo: 'Formazione',
    descrizione: 'Scegli i quattro che scendono in campo',
  },
  {
    fase: 'in_campo',
    inizio: M(18, 0),
    titolo: "Calcio d'inizio",
    descrizione: 'Si gioca',
  },
]

/** Dopo questa ora la giornata è chiusa e si guarda a domani. */
const FINE_GIORNATA = M(19, 30)

export interface StatoGiornata {
  fase: FaseGiornata
  /** La tappa in corso, se ce n'è una. */
  corrente: Tappa | null
  /** La prossima tappa da attendere. */
  prossima: Tappa
  /** Secondi mancanti all'inizio della prossima tappa. */
  secondiAllaProssima: number
  /** true se la prossima tappa è domani. */
  domani: boolean
}

export function statoGiornata(adesso: Date): StatoGiornata {
  const minutiOra = adesso.getHours() * 60 + adesso.getMinutes()
  const secondiNelMinuto = adesso.getSeconds()

  const corrente = [...TAPPE].reverse().find((t) => minutiOra >= t.inizio) ?? null
  const inGiornata = corrente !== null && minutiOra < FINE_GIORNATA

  const prossima = TAPPE.find((t) => t.inizio > minutiOra) ?? TAPPE[0]!
  const domani = prossima.inizio <= minutiOra

  const minutiMancanti = domani
    ? 24 * 60 - minutiOra + prossima.inizio
    : prossima.inizio - minutiOra

  return {
    fase: inGiornata ? corrente.fase : 'riposo',
    corrente: inGiornata ? corrente : null,
    prossima,
    secondiAllaProssima: minutiMancanti * 60 - secondiNelMinuto,
    domani,
  }
}

/** "04:12:33" oppure "12:33" quando manca meno di un'ora. */
export function formattaAttesa(secondi: number): string {
  const s = Math.max(0, Math.floor(secondi))
  const ore = Math.floor(s / 3600)
  const min = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const due = (n: number) => n.toString().padStart(2, '0')
  return ore > 0 ? `${due(ore)}:${due(min)}:${due(sec)}` : `${due(min)}:${due(sec)}`
}
