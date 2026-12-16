/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useState } from 'react'
import {
  azzeraPassword,
  caricaIndirizzo,
  rimettiCopia,
  scaricaCopia,
  cancellaLega,
  leghe,
  soci,
  testoRecupero,
  type LegaInBreve,
  type Socio,
} from '../ui/sessione.ts'
import { copiaNegliAppunti } from '../ui/invito.ts'

interface Props {
  onChiudi: () => void
}

const giorno = (quando: number) =>
  new Date(quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * I soci del club, per chi lo ha aperto.
 *
 * Serve a una cosa sola: rimettere dentro chi ha perso la password. Non si legge
 * nessuna password — non esistono, sul server c'è solo il risultato di scrypt.
 * Si genera un codice usa e getta, glielo si manda, e la password nuova se la
 * sceglie lui. Da quel momento tutte le sue sessioni aperte cadono.
 */
export function Soci(props: Props) {
  const [elenco, setElenco] = useState<Socio[]>([])
  const [leghePresenti, setLeghe] = useState<LegaInBreve[]>([])
  /** La lega che sta per essere cancellata: la conferma è un secondo tocco. */
  const [daCancellare, setDaCancellare] = useState<string | null>(null)
  const [codici, setCodici] = useState<Record<string, string>>({})
  const [errore, setErrore] = useState('')
  const [copiato, setCopiato] = useState('')
  const [fatto, setFatto] = useState('')
  const [archivio, setArchivio] = useState<{
    attivo: boolean
    quale: string
    rotto?: boolean
    copieRiuscite?: number
    copieFallite?: number
    ultimoErrore?: string | null
  } | null>(null)

  const ricarica = () => {
    void soci().then(setElenco)
    void leghe().then(setLeghe)
  }
  useEffect(() => {
    ricarica()
    // Anche il messaggio di recupero contiene un indirizzo: deve essere quello
    // pubblico, non quello da cui stai guardando tu.
    void caricaIndirizzo()
    // Lo stato sopravvive alle pubblicazioni? Va detto qui, dove si amministra.
    void fetch('/api/salute')
      .then((r) => r.json())
      .then((d) => setArchivio(d.archivio ?? null))
      .catch(() => setArchivio(null))
  }, [])

  const azzera = async (nome: string) => {
    setErrore('')
    const esito = await azzeraPassword(nome)
    if (esito.errore || !esito.codice) {
      setErrore(esito.errore ?? 'Non ha funzionato, riprova')
      return
    }
    setCodici((c) => ({ ...c, [nome]: esito.codice! }))
    ricarica()
  }

  const elimina = async (nome: string) => {
    setErrore('')
    setDaCancellare(null)
    const esito = await cancellaLega(nome)
    if (esito.errore) setErrore(esito.errore)
    ricarica()
  }

  const scarica = async () => {
    setErrore('')
    setFatto('')
    const problema = await scaricaCopia()
    if (problema) setErrore(problema)
    else setFatto('Copia scaricata: tienila da parte')
  }

  const rimetti = async (file: File) => {
    setErrore('')
    setFatto('')
    const esito = await rimettiCopia(await file.text())
    if (esito.errore) return setErrore(esito.errore)
    setFatto(
      `Rimessi ${esito.scritti?.length ?? 0} file. Riavvia il server perché li rilegga.`,
    )
  }

  const copia = async (nome: string, codice: string) => {
    if (await copiaNegliAppunti(testoRecupero(nome, codice))) {
      setCopiato(nome)
      setTimeout(() => setCopiato(''), 2000)
    }
  }

  return (
    <div className="schermata">
      <div className="barra">
        <button className="indietro" onClick={props.onChiudi}>
          ‹ Indietro
        </button>
        <h2>Soci del club</h2>
      </div>

      <section>
        <h3 className="titolo-gruppo">
          {elenco.length} {elenco.length === 1 ? 'allenatore' : 'allenatori'}
        </h3>
        <div className="gruppo sezione">
          {elenco.map((s) => {
            const codice = codici[s.nome]
            return (
              <div key={s.nome} className="riga senza-pastiglia">
                <span className="principale-riga">
                  <span className="titolo-riga">{s.nome}</span>
                  <span className="sotto-riga">
                    {codice ? (
                      <span className="codice-invito">{codice}</span>
                    ) : s.recuperoInCorso ? (
                      'Codice già mandato, in attesa'
                    ) : (
                      `Dal ${giorno(s.dal)}`
                    )}
                  </span>
                </span>
                <span className="risposte">
                  {codice ? (
                    <>
                      <a
                        className="mini si"
                        href={`https://wa.me/?text=${encodeURIComponent(testoRecupero(s.nome, codice))}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        WhatsApp
                      </a>
                      <button className="mini no" onClick={() => void copia(s.nome, codice)}>
                        {copiato === s.nome ? 'Copiato' : 'Copia'}
                      </button>
                    </>
                  ) : (
                    <button className="mini no" onClick={() => void azzera(s.nome)}>
                      Azzera password
                    </button>
                  )}
                </span>
              </div>
            )
          })}
          {elenco.length === 0 && (
            <div className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="sotto-riga">Ancora nessuno</span>
              </span>
            </div>
          )}
        </div>
        <p className="nota">
          Le password non le vede nessuno, nemmeno tu. Se un socio la perde, gli
          fai un codice: vale mezz'ora e una volta sola, e la nuova se la sceglie
          lui. Appena la cambia, tutti i telefoni dove era entrato devono
          rientrare.
        </p>
      </section>

      <section>
        <h3 className="titolo-gruppo">Leghe</h3>
        <div className="gruppo sezione">
          {leghePresenti.map((l) => (
            <div key={l.nome} className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="titolo-riga">{l.nome}</span>
                <span className="sotto-riga">
                  {l.membri} {l.membri === 1 ? 'allenatore' : 'allenatori'} ·{' '}
                  {l.giornate === 0 ? 'non ancora iniziata' : `${l.giornate}ª giornata`}
                </span>
              </span>
              <span className="risposte">
                {daCancellare === l.nome ? (
                  <>
                    <button className="mini no" onClick={() => void elimina(l.nome)}>
                      Cancella davvero
                    </button>
                    <button className="mini" onClick={() => setDaCancellare(null)}>
                      No
                    </button>
                  </>
                ) : (
                  <button className="mini" onClick={() => setDaCancellare(l.nome)}>
                    Cancella
                  </button>
                )}
              </span>
            </div>
          ))}
          {leghePresenti.length === 0 && (
            <div className="riga senza-pastiglia">
              <span className="principale-riga">
                <span className="sotto-riga">Nessuna lega: se ne crea una entrando in un'asta</span>
              </span>
            </div>
          )}
        </div>
        <p className="nota">
          Una lega nasce da sola quando qualcuno entra in un'asta con un nome nuovo, e
          chiunque sia nel club può crearne. Cancellarla porta via classifica, rose, crediti
          e asta: non si torna indietro.
        </p>
      </section>

      <section>
        <h3 className="titolo-gruppo">Copia di sicurezza</h3>
        <div className="gruppo sezione">
          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">
                {archivio === null
                  ? '…'
                  : archivio.rotto
                    ? 'L\'archivio si è rotto'
                    : archivio.attivo
                      ? 'Lo stato è al sicuro'
                      : 'Lo stato NON è al sicuro'}
              </span>
              <span className="sotto-riga">
                {archivio === null
                  ? '…'
                  : archivio.rotto
                    ? `Le copie non partono più: ${archivio.ultimoErrore ?? 'errore sconosciuto'}`
                    : archivio.attivo
                      ? `Copia continua su ${archivio.quale} · ${archivio.copieRiuscite ?? 0} copie fatte`
                      : 'Nessun archivio: ogni pubblicazione azzera utenti, leghe e aste'}
              </span>
            </span>
            <span
              className={`pallino ${archivio?.attivo && !archivio.rotto ? 'verde' : 'rosso'}`}
            />
          </div>

          <div className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Scarica una copia</span>
              <span className="sotto-riga">Utenti, inviti, leghe e aste in un file solo</span>
            </span>
            <button className="mini" onClick={() => void scarica()}>
              Scarica
            </button>
          </div>

          <label className="riga senza-pastiglia">
            <span className="principale-riga">
              <span className="titolo-riga">Rimetti una copia</span>
              <span className="sotto-riga">Sovrascrive tutto, poi va riavviato il server</span>
            </span>
            <span className="mini">Scegli il file</span>
            <input
              type="file"
              accept="application/json,.json"
              className="file-nascosto"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void rimetti(f)
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <p className="nota">
          La copia si scarica sul telefono o sul computer e non dipende da nessun servizio:
          è quella che salva la stagione anche il giorno in cui tutto il resto va storto.
        </p>
      </section>

      {errore && <p className="nota centrata errore">{errore}</p>}
      {fatto && !errore && <p className="nota centrata fatto">{fatto}</p>}
    </div>
  )
}
