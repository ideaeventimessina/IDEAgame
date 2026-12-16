/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useState } from 'react'
import type { RigaClassifica, Risultato } from '@shared/lega/classifica.ts'
import type { Giornata } from '@shared/lega/calendario.ts'

export interface Riassunto {
  nome: string
  membri: string[]
  aperturaAsta: number | null
  /** Falso finché non si è chiusa la prima asta: la stagione non è cominciata. */
  stagioneAperta: boolean
  classifica: RigaClassifica[]
  risultati: Risultato[]
  giornata: Giornata | null
  ciclo: number
  giornatePerCiclo: number
  giornateGiocate: number
}

interface Props {
  lega: string
  io: string
  onChiudi: () => void
}

/** Legge la classifica dal server: la calcola lui, il client la disegna e basta. */
export function usaLega(lega: string | null): Riassunto | null {
  const [dati, setDati] = useState<Riassunto | null>(null)

  useEffect(() => {
    if (!lega) return
    let vivo = true
    const leggi = async () => {
      try {
        const r = await fetch(`/api/lega/${encodeURIComponent(lega)}`)
        if (!r.ok) return
        const d = (await r.json()) as Riassunto
        if (vivo) setDati(d)
      } catch {
        // Server irraggiungibile: si resta con quello che si ha.
      }
    }
    void leggi()
    const t = setInterval(leggi, 20000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [lega])

  return dati
}

export function Classifica(props: Props) {
  const dati = usaLega(props.lega)

  const mioNome = props.io.trim().toLowerCase()
  const sonoIo = (n: string) => n.trim().toLowerCase() === mioNome

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Classifica · {props.lega}</h2>
      </div>

      {!dati && <p className="nota">Sto leggendo la classifica…</p>}

      {dati && dati.classifica.length === 0 && (
        <p className="nota">
          Ancora nessuno iscritto a questa lega. Si entra dall'asta: chi partecipa
          all'asta entra anche in classifica.
        </p>
      )}

      {dati && dati.classifica.length > 0 && (
        <>
          <section>
            <div className="gruppo tabellone-classifica">
              <div className="riga-classifica intestazione">
                <span className="posto">#</span>
                <span className="chi">Allenatore</span>
                <span className="numero">G</span>
                <span className="numero">DR</span>
                <span className="numero punti">Pt</span>
              </div>
              {dati.classifica.map((r, i) => (
                <div
                  key={r.allenatore}
                  className={`riga-classifica ${sonoIo(r.allenatore) ? 'sono-io' : ''}`}
                >
                  <span className="posto">{i + 1}</span>
                  <span className="chi">
                    <span className="nome-allenatore">{r.allenatore}</span>
                    <span className="andamento">
                      {r.andamento.length === 0
                        ? '—'
                        : r.andamento.map((e, j) => (
                            <i key={j} className={`esito ${e}`}>
                              {e}
                            </i>
                          ))}
                    </span>
                  </span>
                  <span className="numero">{r.giocate}</span>
                  <span className="numero">
                    {r.differenza > 0 ? `+${r.differenza}` : r.differenza}
                  </span>
                  <span className="numero punti">{r.punti}</span>
                </div>
              ))}
            </div>
            <p className="nota">
              Vittoria 3 punti e 50 crediti, pareggio 1 punto e 15 crediti. A pari
              punti conta la differenza reti, poi i gol fatti, poi lo scontro diretto.
            </p>
          </section>

          {dati.giornata && (
            <section>
              <h3 className="titolo-gruppo">
                Prossima giornata · {dati.giornateGiocate + 1}
                {dati.giornatePerCiclo > 0 && ` di ${dati.giornatePerCiclo}`}
              </h3>
              <div className="gruppo sezione">
                {dati.giornata.partite.map((p) => (
                  <div key={`${p.casa}-${p.ospite}`} className="riga senza-pastiglia">
                    <span className="principale-riga">
                      <span className="titolo-riga">
                        {p.casa} <i className="contro">–</i> {p.ospite}
                      </span>
                    </span>
                  </div>
                ))}
                {dati.giornata.riposa && (
                  <div className="riga senza-pastiglia">
                    <span className="principale-riga">
                      <span className="sotto-riga">Riposa {dati.giornata.riposa}</span>
                    </span>
                  </div>
                )}
              </div>
            </section>
          )}

          {dati.risultati.length > 0 && (
            <section>
              <h3 className="titolo-gruppo">Ultimi risultati</h3>
              <div className="gruppo sezione">
                {dati.risultati.map((r, i) => (
                  <div key={i} className="riga senza-pastiglia">
                    <span className="principale-riga">
                      <span className="titolo-riga">
                        {r.casa} <b>{r.golCasa}–{r.golOspite}</b> {r.ospite}
                      </span>
                      {r.aTavolino && <span className="sotto-riga">A tavolino</span>}
                    </span>
                    <span className="valore-semplice">{r.giornata}ª</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
