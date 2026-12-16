/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useState } from 'react'
import {
  cambiaNome,
  cambiaPassword,
  esci,
  esciAltrove,
  profilo,
  type Profilo as Scheda,
} from '../ui/sessione.ts'

interface Props {
  onChiudi: () => void
  /** Il nome è cambiato: chi sta sopra deve saperlo. */
  onNome: (nome: string) => void
  onUscito: () => void
}

const giorno = (quando: number) =>
  new Date(quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * Il profilo.
 *
 * Nasce da un vicolo cieco: **il nome non si poteva né vedere né cambiare**.
 * Chi lo dimenticava non aveva nessuna strada per rientrare, perché è il nome —
 * non una mail — a essere l'identità qui dentro.
 *
 * Cambiarlo non è cosmetico: il nome è la chiave con cui le leghe tengono
 * crediti, rose e risultati. Per questo serve la password, e per questo il
 * server lo sposta in tutte le leghe insieme.
 */
export function Profilo(props: Props) {
  const [scheda, setScheda] = useState<Scheda | null>(null)
  const [apre, setApre] = useState<'nome' | 'password' | null>(null)
  const [nuovoNome, setNuovoNome] = useState('')
  const [passwordOra, setPasswordOra] = useState('')
  const [passwordNuova, setPasswordNuova] = useState('')
  const [errore, setErrore] = useState('')
  const [fatto, setFatto] = useState('')

  const ricarica = () => {
    void profilo().then(setScheda)
  }
  useEffect(ricarica, [])

  const azzera = () => {
    setNuovoNome('')
    setPasswordOra('')
    setPasswordNuova('')
    setErrore('')
  }

  const salvaNome = async () => {
    setErrore('')
    const esito = await cambiaNome(nuovoNome, passwordOra)
    if (esito.errore || !esito.nome) return setErrore(esito.errore ?? 'Non ha funzionato')
    props.onNome(esito.nome)
    setFatto(
      esito.legheAggiornate
        ? `Adesso sei ${esito.nome}, anche in ${esito.legheAggiornate} ${
            esito.legheAggiornate === 1 ? 'lega' : 'leghe'
          }`
        : `Adesso sei ${esito.nome}`,
    )
    setApre(null)
    azzera()
    ricarica()
  }

  const salvaPassword = async () => {
    setErrore('')
    const esito = await cambiaPassword(passwordOra, passwordNuova)
    if (esito.errore) return setErrore(esito.errore)
    setFatto('Password cambiata')
    setApre(null)
    azzera()
  }

  const chiudiAltri = async () => {
    setErrore('')
    const esito = await esciAltrove()
    if (esito.errore) return setErrore(esito.errore)
    setFatto(
      esito.chiuse ? `Chiusi ${esito.chiuse} accessi` : "Non c'era nessun altro accesso aperto",
    )
    ricarica()
  }

  const esciDavvero = async () => {
    await esci()
    props.onUscito()
  }

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Il tuo profilo</h2>
      </div>

      <section>
        <div className="gruppo sezione">
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">{scheda?.nome ?? '…'}</span>
              <span className="sotto-riga">
                {scheda ? `Nel club dal ${giorno(scheda.dal)}` : 'Un attimo…'}
                {scheda?.amministratore ? ' · amministri il club' : ''}
              </span>
            </span>
            <button className="mini" onClick={() => (setApre('nome'), azzera())}>
              Cambia
            </button>
          </div>

          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Password</span>
              <span className="sotto-riga">Non la conosce nessuno, nemmeno chi amministra</span>
            </span>
            <button className="mini" onClick={() => (setApre('password'), azzera())}>
              Cambia
            </button>
          </div>
        </div>
        <p className="nota">
          Il nome è quello che gli altri vedono in classifica, in chat e sulla maglia in campo.
          Cambiandolo si sposta anche dentro le leghe a cui sei iscritto.
        </p>
      </section>

      {apre === 'nome' && (
        <section>
          <div className="gruppo sezione">
            <label className="riga senza-pastiglia">
              <span className="etichetta-campo">Nuovo nome</span>
              <input
                className="campo-inline"
                value={nuovoNome}
                maxLength={24}
                autoCapitalize="words"
                autoCorrect="off"
                placeholder="Come vuoi farti chiamare"
                onChange={(e) => setNuovoNome(e.target.value)}
              />
            </label>
            <label className="riga senza-pastiglia">
              <span className="etichetta-campo">Password</span>
              <input
                className="campo-inline"
                type="password"
                value={passwordOra}
                placeholder="Quella di adesso"
                onChange={(e) => setPasswordOra(e.target.value)}
              />
            </label>
          </div>
          <button
            className="azione"
            disabled={nuovoNome.trim().length < 2 || passwordOra.length < 4}
            onClick={() => void salvaNome()}
          >
            Cambia nome
          </button>
        </section>
      )}

      {apre === 'password' && (
        <section>
          <div className="gruppo sezione">
            <label className="riga senza-pastiglia">
              <span className="etichetta-campo">Adesso</span>
              <input
                className="campo-inline"
                type="password"
                value={passwordOra}
                placeholder="La password di adesso"
                onChange={(e) => setPasswordOra(e.target.value)}
              />
            </label>
            <label className="riga senza-pastiglia">
              <span className="etichetta-campo">Nuova</span>
              <input
                className="campo-inline"
                type="password"
                value={passwordNuova}
                placeholder="Almeno 4 caratteri"
                onChange={(e) => setPasswordNuova(e.target.value)}
              />
            </label>
          </div>
          <button
            className="azione"
            disabled={passwordOra.length < 4 || passwordNuova.length < 4}
            onClick={() => void salvaPassword()}
          >
            Cambia password
          </button>
        </section>
      )}

      {errore && <p className="nota centrata errore">{errore}</p>}
      {fatto && !errore && <p className="nota centrata fatto">{fatto}</p>}

      <section>
        <h3 className="titolo-gruppo">Come stai messo</h3>
        <div className="gruppo sezione">
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Leghe</span>
              <span className="sotto-riga">
                {scheda?.leghe.length ? scheda.leghe.join(' · ') : 'Nessuna, per ora'}
              </span>
            </span>
            <span className="valore-semplice">{scheda?.leghe.length ?? 0}</span>
          </div>
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Chi hai fatto entrare</span>
              <span className="sotto-riga">
                {scheda ? `${scheda.invitiMandati} inviti creati` : ''}
              </span>
            </span>
            <span className="valore-semplice">{scheda?.invitiUsati ?? 0}</span>
          </div>
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Dispositivi collegati</span>
              <span className="sotto-riga">
                {(scheda?.accessiAttivi ?? 0) > 1
                  ? 'Sei entrato anche da qualche altra parte'
                  : 'Solo questo'}
              </span>
            </span>
            <span className="valore-semplice">{scheda?.accessiAttivi ?? 1}</span>
          </div>
        </div>
      </section>

      {(scheda?.accessiAttivi ?? 0) > 1 && (
        <button className="azione tenue" onClick={() => void chiudiAltri()}>
          Chiudi gli altri accessi
        </button>
      )}

      <button className="azione tenue" onClick={() => void esciDavvero()}>
        Esci da questo dispositivo
      </button>
    </div>
  )
}
