/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * I colori sociali delle squadre di Serie A.
 *
 * NON sono i loghi: quelli sono marchi registrati e non si possono usare. I
 * colori invece sono un fatto, e bastano a riconoscere una squadra a colpo
 * d'occhio.
 *
 * Stanno in un file loro perché li usano due mondi diversi: il distintivo SVG
 * nelle liste e la fascia da capitano che i calciatori portano al braccio in
 * campo — che è l'unico modo che abbiamo di dire "questo è un giocatore
 * dell'Inter" su un corpo che indossa la maglia della lega.
 */

export type Disegno = 'pieno' | 'strisce' | 'meta'

export interface ColoriClub {
  primo: string
  secondo: string
  /** Colore della sigla. */
  scritta: string
  disegno: Disegno
  sigla: string
}

const CLUB: Record<string, ColoriClub> = {
  Atalanta: { primo: '#1f78c1', secondo: '#111111', scritta: '#ffffff', disegno: 'strisce', sigla: 'ATA' },
  Bologna: { primo: '#a01c25', secondo: '#12233f', scritta: '#ffffff', disegno: 'meta', sigla: 'BOL' },
  Cagliari: { primo: '#a4123f', secondo: '#0d2b57', scritta: '#ffffff', disegno: 'meta', sigla: 'CAG' },
  Como: { primo: '#0b4ea2', secondo: '#ffffff', scritta: '#ffffff', disegno: 'pieno', sigla: 'COM' },
  Empoli: { primo: '#1a6ec4', secondo: '#ffffff', scritta: '#ffffff', disegno: 'pieno', sigla: 'EMP' },
  Fiorentina: { primo: '#6b2d8f', secondo: '#ffffff', scritta: '#ffffff', disegno: 'pieno', sigla: 'FIO' },
  Genoa: { primo: '#a01c25', secondo: '#12233f', scritta: '#ffffff', disegno: 'meta', sigla: 'GEN' },
  'Hellas Verona': { primo: '#f2c200', secondo: '#0a2d6e', scritta: '#12233f', disegno: 'meta', sigla: 'VER' },
  Inter: { primo: '#0a2f7a', secondo: '#111111', scritta: '#ffffff', disegno: 'strisce', sigla: 'INT' },
  Juventus: { primo: '#ffffff', secondo: '#111111', scritta: '#111111', disegno: 'strisce', sigla: 'JUV' },
  Lazio: { primo: '#7cc4e8', secondo: '#ffffff', scritta: '#0c3b56', disegno: 'pieno', sigla: 'LAZ' },
  Lecce: { primo: '#f2c200', secondo: '#a01c25', scritta: '#7a1015', disegno: 'strisce', sigla: 'LEC' },
  Milan: { primo: '#c8102e', secondo: '#111111', scritta: '#ffffff', disegno: 'strisce', sigla: 'MIL' },
  Monza: { primo: '#c8102e', secondo: '#ffffff', scritta: '#ffffff', disegno: 'pieno', sigla: 'MON' },
  Napoli: { primo: '#12a0d7', secondo: '#ffffff', scritta: '#ffffff', disegno: 'pieno', sigla: 'NAP' },
  Parma: { primo: '#f2c200', secondo: '#0b6bb5', scritta: '#123b63', disegno: 'meta', sigla: 'PAR' },
  Roma: { primo: '#8e1f2f', secondo: '#f2a900', scritta: '#f2c200', disegno: 'pieno', sigla: 'ROM' },
  Torino: { primo: '#7b1a1f', secondo: '#ffffff', scritta: '#ffffff', disegno: 'pieno', sigla: 'TOR' },
  Udinese: { primo: '#111111', secondo: '#ffffff', scritta: '#ffffff', disegno: 'strisce', sigla: 'UDI' },
  Venezia: { primo: '#0f1a2b', secondo: '#f2a900', scritta: '#f2c200', disegno: 'pieno', sigla: 'VEN' },
}

const IGNOTO: ColoriClub = {
  primo: '#48484a',
  secondo: '#6b6b70',
  scritta: '#ffffff',
  disegno: 'pieno',
  sigla: '••',
}

/** Le prime tre lettere, se il club non è in tabella: meglio di niente. */
export function coloriDi(club: string): ColoriClub {
  const trovato = CLUB[club]
  if (trovato) return trovato
  return { ...IGNOTO, sigla: club.slice(0, 3).toUpperCase() }
}
