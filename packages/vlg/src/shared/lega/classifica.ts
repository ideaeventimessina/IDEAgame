/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Punti, crediti e classifica.
 *
 * Vittoria 3 punti e 50 crediti, pareggio 1 punto e 15 crediti, sconfitta niente
 * (vedi docs/REGOLE.md). I crediti vinti finiscono subito nel portafoglio e sono
 * spendibili al mercato del giorno dopo.
 */

export const PREMI = {
  vittoria: { punti: 3, crediti: 50 },
  pareggio: { punti: 1, crediti: 15 },
  sconfitta: { punti: 0, crediti: 0 },
} as const

export interface Risultato {
  giornata: number
  casa: string
  ospite: string
  golCasa: number
  golOspite: number
  /** Vero se la partita è finita a tavolino per assenza. */
  aTavolino?: boolean
}

export interface RigaClassifica {
  allenatore: string
  punti: number
  giocate: number
  vinte: number
  pareggiate: number
  perse: number
  golFatti: number
  golSubiti: number
  differenza: number
  creditiVinti: number
  /** Ultimi cinque risultati, dal più recente: 'V', 'N', 'P'. */
  andamento: Array<'V' | 'N' | 'P'>
}

function rigaVuota(allenatore: string): RigaClassifica {
  return {
    allenatore,
    punti: 0,
    giocate: 0,
    vinte: 0,
    pareggiate: 0,
    perse: 0,
    golFatti: 0,
    golSubiti: 0,
    differenza: 0,
    creditiVinti: 0,
    andamento: [],
  }
}

function registra(
  riga: RigaClassifica,
  fatti: number,
  subiti: number,
): void {
  riga.giocate++
  riga.golFatti += fatti
  riga.golSubiti += subiti
  riga.differenza = riga.golFatti - riga.golSubiti

  if (fatti > subiti) {
    riga.vinte++
    riga.punti += PREMI.vittoria.punti
    riga.creditiVinti += PREMI.vittoria.crediti
    riga.andamento.unshift('V')
  } else if (fatti === subiti) {
    riga.pareggiate++
    riga.punti += PREMI.pareggio.punti
    riga.creditiVinti += PREMI.pareggio.crediti
    riga.andamento.unshift('N')
  } else {
    riga.perse++
    riga.andamento.unshift('P')
  }

  if (riga.andamento.length > 5) riga.andamento.length = 5
}

/** Chi ha vinto lo scontro diretto fra questi due? 1 se a, -1 se b, 0 se pari. */
function scontroDiretto(a: string, b: string, risultati: readonly Risultato[]): number {
  let golA = 0
  let golB = 0
  for (const r of risultati) {
    if (r.casa === a && r.ospite === b) {
      golA += r.golCasa
      golB += r.golOspite
    } else if (r.casa === b && r.ospite === a) {
      golA += r.golOspite
      golB += r.golCasa
    }
  }
  return Math.sign(golA - golB)
}

/**
 * Costruisce la classifica.
 * Ordine: punti, differenza reti, gol fatti, scontro diretto, crediti residui.
 * `creditiResidui` serve solo per l'ultimo spareggio.
 */
export function costruisciClassifica(
  allenatori: readonly string[],
  risultati: readonly Risultato[],
  creditiResidui: Readonly<Record<string, number>> = {},
): RigaClassifica[] {
  const righe = new Map<string, RigaClassifica>()
  for (const a of allenatori) righe.set(a, rigaVuota(a))

  // I risultati si applicano dal più vecchio al più recente, così l'andamento
  // finisce nell'ordine giusto.
  const ordinati = [...risultati].sort((x, y) => x.giornata - y.giornata)
  for (const r of ordinati) {
    const casa = righe.get(r.casa)
    const ospite = righe.get(r.ospite)
    if (!casa || !ospite) continue
    registra(casa, r.golCasa, r.golOspite)
    registra(ospite, r.golOspite, r.golCasa)
  }

  return [...righe.values()].sort((a, b) => {
    if (b.punti !== a.punti) return b.punti - a.punti
    if (b.differenza !== a.differenza) return b.differenza - a.differenza
    if (b.golFatti !== a.golFatti) return b.golFatti - a.golFatti

    const diretto = scontroDiretto(b.allenatore, a.allenatore, risultati)
    if (diretto !== 0) return diretto

    const creditiA = creditiResidui[a.allenatore] ?? 0
    const creditiB = creditiResidui[b.allenatore] ?? 0
    if (creditiB !== creditiA) return creditiB - creditiA

    // Ultima spiaggia: ordine alfabetico, così la classifica non balla a ogni ricalcolo.
    return a.allenatore.localeCompare(b.allenatore)
  })
}

/** Quanti crediti e punti porta a casa chi ha fatto questo risultato. */
export function premioPer(fatti: number, subiti: number): { punti: number; crediti: number } {
  if (fatti > subiti) return { ...PREMI.vittoria }
  if (fatti === subiti) return { ...PREMI.pareggio }
  return { ...PREMI.sconfitta }
}
