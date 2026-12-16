/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il distintivo di una squadra.
 *
 * NON è il logo del club: quelli sono marchi registrati e non si possono usare.
 * Qui ci sono i **colori sociali veri** — che sono un fatto, non un marchio —
 * disposti come la maglia (tinta unita, strisce, metà e metà) più la sigla.
 * A colpo d'occhio si riconoscono lo stesso, ed è tutto quello che serve
 * accanto a un nome in una lista.
 *
 * I colori stanno in `club.ts` perché li usa anche il campo: in partita
 * diventano la fascia che ogni calciatore porta al braccio.
 */

import { coloriDi } from './club.ts'

export function StemmaClub({ club, dimensione = 26 }: { club: string; dimensione?: number }) {
  const c = coloriDi(club)

  return (
    <svg
      viewBox="0 0 40 46"
      width={dimensione}
      height={(dimensione * 46) / 40}
      role="img"
      aria-label={club}
      className="stemma-club"
    >
      <defs>
        <clipPath id={`sc-${c.sigla}`}>
          <path d="M20 1 L38 7 V25 C38 36 30 42 20 45 C10 42 2 36 2 25 V7 Z" />
        </clipPath>
      </defs>

      <g clipPath={`url(#sc-${c.sigla})`}>
        <rect x="0" y="0" width="40" height="46" fill={c.primo} />

        {c.disegno === 'strisce' &&
          [6, 18, 30].map((x) => (
            <rect key={x} x={x} y="0" width="6" height="46" fill={c.secondo} />
          ))}

        {c.disegno === 'meta' && <rect x="20" y="0" width="20" height="46" fill={c.secondo} />}
      </g>

      <path
        d="M20 1 L38 7 V25 C38 36 30 42 20 45 C10 42 2 36 2 25 V7 Z"
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      <text
        x="20"
        y="27"
        textAnchor="middle"
        fontFamily="-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
        fontSize="12"
        fontWeight="800"
        fill={c.scritta}
        stroke="rgba(0,0,0,0.35)"
        strokeWidth="2.4"
        paintOrder="stroke"
      >
        {c.sigla}
      </text>
    </svg>
  )
}
