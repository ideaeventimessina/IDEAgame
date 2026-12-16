/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useState } from 'react'
import { Installa } from '../ui/Installa.tsx'
import type { Schierato } from '@shared/sim/types.ts'
import { formattaAttesa, statoGiornata, type StatoGiornata } from '@shared/lega/giornata.ts'
import { codicePartita } from '@shared/lega/calendario.ts'
import { ORIGINE } from '@shared/dati/serieA.ts'
import { Campetto } from '../ui/Campetto.tsx'
import { Pastiglia } from '../ui/Icona.tsx'
import { Logo } from '../ui/Logo.tsx'
import { usaLega } from './Classifica.tsx'
import { qualitaScelta, salvaQualita, stadioPossibile, type Qualita } from '../match/motore.ts'

/** Una partita che si sta giocando adesso, come la racconta il server. */
interface PartitaViva {
  id: string
  nomi: [string, string] | null
  gol: [number, number]
  spettatori: number
  avviata: boolean
}

interface Props {
  formazione: Schierato[]
  /** true se la rosa arriva da un'asta vera. */
  conRosa: boolean
  onGioca: () => void
  onApriFormazione: () => void
  onGiocaOnline: () => void
  onApriAsta: () => void
  onApriClassifica: () => void
  onApriMercato: () => void
  onApriInviti: () => void
  onApriProfilo: () => void
  onApriVetrina: () => void
  /** Va in tribuna a guardare la partita di qualcun altro. */
  onGuarda: (codice: string) => void
  /** Vero solo per chi ha aperto il club. */
  amministratore: boolean
  onApriSoci: () => void
  /** Entra nella partita di giornata, con il codice calcolato dal calendario. */
  onCalcioDInizio: (codice: string) => void
  /** Lega e nome salvati, per sapere come stai messo. */
  lega: string | null
  io: string
}

export function Home(props: Props) {
  const [giornata, setGiornata] = useState<StatoGiornata>(() => statoGiornata(new Date()))
  const [qualita, setQualita] = useState<Qualita>(() => qualitaScelta())
  /**
   * Lo stato sopravvive alle pubblicazioni?
   *
   * Se no, e c'è già qualcosa da perdere, chi amministra deve vederlo **ogni
   * volta che apre l'app** — non nascosto in una schermata che si visita una
   * volta al mese. Un archivio spento non fa rumore da solo: si scopre il
   * giorno in cui servirebbe.
   */
  const [archivioSpento, setArchivioSpento] = useState(false)
  /** Quando è stata presa l'ultima istantanea che viaggia col codice. */
  const [istantanea, setIstantanea] = useState<string | null>(null)

  /**
   * Le partite che si stanno giocando adesso.
   *
   * Si ricontrolla ogni dieci secondi. Non è una lista che deve essere
   * istantanea — una partita dura sei minuti — e chiedere più spesso vorrebbe
   * dire svegliare il server per niente mentre qualcuno sta giocando.
   */
  const [partiteVive, setPartiteVive] = useState<PartitaViva[]>([])

  /*
    Chi sta giocando in questo momento.

    Dieci secondi fra un controllo e l'altro: una partita dura sei minuti,
    quindi non serve saperlo all'istante, e chiedere più spesso vorrebbe dire
    svegliare il server mentre qualcuno ci sta giocando davvero.
  */
  useEffect(() => {
    let vivo = true
    const chiedi = () => {
      void fetch('/api/stanze')
        .then((r) => r.json())
        .then((d: { partite?: PartitaViva[] }) => {
          if (!vivo) return
          setPartiteVive((d.partite ?? []).filter((x) => x.avviata && x.nomi))
        })
        .catch(() => undefined)
    }
    chiedi()
    const t = setInterval(chiedi, 10_000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (!props.amministratore) return
    void fetch('/api/salute')
      .then((r) => r.json())
      .then((d) => {
        setArchivioSpento(!d?.archivio?.attivo || d?.archivio?.rotto === true)
        setIstantanea(d?.memoria?.istantanea?.fatta ?? null)
      })
      .catch(() => setArchivioSpento(false))
  }, [props.amministratore])

  useEffect(() => {
    const t = setInterval(() => setGiornata(statoGiornata(new Date())), 1000)
    return () => clearInterval(t)
  }, [])

  const inCorso = giornata.corrente !== null
  const dati = usaLega(props.lega)

  const mia = dati?.classifica.find(
    (r) => r.allenatore.trim().toLowerCase() === props.io.trim().toLowerCase(),
  )
  const posto = mia ? dati!.classifica.indexOf(mia) + 1 : null

  // Con chi giochi oggi: si legge dal calendario della lega.
  // Il ciclo giornaliero esiste solo dopo la prima asta: prima non ci sono rose
  // da schierare, e mostrare orari e mercato sarebbe una promessa vuota.
  const stagione = dati?.stagioneAperta === true

  const sfidaOggi = dati?.giornata?.partite.find(
    (p) =>
      p.casa.trim().toLowerCase() === props.io.trim().toLowerCase() ||
      p.ospite.trim().toLowerCase() === props.io.trim().toLowerCase(),
  )
  const avversario = sfidaOggi
    ? sfidaOggi.casa.trim().toLowerCase() === props.io.trim().toLowerCase()
      ? sfidaOggi.ospite
      : sfidaOggi.casa
    : null

  return (
    <div className="schermata casa">
      <header className="testata">
        <Logo dimensione={52} />
        <div>
          <p className="marchio">VLG</p>
          <h1 className="titolo-grande">Verso la Gloria</h1>
        </div>
      </header>

      {/* La squadra, vista dall'alto: la cosa che vuoi vedere aprendo il gioco. */}
      <section className="blocco-squadra">
        <Campetto formazione={props.formazione} onTocca={props.onApriFormazione} />
        <div className="sotto-campetto">
          <span>
            {props.conRosa ? 'La tua squadra' : 'Formazione libera'} · un portiere e tre
            di movimento
          </span>
          <button className="collegamento" onClick={props.onApriFormazione}>
            Cambia
          </button>
        </div>
      </section>

      {/* Con chi giochi oggi, se la lega l'ha già stabilito. */}
      {stagione && avversario && (
        <div className="sfida-oggi">
          <span className="etichetta-sfida">Oggi affronti</span>
          <span className="nome-sfida">{avversario}</span>
        </div>
      )}

      {/* Alle 18:00 si scende in campo tutti insieme: il codice della partita lo
          calcolano i due telefoni da soli, dal calendario. */}
      {stagione && avversario && giornata.fase === 'in_campo' && sfidaOggi ? (
        <button
          className="azione grande"
          onClick={() =>
            props.onCalcioDInizio(
              codicePartita(
                props.lega!,
                (dati?.giornateGiocate ?? 0) + 1,
                sfidaOggi.casa,
                sfidaOggi.ospite,
              ),
            )
          }
        >
          Calcio d'inizio · entra in campo
        </button>
      ) : (
        <button className="azione grande" onClick={props.onGiocaOnline}>
          {stagione && avversario ? `Sfida ${avversario}` : 'Gioca contro un amico'}
        </button>
      )}

      {/* Il mercato, nella sua finestra. */}
      {stagione && (
        <button
          className={`azione ${giornata.fase === 'mercato' ? '' : 'tenue'}`}
          onClick={props.onApriMercato}
        >
          {giornata.fase === 'mercato' ? 'Mercato aperto · tratta adesso' : 'Mercato'}
        </button>
      )}

      <div className="due-colonne">
        <button className="riquadro-azione" onClick={props.onGioca}>
          <Pastiglia nome="allenamento" colore="#8e8e93" />
          <span className="titolo-riquadro">Allenamento</span>
          <span className="sotto-riquadro">Contro il computer</span>
        </button>
        <button className="riquadro-azione" onClick={props.onApriAsta}>
          <Pastiglia nome="mercato" colore="#ff9f0a" />
          <span className="titolo-riquadro">Asta</span>
          <span className="sotto-riquadro">1000 crediti</span>
        </button>
      </div>

      {/* Come stai messo in classifica. */}
      {mia && posto !== null && (
        <button className="striscia-giornata classifica-scorciatoia" onClick={props.onApriClassifica}>
          <span className="posizione">{posto}º</span>
          <span className="cosa">
            {mia.punti} {mia.punti === 1 ? 'punto' : 'punti'} · {mia.giocate} giocate
          </span>
          <span className="quando">Classifica ›</span>
        </button>
      )}
      {!mia && props.lega && (
        <button className="striscia-giornata classifica-scorciatoia" onClick={props.onApriClassifica}>
          <span className="puntino" />
          <span className="cosa">Classifica {props.lega}</span>
          <span className="quando">›</span>
        </button>
      )}

      {/* Il ritmo della lega: una riga, non una tabella. Solo a stagione aperta. */}
      {stagione && (
      <div className="striscia-giornata">
        <span className={`puntino ${inCorso ? 'acceso' : ''}`} />
        <span className="cosa">
          {inCorso ? giornata.corrente!.titolo : `Poi: ${giornata.prossima.titolo}`}
        </span>
        <span className="quando">
          {inCorso ? 'in corso' : formattaAttesa(giornata.secondiAllaProssima)}
        </span>
      </div>
      )}

      {/* Prima dell'asta si spiega cosa manca, invece di mostrare orari finti. */}
      {props.lega && dati && !stagione && (
        <div className="striscia-giornata">
          <span className="puntino" />
          <span className="cosa">
            {dati.aperturaAsta
              ? "La stagione comincia dopo l'asta"
              : "Fissa l'asta per far partire la stagione"}
          </span>
          <span className="quando">
            {dati.aperturaAsta ? formattaAttesa((dati.aperturaAsta - Date.now()) / 1000) : '—'}
          </span>
        </div>
      )}

      <Installa />

      <button className="striscia-giornata classifica-scorciatoia" onClick={props.onApriInviti}>
        <span className="puntino" />
        <span className="cosa">Invita un amico nel club</span>
        <span className="quando">›</span>
      </button>

      <button className="striscia-giornata classifica-scorciatoia" onClick={props.onApriProfilo}>
        <span className="puntino" />
        <span className="cosa">{props.io}</span>
        <span className="quando">Profilo ›</span>
      </button>

      {/*
        L'avviso dice due cose diverse a seconda di cosa c'è davvero sotto, e la
        differenza conta: senza niente si riparte da zero, con l'istantanea si
        riparte da lì. Dire "non è al sicuro" quando invece una rete c'è
        insegnerebbe a ignorare l'avviso, che è il modo più veloce per farsi
        trovare impreparati il giorno in cui è vero.
      */}
      {partiteVive.length > 0 && (
        <div className="in-corso">
          <p className="in-corso-titolo">
            <span className="puntino-vivo" />
            {partiteVive.length === 1 ? 'Si sta giocando' : 'Si sta giocando adesso'}
          </p>
          {partiteVive.map((p) => (
            <button key={p.id} className="partita-viva" onClick={() => props.onGuarda(p.id)}>
              <span className="chi">{p.nomi ? p.nomi.join(' – ') : p.id}</span>
              <span className="come">
                {p.gol[0]}–{p.gol[1]}
                {p.spettatori > 0 && <i> · {p.spettatori} in tribuna</i>}
              </span>
              <span className="vai">Guarda ›</span>
            </button>
          ))}
        </div>
      )}

      {props.amministratore && archivioSpento && (
        <button className="avviso-forte" onClick={props.onApriSoci}>
          <b>{istantanea ? 'La memoria è ferma a prima' : 'Lo stato non è al sicuro'}</b>
          <span>
            {istantanea
              ? `Alla prossima pubblicazione si riparte dall'istantanea del ${new Date(istantanea).toLocaleDateString('it-IT')}: quello che è successo dopo si perde. Tocca qui per scaricare una copia.`
              : 'Utenti, leghe e aste vivono solo su questa macchina: la prossima pubblicazione li cancella. Tocca qui per scaricare una copia.'}
          </span>
        </button>
      )}

      {props.amministratore && (
        <button className="striscia-giornata classifica-scorciatoia" onClick={props.onApriSoci}>
          <span className="puntino" />
          <span className="cosa">Soci del club</span>
          <span className="quando">›</span>
        </button>
      )}

      <button className="striscia-giornata classifica-scorciatoia" onClick={props.onApriVetrina}>
        <span className="puntino" />
        <span className="cosa">Guarda un calciatore da vicino</span>
        <span className="quando">›</span>
      </button>

      {/*
        La grafica si sceglie qui, prima di scendere in campo: il canvas non si
        può convertire da 2D a WebGL a partita in corso.
      */}
      {stadioPossibile() && (
        <button
          className="striscia-giornata classifica-scorciatoia"
          onClick={() => {
            const nuova: Qualita = qualita === 'stadio' ? 'essenziale' : 'stadio'
            salvaQualita(nuova)
            setQualita(nuova)
          }}
        >
          <span className="puntino acceso" />
          <span className="cosa">
            Grafica · {qualita === 'stadio' ? 'Stadio' : 'Essenziale'}
          </span>
          <span className="quando">{qualita === 'stadio' ? 'Alleggerisci' : 'Accendi il 3D'} ›</span>
        </button>
      )}

      <p className="nota centrata piccolissima">
        {ORIGINE.fonte === 'provider'
          ? `Calciatori aggiornati al ${new Date(ORIGINE.aggiornato!).toLocaleDateString('it-IT')}`
          : 'Calciatori da listone di riserva'}
      </p>
    </div>
  )
}
