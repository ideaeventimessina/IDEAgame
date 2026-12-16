/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useState } from 'react'
import {
  caricaIndirizzo,
  creaInvito,
  indirizzoDaMandare,
  indirizzoDiversoDaQuestoSchermo,
  mieiInviti,
  testoInvitoClub,
  type Invito,
} from '../ui/sessione.ts'
import { copiaNegliAppunti } from '../ui/invito.ts'

interface Props {
  onChiudi: () => void
}

/**
 * Gli inviti.
 *
 * Ognuno ne ha pochi in mano, e se ne libera uno solo quando qualcuno entra:
 * è questo che tiene piccolo il club. Chi entra resta legato a chi lo ha fatto
 * entrare, e si vede.
 */
export function Inviti(props: Props) {
  const [inviti, setInviti] = useState<Invito[]>([])
  const [errore, setErrore] = useState('')
  const [copiato, setCopiato] = useState('')
  const [indirizzo, setIndirizzo] = useState(() => location.origin)
  const [daAltroSchermo, setDaAltroSchermo] = useState(false)

  const ricarica = () => {
    void mieiInviti().then(setInviti)
  }
  useEffect(() => {
    ricarica()
    // L'indirizzo da mettere nel messaggio lo sa il server, non questa pagina.
    void caricaIndirizzo().then(() => {
      setIndirizzo(indirizzoDaMandare())
      setDaAltroSchermo(indirizzoDiversoDaQuestoSchermo())
    })
  }, [])

  const nuovo = async () => {
    setErrore('')
    const esito = await creaInvito()
    if (esito.errore) setErrore(esito.errore)
    ricarica()
  }

  const copia = async (codice: string) => {
    if (await copiaNegliAppunti(testoInvitoClub(codice))) {
      setCopiato(codice)
      setTimeout(() => setCopiato(''), 2000)
    }
  }

  const liberi = inviti.filter((i) => !i.usatoDa)
  const usati = inviti.filter((i) => i.usatoDa)

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Inviti</h2>
      </div>

      {daAltroSchermo && (
        <p className="nota avviso-indirizzo">
          Stai guardando l'app da <b>{location.origin}</b>, che è un indirizzo tuo: agli
          altri non si apre. Nei messaggi qui sotto ci finisce quello giusto,{' '}
          <b>{indirizzo}</b>.
        </p>
      )}

      <section>
        <h3 className="titolo-gruppo">Da mandare</h3>
        <div className="gruppo sezione">
          {liberi.map((i) => (
            <div key={i.codice} className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="titolo-riga codice-invito">{i.codice}</span>
                <span className="sotto-riga">Vale una volta sola</span>
              </span>
              <span className="risposte">
                <a
                  className="mini si"
                  href={`https://wa.me/?text=${encodeURIComponent(testoInvitoClub(i.codice))}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  WhatsApp
                </a>
                <button className="mini no" onClick={() => void copia(i.codice)}>
                  {copiato === i.codice ? 'Copiato' : 'Copia'}
                </button>
              </span>
            </div>
          ))}
          {liberi.length === 0 && (
            <div className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="sotto-riga">Nessun invito pronto</span>
              </span>
            </div>
          )}
        </div>
        <p className="nota">
          Ne puoi tenere pochi in giro alla volta. Quando qualcuno entra col tuo codice se
          ne libera uno. Il messaggio manda a <b>{indirizzo}</b>.
        </p>
      </section>

      <button className="azione" onClick={() => void nuovo()}>
        Crea un invito
      </button>
      {errore && <p className="nota centrata errore">{errore}</p>}

      {usati.length > 0 && (
        <section>
          <h3 className="titolo-gruppo">Chi hai fatto entrare</h3>
          <div className="gruppo sezione">
            {usati.map((i) => (
              <div key={i.codice} className="riga senza-pastiglia">
                <span className="principale-riga">
                  <span className="titolo-riga">{i.usatoDa}</span>
                  <span className="sotto-riga">con {i.codice}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
