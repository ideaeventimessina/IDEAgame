/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react'
import { ACROBAZIA, DT, MATCH, SCIVOLATA, TICK_HZ } from '@shared/sim/constants.ts'
import { creaPartita } from '@shared/sim/stato.ts'
import { step } from '@shared/sim/step.ts'
import { inputVuoto } from '@shared/sim/types.ts'
import type { Controllo, Input, Schierato, StatoPartita } from '@shared/sim/types.ts'
import { Controlli } from '../match/controlli.ts'
import { Regia } from '../match/regia.ts'
import { creaMotore, qualitaScelta, type MotoreGrafico } from '../match/motore.ts'

declare global {
  interface Window {
    /** Presente solo in sviluppo, vedi in fondo all'effetto di questo componente. */
    vlgDebug?: {
      avanza(tick?: number): { gol: number[]; fase: string; tick: number }
      /** Spara la palla verso la porta avversaria: serve a provare gol e replay. */
      tira(): void
      /** Accende un extraball: serve a provarne grafica e telecamera. */
      extraball(): void
    }
  }
}

interface Props {
  formazioneCasa: Schierato[]
  formazioneOspite: Schierato[]
  nomeCasa: string
  nomeOspite: string
  controllo: [Controllo, Controllo]
  seme: number
  durataTempoSec?: number
  onFine: (gol: [number, number]) => void
  onEsci: () => void
}

interface Hud {
  gol: [number, number]
  secondi: number
  tempo: number
  fase: StatoPartita['fase']
  messaggio: string
  /** Cosa fa adesso il tasto acrobatico: cambia da solo secondo dov'è la palla. */
  acrobazia: EtichettaAcrobazia
  /** L'extraball è appena partito: è il momento della scritta, non di tutta la corsa. */
  extraballAppena: boolean
}

function mmss(secondi: number): string {
  const m = Math.floor(secondi / 60)
  const s = Math.floor(secondi % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function Partita(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const zonaRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLDivElement>(null)
  const pomelloRef = useRef<HTMLDivElement>(null)
  const bottoneARef = useRef<HTMLButtonElement>(null)
  const bottoneBRef = useRef<HTMLButtonElement>(null)
  const bottoneCRef = useRef<HTMLButtonElement>(null)

  const [hud, setHud] = useState<Hud>({
    gol: [0, 0],
    secondi: props.durataTempoSec ?? MATCH.halfDurationSec,
    tempo: 1,
    fase: 'attesa',
    messaggio: 'Si comincia!',
    acrobazia: ACROBAZIA_FERMA,
    extraballAppena: false,
  })
  const finita = useRef(false)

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

    const stato = creaPartita({
      formazioni: { casa: props.formazioneCasa, ospite: props.formazioneOspite },
      controllo: props.controllo,
      seme: props.seme,
      ...(props.durataTempoSec !== undefined ? { durataTempoSec: props.durataTempoSec } : {}),
    })

    const regia = new Regia(stato)

    // Il motore grafico si carica a parte: il 3D è mezzo megabyte che chi gioca
    // in essenziale non deve scaricare. Finché non è pronto si simula lo stesso,
    // semplicemente non si disegna: sono poche centinaia di millisecondi.
    let motore: MotoreGrafico | null = null
    let vivo = true
    void creaMotore(canvas, qualitaScelta()).then((m) => {
      if (!vivo) {
        m.motore.distruggi()
        return
      }
      motore = m.motore
    })

    const onResize = () => motore?.ridimensiona()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)

    let rafId = 0
    let ultimo = performance.now()
    let accumulatore = 0
    let frame = 0

    const ciclo = (ora: number) => {
      rafId = requestAnimationFrame(ciclo)
      // Se la scheda torna in primo piano dopo una pausa non recuperiamo mezz'ora di tick.
      const delta = Math.min((ora - ultimo) / 1000, 0.25)
      ultimo = ora
      accumulatore += delta

      const verticale = canvas.clientHeight > canvas.clientWidth
      while (accumulatore >= DT) {
        // Si conserva il tick appena concluso: la regia disegna fra i due.
        regia.registra(stato)
        const mio = controlli.leggi(verticale)
        const inputs: [Input, Input] = [mio, inputVuoto()]
        step(stato, inputs, props.controllo)
        accumulatore -= DT
      }

      regia.aggiorna(delta, stato.fase !== 'in_gioco')
      if (motore) {
        motore.effetti(regia.raccogliEffetti())
        motore.disegna(regia.fotogramma(stato, accumulatore / DT), { miaSquadra: 0 })
      }

      if (++frame % 6 === 0) {
        const ultimoEvento = stato.eventi[stato.eventi.length - 1]
        setHud({
          gol: [stato.gol[0], stato.gol[1]],
          secondi: stato.tickRimanenti / TICK_HZ,
          tempo: stato.tempo,
          fase: stato.fase,
          messaggio: messaggioDiFase(stato, ultimoEvento?.testo),
          acrobazia: etichettaAcrobazia(stato, 0),
          // Solo durante il fermo iniziale: dopo, la scritta coprirebbe
          // esattamente la corsa che è lì per annunciare.
          extraballAppena: stato.fase === 'extraball' && stato.tickAttesa > 0,
        })
      }

      if (stato.fase === 'finita' && !finita.current) {
        finita.current = true
        props.onFine([stato.gol[0], stato.gol[1]])
      }
    }
    rafId = requestAnimationFrame(ciclo)

    // Gancio di sviluppo: permette di far avanzare la partita a comando e disegnare
    // un fotogramma anche quando il browser congela requestAnimationFrame (scheda
    // in secondo piano). Serve per controllare la grafica in mezzo all'azione.
    if (import.meta.env.DEV) {
      window.vlgDebug = {
        avanza(tick = 120) {
          for (let i = 0; i < tick; i++) {
            regia.registra(stato)
            step(stato, [controlli.leggi(false), inputVuoto()], props.controllo)
          }
          regia.aggiorna(1 / 60, stato.fase !== 'in_gioco')
          motore?.effetti(regia.raccogliEffetti())
          motore?.disegna(regia.fotogramma(stato, 0), { miaSquadra: 0 })
          return { gol: [stato.gol[0], stato.gol[1]], fase: stato.fase, tick: stato.tick }
        },
        extraball() {
          // Si costruisce a mano lo stato che l'arbitro produrrebbe con un
          // fallo: serve a guardare la scritta e la telecamera senza dover
          // aspettare che qualcuno stenda qualcun altro.
          const chi = stato.giocatori.find((g) => g.team === 0 && g.posto === 3)!
          const portiere = stato.giocatori.find((g) => g.team === 1 && g.posto === 0)!
          for (const g of stato.giocatori) {
            g.vel = { x: 0, y: 0 }
            g.stato = 'normale'
            g.statoTick = 0
            if (g === chi) g.pos = { x: -13.8, y: 0 }
            else if (g === portiere) g.pos = { x: 15.4, y: 0 }
            else g.pos = { x: -8 + g.posto * 3, y: (g.team === 0 ? 1 : -1) * 10.2 }
          }
          stato.palla.portatore = chi.id
          stato.palla.pos = { x: -13.3, y: 0 }
          stato.palla.z = 0
          stato.extraball = {
            attaccante: chi.id,
            portiere: portiere.id,
            team: 0,
            scadenza: stato.tick + 60 * 15,
          }
          stato.fase = 'extraball'
          stato.tickAttesa = 60 * 2
          stato.eventi.push({
            tick: stato.tick,
            tipo: 'extraball',
            team: 0,
            giocatore: chi.id,
            dove: { x: chi.pos.x, y: chi.pos.y },
            testo: `EXTRABALL! ${chi.scheda.nome} da solo`,
          })
        },
        tira() {
          // Palla già sulla linea, all'incrocio: serve a provare gol, replay ed
          // esultanza senza dover battere il portiere per davvero.
          const lato = Math.random() < 0.5 ? -1 : 1
          const p = stato.palla
          p.portatore = -1
          p.ultimoTocco = 1
          p.pos.x = 15.4
          p.pos.y = lato * 1.4
          p.z = 1.6
          p.vel.x = 20
          p.vel.y = 0
          p.vz = 0
        },
      }
    }

    return () => {
      vivo = false
      cancelAnimationFrame(rafId)
      controlli.distruggi()
      motore?.distruggi()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
    // La partita si crea una volta sola: cambiare le props a metà gara non ha senso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="partita">
      <canvas ref={canvasRef} className="campo" />

      <div className="punteggio">
        <span className="sigla casa">{props.nomeCasa}</span>
        <span className="cifre">
          {hud.gol[0]}<i>–</i>{hud.gol[1]}
        </span>
        <span className="sigla">{props.nomeOspite}</span>
        <span className="tempo">
          {mmss(hud.secondi)} · {hud.tempo}º
        </span>
      </div>

      {hud.messaggio && (
        <div className="annuncio" key={hud.messaggio}>
          {hud.messaggio}
        </div>
      )}

      {hud.extraballAppena && <div className="extraball-fuoco">EXTRABALL</div>}

      {hud.fase !== 'finita' && (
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

      {hud.fase === 'extraball' && !hud.extraballAppena && (
        <div className="legenda legenda-super">
          <span>
            <b>Tira+Scivola</b>: tiro rotante
          </span>
          <span>
            <b>Tira+Passa</b>: alzata, poi <b>Scivola</b> = rovesciata
          </span>
          <span>
            <b>Passa+Scivola</b>: scatto
          </span>
        </div>
      )}

      {hud.fase === 'finita' && (
        <div className="finale">
          <p className={`verdetto ${hud.gol[0] > hud.gol[1] ? 'vinta' : ''}`}>
            {hud.gol[0] > hud.gol[1]
              ? 'Vittoria'
              : hud.gol[0] < hud.gol[1]
                ? 'Sconfitta'
                : 'Pareggio'}
          </p>
          <p className="risultato">
            {hud.gol[0]}–{hud.gol[1]}
          </p>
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
          <button
            ref={bottoneCRef}
            className={`tasto tasto-c ${hud.acrobazia.pronto ? 'pronto' : ''}`}
            type="button"
          >
            <b>{hud.acrobazia.nome}</b>
            <small>{hud.acrobazia.sotto}</small>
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
    </div>
  )
}

function messaggioDiFase(stato: StatoPartita, ultimoEvento: string | undefined): string {
  switch (stato.fase) {
    case 'attesa':
      return 'Pronti...'
    case 'extraball':
      return stato.tickAttesa > 0 ? (ultimoEvento ?? 'EXTRABALL!') : ''
    case 'gol':
      return ultimoEvento ?? 'GOL!'
    case 'intervallo':
      return 'Intervallo'
    case 'finita':
      return ''
    default: {
      // Un evento resta a schermo per un secondo e mezzo.
      const e = stato.eventi[stato.eventi.length - 1]
      if (e && stato.tick - e.tick < TICK_HZ * 1.5 && e.tipo !== 'contrasto') return e.testo
      return ''
    }
  }
}

/**
 * Cosa dice il terzo tasto.
 *
 * È un tasto solo che fa tre cose diverse, e su un telefono non si può chiedere
 * a chi gioca di indovinare quale: l'etichetta cambia da sola secondo dov'è il
 * pallone, e si accende quando il gesto è davvero disponibile. Senza, resta un
 * tasto che a volte funziona e a volte no — cioè un tasto rotto.
 */
export interface EtichettaAcrobazia {
  nome: string
  sotto: string
  pronto: boolean
}

const ACROBAZIA_FERMA: EtichettaAcrobazia = {
  nome: 'Scivola',
  sotto: 'testa · rovesciata',
  pronto: false,
}

export function etichettaAcrobazia(stato: StatoPartita, miaSquadra: 0 | 1): EtichettaAcrobazia {
  const io = stato.giocatori.find((g) => g.comandato && g.team === miaSquadra)
  if (!io) return ACROBAZIA_FERMA

  // Nell'extraball il tasto cambia mestiere: non c'è nessuno da contrastare, e
  // quello che serve sapere è che insieme agli altri due fa i colpi grossi.
  if (stato.extraball?.attaccante === io.id) {
    const p = stato.palla
    if (p.portatore < 0 && p.z >= ACROBAZIA.altezzaRovesciata) {
      return { nome: 'ROVESCIATA', sotto: 'ora!', pronto: true }
    }
    return { nome: 'Combo', sotto: '+Tira · +Passa', pronto: true }
  }

  const p = stato.palla
  const vicino = Math.hypot(p.pos.x - io.pos.x, p.pos.y - io.pos.y)

  if (p.portatore < 0 && p.z >= ACROBAZIA.altezzaMin && p.z <= ACROBAZIA.altezzaMax) {
    const rovesciata = p.z >= ACROBAZIA.altezzaRovesciata
    return {
      nome: rovesciata ? 'Rovesciata' : 'Testa',
      sotto: rovesciata ? 'palla alta' : 'stacco',
      pronto: vicino <= ACROBAZIA.raggio,
    }
  }

  const portatore = stato.giocatori[p.portatore]
  const avversarioConPalla = portatore !== undefined && portatore.team !== io.team
  return {
    nome: 'Scivola',
    sotto: 'testa · rovesciata',
    pronto:
      avversarioConPalla &&
      io.cooldownContrasto === 0 &&
      Math.hypot(portatore.pos.x - io.pos.x, portatore.pos.y - io.pos.y) <= SCIVOLATA.raggio,
  }
}
