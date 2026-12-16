/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useState } from 'react'
import {
  accedi,
  nomiDalFondatore,
  recupera,
  registrati,
  rientraDaFondatore,
  servePorta,
  ultimoNome,
  type Porta,
} from '../ui/sessione.ts'
import { Logo } from '../ui/Logo.tsx'

interface Props {
  onEntrato: (nome: string, amministratore: boolean) => void
}

type Modo = 'entra' | 'nuovo' | 'recupero' | 'fondatore'

/**
 * La porta del club.
 *
 * È la prima cosa che si vede, e per parecchie persone sarà anche l'unica prima
 * di decidere se il gioco merita: quindi non è un modulo, è una soglia. Sopra
 * c'è lo stadio di notte — la luce che sale dal basso, le righe del campo in
 * fuga — e sotto la parte pratica, sobria come il resto dell'app.
 *
 * La regola dietro: **il nome lo decide il server**. Prima bastava scriverlo per
 * essere quella persona, e quindi per prendere il posto di un altro in un'asta
 * o in classifica.
 */
export function Accesso(props: Props) {
  const [modo, setModo] = useState<Modo>('entra')
  // Il nome dell'ultima volta su questo telefono: è la cura più semplice al
  // "ricordo la password ma non il nome", che qui è un vicolo cieco perché
  // l'identità è il nome, non una mail.
  const [nome, setNome] = useState(() => ultimoNome())
  const [password, setPassword] = useState('')
  const [codice, setCodice] = useState('')
  const [errore, setErrore] = useState('')
  const [inCorso, setInCorso] = useState(false)
  /** I nomi iscritti, quando si arriva dalla porta del fondatore. */
  const [nomiTrovati, setNomiTrovati] = useState<string[] | null>(null)
  const [porta, setPorta] = useState<Porta>({
    serveInvito: true,
    serveChiave: false,
    chiaveDaAmbiente: false,
  })

  useEffect(() => {
    void servePorta().then((p) => {
      setPorta(p)
      // Club vuoto: l'unica cosa che si può fare è aprirlo.
      if (p.serveChiave) setModo('nuovo')
    })
  }, [])

  /** Se serve un codice, e quale. */
  const chiede: 'invito' | 'fondatore' | 'recupero' | null =
    modo === 'fondatore'
      ? 'fondatore'
      : modo === 'recupero'
      ? 'recupero'
      : modo === 'nuovo'
        ? porta.serveChiave
          ? 'fondatore'
          : 'invito'
        : null

  const manda = async () => {
    setErrore('')
    setInCorso(true)
    try {
      const esito =
        modo === 'fondatore'
          ? await rientraDaFondatore(codice, nome, password)
          : modo === 'nuovo'
            ? await registrati(nome, password, codice)
            : modo === 'recupero'
              ? await recupera(nome, codice, password)
              : await accedi(nome, password)
      props.onEntrato(esito.nome, esito.amministratore)
    } catch (e) {
      setErrore(e instanceof Error ? e.message : 'Non ha funzionato')
    } finally {
      setInCorso(false)
    }
  }

  /**
   * Cosa manca per poter entrare, detto a parole.
   *
   * Un pulsante spento e basta è un vicolo cieco: chi ci sbatte non ha modo di
   * capire quale dei tre campi non va, e prova a caso. Andrea ci è rimasto
   * bloccato — aveva il codice giusto in mano e il pulsante non si accendeva.
   */
  const manca: string | null =
    nome.trim().length < 2
      ? modo === 'fondatore'
        ? 'Scegli il nome da riaprire'
        : 'Scrivi il nome che vuoi usare in campo'
      : chiede !== null && codice.trim().length < 5
        ? chiede === 'fondatore'
          ? 'Manca la parola del fondatore'
          : chiede === 'recupero'
            ? 'Manca il codice che ti hanno mandato'
            : "Manca il codice d'invito"
        : password.length < 4
          ? modo === 'recupero'
            ? 'Scegli una password nuova, almeno 4 caratteri'
            : 'Scegli una password, almeno 4 caratteri'
          : null

  const pronto = manca === null && !inCorso

  const cambiaModo = (m: Modo) => {
    if (m !== modo) setCodice('')
    setModo(m)
    setErrore('')
  }

  return (
    <div className="schermata accesso">
      {/*
        Lo stadio di notte. Non è una fotografia — non ne abbiamo una e non
        vogliamo dipendere da un file da scaricare — ma le stesse quattro cose
        che lo fanno riconoscere: le torri faro accese in alto, i fasci di luce
        che scendono, la macchia della folla e il prato in prospettiva col
        cerchio di centrocampo.
      */}
      <div className="notte" aria-hidden="true">
        <span className="torre sinistra" />
        <span className="torre destra" />
        <span className="fascio sinistro" />
        <span className="fascio destro" />
        <span className="folla" />
        <span className="prato">
          <span className="cerchio" />
          <span className="mediana" />
        </span>
      </div>

      <header className="soglia">
        <Logo dimensione={104} />
        <h1 className="titolo-club">
          <span className="sigla-club">V L G</span>
          <span className="motto-club">Verso la Gloria</span>
        </h1>
        <p className="claim">Il club privato VLG accetta solo ingressi su invito.</p>
      </header>

      {porta.serveChiave ? (
        <div className="primo-ingresso">
          <p className="nota centrata">
            Il club è ancora vuoto: lo apri tu. Serve la <b>parola del fondatore</b>, e la
            sa solo chi ha in mano il server.
          </p>
          {/*
            Quale delle due strade è attiva, detto dal server. È la risposta alla
            domanda che fa perdere più tempo di tutte: "ho messo il segreto, ma
            lo sta leggendo?".
          */}
          <p className={`sorgente-parola ${porta.chiaveDaAmbiente ? 'ambiente' : 'generata'}`}>
            {porta.chiaveDaAmbiente
              ? 'Il server sta leggendo VLG_FONDATORE: la parola è quella che hai scelto tu.'
              : 'VLG_FONDATORE non è impostata: la parola è quella generata, nei log.'}
          </p>
          <ol className="dove-trovarla">
            <li className={porta.chiaveDaAmbiente ? 'spenta' : ''}>
              <b>Su Replit</b>: apri il progetto, scheda <b>Console</b> — o <b>Logs</b> se
              stai guardando il deploy pubblicato — e cerca il riquadro <i>«Il club VLG è
              ancora vuoto»</i>. Se è finito troppo in alto, ricarica questa pagina fra un
              minuto: ricompare in fondo.
            </li>
            <li className={porta.chiaveDaAmbiente ? 'accesa' : ''}>
              <b>Se preferisci sceglierla tu</b>: mettila in <b>Secrets</b> con nome{' '}
              <code>VLG_FONDATORE</code> e riavvia. Da quel momento la parola è quella.
            </li>
          </ol>
        </div>
      ) : (
        <section>
          <div className="gruppo sezione">
            <button className="riga senza-pastiglia" onClick={() => cambiaModo('entra')}>
              <span className="principale-riga">
                <span className="titolo-riga">Ho già un accesso</span>
              </span>
              {modo === 'entra' && <span className="spunta">✓</span>}
            </button>
            <button className="riga senza-pastiglia" onClick={() => cambiaModo('nuovo')}>
              <span className="principale-riga">
                <span className="titolo-riga">Ho un codice invito</span>
              </span>
              {modo === 'nuovo' && <span className="spunta">✓</span>}
            </button>
          </div>
        </section>
      )}

      <section>
        <div className="gruppo sezione">
          <label className="riga senza-pastiglia">
            <span className="etichetta-campo">Nome</span>
            <input
              className="campo-inline"
              value={nome}
              maxLength={24}
              autoCapitalize="words"
              autoCorrect="off"
              placeholder="Come ti chiamano in campo"
              onChange={(e) => setNome(e.target.value)}
            />
          </label>

          {chiede && (
            <label className="riga senza-pastiglia">
              <span className="etichetta-campo">
                {chiede === 'invito' ? 'Invito' : chiede === 'fondatore' ? 'Parola' : 'Codice'}
              </span>
              <input
                className="campo-inline codice"
                value={codice}
                /*
                  La parola del fondatore la scegli tu e può essere lunga: con il
                  limite da codice invito (otto caratteri) veniva troncata mentre
                  la si scriveva, e non c'era modo di accorgersene.
                */
                maxLength={chiede === 'fondatore' ? 48 : 8}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder={chiede === 'fondatore' ? 'La tua parola' : 'ABC-234'}
                onChange={(e) => setCodice(e.target.value.toUpperCase())}
              />
            </label>
          )}

          <label className="riga senza-pastiglia">
            <span className="etichetta-campo">{modo === 'recupero' ? 'Nuova' : 'Password'}</span>
            <input
              className="campo-inline"
              type="password"
              value={password}
              maxLength={64}
              placeholder="Almeno 4 caratteri"
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && pronto) void manda()
              }}
            />
          </label>
        </div>

        <p className="nota">
          {modo === 'entra' && !nome
            ? 'Non ricordi il nome? Chi amministra il club lo vede nell\'elenco dei soci e può mandarti un codice per rientrare. '
            : ''}
          {modo === 'recupero'
            ? "Serve il codice che ti ha mandato chi amministra il club. Vale mezz'ora e una volta sola."
            : chiede === 'fondatore'
              ? 'Il nome che scegli è quello che vedranno tutti gli altri, e non si cambia.'
              : chiede === 'invito'
                ? 'Serve il codice che ti ha mandato un socio. Il nome che scegli è quello che vedranno gli altri in classifica e in chat: non si cambia.'
                : 'Se sbagli cinque volte di fila devi aspettare un minuto.'}
        </p>
      </section>

      <button className="azione grande" disabled={!pronto} onClick={() => void manda()}>
        {inCorso
          ? 'Un attimo…'
          : chiede === 'fondatore'
            ? 'Apri il club'
            : modo === 'nuovo'
              ? 'Entra nel club'
              : modo === 'recupero'
                ? 'Cambia password'
                : modo === 'fondatore'
                  ? 'Rientra'
                  : 'Entra'}
      </button>

      {errore && <p className="nota centrata errore">{errore}</p>}

      {!errore && manca && <p className="nota centrata cosa-manca">{manca}</p>}

      {/*
        La porta di servizio.

        Sta in fondo e scritta piccola perché serve a una persona sola — chi
        possiede il server — ma **deve esserci**: senza, chi amministra il club
        e dimentica la password resta chiuso fuori per sempre, perché il
        recupero passa da un amministratore e l'amministratore è lui. È
        successo, e da chiuso fuori non c'era niente da fare.
      */}
      {modo !== 'fondatore' && modo !== 'nuovo' && (
        <button className="collegamento-tenue" onClick={() => cambiaModo('fondatore')}>
          Ho la parola del fondatore
        </button>
      )}

      {modo === 'fondatore' && (
        <div className="porta-servizio">
          <p className="nota">
            Con la parola che sta nei segreti del server puoi rimettere la password di
            un iscritto e rientrare.
          </p>
          <button
            className="azione tenue"
            disabled={codice.trim().length < 5 || inCorso}
            onClick={() => {
              setErrore('')
              setInCorso(true)
              nomiDalFondatore(codice)
                .then(setNomiTrovati)
                .catch((e: Error) => setErrore(e.message))
                .finally(() => setInCorso(false))
            }}
          >
            Fammi vedere i nomi iscritti
          </button>

          {nomiTrovati && nomiTrovati.length === 0 && (
            <p className="nota">Non risulta iscritto nessuno: il club è vuoto.</p>
          )}

          {nomiTrovati && nomiTrovati.length > 0 && (
            <div className="nomi-trovati">
              {nomiTrovati.map((n) => (
                <button
                  key={n}
                  className={`nome-trovato ${nome === n ? 'scelto' : ''}`}
                  onClick={() => setNome(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          )}

          <button className="collegamento-tenue" onClick={() => cambiaModo('entra')}>
            Torna indietro
          </button>
        </div>
      )}

      {!porta.serveChiave &&
        (modo !== 'recupero' ? (
          <button className="azione testo" onClick={() => cambiaModo('recupero')}>
            Ho dimenticato la password
          </button>
        ) : (
          <button className="azione testo" onClick={() => cambiaModo('entra')}>
            Torna indietro
          </button>
        ))}

      <p className="nota centrata piccolissima">
        Le password non le conosce nessuno, nemmeno chi amministra: se la perdi ti viene dato
        un codice per sceglierne una nuova.
      </p>
    </div>
  )
}
