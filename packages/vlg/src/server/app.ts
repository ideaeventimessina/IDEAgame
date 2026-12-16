/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Costruzione del server VLG: HTTP per il client compilato, WebSocket per le partite.
 *
 * Sta in un modulo a parte, separato da index.ts, così i test possono avviarlo
 * su una porta a caso senza far partire il processo vero.
 */

import express, { type NextFunction, type Request, type Response } from 'express'
import { createServer, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { dirname, join, sep } from 'node:path'
import { existsSync } from 'node:fs'
import { WebSocketServer, type WebSocket } from 'ws'
import { Gestore } from './match/gestore.ts'
import {
  decodificaInput,
  formazioneValida,
  VERSIONE_PROTOCOLLO,
} from '../shared/rete/protocollo.ts'
import type { DaClient, DalServer } from '../shared/rete/protocollo.ts'
import type { TeamId } from '../shared/sim/types.ts'
import type { Stanza } from './match/stanza.ts'
import {
  StanzaAsta,
  arrestaTutteLeAste,
  dimenticaAsta,
  elencoAste,
  stanzaAsta,
} from './lega/stanzaAsta.ts'
import {
  caricaListoneSalvato,
  statoCartellaDati,
  versioneCompilata,
} from './data/listoneSuDisco.ts'
import { comeVaLArchivio, rimettiTuttoLoStato, tuttoLoStato } from './data/archivio.ts'
import { diagnosiMemoria } from './data/memoria.ts'
import {
  caricaLegheSalvate,
  elencoLeghe,
  eliminaLega,
  lega,
  legheDi,
  rinominaOvunque,
} from './lega/lega.ts'
import { avviaOrologioMercato, stanzaMercato, type StanzaMercato } from './lega/stanzaMercato.ts'
import { CALCIATORI, ORIGINE } from '../shared/dati/serieA.ts'
import { elencoIndisponibili, quandoAggiornati } from '../shared/dati/indisponibili.ts'
import {
  accedi,
  creaInvito,
  esci,
  invitiDi,
  nomeDaToken,
  quantiRegistrati,
  registra,
  serveInvito,
  serveChiaveFondatore,
  chiaveDallAmbiente,
  profiloDi,
  rinomina,
  cambiaPassword,
  esciAltrove,
  eLaParolaDelFondatore,
  nomiIscritti,
  rientraDaFondatore,
  annunciaFondatore,
  creaRecupero,
  eAmministratore,
  elencoSoci,
  usaRecupero,
} from './auth/utenti.ts'

const qui = dirname(fileURLToPath(import.meta.url))
const radice = join(qui, '..', '..')

interface Sessione {
  stanza: Stanza
  team: TeamId
}

function invia(ws: WebSocket, m: DalServer): void {
  if (ws.readyState === 1) ws.send(JSON.stringify(m))
}

export interface ServerVlg {
  server: Server
  gestore: Gestore
  chiudi(): Promise<void>
}

export function creaServer(opzioni: { durataTempoSec?: number } = {}): ServerVlg {
  const app = express()
  // Le copie di sicurezza sono più grandi del solito messaggino JSON.
  app.use(express.json({ limit: '12mb' }))

  const gestore = new Gestore(opzioni.durataTempoSec)

  // Se c'è un listone scaricato dal provider, da qui in poi vale quello.
  caricaListoneSalvato()
  // Un solo orologio per far scadere le proposte alla chiusura del mercato.
  avviaOrologioMercato()
  // Se il club è ancora vuoto, dice nei log come aprirlo.
  annunciaFondatore(true)
  // Le leghe già esistenti tornano in memoria: l'elenco deve dire la verità
  // anche subito dopo un riavvio.
  caricaLegheSalvate()

  // Il client se lo fa dare da qui: così i due parlano degli stessi calciatori.
  app.get('/api/listone', (_req, res) => {
    res.json({
      origine: ORIGINE,
      calciatori: CALCIATORI,
      // Chi è fuori per infortunio o squalifica: il client non deve farlo schierare.
      indisponibili: elencoIndisponibili(),
      indisponibiliDal: quandoAggiornati(),
    })
  })

  // ---------------------------------------------------------------- accessi

  /** Il client lo chiede prima di mostrare il modulo: cosa serve per entrare? */
  app.get('/api/porta', (_req, res) => {
    // Se il club è ancora vuoto, la parola per aprirlo ricompare in fondo ai
    // log proprio adesso: chi si affaccia alla porta la trova dove sta
    // guardando, non sepolta all'avvio di mezz'ora fa.
    annunciaFondatore()
    res.json({
      serveInvito: serveInvito(),
      serveChiave: serveChiaveFondatore(),
      chiaveDaAmbiente: chiaveDallAmbiente(),
    })
  })

  app.post('/api/registrati', (req, res) => {
    const esito = registra(
      String(req.body?.nome ?? ''),
      String(req.body?.password ?? ''),
      String(req.body?.invito ?? ''),
    )
    if (!esito.ok) return res.status(400).json({ errore: esito.motivo })
    res.json({ token: esito.token, nome: esito.nome, amministratore: eAmministratore(esito.nome) })
  })

  /**
   * La porta di servizio di chi possiede il server.
   *
   * Due cose sole, e tutt'e due chiedono la parola del fondatore: **quali nomi
   * esistono** e **rimetti la password di uno di quei nomi**. Serviva da
   * sempre, e mancava: chi amministra il club non poteva più rientrare se
   * dimenticava la password, perché il recupero passa da un amministratore e
   * l'amministratore era lui.
   *
   * Non indebolisce niente: vale quanto la parola del fondatore, che sta nei
   * segreti del server. Chi ce l'ha ha già in mano il file degli account.
   */
  app.post('/api/fondatore', (req, res) => {
    const parola = String(req.body?.parola ?? '')
    if (!eLaParolaDelFondatore(parola)) {
      // Lento di proposito: è l'unica porta che accetta un segreto indovinabile
      // a forza bruta, e mezzo secondo per tentativo la rende inutile da forzare.
      return setTimeout(
        () => res.status(403).json({ errore: 'Parola del fondatore sbagliata' }),
        500,
      )
    }

    if (req.body?.azione === 'elenco') {
      return res.json({ nomi: nomiIscritti() })
    }

    const esito = rientraDaFondatore(
      parola,
      String(req.body?.nome ?? ''),
      String(req.body?.password ?? ''),
    )
    if (!esito.ok) return res.status(400).json({ errore: esito.motivo })
    res.json({ token: esito.token, nome: esito.nome, amministratore: eAmministratore(esito.nome) })
  })

  app.post('/api/accedi', (req, res) => {
    const esito = accedi(String(req.body?.nome ?? ''), String(req.body?.password ?? ''))
    // 401 e non 400: è un rifiuto, non una richiesta malfatta.
    if (!esito.ok) return res.status(401).json({ errore: esito.motivo })
    res.json({
      token: esito.token,
      nome: esito.nome,
      amministratore: eAmministratore(esito.nome),
      altriAccessi: esito.altriAccessi,
    })
  })

  /** Il client lo chiama all'avvio per sapere se la sessione vale ancora. */
  app.get('/api/io', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    res.json({ nome, amministratore: eAmministratore(nome) })
  })

  app.post('/api/esci', (req, res) => {
    esci(String(req.headers['x-vlg-token'] ?? ''))
    res.json({ ok: true })
  })

  /** I tuoi inviti: quelli ancora liberi e quelli già usati. */
  app.get('/api/inviti', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    res.json({ inviti: invitiDi(nome) })
  })

  app.post('/api/inviti', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    const esito = creaInvito(nome)
    if (!esito.ok) return res.status(400).json({ errore: esito.motivo })
    res.json({ codice: esito.codice })
  })

  // ---------------------------------------------------------------- profilo

  /** Chi sei, da quando, quanti ne hai fatti entrare, in quante leghe stai. */
  app.get('/api/profilo', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    const p = profiloDi(nome)
    if (!p) return res.status(404).json({ errore: 'Non ti trovo' })
    res.json({ ...p, amministratore: eAmministratore(nome), leghe: legheDi(nome) })
  })

  /**
   * Cambia il nome. Serve la password, perché il nome è quello che gli altri
   * vedono in classifica e in chat.
   */
  app.post('/api/profilo/nome', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })

    const esito = rinomina(nome, String(req.body?.password ?? ''), String(req.body?.nuovo ?? ''))
    if (!esito.ok) return res.status(400).json({ errore: esito.motivo })

    // Le leghe tengono crediti, rose e risultati per nome: se non si spostano
    // anche lì, uno sparisce dalla propria classifica lasciandoci i suoi punti.
    const leghe = rinominaOvunque(esito.prima, esito.nome)
    console.log(`[profilo] ${esito.prima} adesso è ${esito.nome} (${leghe} leghe aggiornate)`)
    res.json({ nome: esito.nome, legheAggiornate: leghe })
  })

  app.post('/api/profilo/password', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    const esito = cambiaPassword(
      nome,
      String(req.body?.vecchia ?? ''),
      String(req.body?.nuova ?? ''),
    )
    if (!esito.ok) return res.status(400).json({ errore: esito.motivo })
    res.json({ ok: true })
  })

  /** Chiude tutte le sessioni tranne questa. */
  app.post('/api/esci-altrove', (req, res) => {
    const token = String(req.headers['x-vlg-token'] ?? '')
    if (!nomeDaToken(token)) return res.status(401).json({ errore: 'Sessione scaduta' })
    res.json({ chiuse: esciAltrove(token) })
  })

  // ------------------------------------------------- copia di sicurezza

  /**
   * Tutto lo stato in un file solo, da scaricare e tenere.
   *
   * È la rete che non dipende da nessuno: se l'archivio non c'è, o se un giorno
   * Replit cambia le regole, questo file è la stagione. Lo può prendere solo chi
   * amministra il club — dentro ci sono nomi, inviti e impronte delle password.
   */
  app.get('/api/copia', (req, res) => {
    const chi = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!chi) return res.status(401).json({ errore: 'Sessione scaduta' })
    if (!eAmministratore(chi)) {
      return res.status(403).json({ errore: 'Solo chi amministra il club può scaricare la copia' })
    }
    const oggi = new Date().toISOString().slice(0, 10)
    res.setHeader('content-disposition', `attachment; filename="vlg-${oggi}.json"`)
    res.json({ versione: 1, fatta: new Date().toISOString(), dati: tuttoLoStato() })
  })

  /**
   * Rimette una copia scaricata prima. Sovrascrive, e va riavviato dopo:
   * i moduli hanno già in memoria quello che c'era.
   */
  app.post('/api/copia', (req, res) => {
    const chi = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!chi) return res.status(401).json({ errore: 'Sessione scaduta' })
    if (!eAmministratore(chi)) {
      return res.status(403).json({ errore: 'Solo chi amministra il club può rimettere una copia' })
    }
    const dati = req.body?.dati
    if (!dati || typeof dati !== 'object') {
      return res.status(400).json({ errore: 'Questo file non è una copia di VLG' })
    }
    const scritti = rimettiTuttoLoStato(dati as Record<string, unknown>)
    console.log(`[copia] ${chi} ha rimesso ${scritti.length} file`)
    res.json({ scritti })
  })

  // ------------------------------------------------- amministrazione del club

  /** L'elenco dei soci. Lo vede solo chi amministra. */
  app.get('/api/soci', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    if (!eAmministratore(nome)) return res.status(403).json({ errore: 'Non sei tu che amministri' })
    res.json({ soci: elencoSoci() })
  })

  /**
   * Azzera la password di un socio.
   * Non restituisce una password: restituisce un codice usa e getta con cui il
   * socio se ne sceglie una nuova. Nessuno vede mai la password di un altro.
   */
  app.post('/api/soci/recupero', (req, res) => {
    const nome = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!nome) return res.status(401).json({ errore: 'Sessione scaduta' })
    const esito = creaRecupero(nome, String(req.body?.perChi ?? ''))
    if (!esito.ok) return res.status(403).json({ errore: esito.motivo })
    res.json({ codice: esito.codice, scadeIl: esito.scadeIl })
  })

  /** Il socio usa il codice e si sceglie la password nuova. */
  app.post('/api/recupera', (req, res) => {
    const esito = usaRecupero(
      String(req.body?.nome ?? ''),
      String(req.body?.codice ?? ''),
      String(req.body?.password ?? ''),
    )
    if (!esito.ok) return res.status(400).json({ errore: esito.motivo })
    res.json({ token: esito.token, nome: esito.nome, amministratore: eAmministratore(esito.nome) })
  })

  /**
   * Lo stato di salute, fatto per essere aperto col dito quando qualcosa non va.
   *
   * Risponde a due domande che altrimenti si tirano a indovinare: **quale
   * codice sta girando** (commit e data, scritti in fase di compilazione) e
   * **se la cartella dei dati si può scrivere**. Senza la seconda non si
   * registra nessuno e non si salva niente; senza la prima si guarda l'app e
   * ci si chiede se il deploy sia andato.
   */
  /**
   * L'indirizzo pubblico del club: quello da mettere negli inviti.
   *
   * Non si può ricavare dal browser di chi invita. Se l'amministratore sta
   * guardando l'app dall'anteprima dell'editor — che su Replit ha un indirizzo
   * `*.replit.dev` vivo solo mentre il suo workspace è acceso — il link finito
   * nell'invito dà a tutti gli altri una pagina di errore. È successo davvero:
   * inviti mandati, e dall'altra parte il 404 di Replit.
   *
   * Lo sa il server, e in ordine: quello che gli è stato detto in
   * `VLG_INDIRIZZO`, altrimenti il primo dominio che Replit gli assegna.
   */
  app.get('/api/indirizzo', (_req, res) => {
    const scelto = (process.env.VLG_INDIRIZZO ?? '').trim()
    const daReplit = (process.env.REPLIT_DOMAINS ?? '').split(',')[0]?.trim()
    const grezzo = scelto || daReplit || ''
    const pubblico = grezzo
      ? grezzo.startsWith('http')
        ? grezzo.replace(/\/+$/, '')
        : `https://${grezzo.replace(/\/+$/, '')}`
      : null
    res.json({ pubblico })
  })

  app.get('/api/salute', (_req, res) => {
    res.json({
      ok: true,
      servizio: 'vlg',
      versione: '0.1.0',
      stanze: gestore.quante,
      allenatori: quantiRegistrati(),
      dati: statoCartellaDati(),
      archivio: comeVaLArchivio(),
      memoria: diagnosiMemoria(),
      codice: versioneCompilata(),
    })
  })

  // Classifica, calendario e ultimi risultati di una lega.
  app.get('/api/lega/:nome', (req, res) => {
    res.json(lega(String(req.params.nome)).riassunto())
  })

  app.get('/api/leghe', (_req, res) => {
    res.json(elencoLeghe())
  })

  /**
   * Cancella una lega. Solo chi amministra il club, e non si torna indietro:
   * se ne vanno classifica, rose, crediti e l'asta.
   */
  app.delete('/api/lega/:nome', (req, res) => {
    const chi = nomeDaToken(String(req.headers['x-vlg-token'] ?? ''))
    if (!chi) return res.status(401).json({ errore: 'Sessione scaduta' })
    if (!eAmministratore(chi)) {
      return res.status(403).json({ errore: 'Solo chi amministra il club può cancellare una lega' })
    }
    const nome = String(req.params.nome)
    dimenticaAsta(nome)
    const esito = eliminaLega(nome)
    if (!esito.ok) return res.status(404).json({ errore: esito.motivo ?? 'Non ci sono riuscito' })
    console.log(`[leghe] ${chi} ha cancellato la lega ${nome}`)
    res.json({ ok: true })
  })

  app.get('/api/stanze', (_req, res) => {
    res.json({ partite: gestore.elenco(), aste: elencoAste() })
  })

  const client = join(radice, 'dist', 'client')
  if (existsSync(client)) {
    /*
      Due politiche di cache opposte, ed è di proposito.

      I file sotto `assets/` hanno l'impronta del contenuto nel nome: se cambia
      il contenuto cambia il nome, quindi si possono tenere per sempre.
      `index.html` no: è lui che dice **quali** impronte caricare, e se il
      browser se lo tiene continua a chiedere i pezzi della pubblicazione
      precedente — cioè resta indietro senza accorgersene, che è il modo in cui
      ci si ritrova un client vecchio contro un server nuovo.
    */
    app.use(
      express.static(client, {
        setHeaders(res, percorso) {
          if (percorso.includes(`${sep}assets${sep}`)) {
            res.setHeader('cache-control', 'public, max-age=31536000, immutable')
          } else {
            res.setHeader('cache-control', 'no-cache')
          }
        },
      }),
    )
    app.get('*', (_req, res) => {
      res.setHeader('cache-control', 'no-cache')
      res.sendFile(join(client, 'index.html'))
    })
  }

  /**
   * L'ultima rete.
   *
   * Se un handler esplode, Express risponde con la sua pagina di errore in
   * testo semplice — e il client, che si aspetta JSON, mostra
   * *Unexpected token 'I', "Internal S"... is not valid JSON*: un messaggio che
   * non dice niente a chi sta provando a entrare e niente nemmeno a chi deve
   * ripararlo. Da qui in poi esce sempre JSON, e la causa vera finisce nei log.
   */
  app.use((errore: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error(`[errore] ${req.method} ${req.path}:`, errore)
    if (res.headersSent) return
    res.status(500).json({
      errore: "Il server ha avuto un problema. Riprova; se insiste, guarda i log.",
      dettaglio: errore instanceof Error ? errore.message : String(errore),
    })
  })

  const server = createServer(app)
  const wss = new WebSocketServer({ server, path: '/ws' })

  wss.on('connection', (ws) => {
    let sessione: Sessione | null = null
    let sessioneAsta: { stanza: StanzaAsta; id: string } | null = null
    let sessioneMercato: { stanza: StanzaMercato; nome: string } | null = null
    /** La partita che si sta guardando, se si è in tribuna invece che in campo. */
    let tribuna: Stanza | null = null
    /** Chi sei davvero. Finché è null il server non accetta altri comandi. */
    let identita: string | null = null
    let vivo = true

    ws.on('message', (dati) => {
      let m: DaClient
      try {
        m = JSON.parse(String(dati)) as DaClient
      } catch {
        invia(ws, { t: 'errore', messaggio: 'Messaggio illeggibile' })
        return
      }

      // Prima di tutto: chi sei. Il nome non lo scrive più il client.
      if (m.t === 'accedi') {
        identita = nomeDaToken(m.token)
        if (!identita) invia(ws, { t: 'non-autorizzato' })
        else invia(ws, { t: 'accesso', nome: identita })
        return
      }
      if (m.t === 'pong') {
        vivo = true
        return
      }
      if (!identita) {
        invia(ws, { t: 'non-autorizzato' })
        return
      }

      switch (m.t) {
        case 'entra': {
          if (sessione) return
          if (m.versione !== VERSIONE_PROTOCOLLO) {
            invia(ws, {
              t: 'errore',
              messaggio: 'Versione del gioco diversa: ricarica la pagina.',
            })
            ws.close()
            return
          }
          const partita = String(m.partita ?? '').trim().slice(0, 40)
          const nome = identita
          if (!partita) {
            invia(ws, { t: 'errore', messaggio: 'Serve il codice della partita.' })
            return
          }
          if (!formazioneValida(m.formazione)) {
            invia(ws, {
              t: 'errore',
              messaggio: 'Formazione non valida: servono 4 calciatori.',
            })
            return
          }
          const nomeLega = m.lega ? String(m.lega).trim().toUpperCase().slice(0, 40) : null
          const esito = gestore.entra(partita, ws, nome, m.formazione, nomeLega)
          if ('errore' in esito) {
            invia(ws, { t: 'errore', messaggio: esito.errore })
            return
          }
          sessione = { stanza: esito.stanza, team: esito.team }
          break
        }

        case 'input': {
          if (!sessione) return
          sessione.stanza.riceviInput(sessione.team, decodificaInput(m.i))
          break
        }

        // ------------------------------------------------------- tribuna
        case 'guarda': {
          if (sessione || tribuna) return
          if (m.versione !== VERSIONE_PROTOCOLLO) {
            invia(ws, {
              t: 'errore',
              messaggio: 'Versione del gioco diversa: ricarica la pagina.',
            })
            ws.close()
            return
          }
          const partita = String(m.partita ?? '').trim().slice(0, 40)
          if (!partita) {
            invia(ws, { t: 'errore', messaggio: 'Serve il codice della partita.' })
            return
          }
          const esito = gestore.guarda(partita, ws, identita)
          if ('errore' in esito) {
            invia(ws, { t: 'errore', messaggio: esito.errore })
            return
          }
          tribuna = esito
          break
        }

        case 'tifo': {
          // Si può tifare da fuori **e da dentro**: chi gioca esulta come e più
          // degli altri, e una tribuna che non sente il campo è un'altra cosa.
          const dove = tribuna ?? sessione?.stanza
          if (!dove) return
          dove.tifa(identita, String(m.testo ?? ''))
          break
        }

        // ---------------------------------------------------------- asta
        case 'entra-asta': {
          if (sessioneAsta) return
          if (m.versione !== VERSIONE_PROTOCOLLO) {
            invia(ws, { t: 'asta-errore', messaggio: 'Ricarica la pagina: versione diversa.' })
            return
          }
          const lega = String(m.lega ?? '').trim().slice(0, 40)
          if (!lega) {
            invia(ws, { t: 'asta-errore', messaggio: 'Serve il nome della lega.' })
            return
          }
          const stanza = stanzaAsta(lega)
          const esito = stanza.entra(ws, identita)
          if ('errore' in esito) {
            invia(ws, { t: 'asta-errore', messaggio: esito.errore })
            return
          }
          sessioneAsta = { stanza, id: esito.id }
          break
        }

        case 'avvia-asta':
          sessioneAsta?.stanza.avviaConteggio(sessioneAsta.id)
          break

        case 'apri-asta-il':
          sessioneAsta?.stanza.fissaApertura(sessioneAsta.id, m.quando)
          break

        // ---------------------------------------------------------- mercato
        case 'entra-mercato': {
          if (sessioneMercato) return
          const nomeLega = String(m.lega ?? '').trim().toUpperCase().slice(0, 40)
          const chi = identita
          if (!nomeLega) return
          const stanza = stanzaMercato(nomeLega)
          if (!stanza.entra(ws, chi)) {
            invia(ws, {
              t: 'mercato-errore',
              messaggio: "Il mercato apre dopo la prima asta, e solo per chi è nella lega.",
            })
            return
          }
          sessioneMercato = { stanza, nome: chi }
          break
        }

        case 'scrivi':
          sessioneMercato?.stanza.scrivi(sessioneMercato.nome, String(m.testo ?? ''))
          break

        case 'proponi': {
          if (!sessioneMercato) return
          const errore = sessioneMercato.stanza.proponi(
            sessioneMercato.nome,
            String(m.a ?? ''),
            Array.isArray(m.offro) ? m.offro.map(String) : [],
            Array.isArray(m.chiedo) ? m.chiedo.map(String) : [],
            Math.max(0, Math.floor(Number(m.creditiOfferti) || 0)),
            Math.max(0, Math.floor(Number(m.creditiChiesti) || 0)),
          )
          if (errore) sessioneMercato.stanza.erroreA(ws, errore)
          break
        }

        case 'acquista': {
          if (!sessioneMercato) return
          const errore = sessioneMercato.stanza.acquista(
            sessioneMercato.nome,
            String(m.entra ?? ''),
            String(m.esce ?? ''),
          )
          if (errore) sessioneMercato.stanza.erroreA(ws, errore)
          break
        }

        case 'rispondi': {
          if (!sessioneMercato) return
          const errore = sessioneMercato.stanza.rispondi(
            sessioneMercato.nome,
            Number(m.id),
            m.accetta === true,
          )
          if (errore) sessioneMercato.stanza.erroreA(ws, errore)
          break
        }

        case 'chiama':
          sessioneAsta?.stanza.chiamaCartellino(sessioneAsta.id, m.idCartellino)
          break

        case 'rilancia':
          sessioneAsta?.stanza.rilanciaOfferta(sessioneAsta.id, m.offerta)
          break
      }
    })

    const abbandona = () => {
      if (sessione) {
        sessione.stanza.esce(sessione.team)
        sessione = null
      }
      if (tribuna) {
        tribuna.lasciaLaTribuna(ws)
        tribuna = null
      }
      if (sessioneAsta) {
        sessioneAsta.stanza.esce(sessioneAsta.id)
        sessioneAsta = null
      }
      if (sessioneMercato) {
        sessioneMercato.stanza.esce(ws)
        sessioneMercato = null
      }
    }
    ws.on('close', abbandona)
    ws.on('error', abbandona)

    // Se un client sparisce senza chiudere (rete mobile che cade), lo si scopre così.
    // Si perdona un battito mancato: su telefono una pausa di venti secondi è
    // normalissima, e chiudere il socket al primo silenzio è troppo severo.
    let mancati = 0
    const battito = setInterval(() => {
      if (!vivo) {
        mancati++
        if (mancati >= 2) {
          clearInterval(battito)
          ws.terminate()
          return
        }
      } else {
        mancati = 0
      }
      vivo = false
      ws.ping()
    }, 20000)
    ws.on('pong', () => {
      vivo = true
    })
    ws.on('close', () => clearInterval(battito))
  })

  return {
    server,
    gestore,
    chiudi: () =>
      new Promise<void>((risolvi) => {
        arrestaTutteLeAste()
        gestore.chiudiTutte()
        for (const c of wss.clients) c.terminate()
        wss.close(() => server.close(() => risolvi()))
      }),
  }
}
