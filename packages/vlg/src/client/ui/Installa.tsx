/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useState } from 'react'
import {
  giaInstallata,
  installa,
  installazioneConUnTocco,
  suIPhone,
} from './installazione.ts'
import { Icona } from './Icona.tsx'

/**
 * «Metti VLG sulla schermata Home».
 *
 * Compare subito dopo il primo ingresso e sparisce per sempre quando l'app è
 * installata — oppure quando la si manda via, perché un invito che torna ogni
 * volta smette di essere un invito e diventa un fastidio.
 *
 * Il testo cambia secondo il telefono, e non per gentilezza: **su iPhone
 * nessuno può installare un'app dal codice**. Safari non espone niente del
 * genere, quindi l'unica strada onesta è dire i due passaggi con le parole
 * esatte che si leggono sullo schermo. Su Android invece il tocco installa
 * davvero, e allora il pulsante fa quello che promette.
 *
 * Perché ci teniamo: **su iPhone le notifiche esistono solo dentro un'app
 * installata**. Finché VLG è una pagina aperta in Safari, non c'è modo di
 * dirti che il mercato ha aperto o che un amico è sceso in campo.
 */

const MANDATA_VIA = 'vlg-installa-via'

export function Installa() {
  const [via, setVia] = useState(() => localStorage.getItem(MANDATA_VIA) === 'si')
  const [aperta, setAperta] = useState(false)

  if (via || giaInstallata()) return null

  const iPhone = suIPhone()
  const unTocco = installazioneConUnTocco()
  // Su un desktop senza installazione disponibile non ha senso proporla.
  if (!iPhone && !unTocco) return null

  const manda = () => {
    localStorage.setItem(MANDATA_VIA, 'si')
    setVia(true)
  }

  const tocca = async () => {
    if (unTocco) {
      const fatto = await installa()
      if (fatto) setVia(true)
      return
    }
    setAperta((x) => !x)
  }

  return (
    <div className="installa">
      <button className="installa-testa" onClick={tocca}>
        <span className="installa-icona">
          <Icona nome="pallone" />
        </span>
        <span className="installa-cosa">
          <b>Metti VLG sul telefono</b>
          <small>
            {unTocco
              ? "Si apre come un'app, e può avvisarti"
              : 'Serve per ricevere gli avvisi del mercato e delle partite'}
          </small>
        </span>
        <span className="installa-freccia">{unTocco ? '›' : aperta ? '⌃' : '⌄'}</span>
      </button>

      {aperta && !unTocco && (
        <div className="installa-passi">
          <p>
            <b>1.</b> Tocca <b>Condividi</b> in basso — il quadrato con la freccia che
            esce.
          </p>
          <p>
            <b>2.</b> Scorri e scegli <b>Aggiungi alla schermata Home</b>.
          </p>
          <p className="installa-perche">
            Da lì VLG si apre a schermo intero come un'app. È anche l'unico modo per
            ricevere gli avvisi: su iPhone le notifiche funzionano solo così, e non è
            una nostra scelta.
          </p>
          <button className="installa-via" onClick={manda}>
            Non mostrarmelo più
          </button>
        </div>
      )}
    </div>
  )
}
