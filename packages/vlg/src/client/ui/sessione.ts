/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La sessione: chi sei, per questo telefono.
 *
 * Il token vive in localStorage e vale un mese. Il nome NON si conserva come
 * verità: si chiede al server all'avvio, perché è lui l'unico che sa davvero
 * chi sei. Se il token è scaduto si torna alla schermata di accesso.
 */

const CHIAVE = 'vlg.token'

export function token(): string | null {
  try {
    return localStorage.getItem(CHIAVE)
  } catch {
    return null
  }
}

function salvaToken(t: string): void {
  try {
    localStorage.setItem(CHIAVE, t)
  } catch {
    /* modalità privata: si resta collegati solo per questa sessione */
  }
}

const CHIAVE_NOME = 'vlg.ultimoNome'

/**
 * L'ultimo nome usato su questo telefono.
 *
 * Il nome è la tua identità e non c'è modo di recuperarlo da soli — chiederlo a
 * chi amministra funziona ma è una seccatura. Ricordarlo qui risolve il caso
 * che capita davvero: stesso telefono, password in testa, nome dimenticato.
 */
export function ultimoNome(): string {
  try {
    return localStorage.getItem(CHIAVE_NOME) ?? ''
  } catch {
    return ''
  }
}

function ricordaNome(nome: string): void {
  try {
    localStorage.setItem(CHIAVE_NOME, nome)
  } catch {
    /* pazienza */
  }
}

export interface Accesso {
  token: string
  nome: string
  amministratore: boolean
  /** Quante altre sessioni erano già aperte con questo nome. */
  altriAccessi: number
}

/**
 * Legge una risposta senza fidarsi che sia JSON.
 *
 * Quando il server esplode davvero — o quando in mezzo c'è un proxy che
 * risponde al posto suo — il corpo è testo semplice, tipo "Internal Server
 * Error". Facendo `r.json()` a occhi chiusi, chi sta provando a entrare si
 * vedeva scritto *Unexpected token 'I', "Internal S"... is not valid JSON*:
 * un messaggio che non aiuta né lui né chi deve riparare.
 */
async function leggi(r: Response): Promise<Record<string, unknown>> {
  const testo = await r.text()
  try {
    return JSON.parse(testo) as Record<string, unknown>
  } catch {
    const pulito = testo.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
    return {
      errore: r.ok
        ? `Il server ha risposto una cosa che non capisco: ${pulito}`
        : `Il server ha risposto ${r.status}${pulito ? ` — ${pulito}` : ''}`,
    }
  }
}

async function chiedi(percorso: string, corpo: unknown): Promise<Accesso> {
  let r: Response
  try {
    r = await fetch(percorso, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    })
  } catch {
    throw new Error('Non riesco a raggiungere il server. Controlla la connessione.')
  }

  const dati = (await leggi(r)) as {
    token?: string
    nome?: string
    amministratore?: boolean
    altriAccessi?: number
    errore?: string
  }
  if (!r.ok || !dati.token || !dati.nome) {
    throw new Error(dati.errore ?? 'Non ha funzionato, riprova')
  }
  salvaToken(dati.token)
  ricordaNome(dati.nome)
  return {
    token: dati.token,
    nome: dati.nome,
    amministratore: dati.amministratore === true,
    altriAccessi: typeof dati.altriAccessi === 'number' ? dati.altriAccessi : 0,
  }
}

export function registrati(nome: string, password: string, invito: string): Promise<Accesso> {
  return chiedi('/api/registrati', { nome, password, invito })
}

export interface Porta {
  /** Il club è già aperto: per entrare serve un invito di un socio. */
  serveInvito: boolean
  /** Il club è ancora vuoto: per aprirlo serve la parola del fondatore. */
  serveChiave: boolean
  /** La parola la decide VLG_FONDATORE, non il server. */
  chiaveDaAmbiente: boolean
}

/** Cosa chiede la porta in questo momento. */
export async function servePorta(): Promise<Porta> {
  try {
    const r = await fetch('/api/porta')
    if (!r.ok) return { serveInvito: true, serveChiave: false, chiaveDaAmbiente: false }
    const d = (await leggi(r)) as {
      serveInvito?: boolean
      serveChiave?: boolean
      chiaveDaAmbiente?: boolean
    }
    return {
      serveInvito: d.serveInvito !== false,
      serveChiave: d.serveChiave === true,
      chiaveDaAmbiente: d.chiaveDaAmbiente === true,
    }
  } catch {
    // Nel dubbio si chiede l'invito: meglio una porta chiusa di una spalancata.
    return { serveInvito: true, serveChiave: false, chiaveDaAmbiente: false }
  }
}

export interface Invito {
  codice: string
  da: string
  usatoDa: string | null
}

export async function mieiInviti(): Promise<Invito[]> {
  const t = token()
  if (!t) return []
  try {
    const r = await fetch('/api/inviti', { headers: { 'x-vlg-token': t } })
    if (!r.ok) return []
    const d = (await r.json()) as { inviti?: Invito[] }
    return d.inviti ?? []
  } catch {
    return []
  }
}

export async function creaInvito(): Promise<{ codice?: string; errore?: string }> {
  const t = token()
  if (!t) return { errore: 'Sessione scaduta' }
  const r = await fetch('/api/inviti', { method: 'POST', headers: { 'x-vlg-token': t } })
  return (await leggi(r)) as { codice?: string; errore?: string }
}

/**
 * L'indirizzo da scrivere negli inviti.
 *
 * **Non** `location.origin`: se stai guardando l'app dall'anteprima dell'editor,
 * quell'indirizzo vive solo finché il tuo workspace è acceso, e a chi riceve
 * l'invito dà una pagina di errore. Lo chiediamo al server, che lo sa.
 */
let indirizzoPubblico: string | null = null

export async function caricaIndirizzo(): Promise<string | null> {
  try {
    const r = await fetch('/api/indirizzo')
    if (!r.ok) return null
    const d = (await leggi(r)) as { pubblico?: string | null }
    indirizzoPubblico = d.pubblico ?? null
    return indirizzoPubblico
  } catch {
    return null
  }
}

/** Dove mandare la gente. Se il server non lo sa, si ripiega su questo indirizzo. */
export function indirizzoDaMandare(): string {
  return indirizzoPubblico ?? location.origin
}

/**
 * Stai guardando l'app da un indirizzo che gli altri non possono usare?
 * Vero quando il server conosce il proprio indirizzo pubblico e non è questo.
 */
export function indirizzoDiversoDaQuestoSchermo(): boolean {
  return indirizzoPubblico !== null && indirizzoPubblico !== location.origin
}

/** Il messaggio d'invito: dice cos'è il club e cosa fare col codice. */
export function testoInvitoClub(codice: string): string {
  return [
    'Ti invito nel club privato VLG.',
    '',
    "È un fantacalcio dove la partita la giochi davvero: quattro contro quattro dal telefono, con i calciatori veri della Serie A che hai comprato all'asta.",
    '',
    `1. Apri ${indirizzoDaMandare()}`,
    '2. Tocca "Ho un codice invito"',
    `3. Codice di invito: ${codice}`,
    '',
    'Vale una volta sola, quindi è tuo.',
  ].join('\n')
}

export function accedi(nome: string, password: string): Promise<Accesso> {
  return chiedi('/api/accedi', { nome, password })
}

export interface Identita {
  nome: string
  amministratore: boolean
}

/** Chiede al server se la sessione vale ancora, con che nome, e se amministri. */
export async function chiSono(): Promise<Identita | null> {
  const t = token()
  if (!t) return null
  try {
    const r = await fetch('/api/io', { headers: { 'x-vlg-token': t } })
    if (!r.ok) return null
    const dati = (await r.json()) as { nome?: string; amministratore?: boolean }
    return dati.nome ? { nome: dati.nome, amministratore: dati.amministratore === true } : null
  } catch {
    return null
  }
}

export interface Profilo {
  nome: string
  dal: number
  invitiMandati: number
  invitiUsati: number
  accessiAttivi: number
  amministratore: boolean
  leghe: string[]
}

export async function profilo(): Promise<Profilo | null> {
  const t = token()
  if (!t) return null
  try {
    const r = await fetch('/api/profilo', { headers: { 'x-vlg-token': t } })
    if (!r.ok) return null
    return (await r.json()) as Profilo
  } catch {
    return null
  }
}

async function alProfilo(percorso: string, corpo: unknown): Promise<Record<string, unknown>> {
  const t = token()
  if (!t) return { errore: 'Sessione scaduta' }
  const r = await fetch(percorso, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vlg-token': t },
    body: JSON.stringify(corpo),
  })
  return leggi(r)
}

/** Cambia nome. Serve la password: è quello che gli altri vedono di te. */
export function cambiaNome(nuovo: string, password: string) {
  return alProfilo('/api/profilo/nome', { nuovo, password }) as Promise<{
    nome?: string
    legheAggiornate?: number
    errore?: string
  }>
}

export function cambiaPassword(vecchia: string, nuova: string) {
  return alProfilo('/api/profilo/password', { vecchia, nuova }) as Promise<{
    ok?: boolean
    errore?: string
  }>
}

/** Butta fuori tutti gli altri dispositivi, tenendo questo. */
export function esciAltrove() {
  return alProfilo('/api/esci-altrove', {}) as Promise<{ chiuse?: number; errore?: string }>
}

/** Scarica tutto lo stato in un file. Solo per chi amministra. */
export async function scaricaCopia(): Promise<string | null> {
  const t = token()
  if (!t) return 'Sessione scaduta'
  const r = await fetch('/api/copia', { headers: { 'x-vlg-token': t } })
  if (!r.ok) return ((await leggi(r)) as { errore?: string }).errore ?? 'Non ha funzionato'

  const blob = new Blob([await r.text()], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `vlg-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  return null
}

/** Rimette una copia scaricata prima. */
export async function rimettiCopia(testo: string): Promise<{ scritti?: string[]; errore?: string }> {
  const t = token()
  if (!t) return { errore: 'Sessione scaduta' }
  let corpo: unknown
  try {
    corpo = JSON.parse(testo)
  } catch {
    return { errore: 'Questo file non si legge: è JSON?' }
  }
  const r = await fetch('/api/copia', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vlg-token': t },
    body: JSON.stringify(corpo),
  })
  return (await leggi(r)) as { scritti?: string[]; errore?: string }
}

export interface Socio {
  nome: string
  dal: number
  recuperoInCorso: boolean
}

export async function soci(): Promise<Socio[]> {
  const t = token()
  if (!t) return []
  try {
    const r = await fetch('/api/soci', { headers: { 'x-vlg-token': t } })
    if (!r.ok) return []
    const d = (await r.json()) as { soci?: Socio[] }
    return d.soci ?? []
  } catch {
    return []
  }
}

/** Azzera la password di un socio: ritorna il codice usa e getta da mandargli. */
export async function azzeraPassword(perChi: string): Promise<{ codice?: string; errore?: string }> {
  const t = token()
  if (!t) return { errore: 'Sessione scaduta' }
  const r = await fetch('/api/soci/recupero', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vlg-token': t },
    body: JSON.stringify({ perChi }),
  })
  return (await leggi(r)) as { codice?: string; errore?: string }
}

/** Il socio usa il codice ricevuto e si sceglie la password nuova. */
/**
 * La porta di servizio di chi possiede il server.
 *
 * Serve perché chi amministra il club **non poteva più rientrare** se
 * dimenticava la password: il recupero passa da un amministratore, e
 * l'amministratore era lui. Con la parola del fondatore — quella che sta nei
 * segreti del server — si vedono i nomi iscritti e si rimette una password.
 */
export async function nomiDalFondatore(parola: string): Promise<string[]> {
  const r = await fetch('/api/fondatore', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ parola, azione: 'elenco' }),
  }).catch(() => {
    throw new Error('Non riesco a raggiungere il server. Controlla la connessione.')
  })
  const dati = (await leggi(r)) as { nomi?: string[]; errore?: string }
  if (!r.ok || !dati.nomi) throw new Error(dati.errore ?? 'Non ha funzionato, riprova')
  return dati.nomi
}

export function rientraDaFondatore(
  parola: string,
  nome: string,
  password: string,
): Promise<Accesso> {
  return chiedi('/api/fondatore', { parola, nome, password })
}

export function recupera(nome: string, codice: string, password: string): Promise<Accesso> {
  return chiedi('/api/recupera', { nome, codice, password })
}

/** Il messaggio da mandare a chi ha perso la password. */
export function testoRecupero(nome: string, codice: string): string {
  return [
    `${nome}, ecco come rientrare in VLG.`,
    '',
    `1. Apri ${indirizzoDaMandare()}`,
    '2. Tocca "Ho dimenticato la password"',
    `3. Codice: ${codice}`,
    '4. Scegli la password nuova',
    '',
    'Il codice vale mezz\'ora e una volta sola.',
  ].join('\n')
}

export interface LegaInBreve {
  nome: string
  membri: number
  giornate: number
}

export async function leghe(): Promise<LegaInBreve[]> {
  try {
    const r = await fetch('/api/leghe')
    if (!r.ok) return []
    const d = await r.json()
    return Array.isArray(d) ? (d as LegaInBreve[]) : []
  } catch {
    return []
  }
}

/** Cancella una lega. Solo chi amministra, e non si torna indietro. */
export async function cancellaLega(nome: string): Promise<{ ok?: boolean; errore?: string }> {
  const t = token()
  if (!t) return { errore: 'Sessione scaduta' }
  const r = await fetch(`/api/lega/${encodeURIComponent(nome)}`, {
    method: 'DELETE',
    headers: { 'x-vlg-token': t },
  })
  return (await leggi(r)) as { ok?: boolean; errore?: string }
}

export async function esci(): Promise<void> {
  const t = token()
  try {
    if (t) await fetch('/api/esci', { method: 'POST', headers: { 'x-vlg-token': t } })
  } catch {
    /* si esce comunque */
  }
  try {
    localStorage.removeItem(CHIAVE)
  } catch {
    /* niente da fare */
  }
}
