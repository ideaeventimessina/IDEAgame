/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useState } from 'react'
import { CREDITI_INIZIALI, GRANDEZZA_ROSA, MIN_ALLENATORI, MAX_ALLENATORI } from '@shared/lega/asta.ts'

interface Props {
  /** Il tuo nome, quello vero: lo sa il server. */
  io: string
  onEntra: (lega: string, nome: string) => void
  onChiudi: () => void
}

export function IngressoAsta(props: Props) {
  const [lega, setLega] = useState(() => localStorage.getItem('vlg.lega') ?? '')

  const entra = () => {
    const l = lega.trim().toUpperCase()
    if (!l) return
    localStorage.setItem('vlg.lega', l)
    props.onEntra(l, props.io)
  }

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Asta della lega</h2>
      </div>

      <section>
        <div className="gruppo sezione">
          <label className="riga senza-pastiglia">
            <span className="etichetta-campo">Lega</span>
            <input
              className="campo-inline codice"
              value={lega}
              maxLength={20}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="AMICI"
              onChange={(e) => setLega(e.target.value.toUpperCase())}
            />
          </label>
        </div>
        <p className="nota">
          Mettetevi d'accordo su un nome di lega uguale per tutti: è quello che vi fa
          finire nella stessa asta.
        </p>
      </section>

      <button className="azione" disabled={!lega.trim()} onClick={entra}>
        Entra nell'asta
      </button>

      <section>
        <h2 className="titolo-gruppo">Come funziona</h2>
        <div className="gruppo sezione">
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Crediti</span>
              <span className="sotto-riga">Uguali per tutti, si spendono una volta sola</span>
            </span>
            <span className="valore-semplice">{CREDITI_INIZIALI}</span>
          </div>
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Rosa da comporre</span>
              <span className="sotto-riga">2 portieri, 4 difensori, 3 centrocampisti, 3 attaccanti</span>
            </span>
            <span className="valore-semplice">{GRANDEZZA_ROSA}</span>
          </div>
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Allenatori</span>
              <span className="sotto-riga">Sotto i {MIN_ALLENATORI} l'asta non parte</span>
            </span>
            <span className="valore-semplice">
              {MIN_ALLENATORI}–{MAX_ALLENATORI}
            </span>
          </div>
        </div>
        <p className="nota">
          Si chiama a turno: chi chiama fa la prima offerta al prezzo base, gli altri
          rilanciano. Chi tace per otto secondi ha perso il calciatore.
        </p>
      </section>
    </div>
  )
}
