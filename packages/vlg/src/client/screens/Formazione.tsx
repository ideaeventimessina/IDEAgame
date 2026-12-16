/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useMemo, useState } from 'react'
import { CALCIATORI, type Cartellino } from '@shared/dati/serieA.ts'
import type { Schierato } from '@shared/sim/types.ts'
import {
  DI_MOVIMENTO_IN_CAMPO,
  controllaFormazione,
  eraPortiere,
  ordinaPerIlCampo,
} from '@shared/lega/formazione.ts'
import { cognome } from '../match/nomi.ts'
import { attributoChiave } from '../ui/attributi.ts'
import { StemmaClub } from '../ui/StemmaClub.tsx'
import { eFermo, perche } from '@shared/dati/indisponibili.ts'

interface Props {
  /** La rosa vinta all'asta. Se manca, si sceglie dal listone (allenamento). */
  rosa: Cartellino[] | null
  formazione: Schierato[]
  onCambia: (formazione: Schierato[]) => void
  onChiudi: () => void
}

/**
 * In formazione libera si sceglie fra tutti i calciatori della Serie A.
 * È il modo di farsi una partita senza passare dall'asta — e infatti non porta
 * punti in classifica.
 */
function tuttoIlListone(): Cartellino[] {
  return [...CALCIATORI].sort((a, b) => b.fascia - a.fascia || a.nome.localeCompare(b.nome))
}

export function Formazione(props: Props) {
  const rosa = useMemo(() => props.rosa ?? tuttoIlListone(), [props.rosa])
  const daAsta = props.rosa !== null

  const [scelti, setScelti] = useState<Schierato[]>(() => props.formazione)
  const [cerca, setCerca] = useState('')

  /** In formazione libera la lista è lunghissima: senza ricerca è inservibile. */
  const filtra = (lista: Cartellino[]) => {
    if (daAsta) return lista
    const t = cerca.trim().toLowerCase()
    const trovati = t
      ? lista.filter(
          (c) => c.nome.toLowerCase().includes(t) || c.squadraReale.toLowerCase().includes(t),
        )
      : lista
    return trovati.slice(0, 40)
  }

  const portiereScelto = scelti.find(eraPortiere)
  const movimentoScelti = scelti.filter((s) => !eraPortiere(s))
  const esito = controllaFormazione(scelti, rosa)

  const scegliPortiere = (c: Cartellino) => {
    setScelti([c, ...movimentoScelti])
  }

  const alternaMovimento = (c: Cartellino) => {
    const gia = movimentoScelti.some((s) => s.id === c.id)
    if (gia) {
      setScelti([...(portiereScelto ? [portiereScelto] : []), ...movimentoScelti.filter((s) => s.id !== c.id)])
      return
    }
    if (movimentoScelti.length >= DI_MOVIMENTO_IN_CAMPO) return
    setScelti([...(portiereScelto ? [portiereScelto] : []), ...movimentoScelti, c])
  }

  const conferma = () => {
    if (!esito.ok) return
    props.onCambia(ordinaPerIlCampo(scelti))
    props.onChiudi()
  }

  const portieri = rosa.filter(eraPortiere)
  const movimento = rosa.filter((s) => !eraPortiere(s))

  const riga = (c: Cartellino, attivo: boolean, spento: boolean, onClick: () => void) => {
    const chiave = attributoChiave(c)
    const fermo = eFermo(c.id)
    const motivo = fermo ? perche(c.id) : undefined
    return (
      <button
        key={c.id}
        className={`riga ${fermo ? 'fermo' : ''}`}
        disabled={spento || fermo}
        onClick={onClick}
      >
        <StemmaClub club={c.squadraReale} />
        <span className="principale-riga">
          <span className="titolo-riga">
            <span className={`punto-ruolo ruolo-${c.ruolo}`}>{c.ruolo}</span>
            {cognome(c.nome)}
          </span>
          <span className="sotto-riga">
            {fermo
              ? `Non disponibile${motivo?.motivo ? ` · ${motivo.motivo}` : ''}`
              : `${c.squadraReale} · VEL ${c.attributi.velocita}`}
          </span>
        </span>
        <span className="valore">
          <span className="sigla-attributo">{chiave.sigla}</span>
          <span className="numero">{chiave.valore}</span>
        </span>
        {attivo && <span className="spunta">✓</span>}
      </button>
    )
  }

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Formazione</h2>
      </div>

      <section>
        <div className="gruppo sezione">
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">In campo</span>
              <span className="sotto-riga">Un portiere e tre di movimento</span>
            </span>
            <span className={`valore-semplice ${esito.ok ? 'accento' : ''}`}>
              {scelti.length}/4
            </span>
          </div>
        </div>
        {!esito.ok && <p className="nota errore">{esito.motivo}</p>}
      </section>

      {!daAsta && (
        <div className="gruppo">
          <input
            className="campo-testo"
            value={cerca}
            placeholder="Cerca per nome o squadra"
            onChange={(e) => setCerca(e.target.value)}
          />
        </div>
      )}

      <section>
        <h3 className="titolo-gruppo">Portiere</h3>
        <div className={`gruppo sezione ${daAsta ? '' : 'lista-lunga'}`}>
          {filtra(portieri).map((c) =>
            riga(c, portiereScelto?.id === c.id, false, () => scegliPortiere(c)),
          )}
          {portieri.length === 0 && (
            <div className="riga senza-pastiglia">
              <span className="sotto-riga">Nessun portiere in rosa</span>
            </div>
          )}
        </div>
      </section>

      <section>
        <h3 className="titolo-gruppo">
          Di movimento · {movimentoScelti.length}/{DI_MOVIMENTO_IN_CAMPO}
        </h3>
        <div className={`gruppo sezione ${daAsta ? '' : 'lista-lunga'}`}>
          {filtra(movimento).map((c) => {
            const attivo = movimentoScelti.some((s) => s.id === c.id)
            const pieno = movimentoScelti.length >= DI_MOVIMENTO_IN_CAMPO
            return riga(c, attivo, !attivo && pieno, () => alternaMovimento(c))
          })}
        </div>
        <p className="nota">
          Chi è infortunato o squalificato nella realtà non si può schierare: la rosa
          resta tua, ma per oggi non è convocabile.
        </p>
        <p className="nota">
          Difensori, centrocampisti e attaccanti valgono uguale: i tre li scegli come
          vuoi. Tre attaccanti si possono schierare — poi però la porta la difende
          solo il portiere.
        </p>
      </section>

      <button className="azione" disabled={!esito.ok} onClick={conferma}>
        Conferma
      </button>

      {!daAsta && (
        <p className="nota centrata">
          Formazione libera: scegli fra tutti i calciatori della Serie A. Le partite
          giocate così <b>non portano punti in classifica</b>.
        </p>
      )}
    </div>
  )
}
