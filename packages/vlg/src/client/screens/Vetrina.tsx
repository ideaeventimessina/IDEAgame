/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react'
import type { Schierato } from '@shared/sim/types.ts'
import { CALCIATORI } from '@shared/dati/serieA.ts'
import { Vetrina as Motore, type Posa } from '../match/vetrina3d.ts'
import type { DatiCalciatore } from '../match/calciatore.ts'
import { cognome, numeroMaglia } from '../match/nomi.ts'
import { StemmaClub } from '../ui/StemmaClub.tsx'

interface Props {
  /** La rosa vinta all'asta, se c'è. Altrimenti si guardano quelli del listone. */
  rosa: Schierato[] | null
  onChiudi: () => void
}

const POSE: Array<{ id: Posa; nome: string }> = [
  { id: 'fermo', nome: 'Fermo' },
  { id: 'corsa', nome: 'Corsa' },
  { id: 'tiro', nome: 'Tiro' },
  { id: 'esulta', nome: 'Esulta' },
]

/**
 * Guardare un calciatore da vicino.
 *
 * In partita è alto due centimetri, visto da dietro e in movimento: lì un
 * modello sbagliato non si vede: si intuisce e basta. Qui è grande, si gira col
 * dito e si mette in posa, quindi o funziona o si nota subito.
 *
 * È anche l'unico posto dove si vede davvero **chi hai comprato**: nome e
 * numero sulla schiena, i colori del suo club addosso.
 */
export function Vetrina(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const motoreRef = useRef<Motore | null>(null)

  const elenco = props.rosa?.length ? props.rosa : CALCIATORI.slice(0, 40)
  const [quale, setQuale] = useState(0)
  const [posa, setPosa] = useState<Posa>('fermo')
  const [squadra, setSquadra] = useState<0 | 1>(0)
  const [vicino, setVicino] = useState(false)

  const scelto = elenco[Math.min(quale, elenco.length - 1)]

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !scelto) return
    const motore = new Motore(canvas, dati(scelto, quale, squadra))
    motoreRef.current = motore

    const onResize = () => motore.ridimensiona()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)

    // Trascinare per girare: sul telefono è l'unico modo naturale.
    let ultimo: number | null = null
    const giu = (e: PointerEvent) => (ultimo = e.clientX)
    const muovi = (e: PointerEvent) => {
      if (ultimo === null) return
      motore.ruota(e.clientX - ultimo)
      ultimo = e.clientX
    }
    const su = () => {
      ultimo = null
      motore.riprendiAGirare()
    }
    canvas.addEventListener('pointerdown', giu)
    window.addEventListener('pointermove', muovi)
    window.addEventListener('pointerup', su)

    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      canvas.removeEventListener('pointerdown', giu)
      window.removeEventListener('pointermove', muovi)
      window.removeEventListener('pointerup', su)
      motore.distruggi()
      motoreRef.current = null
    }
    // Il motore si costruisce una volta: il calciatore si cambia da dentro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (scelto) motoreRef.current?.cambia(dati(scelto, quale, squadra))
  }, [quale, squadra, scelto])

  useEffect(() => {
    if (motoreRef.current) motoreRef.current.posa = posa
  }, [posa])

  useEffect(() => {
    motoreRef.current?.guardaDaVicino(vicino)
  }, [vicino])

  if (!scelto) return null

  return (
    <div className="schermata vetrina">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Il calciatore</h2>
      </div>

      <div className="palco">
        <canvas ref={canvasRef} className="palco-tela" />
        <p className="gira-col-dito">Trascina per girarlo</p>
      </div>

      <div className="cartellino-vetrina">
        <StemmaClub club={scelto.squadraReale} dimensione={30} />
        <span className="chi">
          <b>{cognome(scelto.nome)}</b>
          <small>
            {scelto.squadraReale} · {scelto.ruolo} · numero {numeroMaglia({ nome: scelto.nome, posto: 1 })}
          </small>
        </span>
        <span className="frecce">
          <button
            className="mini"
            onClick={() => setQuale((q) => (q - 1 + elenco.length) % elenco.length)}
          >
            ‹
          </button>
          <button className="mini" onClick={() => setQuale((q) => (q + 1) % elenco.length)}>
            ›
          </button>
        </span>
      </div>

      <section>
        <div className="fila-scelte">
          {POSE.map((p) => (
            <button
              key={p.id}
              className={`scelta ${posa === p.id ? 'accesa' : ''}`}
              onClick={() => setPosa(p.id)}
            >
              {p.nome}
            </button>
          ))}
        </div>
        <div className="fila-scelte">
          <button
            className={`scelta ${squadra === 0 ? 'accesa' : ''}`}
            onClick={() => setSquadra(0)}
          >
            Casa
          </button>
          <button
            className={`scelta ${squadra === 1 ? 'accesa' : ''}`}
            onClick={() => setSquadra(1)}
          >
            Ospite
          </button>
          <button className={`scelta ${vicino ? 'accesa' : ''}`} onClick={() => setVicino((v) => !v)}>
            {vicino ? 'Intero' : 'In faccia'}
          </button>
        </div>
        <p className="nota">
          La maglia è quella del suo club vero; calzoncini e calzettoni sono della lega, ed è
          quello che in campo dice a colpo d'occhio di chi è.
        </p>
      </section>
    </div>
  )
}

function dati(s: Schierato, indice: number, team: 0 | 1): DatiCalciatore {
  return {
    id: indice,
    team,
    posto: s.ruolo === 'P' ? 0 : 2,
    nome: s.nome,
    squadraReale: s.squadraReale,
    potenza: s.attributi.potenza,
    velocita: s.attributi.velocita,
  }
}
