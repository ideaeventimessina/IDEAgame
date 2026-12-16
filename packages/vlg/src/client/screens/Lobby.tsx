/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useState } from 'react'
import { Pastiglia } from '../ui/Icona.tsx'

interface Props {
  /** Con la rosa vinta all'asta, o con una formazione libera. */
  modalita: 'rosa' | 'libera'
  /** Falso se l'asta non è ancora stata giocata: allora si può solo libera. */
  haRosa: boolean
  onModalita: (m: 'rosa' | 'libera') => void
  onGioca: (codice: string, nome: string) => void
  /** Il tuo nome, quello vero: lo sa il server. */
  io: string
  onChiudi: () => void
}

/** Codice breve e pronunciabile: si detta a voce senza sbagliare. */
function codiceCasuale(): string {
  const lettere = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const cifre = '23456789'
  const scegli = (s: string) => s[Math.floor(Math.random() * s.length)]!
  return `${scegli(lettere)}${scegli(lettere)}${scegli(cifre)}${scegli(cifre)}`
}

export function Lobby(props: Props) {
  const [codice, setCodice] = useState('')

  const gioca = (c: string) => {
    const cc = c.trim().toUpperCase()
    if (!cc) return
    props.onGioca(cc, props.io)
  }

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Sfida un amico</h2>
      </div>

      <section>
        <h2 className="titolo-gruppo">Con quale squadra</h2>
        <div className="gruppo sezione">
          <button
            className="riga senza-pastiglia"
            disabled={!props.haRosa}
            onClick={() => props.onModalita('rosa')}
          >
            <span className="principale-riga">
              <span className="titolo-riga">La tua rosa</span>
              <span className="sotto-riga">
                {props.haRosa
                  ? 'Quella vinta all\'asta · vale per la classifica'
                  : "Non hai ancora fatto l'asta"}
              </span>
            </span>
            {props.modalita === 'rosa' && props.haRosa && <span className="spunta">✓</span>}
          </button>
          <button className="riga senza-pastiglia" onClick={() => props.onModalita('libera')}>
            <span className="principale-riga">
              <span className="titolo-riga">Formazione libera</span>
              <span className="sotto-riga">
                Tutti i calciatori della Serie A · amichevole, niente punti
              </span>
            </span>
            {props.modalita === 'libera' && <span className="spunta">✓</span>}
          </button>
        </div>
        <p className="nota">
          In amichevole potete schierare chi volete: proprio perché non c'è nessun
          limite, la vittoria non porta punti in classifica.
        </p>
      </section>


      <section>
        <h2 className="titolo-gruppo">Entra con un codice</h2>
        <div className="gruppo sezione">
          <label className="riga senza-pastiglia">
            <span className="etichetta-campo">Codice</span>
            <input
              className="campo-inline codice"
              value={codice}
              maxLength={8}
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="KT47"
              onChange={(e) => setCodice(e.target.value.toUpperCase())}
            />
          </label>
          <button
            className="riga senza-pastiglia"
            disabled={!codice.trim()}
            onClick={() => gioca(codice)}
          >
            <span className="principale-riga">
              <span className="titolo-riga collegamento">Entra in partita</span>
            </span>
            <span className="chevron">›</span>
          </button>
        </div>
        <p className="nota">Scrivi il codice che ti ha mandato il tuo amico.</p>
      </section>

      <section>
        <h2 className="titolo-gruppo">Oppure apri tu il campo</h2>
        <div className="gruppo sezione">
          <button className="riga"  onClick={() => gioca(codiceCasuale())}>
            <Pastiglia nome="sfida" colore="#30d158" />
            <span className="principale-riga">
              <span className="titolo-riga">Crea partita</span>
              <span className="sotto-riga">Ricevi un codice da mandare</span>
            </span>
            <span className="chevron">›</span>
          </button>
        </div>
        <p className="nota">Chi apre il campo gioca in casa.</p>
      </section>
    </div>
  )
}
