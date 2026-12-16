/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Icone dell'interfaccia.
 *
 * Disegnate a mano in SVG, una linea sola, tutte sulla stessa griglia 24×24 e
 * con lo stesso spessore: dentro la pastiglia colorata devono sembrare parenti.
 */

export type NomeIcona =
  | 'sorteggio'
  | 'mercato'
  | 'formazione'
  | 'pallone'
  | 'sfida'
  | 'allenamento'
  | 'messaggio'
  | 'copia'

const TRACCIATI: Record<NomeIcona, JSX.Element> = {
  // Due frecce che si incrociano: gli accoppiamenti del giorno.
  sorteggio: (
    <>
      <path d="M3 7h4l4 10h6" />
      <path d="M3 17h4l2-5" />
      <path d="M15 4l3 3-3 3" />
      <path d="M15 14l3 3-3 3" />
      <path d="M13 7h5" />
    </>
  ),
  // Due frecce opposte: si scambia.
  mercato: (
    <>
      <path d="M7 20V5" />
      <path d="M4 8l3-3 3 3" />
      <path d="M17 4v15" />
      <path d="M20 16l-3 3-3-3" />
    </>
  ),
  // Una lista: chi scende in campo.
  formazione: (
    <>
      <path d="M9 6h11" />
      <path d="M9 12h11" />
      <path d="M9 18h11" />
      <path d="M4 6h.01" />
      <path d="M4 12h.01" />
      <path d="M4 18h.01" />
    </>
  ),
  // Il pallone.
  pallone: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5l3.2 2.4-1.2 3.9h-4L8.8 9.9z" />
    </>
  ),
  // Due persone: la sfida.
  sfida: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M16 5.2a3 3 0 0 1 0 5.6" />
      <path d="M17.5 13.6A5.5 5.5 0 0 1 20.5 19" />
    </>
  ),
  // Un bersaglio: l'allenamento.
  allenamento: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" />
    </>
  ),
  // Fumetto: mandare un messaggio.
  messaggio: (
    <>
      <path d="M20.5 11.5a8 8 0 0 1-11.9 7L4 20l1.6-4.4A8 8 0 1 1 20.5 11.5z" />
    </>
  ),
  // Due fogli sovrapposti: copiare.
  copia: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M15 5.5A2.5 2.5 0 0 0 12.5 3H6.5A2.5 2.5 0 0 0 4 5.5v6A2.5 2.5 0 0 0 6.5 14" />
    </>
  ),
}

export function Icona({ nome }: { nome: NomeIcona }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TRACCIATI[nome]}
    </svg>
  )
}

/** La pastiglia colorata che contiene l'icona, come nelle Impostazioni. */
export function Pastiglia({ nome, colore }: { nome: NomeIcona; colore: string }) {
  return (
    <span className="pastiglia" style={{ background: colore }}>
      <Icona nome={nome} />
    </span>
  )
}
