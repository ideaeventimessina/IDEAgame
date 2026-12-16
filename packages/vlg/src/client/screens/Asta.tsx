/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useMemo, useRef, useState } from 'react'
import { CALCIATORI, PER_ID, type Cartellino, type Ruolo } from '@shared/dati/serieA.ts'
import {
  CREDITI_INIZIALI,
  GRANDEZZA_ROSA,
  MIN_ALLENATORI,
  ROSA,
} from '@shared/lega/asta.ts'
import { VERSIONE_PROTOCOLLO, type AstaInRete, type DalServer } from '@shared/rete/protocollo.ts'
import { formattaAttesa } from '@shared/lega/giornata.ts'
import { cognome } from '../match/nomi.ts'
import { token } from '../ui/sessione.ts'
import { StemmaClub } from '../ui/StemmaClub.tsx'
import { salvaRosa } from '../ui/rosa.ts'

interface Props {
  lega: string
  nome: string
  /** Ogni volta che la rosa cambia, il telefono se ne tiene una copia. */
  onRosa: (rosa: Cartellino[]) => void
  onChiudi: () => void
}

const RUOLI: Ruolo[] = ['P', 'D', 'C', 'A']
const NOME_RUOLO: Record<Ruolo, string> = {
  P: 'Portieri',
  D: 'Difensori',
  C: 'Centrocampisti',
  A: 'Attaccanti',
}

function secondi(ms: number): string {
  return `${Math.max(0, Math.ceil(ms / 1000))}s`
}

/** "2026-08-09T18:00" per il campo data del browser. */
function perIlCampo(quando: number): string {
  const d = new Date(quando - new Date().getTimezoneOffset() * 60000)
  return d.toISOString().slice(0, 16)
}

function quandoScritto(quando: number): string {
  return new Date(quando).toLocaleString('it-IT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * L'appuntamento con l'asta.
 * Lo fissa chi ha creato la lega e può spostarlo quando vuole, ma finché non
 * scatta l'ora nessuno compra: è quello che tiene tutti allo stesso tavolo.
 */
function ApriAlle({
  attesa,
  manda,
}: {
  attesa: { apreIl: number | null; decidiTu: boolean; puoiAvviare: boolean }
  manda: (m: unknown) => void
}) {
  const [adesso, setAdesso] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setAdesso(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const mancano = attesa.apreIl !== null ? attesa.apreIl - adesso : null
  const scattata = mancano !== null && mancano <= 0

  return (
    <section>
      <h2 className="titolo-gruppo">Apertura dell'asta</h2>
      <div className="gruppo sezione">
        {attesa.apreIl === null ? (
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Nessun appuntamento fissato</span>
              <span className="sotto-riga">
                {attesa.decidiTu
                  ? 'Scegli tu quando si apre'
                  : "Lo decide chi ha creato la lega"}
              </span>
            </span>
          </div>
        ) : (
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">{quandoScritto(attesa.apreIl)}</span>
              <span className="sotto-riga">
                {scattata ? "L'ora è arrivata" : 'Fino ad allora non si compra'}
              </span>
            </span>
            <span className={`valore-semplice ${scattata ? 'accento' : ''}`}>
              {scattata ? 'ora' : formattaAttesa(mancano! / 1000)}
            </span>
          </div>
        )}

        {attesa.decidiTu && (
          <label className="riga senza-pastiglia">
            <span className="etichetta-campo">Apre il</span>
            <input
              className="campo-inline"
              type="datetime-local"
              value={attesa.apreIl !== null ? perIlCampo(attesa.apreIl) : ''}
              onChange={(e) => {
                const v = e.target.value
                manda({ t: 'apri-asta-il', quando: v ? new Date(v).getTime() : null })
              }}
            />
          </label>
        )}
      </div>

      {attesa.puoiAvviare && (
        <button
          className="azione"
          style={{ marginTop: 'var(--spazio-3)' }}
          onClick={() => manda({ t: 'avvia-asta' })}
        >
          Apri l'asta adesso
        </button>
      )}
      <p className="nota">
        All'apertura tutti comprano sugli stessi calciatori, con l'ultimo
        aggiornamento di mercato scaricato.
      </p>
    </section>
  )
}

export function Asta(props: Props) {
  const [stato, setStato] = useState<AstaInRete | null>(null)
  const [io, setIo] = useState('')
  const [attesa, setAttesa] = useState<{
    partecipanti: string[]
    puoiAvviare: boolean
    msAllApertura: number | null
    apreIl: number | null
    decidiTu: boolean
    scaricandoMercato: boolean
  } | null>(null)
  const [errore, setErrore] = useState('')
  const [collegato, setCollegato] = useState(false)
  const [ms, setMs] = useState(0)
  const [ruoloAperto, setRuoloAperto] = useState<Ruolo | null>(null)
  const [cerca, setCerca] = useState('')

  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    const protocollo = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${protocollo}//${location.host}/ws`)
    wsRef.current = ws

    ws.onopen = () => {
      setCollegato(true)
      // Ci si presenta col token: il nome lo ricava il server, non lo diciamo noi.
      ws.send(JSON.stringify({ t: 'accedi', token: token() ?? '' }))
      ws.send(JSON.stringify({ t: 'entra-asta', versione: VERSIONE_PROTOCOLLO, lega: props.lega }))
    }
    ws.onclose = () => setCollegato(false)
    ws.onmessage = (ev) => {
      let m: DalServer
      try {
        m = JSON.parse(String(ev.data)) as DalServer
      } catch {
        return
      }
      switch (m.t) {
        case 'ping':
          ws.send(JSON.stringify({ t: 'pong', id: m.id }))
          break
        case 'asta-attesa':
          setIo(m.io)
          setAttesa({
            partecipanti: m.partecipanti,
            puoiAvviare: m.puoiAvviare,
            msAllApertura: m.msAllApertura,
            apreIl: m.apreIl,
            decidiTu: m.decidiTu,
            scaricandoMercato: m.scaricandoMercato,
          })
          setStato(null)
          if (m.msAllApertura !== null) setMs(m.msAllApertura)
          break
        case 'asta':
          setIo(m.io)
          setAttesa(null)
          setStato(m.s)
          setMs(m.s.msRimanenti)
          setErrore('')
          break
        case 'asta-tempo':
          setMs(m.ms)
          break
        case 'asta-errore':
          setErrore(m.messaggio)
          setTimeout(() => setErrore(''), 3500)
          break
        default:
          break
      }
    }

    return () => ws.close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Il cronometro scende da solo fra un messaggio e l'altro: il server manda
  // il tempo due volte al secondo, ma la barra deve muoversi liscia.
  useEffect(() => {
    const t = setInterval(() => setMs((v) => Math.max(0, v - 100)), 100)
    return () => clearInterval(t)
  }, [])

  const manda = (m: unknown) => {
    const ws = wsRef.current
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
  }

  const mio = stato?.allenatori.find((a) => a.id === io)
  const diTurno = stato ? stato.allenatori[stato.turno] : undefined
  const tocca = diTurno?.id === io
  const lotto = stato?.lotto ?? null
  const cartellino = lotto ? PER_ID.get(lotto.idCartellino) : undefined
  const conduce = lotto ? stato?.allenatori.find((a) => a.id === lotto.miglioreOfferente) : undefined

  const miaRosa = useMemo(
    () => (mio?.rosa ?? []).map((id) => PER_ID.get(id)).filter(Boolean) as Cartellino[],
    [mio?.rosa],
  )

  // La rosa vinta si conserva sul telefono: serve alla formazione, e non si deve
  // riaprire l'asta per cambiarla.
  const idRosa = (mio?.rosa ?? []).join(',')
  useEffect(() => {
    if (!mio || mio.rosa.length === 0) return
    salvaRosa(props.lega, mio.rosa)
    props.onRosa(miaRosa)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idRosa])

  const quantiHo = (r: Ruolo) => miaRosa.filter((c) => c.ruolo === r).length
  const slotLiberi = mio ? GRANDEZZA_ROSA - mio.rosa.length : GRANDEZZA_ROSA
  const tetto = mio ? Math.max(0, mio.crediti - Math.max(0, slotLiberi - 1)) : 0

  const venduti = useMemo(() => {
    const s = new Set<string>()
    for (const a of stato?.allenatori ?? []) for (const id of a.rosa) s.add(id)
    return s
  }, [stato])

  const listaRuolo = useMemo(() => {
    if (!ruoloAperto) return []
    const testo = cerca.trim().toLowerCase()
    return CALCIATORI.filter(
      (c) =>
        c.ruolo === ruoloAperto &&
        !venduti.has(c.id) &&
        c.prezzoBase <= tetto &&
        (!testo ||
          c.nome.toLowerCase().includes(testo) ||
          c.squadraReale.toLowerCase().includes(testo)),
    )
      .sort((a, b) => b.fascia - a.fascia || a.nome.localeCompare(b.nome))
      .slice(0, 40)
  }, [ruoloAperto, cerca, venduti, tetto])

  // ------------------------------------------------------------- attesa

  if (!stato) {
    return (
      <div className="schermata">
        <div className="barra">
          <button className="indietro" onClick={props.onChiudi}>
            ‹ Indietro
          </button>
          <h2>Asta · {props.lega}</h2>
        </div>

        {!collegato && <p className="nota">Collegamento in corso…</p>}

        {attesa?.scaricandoMercato && (
          <div className="gruppo sezione">
            <div className="riga senza-pastiglia">
              <span className="cerchio-attesa" style={{ width: 20, height: 20 }} />
              <span className="principale-riga">
                <span className="titolo-riga">Sto scaricando il mercato</span>
                <span className="sotto-riga">
                  Ultimi trasferimenti e statistiche: un attimo e si apre
                </span>
              </span>
            </div>
          </div>
        )}

        {attesa?.msAllApertura !== null && attesa && (
          <section>
            <div className="gruppo sezione">
              <div className="riga senza-pastiglia">
                <span className="principale-riga">
                  <span className="titolo-riga">L'asta apre fra poco</span>
                  <span className="sotto-riga">Preparati: mille crediti a testa</span>
                </span>
                <span className="valore-semplice accento">{secondi(ms)}</span>
              </div>
            </div>
          </section>
        )}

        <section>
          <h2 className="titolo-gruppo">
            Allenatori iscritti ({attesa?.partecipanti.length ?? 0})
          </h2>
          <div className="gruppo sezione">
            {(attesa?.partecipanti ?? []).map((n) => (
              <div key={n} className="riga senza-pastiglia">
                <span className="principale-riga">
                  <span className="titolo-riga">{n}</span>
                </span>
                <span className="valore-semplice">{CREDITI_INIZIALI}</span>
              </div>
            ))}
            {(attesa?.partecipanti.length ?? 0) === 0 && (
              <div className="riga senza-pastiglia">
                <span className="principale-riga">
                  <span className="sotto-riga">Ancora nessuno</span>
                </span>
              </div>
            )}
          </div>
          <p className="nota">
            Servono almeno {MIN_ALLENATORI} allenatori. Chi entra per primo apre l'asta.
            Passa il nome della lega — <b>{props.lega}</b> — agli altri.
          </p>
        </section>

        {attesa && <ApriAlle attesa={attesa} manda={manda} />}

        {errore && <p className="nota centrata errore">{errore}</p>}
      </div>
    )
  }

  // ------------------------------------------------------------- asta viva

  const finita = stato.fase === 'finita'
  const durataFase = stato.fase === 'rilanci' ? 8000 : stato.fase === 'chiamata' ? 30000 : 2500
  const quota = Math.max(0, Math.min(1, ms / durataFase))

  return (
    <div className="schermata asta">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Esci
        </button>
        <h2>Asta · {props.lega}</h2>
      </div>

      {/* il tuo portafoglio */}
      <div className="gruppo sezione">
        <div className="riga senza-pastiglia">
          <span className="principale-riga">
            <span className="titolo-riga">Crediti</span>
            <span className="sotto-riga">
              Puoi arrivare a {tetto} · {slotLiberi} posti liberi
            </span>
          </span>
          <span className="valore-semplice accento">{mio?.crediti ?? 0}</span>
        </div>
        <div className="riga senza-pastiglia">
          <span className="principale-riga">
            <span className="titolo-riga">Rosa</span>
            <span className="sotto-riga">
              {RUOLI.map((r) => `${r} ${quantiHo(r)}/${ROSA[r]}`).join(' · ')}
            </span>
          </span>
          <span className="valore-semplice">
            {mio?.rosa.length ?? 0}/{GRANDEZZA_ROSA}
          </span>
        </div>
      </div>

      {finita && (
        <section>
          <div className="gruppo sezione">
            <div className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="titolo-riga">Asta conclusa</span>
                <span className="sotto-riga">Le rose sono chiuse. Si gioca.</span>
              </span>
            </div>
          </div>
        </section>
      )}

      {/* il lotto in asta */}
      {!finita && cartellino && (
        <section>
          <h2 className="titolo-gruppo">In asta</h2>
          <div className="gruppo lotto">
            <div className="riga">
              <StemmaClub club={cartellino.squadraReale} dimensione={30} />
              <span className="principale-riga">
                <span className="titolo-riga">{cognome(cartellino.nome)}</span>
                <span className="sotto-riga">
                  {cartellino.squadraReale} · fascia {cartellino.fascia}
                </span>
              </span>
              <span className="valore">
                <span className="sigla-attributo">offerta</span>
                <span className="numero">{lotto?.offerta}</span>
              </span>
            </div>
            <div className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="sotto-riga">
                  {conduce ? `Conduce ${conduce.nome}` : 'Nessuna offerta'}
                </span>
              </span>
              <span className="valore-semplice">{secondi(ms)}</span>
            </div>
            <div className="barra-tempo">
              <span style={{ width: `${quota * 100}%` }} />
            </div>
          </div>

          {conduce?.id !== io && (
            <div className="rilanci">
              {[1, 5, 15].map((passo) => {
                const offerta = (lotto?.offerta ?? 0) + passo
                return (
                  <button
                    key={passo}
                    className="azione tenue"
                    disabled={offerta > tetto}
                    onClick={() => manda({ t: 'rilancia', offerta })}
                  >
                    +{passo}
                  </button>
                )
              })}
              <button
                className="azione"
                disabled={tetto <= (lotto?.offerta ?? 0)}
                onClick={() => manda({ t: 'rilancia', offerta: tetto })}
              >
                Tutto: {tetto}
              </button>
            </div>
          )}
          {conduce?.id === io && <p className="nota">Sei tu il migliore offerente.</p>}
        </section>
      )}

      {/* tocca a te chiamare */}
      {!finita && stato.fase === 'chiamata' && (
        <section>
          <h2 className="titolo-gruppo">
            {tocca ? `Tocca a te · ${secondi(ms)}` : `Chiama ${diTurno?.nome ?? ''}`}
          </h2>
          {tocca ? (
            <>
              <div className="gruppo sezione">
                {RUOLI.map((r) => (
                  <button
                    key={r}
                    className="riga"
                    disabled={quantiHo(r) >= ROSA[r]}
                    onClick={() => {
                      setRuoloAperto(ruoloAperto === r ? null : r)
                      setCerca('')
                    }}
                  >
                    <span className={`pastiglia ruolo-${r}`}>{r}</span>
                    <span className="principale-riga">
                      <span className="titolo-riga">{NOME_RUOLO[r]}</span>
                      <span className="sotto-riga">
                        {quantiHo(r) >= ROSA[r] ? 'Completo' : `Te ne servono ${ROSA[r] - quantiHo(r)}`}
                      </span>
                    </span>
                    <span className="chevron">{ruoloAperto === r ? '⌄' : '›'}</span>
                  </button>
                ))}
              </div>

              {ruoloAperto && (
                <>
                  <div className="gruppo" style={{ marginTop: 'var(--spazio-3)' }}>
                    <input
                      className="campo-testo"
                      value={cerca}
                      placeholder="Cerca per nome o squadra"
                      onChange={(e) => setCerca(e.target.value)}
                    />
                  </div>
                  <div className="gruppo sezione lista-lunga" style={{ marginTop: 'var(--spazio-2)' }}>
                    {listaRuolo.map((c) => (
                      <button
                        key={c.id}
                        className="riga"
                        onClick={() => {
                          manda({ t: 'chiama', idCartellino: c.id })
                          setRuoloAperto(null)
                        }}
                      >
                        <StemmaClub club={c.squadraReale} />
                        <span className="principale-riga">
                          <span className="titolo-riga">{cognome(c.nome)}</span>
                          <span className="sotto-riga">{c.squadraReale}</span>
                        </span>
                        <span className="valore">
                          <span className="sigla-attributo">base</span>
                          <span className="numero">{c.prezzoBase}</span>
                        </span>
                      </button>
                    ))}
                    {listaRuolo.length === 0 && (
                      <div className="riga senza-pastiglia">
                        <span className="sotto-riga">Nessuno alla tua portata</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="nota">
              Se non chiama entro il tempo, il sistema mette all'asta il più economico
              fra quelli che gli servono.
            </p>
          )}
        </section>
      )}

      {/* le altre squadre */}
      <section>
        <h2 className="titolo-gruppo">Allenatori</h2>
        <div className="gruppo sezione">
          {stato.allenatori.map((a, i) => (
            <div key={a.id} className={`riga senza-pastiglia ${i === stato.turno ? 'in-corso' : ''}`}>
              <span className="principale-riga">
                <span className="titolo-riga">
                  {a.nome}
                  {a.id === io ? ' (tu)' : ''}
                </span>
                <span className="sotto-riga">{a.rosa.length}/{GRANDEZZA_ROSA} in rosa</span>
              </span>
              <span className="valore-semplice">{a.crediti}</span>
            </div>
          ))}
        </div>
      </section>

      {/* cronaca */}
      <section>
        <h2 className="titolo-gruppo">Cronaca</h2>
        <div className="gruppo sezione">
          {[...stato.registro].reverse().map((riga, i) => (
            <div key={`${i}-${riga}`} className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="sotto-riga">{riga}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {errore && <p className="nota centrata errore">{errore}</p>}
      {!collegato && <p className="nota centrata errore">Linea caduta. Riapri l'asta.</p>}
    </div>
  )
}
