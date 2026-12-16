/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Dove va a finire la copia dello stato.
 *
 * L'archivio (`archivio.ts`) sa *quando* copiare e *cosa*; questo file sa
 * *dove*. Sono due mestieri diversi e tenerli separati è servito, perché il
 * "dove" è cambiato tre volte mentre il "quando" non si è mosso di una riga.
 *
 * Ci sono due magazzini e si scelgono da soli:
 *
 * - **Postgres**, quando c'è `DATABASE_URL`. È quello buono, ed è l'unico che
 *   Replit inietta *anche* nella copia pubblicata. Ci abbiamo messo tre
 *   pubblicazioni a scoprirlo: cercavamo `REPLIT_DB_URL`, che alle
 *   distribuzioni Reserved VM non arriva **mai** — non è una configurazione
 *   sbagliata, è un limite della piattaforma — e intanto `DATABASE_URL` era
 *   lì da sempre, a due centimetri, senza che nessuno guardasse.
 * - **chiave-valore via HTTP**, quando c'è `VLG_ARCHIVIO_URL` o
 *   `REPLIT_DB_URL`. Resta perché nel laboratorio funziona e perché le prove
 *   lo usano per simulare un magazzino vero senza dipendere da niente.
 *
 * Se non c'è nessuno dei due il gioco gira lo stesso, e sotto resta la memoria
 * interna (`memoria.ts`), che non dipende da nessuno per definizione.
 */

/** Le chiavi cominciano tutte così: non si pesta niente d'altro. */
export const PREFISSO = 'vlg:dati:'

export interface Magazzino {
  /** Come chiamarlo a schermo. */
  readonly nome: string
  metti(chiave: string, valore: string): Promise<void>
  togli(chiave: string): Promise<void>
  /** Le chiavi che cominciano col prefisso, prefisso compreso. */
  elenca(): Promise<string[]>
  prendi(chiave: string): Promise<string | null>
}

/**
 * Solo il nome dell'host, per la diagnosi.
 *
 * Serve perché per due pubblicazioni di fila abbiamo cambiato impostazioni al
 * buio senza poter vedere **dove** stesse puntando davvero il database: l'unico
 * indizio era un errore di risoluzione DNS letto per caso. L'host non è un
 * segreto; utente e password sì, e infatti restano fuori.
 */
export function hostDelMagazzino(): string | null {
  const url = (
    process.env.VLG_ARCHIVIO_URL ??
    process.env.VLG_POSTGRES_URL ??
    process.env.DATABASE_URL ??
    process.env.REPLIT_DB_URL ??
    ''
  ).trim()
  if (!url) return null
  try {
    return new URL(url).hostname
  } catch {
    return 'indirizzo illeggibile'
  }
}

/**
 * Quale magazzino usare.
 *
 * L'ordine è una scelta: `VLG_ARCHIVIO_URL` per primo perché è quello che si
 * indica a mano quando si vuole scavalcare tutto — e perché è quello che usano
 * le prove, che altrimenti finirebbero a scrivere in un database vero.
 */
export function scegliMagazzino(): Magazzino | null {
  const scelto = (process.env.VLG_ARCHIVIO_URL ?? '').trim()
  if (scelto) return magazzinoHttp(scelto, 'VLG_ARCHIVIO_URL')

  /*
    `VLG_POSTGRES_URL` prima di `DATABASE_URL`, ed è una toppa consapevole.

    Replit inietta da sé un `DATABASE_URL` nella distribuzione, ma è quello del
    database di **sviluppo** — host `helium`, un nome che esiste solo dentro il
    laboratorio. Misurato tre volte, ripubblicando in mezzo: arriva sempre
    quello. Sovrascrivere `DATABASE_URL` a mano significherebbe litigare a ogni
    pubblicazione con chi lo inietta; una variabile nostra invece nessuno la
    tocca, e si vede a colpo d'occhio che è una scelta e non un incidente.
  */
  const nostro = (process.env.VLG_POSTGRES_URL ?? '').trim()
  if (nostro) return magazzinoPostgres(nostro, 'Postgres (VLG_POSTGRES_URL)')

  const postgres = (process.env.DATABASE_URL ?? '').trim()
  if (postgres) return magazzinoPostgres(postgres, 'Postgres (DATABASE_URL)')

  const replit = (process.env.REPLIT_DB_URL ?? '').trim()
  if (replit) return magazzinoHttp(replit, 'il database di Replit')

  return null
}

// ---------------------------------------------------------------- http

function magazzinoHttp(base: string, nome: string): Magazzino {
  return {
    nome,
    async metti(chiave, valore) {
      const r = await fetch(base, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `${encodeURIComponent(chiave)}=${encodeURIComponent(valore)}`,
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
    },
    async togli(chiave) {
      await fetch(`${base}/${encodeURIComponent(chiave)}`, { method: 'DELETE' })
    },
    async elenca() {
      const r = await fetch(`${base}?prefix=${encodeURIComponent(PREFISSO)}`)
      if (!r.ok) throw new Error(`elenco: HTTP ${r.status}`)
      return (await r.text())
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)
    },
    async prendi(chiave) {
      const r = await fetch(`${base}/${encodeURIComponent(chiave)}`)
      if (!r.ok) return null
      const testo = await r.text()
      return testo || null
    },
  }
}

// ---------------------------------------------------------------- postgres

/**
 * Una tabella sola, due colonne: chiave e contenuto.
 *
 * Non si modella niente in SQL — niente tabelle per gli utenti, per le leghe,
 * per le aste. Lo stato di VLG sono file JSON e restano file JSON: qui dentro
 * ci vanno interi, come se fosse un cassetto. Modellarli in tabelle vorrebbe
 * dire riscrivere metà server per guadagnarci query che nessuno fa.
 */
function magazzinoPostgres(url: string, nome = 'Postgres'): Magazzino {
  let pronto: Promise<import('pg').Pool> | null = null

  async function pool(): Promise<import('pg').Pool> {
    if (pronto) return pronto
    pronto = (async () => {
      const { default: pg } = await import('pg')
      const p = new pg.Pool({
        connectionString: url,
        // I Postgres gestiti (Neon, che è quello che c'è dietro Replit) parlano
        // solo in TLS, e con un certificato che il nodo non conosce.
        ssl: { rejectUnauthorized: false },
        max: 3,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 8_000,
      })
      await p.query(
        `create table if not exists vlg_stato (
           chiave text primary key,
           valore text not null,
           quando timestamptz not null default now()
         )`,
      )
      return p
    })()
    try {
      return await pronto
    } catch (e) {
      // Se la connessione fallisce non si resta appesi al tentativo andato
      // male: il prossimo ci riprova da capo.
      pronto = null
      throw e
    }
  }

  return {
    nome,
    async metti(chiave, valore) {
      const p = await pool()
      await p.query(
        `insert into vlg_stato (chiave, valore, quando) values ($1, $2, now())
         on conflict (chiave) do update set valore = excluded.valore, quando = now()`,
        [chiave, valore],
      )
    },
    async togli(chiave) {
      const p = await pool()
      await p.query('delete from vlg_stato where chiave = $1', [chiave])
    },
    async elenca() {
      const p = await pool()
      const r = await p.query<{ chiave: string }>(
        'select chiave from vlg_stato where chiave like $1',
        [`${PREFISSO}%`],
      )
      return r.rows.map((x) => x.chiave)
    },
    async prendi(chiave) {
      const p = await pool()
      const r = await p.query<{ valore: string }>(
        'select valore from vlg_stato where chiave = $1',
        [chiave],
      )
      return r.rows[0]?.valore ?? null
    },
  }
}
