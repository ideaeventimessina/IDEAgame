/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Gli account: chi sei, e come il server lo sa.
 *
 * Il punto non è la password. Il punto è che **l'identità smette di essere una
 * stringa che il client si autodichiara**: prima bastava scrivere "Andrea" per
 * essere Andrea — e quindi per prendere il suo posto in un'asta o rientrare al
 * suo posto in una partita. Adesso il nome lo decide il server, leggendolo dalla
 * sessione, e il client non può più mentire.
 *
 * Le password non si conservano: si conserva solo il risultato di scrypt con un
 * sale diverso per ciascuno. Nemmeno chi legge il file su disco può risalirci.
 *
 * Per lo stesso motivo non esiste un modo di "recuperare" una password: non ce
 * l'ha nessuno. Chi amministra il club può però **azzerarla**, generando un
 * codice usa e getta con cui il socio se ne sceglie una nuova. L'amministratore
 * non vede mai né la vecchia né la nuova.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { CARTELLA_DATI } from '../data/listoneSuDisco.ts'
import { archivia } from '../data/archivio.ts'

const PERCORSO = join(CARTELLA_DATI, 'utenti.json')

/** Lunghezza minima della password. Sono amici, non una banca: quattro bastano. */
export const MIN_PASSWORD = 4
const MAX_NOME = 24

/** Quanti tentativi sbagliati prima di far aspettare. */
const TENTATIVI_MASSIMI = 5
const ATTESA_MS = 60_000

/** Le sessioni durano un mese: nessuno vuole rifare l'accesso ogni giorno. */
const DURATA_SESSIONE_MS = 30 * 24 * 60 * 60 * 1000

interface Utente {
  /** Il nome come l'ha scritto lui, con maiuscole e accenti. */
  nome: string
  /** La stessa cosa in minuscolo: è la chiave, e impedisce due "Andrea". */
  chiave: string
  sale: string
  impronta: string
  creatoIl: number
}

interface Sessione {
  chiave: string
  scadeIl: number
}

/**
 * Un invito: il biglietto d'ingresso al club.
 * Vale una volta sola, e resta scritto chi l'ha dato e chi l'ha usato — così si
 * sa sempre da chi è entrato ciascuno.
 */
interface Invito {
  codice: string
  da: string
  creatoIl: number
  usatoDa: string | null
  usatoIl: number | null
}

/** Un permesso di rimettere mano alla propria password. Usa e getta, e scade. */
interface Recupero {
  codice: string
  perChi: string
  creatoDa: string
  scadeIl: number
  usato: boolean
}

interface SuDisco {
  versione: number
  utenti: Utente[]
  inviti?: Invito[]
  recuperi?: Recupero[]
  /**
   * Anche le sessioni, ed è una correzione.
   *
   * Qui sopra c'è scritto che durano un mese perché *«nessuno vuole rifare
   * l'accesso ogni giorno»*, ma vivevano solo in memoria: **ogni riavvio le
   * buttava via tutte**. Su Replit, dove ogni pubblicazione riavvia, la
   * promessa del mese diventava «finché non tocco niente». Chi giocava si
   * ritrovava buttato fuori di continuo senza capire perché.
   */
  sessioni?: Array<{ token: string; chiave: string; scadeIl: number }>
  /** La parola per aprire il club, finché il club è vuoto. */
  parolaFondatore?: string | null
}

const utenti = new Map<string, Utente>()
const inviti = new Map<string, Invito>()
const recuperi = new Map<string, Recupero>()
const sessioni = new Map<string, Sessione>()
const tentativi = new Map<string, { quanti: number; bloccatoFino: number }>()

// ---------------------------------------------------------------- password

function impronta(password: string, sale: string): string {
  return scryptSync(password, sale, 32).toString('hex')
}

function combacia(password: string, u: Utente): boolean {
  const calcolata = Buffer.from(impronta(password, u.sale), 'hex')
  const salvata = Buffer.from(u.impronta, 'hex')
  if (calcolata.length !== salvata.length) return false
  // Confronto a tempo costante: non si deve capire quanto ci si è avvicinati.
  return timingSafeEqual(calcolata, salvata)
}

// ---------------------------------------------------------------- disco

function salva(): void {
  try {
    mkdirSync(CARTELLA_DATI, { recursive: true })
    const dati: SuDisco = {
      versione: 1,
      utenti: [...utenti.values()],
      inviti: [...inviti.values()],
      recuperi: [...recuperi.values()],
      // Le scadute non si salvano: il file crescerebbe per sempre con roba
      // che al primo controllo verrebbe buttata comunque.
      sessioni: [...sessioni]
        .filter(([, s]) => s.scadeIl > Date.now())
        .map(([token, s]) => ({ token, chiave: s.chiave, scadeIl: s.scadeIl })),
      parolaFondatore,
    }
    const testo = JSON.stringify(dati)
    writeFileSync(PERCORSO, testo)
    // E una copia fuori dal disco che il deploy ricostruisce.
    archivia('utenti.json', testo)
  } catch (e) {
    console.error('[accessi] salvataggio fallito:', e)
  }
}

function carica(): void {
  try {
    if (!existsSync(PERCORSO)) return
    const dati = JSON.parse(readFileSync(PERCORSO, 'utf8')) as SuDisco
    for (const u of dati.utenti ?? []) utenti.set(u.chiave, u)
    for (const i of dati.inviti ?? []) inviti.set(i.codice, i)
    for (const r of dati.recuperi ?? []) recuperi.set(r.codice, r)
    const adesso = Date.now()
    for (const s of dati.sessioni ?? []) {
      if (s.scadeIl > adesso) sessioni.set(s.token, { chiave: s.chiave, scadeIl: s.scadeIl })
    }
    console.log(
      `[accessi] ${utenti.size} allenatori, ${inviti.size} inviti, ${sessioni.size} accessi aperti`,
    )
  } catch (e) {
    console.error('[accessi] non sono riuscito a rileggere gli account:', e)
  }
}
carica()

// ---------------------------------------------------------------- sessioni

function nuovaSessione(chiave: string): string {
  const token = randomBytes(32).toString('hex')
  sessioni.set(token, { chiave, scadeIl: Date.now() + DURATA_SESSIONE_MS })
  salva()
  return token
}

/** Il nome vero di chi ha questo token, o null se non vale più. */
export function nomeDaToken(token: string | undefined | null): string | null {
  if (!token) return null
  const s = sessioni.get(token)
  if (!s) return null
  if (Date.now() > s.scadeIl) {
    sessioni.delete(token)
    return null
  }
  return utenti.get(s.chiave)?.nome ?? null
}

export function esci(token: string | undefined | null): void {
  if (!token) return
  if (sessioni.delete(token)) salva()
}

// ---------------------------------------------------------------- ingresso

export type EsitoAccesso =
  | {
      ok: true
      token: string
      nome: string
      /**
       * Quante altre sessioni erano già aperte con questo nome.
       *
       * Non blocca niente: entrare dal telefono e dal tablet è normale, e un
       * club fra amici non è una banca. Serve a **dirlo**, perché l'unico caso
       * in cui conta davvero — qualcun altro dentro col tuo nome — altrimenti
       * non lo scopriresti mai.
       */
      altriAccessi: number
    }
  | { ok: false; motivo: string }

function nomeValido(nome: string): string | null {
  const pulito = nome.trim().replace(/\s+/g, ' ')
  if (pulito.length < 2) return null
  if (pulito.length > MAX_NOME) return null
  // Niente caratteri strani: il nome finisce in chat, in classifica e sulla maglia.
  if (!/^[\p{L}\p{N} '._-]+$/u.test(pulito)) return null
  return pulito
}

// ---------------------------------------------------------------- inviti

/** Quanti inviti può avere in mano un socio, non ancora usati. */
export const INVITI_A_TESTA = 3

/** Codice corto e dettabile a voce: niente lettere che si confondono. */
/**
 * Solo lettere e cifre, in maiuscolo.
 *
 * La parola del fondatore la si copia dai log o la si scrive a mano, e in mezzo
 * ci finiscono trattini, spazi e minuscole a seconda di come è stata presa:
 * `d6x-a2j`, `D6X A2J` e `D6XA2J` devono valere tutti.
 */
function nudo(grezzo: string): string {
  return grezzo.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

/** Maiuscole, senza spazi, col trattino al posto giusto: "abc234" → "ABC-234". */
function normalizzaCodice(grezzo: string): string {
  const pulito = grezzo.trim().toUpperCase().replace(/\s+/g, '')
  if (pulito.includes('-') || pulito.length !== 6) return pulito
  return `${pulito.slice(0, 3)}-${pulito.slice(3)}`
}

function codiceNuovo(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let c = ''
  const casuali = randomBytes(6)
  for (let i = 0; i < 6; i++) c += alfabeto[casuali[i]! % alfabeto.length]
  return `${c.slice(0, 3)}-${c.slice(3)}`
}

export function invitiDi(nome: string): Invito[] {
  const chiave = nome.trim().toLowerCase()
  return [...inviti.values()].filter((i) => i.da.toLowerCase() === chiave)
}

export function creaInvito(nome: string): { ok: true; codice: string } | { ok: false; motivo: string } {
  const chiave = nome.trim().toLowerCase()
  if (!utenti.has(chiave)) return { ok: false, motivo: 'Non risulti iscritto' }

  const inSospeso = invitiDi(nome).filter((i) => !i.usatoDa).length
  if (inSospeso >= INVITI_A_TESTA) {
    return {
      ok: false,
      motivo: `Hai già ${INVITI_A_TESTA} inviti in giro non ancora usati: aspetta che qualcuno entri`,
    }
  }

  let codice = codiceNuovo()
  while (inviti.has(codice)) codice = codiceNuovo()
  inviti.set(codice, {
    codice,
    da: utenti.get(chiave)!.nome,
    creatoIl: Date.now(),
    usatoDa: null,
    usatoIl: null,
  })
  salva()
  return { ok: true, codice }
}

/** Il club è vuoto: il primo che arriva è il fondatore e non serve invito. */
export function serveInvito(): boolean {
  return utenti.size > 0
}

// ---------------------------------------------------------------- il fondatore

/**
 * La parola del fondatore.
 *
 * Il club vuoto era aperto a chiunque: **il primo che arrivava sull'indirizzo
 * diventava il padrone**. Su un sito pubblico non è una porta chiusa, è una
 * porta socchiusa con un cartello sopra. Serviva un modo perché il server
 * riconosca Andrea e non il primo passante.
 *
 * Non serve una mail — non abbiamo un servizio che le manda, e verificarle
 * sarebbe un pezzo di impianto per un club di dieci amici. Serve una parola che
 * sa **solo chi ha in mano il server**:
 *
 * - se c'è la variabile d'ambiente `VLG_FONDATORE`, la parola è quella (su
 *   Replit si mette in **Secrets**, dov'è già la chiave delle API);
 * - se non c'è, il server ne genera una all'avvio e **la scrive nei log** —
 *   che su Replit vede solo chi possiede il progetto.
 *
 * Vale una volta sola: appena esiste un iscritto, il campo sparisce per sempre
 * e da lì in poi si entra solo su invito.
 */
let parolaFondatore: string | null = null

export function chiaveFondatore(): string {
  const daAmbiente = (process.env.VLG_FONDATORE ?? '').trim()
  if (daAmbiente) return daAmbiente
  if (parolaFondatore) return parolaFondatore

  // Generata: si scrive su disco e si rilegge. Senza, cambiava a ogni riavvio —
  // e in sviluppo il server riparte a ogni modifica, quindi la parola scritta
  // nei log dieci secondi prima era già scaduta. Si rincorreva un bersaglio.
  parolaFondatore = leggiParolaSalvata() ?? codiceNuovo()
  salva()
  return parolaFondatore
}

/**
 * La parola del fondatore è quella giusta?
 *
 * Confronto a tempo costante e con la stessa normalizzazione della
 * registrazione — via trattini, spazi e maiuscole — perché la parola si copia a
 * mano da un pannello e nessuno la riscrive identica.
 */
export function eLaParolaDelFondatore(parola: string): boolean {
  const attesa = nudo(chiaveFondatore())
  const data = nudo(parola)
  if (!attesa || data.length !== attesa.length) return false
  return timingSafeEqual(Buffer.from(data), Buffer.from(attesa))
}

/**
 * I nomi degli iscritti, per chi ha la parola del fondatore.
 *
 * Sembra una fuga di informazioni e non lo è: la parola del fondatore ce l'ha
 * solo chi possiede il server, e chi possiede il server questi nomi li legge
 * comunque aprendo il file. Serve perché **il nome esatto è metà del problema**:
 * ci si registra come «The Boss» e tre giorni dopo si prova a entrare come
 * «Andrea», e il gioco può solo rispondere «nome o password sbagliati» — non
 * può dire quale delle due, o direbbe a un estraneo quali nomi esistono.
 */
export function nomiIscritti(): string[] {
  return [...utenti.values()].sort((a, b) => a.creatoIl - b.creatoIl).map((u) => u.nome)
}

/**
 * Rientrare con la parola del fondatore, rimettendo la password.
 *
 * È la porta di servizio di chi possiede il server, e serviva da sempre: chi
 * amministra il club **non poteva più rientrare** se dimenticava la password.
 * Il recupero passa da un amministratore, e l'amministratore era lui: un cane
 * che si morde la coda, e a scoprirlo si scopre da chiusi fuori.
 *
 * Non è una scorciatoia di sicurezza: vale esattamente quanto la parola del
 * fondatore, che sta nei segreti del server. Chi ce l'ha ha già in mano tutto.
 */
export function rientraDaFondatore(
  parola: string,
  nome: string,
  nuovaPassword: string,
): EsitoAccesso {
  if (!eLaParolaDelFondatore(parola)) {
    return { ok: false, motivo: 'Parola del fondatore sbagliata' }
  }
  if (nuovaPassword.length < MIN_PASSWORD) {
    return { ok: false, motivo: `La password deve avere almeno ${MIN_PASSWORD} caratteri` }
  }
  const chiave = nome.trim().toLowerCase()
  const u = utenti.get(chiave)
  if (!u) return { ok: false, motivo: 'Questo nome non risulta iscritto' }

  const sale = randomBytes(16).toString('hex')
  u.sale = sale
  u.impronta = impronta(nuovaPassword, sale)
  // Gli accessi aperti altrove decadono: se la password si rimette, è perché
  // qualcosa è andato storto, e lasciare in giro sessioni vecchie sarebbe il
  // contrario di rimettere le cose a posto.
  for (const [t, sess] of sessioni) if (sess.chiave === u.chiave) sessioni.delete(t)
  tentativi.delete(chiave)
  salva()

  console.log(`[accessi] ${u.nome} è rientrato con la parola del fondatore`)
  return { ok: true, token: nuovaSessione(u.chiave), nome: u.nome, altriAccessi: 0 }
}

/** Il club è ancora vuoto: per aprirlo serve la parola del fondatore. */
export function serveChiaveFondatore(): boolean {
  return utenti.size === 0
}

/**
 * La parola la sta decidendo l'ambiente, o l'ha generata il server?
 *
 * Non dice **quale** sia — quella resta nei log — ma dice **da dove viene**, e
 * serve a rispondere alla domanda che fa perdere più tempo di tutte: "ho messo
 * il segreto, ma il server lo sta leggendo?". Senza, si tira a indovinare.
 */
export function chiaveDallAmbiente(): boolean {
  return (process.env.VLG_FONDATORE ?? '').trim().length > 0
}

/**
 * Dice a voce alta come aprire il club.
 *
 * La stampa all'avvio non basta: chi apre l'app mezz'ora dopo trova i log pieni
 * di altre righe e la parola sepolta in mezzo. Quindi si ristampa anche quando
 * qualcuno si affaccia alla porta e il club è ancora vuoto — così basta aprire
 * l'app e guardare **in fondo** ai log, dove è appena comparsa.
 *
 * Non ogni volta, però: `/api/porta` la chiama a ogni caricamento di pagina, e
 * un riquadro ogni due secondi sarebbe rumore.
 */
const OGNI_QUANTO_RIDIRLO_MS = 60_000
let ultimoAnnuncio = 0

export function annunciaFondatore(forzato = false): void {
  if (!serveChiaveFondatore()) return
  const adesso = Date.now()
  if (!forzato && adesso - ultimoAnnuncio < OGNI_QUANTO_RIDIRLO_MS) return
  ultimoAnnuncio = adesso

  const parola = chiaveFondatore()
  const LARGO = 62
  // Le righe si spezzano da sole: una frase più lunga della cornice la sfonda,
  // e un riquadro storto in mezzo ai log si legge peggio di nessun riquadro.
  const riga = (testo = '') => {
    if (testo.length <= LARGO) return console.log('  │ ' + testo.padEnd(LARGO) + '│')
    let corrente = ''
    for (const parola of testo.split(' ')) {
      if ((corrente + ' ' + parola).trim().length > LARGO) {
        console.log('  │ ' + corrente.padEnd(LARGO) + '│')
        corrente = parola
      } else {
        corrente = (corrente + ' ' + parola).trim()
      }
    }
    if (corrente) console.log('  │ ' + corrente.padEnd(LARGO) + '│')
  }

  console.log('')
  console.log('  ┌' + '─'.repeat(LARGO + 1) + '┐')
  riga('IL CLUB VLG È ANCORA VUOTO')
  riga()
  riga(`Parola per aprirlo:   ${parola}`)
  riga()
  riga(
    process.env.VLG_FONDATORE
      ? 'La stai decidendo tu: è il valore di VLG_FONDATORE.'
      : 'Generata dal server. Per sceglierla tu, mettila fra i Secrets con nome VLG_FONDATORE e riavvia.',
  )
  riga('Vale una volta sola: al primo iscritto sparisce per sempre.')
  console.log('  └' + '─'.repeat(LARGO + 1) + '┘')
  console.log('')
}

export function registra(nome: string, password: string, codiceInvito = ''): EsitoAccesso {
  const pulito = nomeValido(nome)
  if (!pulito) {
    return { ok: false, motivo: 'Nome non valido: da 2 a 24 lettere, niente simboli strani' }
  }
  if (password.length < MIN_PASSWORD) {
    return { ok: false, motivo: `La password deve avere almeno ${MIN_PASSWORD} caratteri` }
  }

  const chiave = pulito.toLowerCase()
  if (utenti.has(chiave)) {
    return { ok: false, motivo: 'Questo nome è già preso: scegline un altro o accedi' }
  }

  // Il club è su invito. Il primo fa eccezione, ma non è gratis: deve conoscere
  // la parola del fondatore, che sa solo chi ha in mano il server.
  let invito: Invito | undefined
  if (serveInvito()) {
    const codice = normalizzaCodice(codiceInvito)
    invito = inviti.get(codice)
    if (!invito) {
      /*
        Il caso in cui ci è cascato Andrea, e la risposta lo mandava fuori
        strada. Chi ha aperto il club pensa — ragionevolmente — che la parola
        del fondatore sia una chiave da amministratore, e la riscrive qui.
        Non lo è: apre **solo un club vuoto**. Rispondere «codice di invito non
        valido» a una parola giusta è la cosa più confondente che si potesse
        fare, e infatti ha lasciato chiuso fuori chi possedeva il server.
      */
      if (eLaParolaDelFondatore(codiceInvito)) {
        return {
          ok: false,
          motivo:
            'Quella è la parola del fondatore, e apre solo un club vuoto. ' +
            'Per rientrare usa «Ho la parola del fondatore» qui sotto.',
        }
      }
      return { ok: false, motivo: 'Codice di invito non valido' }
    }
    if (invito.usatoDa) return { ok: false, motivo: 'Questo invito è già stato usato' }
  } else if (nudo(codiceInvito) !== nudo(chiaveFondatore())) {
    // Quanti caratteri sono arrivati davvero. Sembra un dettaglio da niente ed
    // è la cosa che smaschera i due guasti più insidiosi: il campo che tronca
    // quello che scrivi, e la pagina rimasta indietro che manda altro. Senza,
    // "parola sbagliata" è vero e inutile insieme.
    const quanti = nudo(codiceInvito).length
    console.warn(`[accessi] parola del fondatore sbagliata (${quanti} caratteri ricevuti)`)
    return {
      ok: false,
      motivo:
        `Parola sbagliata (il server ha ricevuto ${quanti} caratteri). ` +
        'Su Replit sta nella scheda Console — o Logs, se guardi il deploy — nel ' +
        'riquadro «IL CLUB VLG È ANCORA VUOTO». Oppure scegliela tu mettendola nei ' +
        'Secrets come VLG_FONDATORE.',
    }
  }

  const sale = randomBytes(16).toString('hex')
  utenti.set(chiave, {
    nome: pulito,
    chiave,
    sale,
    impronta: impronta(password, sale),
    creatoIl: Date.now(),
  })
  if (invito) {
    invito.usatoDa = pulito
    invito.usatoIl = Date.now()
  }
  salva()

  return { ok: true, token: nuovaSessione(chiave), nome: pulito, altriAccessi: 0 }
}

export function accedi(nome: string, password: string): EsitoAccesso {
  const chiave = nome.trim().toLowerCase()
  const u = utenti.get(chiave)

  const stato = tentativi.get(chiave)
  if (stato && Date.now() < stato.bloccatoFino) {
    const secondi = Math.ceil((stato.bloccatoFino - Date.now()) / 1000)
    return { ok: false, motivo: `Troppi tentativi: riprova fra ${secondi} secondi` }
  }

  // Stesso messaggio in entrambi i casi: non si dice a un estraneo quali nomi
  // esistono.
  const rifiuta = (): EsitoAccesso => {
    const s = tentativi.get(chiave) ?? { quanti: 0, bloccatoFino: 0 }
    s.quanti++
    if (s.quanti >= TENTATIVI_MASSIMI) {
      s.quanti = 0
      s.bloccatoFino = Date.now() + ATTESA_MS
    }
    tentativi.set(chiave, s)
    return { ok: false, motivo: 'Nome o password sbagliati' }
  }

  if (!u) return rifiuta()
  if (!combacia(password, u)) return rifiuta()

  tentativi.delete(chiave)
  const altriAccessi = quantiAccessi(u.chiave)
  return { ok: true, token: nuovaSessione(u.chiave), nome: u.nome, altriAccessi }
}

/** Quante sessioni valide ha in giro questa persona. */
function quantiAccessi(chiave: string): number {
  const adesso = Date.now()
  let quanti = 0
  for (const s of sessioni.values()) {
    if (s.chiave === chiave && s.scadeIl > adesso) quanti++
  }
  return quanti
}

/**
 * Chiude tutte le altre sessioni, tenendo in vita solo quella da cui arrivi.
 * È quello che si vuole quando ci si accorge di essere entrati da qualche altra
 * parte e non si sa dove.
 */
export function esciAltrove(token: string): number {
  const mia = sessioni.get(token)
  if (!mia) return 0
  let chiuse = 0
  for (const [t, s] of sessioni) {
    if (t !== token && s.chiave === mia.chiave) {
      sessioni.delete(t)
      chiuse++
    }
  }
  if (chiuse) salva()
  return chiuse
}

export function quantiRegistrati(): number {
  return utenti.size
}

// ---------------------------------------------------------------- amministrazione

/**
 * Chi amministra il club è chi l'ha aperto: il primo iscritto.
 * Non c'è un ruolo da assegnare, e va bene così finché il club è di uno solo.
 */
export function eAmministratore(nome: string): boolean {
  const primo = [...utenti.values()].sort((a, b) => a.creatoIl - b.creatoIl)[0]
  return primo?.chiave === nome.trim().toLowerCase()
}

export interface Socio {
  nome: string
  dal: number
  /** Ha un codice di recupero ancora valido da usare. */
  recuperoInCorso: boolean
}

export function elencoSoci(): Socio[] {
  const validi = [...recuperi.values()].filter((r) => !r.usato && Date.now() < r.scadeIl)
  return [...utenti.values()]
    .sort((a, b) => a.creatoIl - b.creatoIl)
    .map((u) => ({
      nome: u.nome,
      dal: u.creatoIl,
      recuperoInCorso: validi.some((r) => r.perChi === u.chiave),
    }))
}

/** Quanto vale un codice di recupero: mezz'ora, il tempo di mandarlo e usarlo. */
const DURATA_RECUPERO_MS = 30 * 60 * 1000

/**
 * L'amministratore apre un recupero per un socio.
 *
 * Non gli dà una password: gli dà un permesso a scegliersene una nuova. Così
 * nessuno — nemmeno chi amministra — conosce mai la password di un altro.
 */
export function creaRecupero(
  chiLoChiede: string,
  perChi: string,
): { ok: true; codice: string; scadeIl: number } | { ok: false; motivo: string } {
  if (!eAmministratore(chiLoChiede)) {
    return { ok: false, motivo: 'Solo chi amministra il club può azzerare una password' }
  }
  const chiave = perChi.trim().toLowerCase()
  const u = utenti.get(chiave)
  if (!u) return { ok: false, motivo: 'Questo allenatore non esiste' }

  // Un recupero alla volta per persona: il vecchio decade.
  for (const r of recuperi.values()) {
    if (r.perChi === chiave && !r.usato) r.usato = true
  }

  let codice = codiceNuovo()
  while (recuperi.has(codice)) codice = codiceNuovo()
  const scadeIl = Date.now() + DURATA_RECUPERO_MS
  recuperi.set(codice, {
    codice,
    perChi: chiave,
    creatoDa: chiLoChiede,
    scadeIl,
    usato: false,
  })
  salva()
  return { ok: true, codice, scadeIl }
}

/** Il socio usa il codice e si sceglie la password nuova. */
export function usaRecupero(nome: string, codice: string, nuova: string): EsitoAccesso {
  if (nuova.length < MIN_PASSWORD) {
    return { ok: false, motivo: `La password deve avere almeno ${MIN_PASSWORD} caratteri` }
  }

  const r = recuperi.get(normalizzaCodice(codice))

  const chiave = nome.trim().toLowerCase()
  // Un messaggio solo: non si fa capire a un estraneo se il codice esiste.
  const rifiuta: EsitoAccesso = { ok: false, motivo: 'Codice non valido o scaduto' }
  if (!r || r.usato || Date.now() > r.scadeIl) return rifiuta
  if (r.perChi !== chiave) return rifiuta

  const u = utenti.get(chiave)
  if (!u) return rifiuta

  // Password nuova, sale nuovo: quella vecchia sparisce del tutto.
  u.sale = randomBytes(16).toString('hex')
  u.impronta = impronta(nuova, u.sale)
  r.usato = true

  // Tutte le sessioni aperte cadono: se qualcuno era entrato, esce.
  for (const [t, s] of sessioni) if (s.chiave === chiave) sessioni.delete(t)
  tentativi.delete(chiave)
  salva()

  // Il recupero ha appena buttato giù tutte le sessioni: non ce ne sono altre.
  return { ok: true, token: nuovaSessione(chiave), nome: u.nome, altriAccessi: 0 }
}

/**
 * Cambia il nome di chi è già dentro.
 *
 * Serve la password: il nome è quello che gli altri vedono in classifica e in
 * chat, e cambiarlo non deve poterlo fare chi trova il telefono sbloccato.
 *
 * Chi chiama deve poi rinominare la persona **anche nelle leghe** — qui non si
 * fa, perché questo modulo non sa niente di leghe e non deve saperlo.
 */
export function rinomina(
  vecchio: string,
  password: string,
  nuovo: string,
): { ok: true; nome: string; prima: string } | { ok: false; motivo: string } {
  const chiave = vecchio.trim().toLowerCase()
  const u = utenti.get(chiave)
  if (!u) return { ok: false, motivo: 'Non ti trovo' }
  if (!combacia(password, u)) return { ok: false, motivo: 'Password sbagliata' }

  const pulito = nomeValido(nuovo)
  if (!pulito) {
    return { ok: false, motivo: 'Nome non valido: da 2 a 24 lettere, niente simboli strani' }
  }
  const nuovaChiave = pulito.toLowerCase()
  if (nuovaChiave !== chiave && utenti.has(nuovaChiave)) {
    return { ok: false, motivo: 'Questo nome è già preso: scegline un altro' }
  }
  if (pulito === u.nome) return { ok: false, motivo: 'È già il tuo nome' }

  const prima = u.nome
  utenti.delete(chiave)
  u.nome = pulito
  u.chiave = nuovaChiave
  utenti.set(nuovaChiave, u)

  // Tutto quello che puntava al vecchio nome deve seguirlo.
  for (const s of sessioni.values()) if (s.chiave === chiave) s.chiave = nuovaChiave
  for (const i of inviti.values()) {
    if (i.da === prima) i.da = pulito
    if (i.usatoDa === prima) i.usatoDa = pulito
  }
  for (const r of recuperi.values()) if (r.perChi === chiave) r.perChi = nuovaChiave
  const bloccato = tentativi.get(chiave)
  if (bloccato) {
    tentativi.delete(chiave)
    tentativi.set(nuovaChiave, bloccato)
  }

  salva()
  return { ok: true, nome: pulito, prima }
}

/** Cambia la password, avendo quella di prima. */
export function cambiaPassword(
  nome: string,
  vecchia: string,
  nuova: string,
): { ok: boolean; motivo?: string } {
  const u = utenti.get(nome.trim().toLowerCase())
  if (!u) return { ok: false, motivo: 'Non ti trovo' }
  if (!combacia(vecchia, u)) return { ok: false, motivo: 'La password di adesso non è giusta' }
  if (nuova.length < MIN_PASSWORD) {
    return { ok: false, motivo: `La password deve avere almeno ${MIN_PASSWORD} caratteri` }
  }
  // Sale nuovo: della vecchia non resta traccia.
  u.sale = randomBytes(16).toString('hex')
  u.impronta = impronta(nuova, u.sale)
  salva()
  return { ok: true }
}

/** La scheda di una persona, per la sua pagina profilo. */
export function profiloDi(nome: string): {
  nome: string
  dal: number
  invitiMandati: number
  invitiUsati: number
  accessiAttivi: number
} | null {
  const u = utenti.get(nome.trim().toLowerCase())
  if (!u) return null
  const miei = [...inviti.values()].filter((i) => i.da === u.nome)
  return {
    nome: u.nome,
    dal: u.creatoIl,
    invitiMandati: miei.length,
    invitiUsati: miei.filter((i) => i.usatoDa).length,
    accessiAttivi: quantiAccessi(u.chiave),
  }
}

/** Solo per i test: azzera tutto. */
/** La parola generata l'altra volta, se il club è ancora vuoto. */
function leggiParolaSalvata(): string | null {
  try {
    if (!existsSync(PERCORSO)) return null
    const dati = JSON.parse(readFileSync(PERCORSO, 'utf8')) as SuDisco
    return dati.parolaFondatore ?? null
  } catch {
    return null
  }
}

/**
 * Rilegge tutto dal disco, come farebbe un riavvio.
 *
 * Serve alla prova che le sessioni sopravvivono: senza poter simulare il
 * riavvio, il difetto — accessi buttati via a ogni pubblicazione — non si
 * sarebbe potuto misurare, e infatti per mesi non l'ha visto nessuno.
 */
export function ricaricaPerProva(): void {
  utenti.clear()
  inviti.clear()
  recuperi.clear()
  sessioni.clear()
  tentativi.clear()
  carica()
}

export function svuotaPerProva(): void {
  parolaFondatore = null
  utenti.clear()
  inviti.clear()
  recuperi.clear()
  sessioni.clear()
  tentativi.clear()
}
