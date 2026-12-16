/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react'
import { DT, TICK_HZ } from '@shared/sim/constants.ts'
import { creaPartita } from '@shared/sim/stato.ts'
import { applicaStato } from '@shared/rete/protocollo.ts'
import type { DalServer } from '@shared/rete/protocollo.ts'
import type { StatoPartita } from '@shared/sim/types.ts'
import { Regia } from '../match/regia.ts'
import { creaMotore, qualitaScelta, type MotoreGrafico } from '../match/motore.ts'
import { Connessione } from '../rete/connessione.ts'
import { ricaricaSePaginaVecchia, versioniDaccordo } from '../ui/versione.ts'

/**
 * La tribuna: guardare giocare un amico.
 *
 * Si è potuta fare in un pomeriggio per un motivo solo: **il server era già
 * autoritativo**. Manda venti istantanee al secondo dello stato completo, e
 * chi guarda è semplicemente un collegamento in più a cui arrivano. Non c'è
 * una seconda simulazione, non c'è un secondo formato, non c'è niente di
 * nuovo dalla parte del campo.
 *
 * La differenza con chi gioca è tutta qui: **chi guarda non predice**. Chi
 * gioca fa girare la simulazione in avanti col proprio input e si fa
 * correggere dal server; chi guarda non ha input da rigiocare, quindi si
 * limita ad applicare quello che arriva e a interpolare fra un'istantanea e
 * l'altra. Meno codice, e nessuna correzione da nascondere.
 *
 * E il tifo arriva **in campo**: se restasse fra spettatori sarebbe una chat
 * a parte, non una tribuna.
 */

interface Props {
  codice: string
  onEsci: () => void
}

const CORI = ['FORZA!', 'DAI DAI DAI', 'CHE GOL!', 'OOOOH', 'BRAVO!', 'MA DAI…']

interface Grido {
  id: number
  chi: string
  testo: string
}

function mmss(secondi: number): string {
  const m = Math.floor(Math.max(0, secondi) / 60)
  const s = Math.floor(Math.max(0, secondi) % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function Tribuna(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const connessioneRef = useRef<Connessione | null>(null)

  const [messaggio, setMessaggio] = useState('Entro in tribuna…')
  const [inCampo, setInCampo] = useState(false)
  const [nomi, setNomi] = useState<[string, string]>(['Casa', 'Ospite'])
  const [gol, setGol] = useState<[number, number]>([0, 0])
  const [secondi, setSecondi] = useState(0)
  const [tempo, setTempo] = useState(1)
  const [spettatori, setSpettatori] = useState(1)
  const [grida, setGrida] = useState<Grido[]>([])
  const [testo, setTesto] = useState('')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let stato: StatoPartita | null = null
    let regia: Regia | null = null
    let motore: MotoreGrafico | null = null
    let vivo = true
    let contaGrida = 0

    void creaMotore(canvas, qualitaScelta()).then((m) => {
      if (!vivo) return m.motore.distruggi()
      motore = m.motore
    })

    const gestisci = (m: DalServer): void => {
      switch (m.t) {
        case 'tribuna': {
          versioniDaccordo()
          /*
            Si costruisce una partita vuota con le stesse formazioni e lo stesso
            seme, e da lì in poi la si riempie con le istantanee. Serve perché
            le schede dei calciatori — nomi, club, attributi — **non viaggiano
            negli snapshot**: viaggiano una volta sola, qui.
          */
          stato = creaPartita({
            formazioni: m.formazioni,
            controllo: ['umano', 'umano'],
            seme: m.seme,
            durataTempoSec: m.durataTempoSec,
          })
          regia = new Regia(stato)
          setNomi(m.nomi)
          setSpettatori(m.spettatori)
          setInCampo(true)
          setMessaggio('')
          break
        }
        case 'snap':
          if (stato) applicaStato(stato, m.s)
          break
        case 'spettatori':
          setSpettatori(m.quanti)
          break
        case 'tifo': {
          const g = { id: ++contaGrida, chi: m.chi, testo: m.testo }
          setGrida((prima) => [...prima.slice(-4), g])
          // I cori non restano appesi: passano, come allo stadio.
          setTimeout(() => setGrida((prima) => prima.filter((x) => x.id !== g.id)), 5000)
          break
        }
        case 'attesa':
          setMessaggio(m.messaggio)
          break
        case 'fine':
          setMessaggio('Partita finita')
          setInCampo(false)
          break
        case 'errore':
          if (ricaricaSePaginaVecchia(m.messaggio)) break
          setMessaggio(m.messaggio)
          setInCampo(false)
          break
        default:
          break
      }
    }

    const connessione = new Connessione(gestisci, (aperta) => {
      if (!aperta) setMessaggio('Sto rientrando in tribuna…')
    })
    connessioneRef.current = connessione
    connessione.guarda(props.codice)

    const onResize = () => motore?.ridimensiona()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)

    let rafId = 0
    let ultimo = performance.now()
    let frame = 0

    const ciclo = (ora: number) => {
      rafId = requestAnimationFrame(ciclo)
      const delta = Math.min((ora - ultimo) / 1000, 0.25)
      ultimo = ora

      if (stato && regia && motore) {
        /*
          Il nastro si scrive **una volta per fotogramma** e non una per tick:
          chi guarda non fa girare la simulazione, quindi non ha tick propri da
          registrare. Basta a far funzionare la moviola del gol, che è quella
          che rende una partita guardata una partita e non un puntino che si
          muove.
        */
        regia.registra(stato)
        regia.aggiorna(delta, stato.fase !== 'in_gioco')
        motore.effetti(regia.raccogliEffetti())
        motore.disegna(regia.fotogramma(stato, 1), { miaSquadra: 0 })

        if (++frame % 6 === 0) {
          setGol([stato.gol[0], stato.gol[1]])
          setSecondi(stato.tickRimanenti / TICK_HZ)
          setTempo(stato.tempo)
        }
      }
      void DT
    }
    rafId = requestAnimationFrame(ciclo)

    return () => {
      vivo = false
      cancelAnimationFrame(rafId)
      motore?.distruggi()
      connessione.chiudi()
      connessioneRef.current = null
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
    // La tribuna si allaccia una volta sola.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tifa = (frase: string) => {
    const pulito = frase.trim()
    if (!pulito) return
    connessioneRef.current?.tifa(pulito)
    setTesto('')
  }

  return (
    <div className="partita tribuna">
      <canvas ref={canvasRef} className="campo" />

      <div className="punteggio">
        <span className="sigla casa">{nomi[0]}</span>
        <span className="cifre">
          {gol[0]}<i>–</i>{gol[1]}
        </span>
        <span className="sigla">{nomi[1]}</span>
        <span className="tempo">
          {mmss(secondi)} · {tempo}º
        </span>
      </div>

      <div className="tribuna-targa">
        <span className="puntino-vivo" />
        Stai guardando · {spettatori} in tribuna
      </div>

      <div className="cori">
        {grida.map((g) => (
          <div key={g.id} className="coro">
            <b>{g.chi}</b> {g.testo}
          </div>
        ))}
      </div>

      {messaggio && (
        <div className="velo">
          {!inCampo && <span className="cerchio-attesa" />}
          <p className="messaggio">{messaggio}</p>
          <button className="azione tenue" onClick={props.onEsci}>
            Esci
          </button>
        </div>
      )}

      <div className="tifo">
        <div className="cori-pronti">
          {CORI.map((c) => (
            <button key={c} className="coro-pronto" onClick={() => tifa(c)}>
              {c}
            </button>
          ))}
        </div>
        <form
          className="tifo-scrivi"
          onSubmit={(e) => {
            e.preventDefault()
            tifa(testo)
          }}
        >
          <input
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
            placeholder="Scrivi qualcosa…"
            maxLength={100}
          />
          <button type="submit" className="azione piccola">
            Manda
          </button>
        </form>
        <button className="azione tenue piccola" onClick={props.onEsci}>
          Lascia la tribuna
        </button>
      </div>
    </div>
  )
}
