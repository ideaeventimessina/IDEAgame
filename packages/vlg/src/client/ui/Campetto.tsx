/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type { Schierato } from '@shared/sim/types.ts'
import { eraPortiere } from '@shared/lega/formazione.ts'
import { cognome } from '../match/nomi.ts'
import { StemmaClub } from './StemmaClub.tsx'

/**
 * La tua squadra vista dall'alto.
 *
 * Un elenco di quattro nomi non dice niente: questo dice, in un colpo d'occhio,
 * chi hai in porta e come sono messi i tre davanti. Ed è la cosa che uno vuole
 * vedere quando apre un gioco di calcio.
 */

interface Props {
  formazione: Schierato[]
  onTocca?: () => void
}

/** Altezza sul campo per ruolo: i difensori dietro, gli attaccanti avanti. */
const ALTEZZA: Record<string, number> = { D: 62, C: 45, A: 26 }

interface Posto {
  x: number
  y: number
  s: Schierato
}

function disponi(formazione: Schierato[]): Posto[] {
  const portiere = formazione.find(eraPortiere)
  const movimento = formazione.filter((s) => !eraPortiere(s))

  const posti: Posto[] = []
  if (portiere) posti.push({ x: 50, y: 84, s: portiere })

  // Si raggruppa per altezza, poi si spartisce la larghezza fra chi condivide
  // la stessa riga: due attaccanti non devono finire uno sopra l'altro.
  const perRiga = new Map<number, Schierato[]>()
  for (const s of movimento) {
    const y = ALTEZZA[s.ruolo] ?? 45
    const riga = perRiga.get(y) ?? []
    riga.push(s)
    perRiga.set(y, riga)
  }

  // Righe dalla più avanzata alla più arretrata, sfalsate in orizzontale:
  // tre calciatori incolonnati sembrano un totem, non una squadra.
  const SFALSAMENTO = [0, -15, 15, -8]
  const righe = [...perRiga.entries()].sort((a, b) => a[0] - b[0])

  righe.forEach(([y, riga], indiceRiga) => {
    const passo = 100 / (riga.length + 1)
    const scarto = riga.length > 1 ? 0 : (SFALSAMENTO[indiceRiga] ?? 0)
    riga.forEach((s, i) => posti.push({ x: passo * (i + 1) + scarto, y, s }))
  })

  return posti
}

export function Campetto({ formazione, onTocca }: Props) {
  const posti = disponi(formazione)
  const Elemento = onTocca ? 'button' : 'div'

  return (
    <Elemento className="campetto" onClick={onTocca} type={onTocca ? 'button' : undefined}>
      <svg viewBox="0 0 100 100" className="campetto-disegno" aria-hidden="true">
        <defs>
          <linearGradient id="erba" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f6a3e" />
            <stop offset="100%" stopColor="#17512f" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="100" height="100" rx="6" fill="url(#erba)" />

        <g stroke="rgba(255,255,255,0.28)" strokeWidth="0.7" fill="none">
          <rect x="4" y="4" width="92" height="92" rx="3" />
          <line x1="4" y1="50" x2="96" y2="50" />
          <circle cx="50" cy="50" r="12" />
          <rect x="30" y="4" width="40" height="13" />
          <rect x="30" y="83" width="40" height="13" />
        </g>
      </svg>

      {posti.map(({ x, y, s }) => (
        <span
          key={s.id}
          className={`sagoma ruolo-${s.ruolo}`}
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          <span className="maglia">{s.ruolo}</span>
          <span className="etichetta">
            <StemmaClub club={s.squadraReale} dimensione={13} />
            {cognome(s.nome)}
          </span>
        </span>
      ))}
    </Elemento>
  )
}
