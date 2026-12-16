/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react'
import { DT, TICK_HZ } from '@shared/sim/constants.ts'
import { creaPartita } from '@shared/sim/stato.ts'
import type { Schierato, TeamId } from '@shared/sim/types.ts'
import { decodificaInput } from '@shared/rete/protocollo.ts'
import type { DalServer } from '@shared/rete/protocollo.ts'
import { Predittore } from '@shared/rete/predizione.ts'
import { Regia } from '../match/regia.ts'
import { creaMotore, qualitaScelta, type MotoreGrafico } from '../match/motore.ts'
import { Controlli } from '../match/controlli.ts'
import { Connessione } from '../rete/connessione.ts'
import { Icona } from '../ui/Icona.tsx'
import { ricaricaSePaginaVecchia, versioniDaccordo } from '../ui/versione.ts'
import { copiaNegliAppunti, linkWhatsApp, testoInvito } from '../ui/invito.ts'

interface Props {
  codice: string
  nome: string
  formazione: Schierato[]
  /** Falso in amichevole con formazione libera: il risultato non conta. */
  conteggia: boolean
  onEsci: () => void
}

type Fase = 'connessione' | 'attesa' | 'gioco' | 'fine' | 'errore'

/** Quanti tick di simulazione al massimo in un fotogramma, per non inchiodare il telefono. */
const MAX_TICK_PER_FOTOGRAMMA = 8

interface Hud {
  gol: [number, number]
  secondi: number
  tempo: number
  ping: number
  rigiocati: number
}

function mmss(secondi: number): string {
  const m = Math.floor(Math.max(0, secondi) / 60)
  const s = Math.floor(Math.max(0, secondi) % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function PartitaRete(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const zonaRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLDivElement>(null)
  const pomelloRef = useRef<HTMLDivElement>(null)
  const bottoneARef = useRef<HTMLButtonElement>(null)
  const bottoneBRef = useRef<HTMLButtonElement>(null)
  const bottoneCRef = useRef<HTMLButtonElement>(null)

  const [fase, setFase] = useState<Fase>('connessione')
  const [collegato, setCollegato] = useState(false)
  const [copiato, setCopiato] = useState(false)
  const [messaggio, setMessaggio] = useState('Collegamento al campo…')
  /** Secondi che mancano alla sconfitta a tavolino per essere rimasto fermo. */
  const [fermo, setFermo] = useState<number | null>(null)
  const [nomi, setNomi] = useState<[string, string]>(['CASA', 'OSPITE'])
  const [mioTeam, setMioTeam] = useState<TeamId>(0)
  const [esito, setEsito] = useState<{
    gol: [number, number]
    motivo: string
    premio?: { punti: number; crediti: number }
  } | null>(null)
  const [hud, setHud] = useState<Hud>({
    gol: [0, 0],
    secondi: 0,
    tempo: 1,
    ping: 0,
    rigiocati: 0,
  })

  useEffect(() => {
    const canvas = canvasRef.current
    const zona = zonaRef.current
    const base = baseRef.current
    const pomello = pomelloRef.current
    const bottoneA = bottoneARef.current
    const bottoneB = bottoneBRef.current
    const bottoneC = bottoneCRef.current
    if (!canvas || !zona || !base || !pomello || !bottoneA || !bottoneB || !bottoneC) return

    const controlli = new Controlli({ zona, base, pomello, bottoneA, bottoneB, bottoneC })

    let motore: MotoreGrafico | null = null
    let regia: Regia | null = null
    let vivo = true
    void creaMotore(canvas, qualitaScelta()).then((m) => {
      if (!vivo) {
        m.motore.distruggi()
        return
      }
      motore = m.motore
    })

    let predittore: Predittore | null = null
    let team: TeamId = 0
    let inGioco = false

    const connessione = new Connessione(
      (m) => gestisci(m),
      (aperta) => setCollegato(aperta),
    )
    // La lega si dichiara solo giocando con la rosa vinta all'asta: con una
    // formazione libera sarebbe ingiusto assegnare punti.
    connessione.entra(
      props.codice,
      props.nome,
      props.formazione,
      props.conteggia ? localStorage.getItem('vlg.lega') : null,
    )

    function gestisci(m: DalServer): void {
      switch (m.t) {
        case 'benvenuto': {
          versioniDaccordo()
          team = m.team
          setMioTeam(m.team)
          setNomi(m.nomi)
          const stato = creaPartita({
            formazioni: m.formazioni,
            controllo: ['umano', 'umano'],
            seme: m.seme,
            durataTempoSec: m.durataTempoSec,
          })
          predittore = new Predittore(stato, m.team)
          regia = new Regia(stato)
          break
        }
        case 'attesa':
          setMessaggio(m.messaggio)
          setFase('attesa')
          break
        case 'via':
          inGioco = true
          setFase('gioco')
          break
        case 'snap':
          predittore?.riconcilia(m.ack, decodificaInput(m.avv), m.s)
          break
        case 'fermo':
          setFermo(m.secondi > 0 ? m.secondi : null)
          break
        case 'avversario':
          setMessaggio(
            m.presente
              ? 'Il tuo avversario è rientrato.'
              : `Avversario scollegato: ha ${m.secondiPerRientrare}s per rientrare, poi è forfait.`,
          )
          break
        case 'fine':
          inGioco = false
          setEsito({ gol: m.gol, motivo: m.motivo, ...(m.premio ? { premio: m.premio } : {}) })
          setFase('fine')
          break
        case 'errore':
          // Se è solo che la pagina è rimasta indietro, si ricarica da sola
          // invece di mettere un cartello davanti alla partita.
          if (ricaricaSePaginaVecchia(m.messaggio)) break
          setMessaggio(m.messaggio)
          setFase('errore')
          break
        default:
          break
      }
    }

    const onResize = () => motore?.ridimensiona()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)

    let rafId = 0
    let ultimo = performance.now()
    let accumulatore = 0
    let frame = 0

    const ciclo = (ora: number) => {
      rafId = requestAnimationFrame(ciclo)
      const delta = Math.min((ora - ultimo) / 1000, 0.25)
      ultimo = ora

      const p = predittore
      // Finché non c'è una partita non si accumula tempo: chi crea la stanza
      // aspetta anche un minuto, e ritrovarsi un minuto di tick da smaltire
      // tutto insieme al calcio d'inizio significa telefono bloccato.
      if (!p) return
      accumulatore += delta

      const verticale = canvas.clientHeight > canvas.clientWidth
      const specchio = team === 1
      // Tetto ai tick per fotogramma: se restiamo indietro (schermo spento,
      // app in secondo piano) si molla il passato, tanto il server ci corregge.
      let passi = 0
      while (accumulatore >= DT && passi < MAX_TICK_PER_FOTOGRAMMA) {
        regia?.registra(p.stato)
        const mio = controlli.leggi(verticale, specchio)
        p.avanza(mio)
        if (inGioco) connessione.inviaInput(mio)
        accumulatore -= DT
        passi++
      }
      if (accumulatore > DT * MAX_TICK_PER_FOTOGRAMMA) accumulatore = 0

      if (regia && motore) {
        regia.aggiorna(delta, p.stato.fase !== 'in_gioco')
        motore.effetti(regia.raccogliEffetti())
        motore.disegna(regia.fotogramma(p.stato, accumulatore / DT), { miaSquadra: team })
      }

      if (++frame % 6 === 0) {
        setHud({
          gol: [p.stato.gol[0], p.stato.gol[1]],
          secondi: p.stato.tickRimanenti / TICK_HZ,
          tempo: p.stato.tempo,
          ping: connessione.ping,
          rigiocati: p.tickRigiocati,
        })
      }
    }
    rafId = requestAnimationFrame(ciclo)

    return () => {
      vivo = false
      cancelAnimationFrame(rafId)
      controlli.distruggi()
      motore?.distruggi()
      connessione.chiudi()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
    // La partita si allaccia una volta sola.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const mioGol = hud.gol[mioTeam]
  const suoGol = hud.gol[mioTeam === 0 ? 1 : 0]

  const copiaInvito = async () => {
    const riuscito = await copiaNegliAppunti(testoInvito(props.codice))
    if (!riuscito) return
    setCopiato(true)
    setTimeout(() => setCopiato(false), 2000)
  }

  return (
    <div className="partita">
      <canvas ref={canvasRef} className="campo" />

      <div className="punteggio">
        <span className="sigla casa">{nomi[0]}</span>
        <span className="cifre">
          {hud.gol[0]}<i>–</i>{hud.gol[1]}
        </span>
        <span className="sigla">{nomi[1]}</span>
        <span className="tempo">
          {mmss(hud.secondi)} · {hud.tempo}º
        </span>
      </div>

      <div className="rete-stato">
        <span className={`spia ${hud.ping > 180 ? 'alta' : hud.ping > 80 ? 'media' : ''}`} />
        {hud.ping} ms
      </div>

      {fermo !== null && fase === 'gioco' && (
        <div className="sveglia">
          <b>Sei fermo</b>
          <span className="conto">{fermo}</span>
          <small>Muoviti o la partita è persa a tavolino</small>
        </div>
      )}

      {fase === 'gioco' && collegato && (
        <div className="legenda">
          <span>
            <b>Tira</b>: tira, contrasta, salta di testa
          </span>
          <span>
            <b>Passa</b>: passa, pressa
          </span>
          <span>
            <b>Scivola</b>: scivolata, testa, rovesciata
          </span>
        </div>
      )}

      {fase !== 'fine' && (!collegato || fase !== 'gioco') && (
        <div className="velo">
          {(!collegato || fase === 'attesa') && <span className="cerchio-attesa" />}
          <p className="messaggio">
            {!collegato ? 'Sto rientrando in campo' : messaggio}
          </p>

          {fase === 'attesa' && collegato && (
            <>
              <div className="codice-grande">
                <span className="etichetta">Codice partita</span>
                <b>{props.codice}</b>
              </div>

              <div className="invito">
                <a
                  className="azione"
                  href={linkWhatsApp(props.codice)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icona nome="messaggio" />
                  Manda il codice su WhatsApp
                </a>
                <button className="azione testo" onClick={copiaInvito}>
                  <Icona nome="copia" />
                  {copiato ? 'Copiato' : 'Copia invito'}
                </button>
              </div>

              <p className="spiega">
                Puoi uscire dall'app per mandarlo: quando torni, rientri da solo.
              </p>
            </>
          )}

          {fase === 'errore' && (
            <button className="azione" onClick={() => location.reload()}>
              Ricarica il gioco
            </button>
          )}

          <button className="azione tenue" onClick={props.onEsci}>
            Esci
          </button>
        </div>
      )}

      {fase === 'fine' && esito && (
        <div className="finale">
          <p className={`verdetto ${mioGol > suoGol ? 'vinta' : ''}`}>
            {mioGol > suoGol ? 'Vittoria' : mioGol < suoGol ? 'Sconfitta' : 'Pareggio'}
          </p>
          <p className="risultato">
            {mioGol}–{suoGol}
          </p>
          <p className="premio">
            {esito.premio
              ? `+${esito.premio.punti} ${esito.premio.punti === 1 ? 'punto' : 'punti'} · +${esito.premio.crediti} crediti`
              : 'Amichevole: non conta per la classifica'}
          </p>
          <p className="motivo">{esito.motivo}</p>
          <button className="azione" onClick={props.onEsci}>
            Torna alla lega
          </button>
        </div>
      )}

      <div ref={zonaRef} className="zona-comandi">
        <div ref={baseRef} className="joystick">
          <div ref={pomelloRef} className="pomello" />
        </div>
        <div className="tasti">
          <button ref={bottoneCRef} className="tasto tasto-c" type="button">
            <b>Scivola</b>
            <small>testa · rovesciata</small>
          </button>
          <button ref={bottoneBRef} className="tasto tasto-b" type="button">
            <b>Passa</b>
            <small>pressing</small>
          </button>
          <button ref={bottoneARef} className="tasto tasto-a" type="button">
            <b>Tira</b>
            <small>contrasto · stacco</small>
          </button>
        </div>
      </div>

      <p className="sr-only">
        Stai giocando come {mioTeam === 0 ? nomi[0] : nomi[1]}: {mioGol} a {suoGol}
      </p>
    </div>
  )
}
