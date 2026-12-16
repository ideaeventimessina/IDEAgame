/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { ascoltaInstallazione, registraServiceWorker } from './ui/installazione.ts'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  formazioneDemo,
  sostituisciListone,
  type Cartellino,
  type OrigineListone,
} from '@shared/dati/serieA.ts'
import type { Schierato } from '@shared/sim/types.ts'
import { formazioneAutomatica } from '@shared/lega/formazione.ts'
import { impostaIndisponibili, type Fermo } from '@shared/dati/indisponibili.ts'
import { leggiFormazione, leggiRosa, salvaFormazione } from './ui/rosa.ts'
import { Home } from './screens/Home.tsx'
import { Formazione } from './screens/Formazione.tsx'
import { Partita } from './screens/Partita.tsx'
import { Lobby } from './screens/Lobby.tsx'
import { PartitaRete } from './screens/PartitaRete.tsx'
import { IngressoAsta } from './screens/IngressoAsta.tsx'
import { Asta } from './screens/Asta.tsx'
import { Classifica } from './screens/Classifica.tsx'
import { Mercato } from './screens/Mercato.tsx'
import { Accesso } from './screens/Accesso.tsx'
import { Inviti } from './screens/Inviti.tsx'
import { Soci } from './screens/Soci.tsx'
import { Profilo } from './screens/Profilo.tsx'
import { Tribuna } from './screens/Tribuna.tsx'
import { Vetrina } from './screens/Vetrina.tsx'
import { chiSono, type Identita } from './ui/sessione.ts'
import './ui/stili.css'

type Schermata =
  | 'home'
  | 'formazione'
  | 'partita'
  | 'lobby'
  | 'rete'
  | 'ingresso-asta'
  | 'asta'
  | 'classifica'
  | 'mercato'
  | 'inviti'
  | 'soci'
  | 'profilo'
  | 'tribuna'
  | 'vetrina'

function App() {
  /**
   * Chi sei. Lo dice il server, non il telefono: all'avvio si chiede se la
   * sessione vale ancora, e finché non si sa non si mostra niente.
   */
  const [identita, setIdentita] = useState<Identita | null>(null)
  const [verificato, setVerificato] = useState(false)

  useEffect(() => {
    void chiSono().then((chi) => {
      setIdentita(chi)
      setVerificato(true)
    })
  }, [])

  const io = identita?.nome ?? ''

  const [schermata, setSchermata] = useState<Schermata>('home')
  /** La partita che si sta guardando dalla tribuna. */
  const [guardando, setGuardando] = useState<string | null>(null)

  // La rosa vinta all'asta, se c'è: da lì si sceglie chi scende in campo.
  const [rosa, setRosa] = useState<Cartellino[] | null>(() => leggiRosa()?.rosa ?? null)

  const [formazione, setFormazione] = useState<Schierato[]>(() => {
    const salvata = leggiFormazione()
    if (salvata) return salvata
    const miei = leggiRosa()?.rosa
    return miei ? formazioneAutomatica(miei) : formazioneDemo(0)
  })
  /**
   * Con quale squadra si gioca: quella vinta all'asta (le partite contano) o una
   * formazione libera pescata da tutta la Serie A (amichevole).
   */
  const [modalita, setModalita] = useState<'rosa' | 'libera'>(() =>
    (localStorage.getItem('vlg.modalita') as 'rosa' | 'libera' | null) ??
    (leggiRosa() ? 'rosa' : 'libera'),
  )
  const cambiaModalita = (m: 'rosa' | 'libera') => {
    localStorage.setItem('vlg.modalita', m)
    setModalita(m)
  }
  const conRosa = rosa !== null && modalita === 'rosa'

  const [seme, setSeme] = useState(1)
  const [sfida, setSfida] = useState<{ codice: string; nome: string } | null>(null)
  const [lega, setLega] = useState<{ lega: string; nome: string } | null>(null)

  if (!verificato) return <div className="schermata" />
  if (!identita) {
    return <Accesso onEntrato={(nome, amministratore) => setIdentita({ nome, amministratore })} />
  }

  if (schermata === 'soci') {
    return <Soci onChiudi={() => setSchermata('home')} />
  }

  if (schermata === 'vetrina') {
    return <Vetrina rosa={rosa} onChiudi={() => setSchermata('home')} />
  }

  if (schermata === 'profilo') {
    return (
      <Profilo
        onChiudi={() => setSchermata('home')}
        onNome={(nome) => setIdentita({ nome, amministratore: identita.amministratore })}
        onUscito={() => {
          setIdentita(null)
          setSchermata('home')
        }}
      />
    )
  }

  if (schermata === 'formazione') {
    return (
      <Formazione
        rosa={conRosa ? rosa : null}
        formazione={formazione}
        onCambia={(f) => {
          setFormazione(f)
          salvaFormazione(f.map((s) => s.id))
        }}
        onChiudi={() => setSchermata('home')}
      />
    )
  }

  if (schermata === 'partita') {
    return (
      <Partita
        key={seme}
        formazioneCasa={formazione}
        formazioneOspite={formazioneDemo(3)}
        nomeCasa="TU"
        nomeOspite="AVVERSARIO"
        controllo={['umano', 'cpu']}
        seme={seme}
        durataTempoSec={90}
        onFine={() => {}}
        onEsci={() => {
          setSeme((s) => s + 1)
          setSchermata('home')
        }}
      />
    )
  }

  if (schermata === 'lobby') {
    return (
      <Lobby
        io={io}
        modalita={modalita}
        haRosa={rosa !== null}
        onModalita={cambiaModalita}
        onGioca={(codice, nome) => {
          setSfida({ codice, nome })
          setSchermata('rete')
        }}
        onChiudi={() => setSchermata('home')}
      />
    )
  }

  if (schermata === 'rete' && sfida) {
    return (
      <PartitaRete
        key={sfida.codice}
        codice={sfida.codice}
        nome={sfida.nome}
        formazione={formazione}
        conteggia={conRosa}
        onEsci={() => {
          setSfida(null)
          setSchermata('home')
        }}
      />
    )
  }

  if (schermata === 'ingresso-asta') {
    return (
      <IngressoAsta
        io={io}
        onEntra={(l, n) => {
          setLega({ lega: l, nome: n })
          setSchermata('asta')
        }}
        onChiudi={() => setSchermata('home')}
      />
    )
  }

  if (schermata === 'asta' && lega) {
    return (
      <Asta
        key={lega.lega}
        lega={lega.lega}
        nome={lega.nome}
        onRosa={(miei) => {
          setRosa(miei)
          // Appena arriva la rosa si propone una formazione sensata, una volta sola.
          if (!leggiFormazione() && miei.length >= 4) {
            const f = formazioneAutomatica(miei)
            setFormazione(f)
            salvaFormazione(f.map((s) => s.id))
          }
        }}
        onChiudi={() => setSchermata('home')}
      />
    )
  }

  if (schermata === 'tribuna' && guardando) {
    return <Tribuna codice={guardando} onEsci={() => setSchermata('home')} />
  }

  if (schermata === 'inviti') {
    return <Inviti onChiudi={() => setSchermata('home')} />
  }

  if (schermata === 'mercato') {
    return (
      <Mercato
        lega={localStorage.getItem('vlg.lega') ?? ''}
        nome={io}
        onChiudi={() => setSchermata('home')}
      />
    )
  }

  if (schermata === 'classifica') {
    return (
      <Classifica
        lega={localStorage.getItem('vlg.lega') ?? ''}
        io={io}
        onChiudi={() => setSchermata('home')}
      />
    )
  }

  return (
    <Home
      formazione={formazione}
      lega={localStorage.getItem('vlg.lega')}
      io={io}
      onApriClassifica={() => setSchermata('classifica')}
      onApriMercato={() => setSchermata('mercato')}
      onCalcioDInizio={(codice) => {
        // Si scende in campo con la propria rosa: è una partita di campionato.
        cambiaModalita('rosa')
        setSfida({ codice, nome: io })
        setSchermata('rete')
      }}
      conRosa={conRosa}
      onGioca={() => setSchermata('partita')}
      onApriFormazione={() => setSchermata('formazione')}
      onGiocaOnline={() => setSchermata('lobby')}
      onApriAsta={() => setSchermata('ingresso-asta')}
      onApriInviti={() => setSchermata('inviti')}
      onApriProfilo={() => setSchermata('profilo')}
      onApriVetrina={() => setSchermata('vetrina')}
      onGuarda={(codice) => {
        setGuardando(codice)
        setSchermata('tribuna')
      }}
      amministratore={identita.amministratore}
      onApriSoci={() => setSchermata('soci')}
    />
  )
}

/**
 * Prima di disegnare qualunque cosa si chiede al server quale listone sta usando.
 * Se il server ha quello scaricato dal provider e il telefono no, i due
 * parlerebbero di calciatori diversi: le rose salvate non si risolverebbero e
 * l'asta manderebbe id che il server non conosce.
 */
async function allineaListone(): Promise<void> {
  try {
    const risposta = await fetch('/api/listone')
    if (!risposta.ok) return
    const dati = (await risposta.json()) as {
      origine: OrigineListone
      calciatori: Cartellino[]
      indisponibili?: Array<[string, Fermo]>
      indisponibiliDal?: string | null
    }
    if (Array.isArray(dati.calciatori) && dati.calciatori.length > 0) {
      sostituisciListone(dati.calciatori, dati.origine)
    }
    if (Array.isArray(dati.indisponibili)) {
      impostaIndisponibili(new Map(dati.indisponibili), dati.indisponibiliDal ?? '')
    }
  } catch {
    // Server irraggiungibile: si gioca col listone che il client ha già dentro.
  }
}

const radice = document.getElementById('root')
if (!radice) throw new Error('Manca #root')

allineaListone().then(() => {
  createRoot(radice).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})

/*
  L'app installabile.

  Vanno accese **prima** di disegnare: l'occasione di installare arriva da
  Chrome pochi istanti dopo il caricamento, e se nessuno sta ascoltando in quel
  momento se ne va e non torna più.
*/
ascoltaInstallazione()
registraServiceWorker()
