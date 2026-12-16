/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Lo stemma di VLG.
 *
 * Uno scudetto: è il linguaggio del calcio, si riconosce prima di leggerlo.
 * Dentro, una stella — la gloria verso cui si va — e una V che nella parte
 * bassa si apre in quattro barre, come le strisce di una maglia.
 *
 * È **di contorno, non pieno**: su fondo nero un blocco di colore pesa e sembra
 * un adesivo, mentre una linea sola accesa sembra un'insegna. È anche il motivo
 * per cui funziona sia grande in copertina sia piccolo accanto a un titolo.
 *
 * Disegnato in SVG e non come immagine: resta nitido a qualunque dimensione,
 * pesa un paio di righe e diventa anche l'icona sulla schermata iniziale.
 */

interface Props {
  /** Lato in pixel. */
  dimensione?: number
  /** Con la scritta "Verso la Gloria" sotto lo stemma. */
  conMotto?: boolean
}

const VERDE = '#30d158'

export function Logo({ dimensione = 96, conMotto = false }: Props) {
  return (
    <svg
      viewBox="0 0 100 124"
      width={dimensione}
      height={(dimensione * 124) / 100}
      role="img"
      aria-label="VLG · Verso la Gloria"
      className="stemma-vlg"
    >
      {/* Lo scudetto: due contorni, quello interno più sottile. */}
      <path
        d="M50 4 L94 18 V62 C94 90 74 110 50 120 C26 110 6 90 6 62 V18 Z"
        fill="rgba(4,10,6,0.55)"
        stroke={VERDE}
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <path
        d="M50 13 L86 24.5 V61 C86 84 69.5 101 50 110 C30.5 101 14 84 14 61 V24.5 Z"
        fill="none"
        stroke={VERDE}
        strokeWidth="1.6"
        strokeLinejoin="round"
        opacity="0.55"
      />

      {/* La stella */}
      <path
        d="M50 24.5 l3.3 6.9 7.6 1-5.6 5.3 1.5 7.5-6.8-3.7-6.8 3.7 1.5-7.5-5.6-5.3 7.6-1z"
        fill={VERDE}
      />

      {/*
        La V. I due bracci scendono e si chiudono in punta; sotto, quattro barre
        verticali che riempiono l'incavo — la V non è una lettera appoggiata
        dentro lo scudo, è la parte alta di una maglia a strisce.
      */}
      <path
        d="M30 52 L44.5 88 h11 L70 52 h-9.5 L50 79 39.5 52 Z"
        fill={VERDE}
      />
      <g fill={VERDE}>
        <rect x="41.4" y="86" width="4.4" height="12" rx="1" />
        <rect x="47.8" y="86" width="4.4" height="17" rx="1" />
        <rect x="54.2" y="86" width="4.4" height="12" rx="1" />
      </g>

      {conMotto && (
        <text
          x="50"
          y="118"
          textAnchor="middle"
          fontFamily="-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="1.6"
          fill="rgba(235,245,238,0.7)"
        >
          VERSO LA GLORIA
        </text>
      )}
    </svg>
  )
}

/**
 * Lo stesso stemma come stringa, per l'icona del browser e della schermata
 * iniziale. Va tenuto allineato a mano con quello sopra: sono due usi diversi
 * dello stesso disegno, e duplicarlo costa meno che astrarlo.
 */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 124">
<path d="M50 4 L94 18 V62 C94 90 74 110 50 120 C26 110 6 90 6 62 V18 Z" fill="#040a06" stroke="#30d158" stroke-width="4.5" stroke-linejoin="round"/>
<path d="M50 13 L86 24.5 V61 C86 84 69.5 101 50 110 C30.5 101 14 84 14 61 V24.5 Z" fill="none" stroke="#30d158" stroke-width="1.6" stroke-linejoin="round" opacity="0.55"/>
<path d="M50 24.5 l3.3 6.9 7.6 1-5.6 5.3 1.5 7.5-6.8-3.7-6.8 3.7 1.5-7.5-5.6-5.3 7.6-1z" fill="#30d158"/>
<path d="M30 52 L44.5 88 h11 L70 52 h-9.5 L50 79 39.5 52 Z" fill="#30d158"/>
<rect x="41.4" y="86" width="4.4" height="12" rx="1" fill="#30d158"/>
<rect x="47.8" y="86" width="4.4" height="17" rx="1" fill="#30d158"/>
<rect x="54.2" y="86" width="4.4" height="12" rx="1" fill="#30d158"/>
</svg>`
