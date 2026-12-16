/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Chi non può scendere in campo.
 *
 * Infortunati e squalificati veri, presi dal provider. La regola è quella che
 * ci si aspetta da un fantacalcio serio: **non si schiera chi nella realtà non
 * gioca**. Vale per il portiere come per gli altri tre.
 *
 * Non si tolgono dalla rosa — restano tuoi, e quando rientrano li rischieri —
 * ma per quel giorno non sono convocabili.
 */

export interface Fermo {
  /** Perché è fuori, come lo dice il provider: "Injury", "Suspended"… */
  tipo: string
  motivo: string
}

let fermi = new Map<string, Fermo>()
let aggiornatoIl: string | null = null

/** Sostituisce l'elenco. Le chiavi sono gli id dei cartellini. */
export function impostaIndisponibili(elenco: Map<string, Fermo>, quando: string): void {
  fermi = elenco
  aggiornatoIl = quando
}

export function eFermo(idCartellino: string): boolean {
  return fermi.has(idCartellino)
}

export function perche(idCartellino: string): Fermo | undefined {
  return fermi.get(idCartellino)
}

export function quantiFermi(): number {
  return fermi.size
}

export function quandoAggiornati(): string | null {
  return aggiornatoIl
}

/** Per mandarlo al client in una volta sola. */
export function elencoIndisponibili(): Array<[string, Fermo]> {
  return [...fermi.entries()]
}
