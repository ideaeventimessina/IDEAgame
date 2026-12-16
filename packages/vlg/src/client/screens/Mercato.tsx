/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useMemo, useRef, useState } from 'react'
import { PER_ID } from '@shared/dati/serieA.ts'
import { VERSIONE_PROTOCOLLO } from '@shared/rete/protocollo.ts'
import type { DalServer, MercatoInRete } from '@shared/rete/protocollo.ts'
import { cognome } from '../match/nomi.ts'
import { token } from '../ui/sessione.ts'
import { StemmaClub } from '../ui/StemmaClub.tsx'

interface Props {
  lega: string
  nome: string
  onChiudi: () => void
}

/**
 * Il mercato: chat e scambi, venti minuti al giorno.
 *
 * La proposta si costruisce toccando: uno dei tuoi, uno dei suoi, e i crediti.
 * Si scambia pari per pari — un calciatore per un calciatore — così le rose
 * restano della misura giusta e nessuno si ritrova con dieci portieri.
 */
export function Mercato(props: Props) {
  const [dati, setDati] = useState<MercatoInRete | null>(null)
  const [errore, setErrore] = useState('')
  const [testo, setTesto] = useState('')
  const [conChi, setConChi] = useState<string | null>(null)
  const [offro, setOffro] = useState<string[]>([])
  const [chiedo, setChiedo] = useState<string[]>([])
  const [creditiOfferti, setCreditiOfferti] = useState(0)
  const [creditiChiesti, setCreditiChiesti] = useState(0)
  const [cercaSvincolato, setCercaSvincolato] = useState('')
  const [esce, setEsce] = useState<string | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const fondoChat = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const protocollo = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${protocollo}//${location.host}/ws`)
    wsRef.current = ws
    ws.onopen = () => {
      // Ci si presenta col token: il nome lo ricava il server, non lo diciamo noi.
      ws.send(JSON.stringify({ t: 'accedi', token: token() ?? '' }))
      ws.send(JSON.stringify({ t: 'entra-mercato', versione: VERSIONE_PROTOCOLLO, lega: props.lega }))
    }
    ws.onmessage = (ev) => {
      let m: DalServer
      try {
        m = JSON.parse(String(ev.data)) as DalServer
      } catch {
        return
      }
      if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', id: m.id }))
      else if (m.t === 'mercato') setDati(m.m)
      else if (m.t === 'mercato-errore') {
        setErrore(m.messaggio)
        setTimeout(() => setErrore(''), 4000)
      }
    }
    return () => ws.close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    fondoChat.current?.scrollIntoView({ block: 'end' })
  }, [dati?.messaggi.length])

  const manda = (m: unknown) => {
    const ws = wsRef.current
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
  }

  const nomeDi = (id: string) => {
    const c = PER_ID.get(id)
    return c ? cognome(c.nome) : id
  }

  const altri = useMemo(
    () => (dati?.allenatori ?? []).filter((a) => a.toLowerCase() !== props.nome.toLowerCase()),
    [dati?.allenatori, props.nome],
  )

  const alterna = (lista: string[], set: (v: string[]) => void, id: string) =>
    set(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id])

  const invia = () => {
    if (!conChi) return
    manda({ t: 'proponi', a: conChi, offro, chiedo, creditiOfferti, creditiChiesti })
    setOffro([])
    setChiedo([])
    setCreditiOfferti(0)
    setCreditiChiesti(0)
  }

  const rigaCalciatore = (id: string, attivo: boolean, onClick: () => void) => {
    const c = PER_ID.get(id)
    return (
      <button key={id} className="riga" onClick={onClick}>
        {c && <StemmaClub club={c.squadraReale} dimensione={22} />}
        <span className="principale-riga">
          <span className="titolo-riga">{nomeDi(id)}</span>
          {c && <span className="sotto-riga">{c.squadraReale}</span>}
        </span>
        {attivo && <span className="spunta">✓</span>}
      </button>
    )
  }

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Mercato · {props.lega}</h2>
      </div>

      {!dati && <p className="nota">Collegamento al mercato…</p>}

      {dati && (
        <>
          <div className={`striscia-giornata ${dati.aperto ? '' : 'chiuso'}`}>
            <span className={`puntino ${dati.aperto ? 'acceso' : ''}`} />
            <span className="cosa">
              {dati.aperto ? 'Mercato aperto' : 'Mercato chiuso'}
            </span>
            <span className="quando">{dati.mieiCrediti} crediti</span>
          </div>
          {!dati.aperto && (
            <p className="nota">
              Si tratta dalle 17:35 alle 17:55. Fuori da lì si può leggere, ma le
              proposte non partono — ed è la fretta che rende il mercato divertente.
            </p>
          )}

          {/* proposte che ti riguardano */}
          {dati.proposte.filter((p) => p.stato === 'aperta').length > 0 && (
            <section>
              <h3 className="titolo-gruppo">Proposte</h3>
              <div className="gruppo sezione">
                {dati.proposte
                  .filter((p) => p.stato === 'aperta')
                  .map((p) => (
                    <div key={p.id} className="riga senza-pastiglia proposta">
                      <span className="principale-riga">
                        <span className="titolo-riga">
                          {p.da} → {p.a}
                        </span>
                        <span className="sotto-riga">
                          dà {p.offro.map(nomeDi).join(', ') || '—'}
                          {p.creditiOfferti > 0 && ` +${p.creditiOfferti}cr`} · vuole{' '}
                          {p.chiedo.map(nomeDi).join(', ') || '—'}
                          {p.creditiChiesti > 0 && ` +${p.creditiChiesti}cr`}
                        </span>
                      </span>
                      {p.a.toLowerCase() === props.nome.toLowerCase() && dati.aperto && (
                        <span className="risposte">
                          <button
                            className="mini si"
                            onClick={() => manda({ t: 'rispondi', id: p.id, accetta: true })}
                          >
                            Accetta
                          </button>
                          <button
                            className="mini no"
                            onClick={() => manda({ t: 'rispondi', id: p.id, accetta: false })}
                          >
                            No
                          </button>
                        </span>
                      )}
                    </div>
                  ))}
              </div>
            </section>
          )}

          {/* costruisci una proposta */}
          {dati.aperto && (
            <section>
              <h3 className="titolo-gruppo">Proponi uno scambio</h3>
              <div className="gruppo sezione">
                {altri.map((a) => (
                  <button
                    key={a}
                    className="riga senza-pastiglia"
                    onClick={() => {
                      setConChi(conChi === a ? null : a)
                      setOffro([])
                      setChiedo([])
                    }}
                  >
                    <span className="principale-riga">
                      <span className="titolo-riga">{a}</span>
                    </span>
                    <span className="chevron">{conChi === a ? '⌄' : '›'}</span>
                  </button>
                ))}
              </div>

              {conChi && (
                <>
                  <h3 className="titolo-gruppo" style={{ marginTop: 'var(--spazio-4)' }}>
                    Dai · {offro.length}
                  </h3>
                  <div className="gruppo sezione lista-lunga">
                    {dati.miaRosa.map((id) =>
                      rigaCalciatore(id, offro.includes(id), () => alterna(offro, setOffro, id)),
                    )}
                  </div>

                  <h3 className="titolo-gruppo" style={{ marginTop: 'var(--spazio-4)' }}>
                    Prendi · {chiedo.length}
                  </h3>
                  <div className="gruppo sezione lista-lunga">
                    {(dati.rose[conChi] ?? []).map((id) =>
                      rigaCalciatore(id, chiedo.includes(id), () => alterna(chiedo, setChiedo, id)),
                    )}
                  </div>

                  <div className="gruppo sezione" style={{ marginTop: 'var(--spazio-4)' }}>
                    <label className="riga senza-pastiglia">
                      <span className="etichetta-campo">Aggiungi</span>
                      <input
                        className="campo-inline"
                        type="number"
                        min={0}
                        max={dati.mieiCrediti}
                        value={creditiOfferti}
                        onChange={(e) => setCreditiOfferti(Math.max(0, Number(e.target.value)))}
                      />
                    </label>
                    <label className="riga senza-pastiglia">
                      <span className="etichetta-campo">Chiedi</span>
                      <input
                        className="campo-inline"
                        type="number"
                        min={0}
                        value={creditiChiesti}
                        onChange={(e) => setCreditiChiesti(Math.max(0, Number(e.target.value)))}
                      />
                    </label>
                  </div>
                  <p className="nota">
                    Si scambia pari per pari: stesso numero di calciatori da entrambe le
                    parti. I crediti si aggiungono per pareggiare il valore.
                  </p>

                  <button
                    className="azione"
                    style={{ marginTop: 'var(--spazio-3)' }}
                    disabled={offro.length !== chiedo.length}
                    onClick={invia}
                  >
                    Manda la proposta a {conChi}
                  </button>
                </>
              )}
            </section>
          )}

          {/* gli svincolati */}
          {dati.aperto && (
            <section>
              <h3 className="titolo-gruppo">Liberi sul mercato</h3>
              <div className="gruppo">
                <input
                  className="campo-testo"
                  value={cercaSvincolato}
                  placeholder="Cerca uno svincolato"
                  onChange={(e) => setCercaSvincolato(e.target.value)}
                />
              </div>
              <p className="nota">
                {esce
                  ? `Esce ${nomeDi(esce)}: scegli chi prende il suo posto, stesso ruolo.`
                  : 'Prima scegli chi lasci andare dalla tua rosa.'}
              </p>

              <div className="gruppo sezione lista-lunga" style={{ marginTop: 'var(--spazio-2)' }}>
                {!esce
                  ? dati.miaRosa.map((id) =>
                      rigaCalciatore(id, false, () => setEsce(id)),
                    )
                  : dati.svincolati
                      .filter((id) => {
                        const c = PER_ID.get(id)
                        const uscente = PER_ID.get(esce)
                        if (!c || !uscente || c.ruolo !== uscente.ruolo) return false
                        const t = cercaSvincolato.trim().toLowerCase()
                        return (
                          !t ||
                          c.nome.toLowerCase().includes(t) ||
                          c.squadraReale.toLowerCase().includes(t)
                        )
                      })
                      .slice(0, 30)
                      .map((id) => {
                        const c = PER_ID.get(id)!
                        return (
                          <button
                            key={id}
                            className="riga"
                            disabled={c.prezzoBase > dati.mieiCrediti}
                            onClick={() => {
                              manda({ t: 'acquista', entra: id, esce })
                              setEsce(null)
                            }}
                          >
                            <StemmaClub club={c.squadraReale} dimensione={22} />
                            <span className="principale-riga">
                              <span className="titolo-riga">{cognome(c.nome)}</span>
                              <span className="sotto-riga">{c.squadraReale}</span>
                            </span>
                            <span className="valore">
                              <span className="sigla-attributo">costa</span>
                              <span className="numero">{c.prezzoBase}</span>
                            </span>
                          </button>
                        )
                      })}
              </div>
              {esce && (
                <button
                  className="azione tenue"
                  style={{ marginTop: 'var(--spazio-2)' }}
                  onClick={() => setEsce(null)}
                >
                  Annulla
                </button>
              )}
            </section>
          )}

          {/* la chat */}
          <section>
            <h3 className="titolo-gruppo">Chat</h3>
            <div className="gruppo chat">
              {dati.messaggi.length === 0 && (
                <p className="nota" style={{ margin: 'var(--spazio-3)' }}>
                  Ancora nessuno ha parlato.
                </p>
              )}
              {dati.messaggi.map((m, i) => (
                <div
                  key={i}
                  className={`messaggio ${m.diServizio ? 'servizio' : ''} ${
                    m.da.toLowerCase() === props.nome.toLowerCase() ? 'mio' : ''
                  }`}
                >
                  <span className="chi-parla">{m.da}</span>
                  <span className="testo">{m.testo}</span>
                </div>
              ))}
              <div ref={fondoChat} />
            </div>

            <div className="gruppo" style={{ marginTop: 'var(--spazio-2)' }}>
              <label className="riga senza-pastiglia">
                <input
                  className="campo-inline sinistra"
                  value={testo}
                  maxLength={240}
                  placeholder={dati.aperto ? 'Scrivi qualcosa…' : 'Mercato chiuso'}
                  onChange={(e) => setTesto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && testo.trim()) {
                      manda({ t: 'scrivi', testo })
                      setTesto('')
                    }
                  }}
                />
                <button
                  className="collegamento"
                  disabled={!testo.trim()}
                  onClick={() => {
                    manda({ t: 'scrivi', testo })
                    setTesto('')
                  }}
                >
                  Invia
                </button>
              </label>
            </div>
          </section>
        </>
      )}

      {errore && <p className="nota centrata errore">{errore}</p>}
    </div>
  )
}
