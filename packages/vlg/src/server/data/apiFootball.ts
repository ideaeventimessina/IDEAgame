/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Adattatore verso API-Football (api-sports.io).
 *
 * Scarica le rose della Serie A con le statistiche di stagione e le traduce
 * nelle grandezze che sa leggere il normalizzatore. Nient'altro: la conversione
 * in attributi di gioco sta in shared/dati/normalizza.ts, che è verificabile
 * senza rete.
 *
 * La chiave si legge dall'ambiente (API_FOOTBALL_KEY) e non finisce mai nel
 * repo né nei log.
 */

import type { StatGrezze } from '../../shared/dati/normalizza.ts'
import type { Ruolo } from '../../shared/dati/serieA.ts'

const BASE = 'https://v3.football.api-sports.io'
/** Serie A. */
export const LEGA_SERIE_A = 135

const RUOLI: Record<string, Ruolo> = {
  Goalkeeper: 'P',
  Defender: 'D',
  Midfielder: 'C',
  Attacker: 'A',
}

interface RispostaGiocatori {
  errors?: unknown
  paging?: { current: number; total: number }
  response?: Array<{
    player?: {
      id?: number
      name?: string
      firstname?: string
      lastname?: string
      height?: string | null
    }
    statistics?: Array<Record<string, any>>
  }>
}

function numero(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** "187 cm" → 187. */
function altezza(v: string | null | undefined): number | null {
  if (!v) return null
  const n = Number.parseInt(String(v), 10)
  return Number.isFinite(n) && n > 120 && n < 230 ? n : null
}

/** Le percentuali del provider arrivano come "82" oppure "82%". */
function percentuale(v: unknown): number | null {
  if (v === null || v === undefined) return null
  const n = Number.parseFloat(String(v).replace('%', ''))
  return Number.isFinite(n) ? n : null
}

export interface Indisponibile {
  nome: string
  club: string
  /** "Injury" oppure "Missing Fixture" (squalifiche e simili). */
  tipo: string
  motivo: string
}

export interface EsitoImport {
  calciatori: StatGrezze[]
  stagione: number
  richiesteFatte: number
}

export class ErroreProvider extends Error {}

async function chiedi(url: string, chiave: string): Promise<any> {
  const risposta = await fetch(url, { headers: { 'x-apisports-key': chiave } })

  if (risposta.status === 429) {
    throw new ErroreProvider(
      'Il provider ha detto basta per oggi: sono finite le 100 richieste giornaliere del piano gratuito. Riprova domani.',
    )
  }
  if (risposta.status === 401 || risposta.status === 403) {
    throw new ErroreProvider('Chiave rifiutata: controlla API_FOOTBALL_KEY.')
  }
  if (!risposta.ok) {
    throw new ErroreProvider(`Il provider ha risposto ${risposta.status}`)
  }

  const dati = (await risposta.json()) as RispostaGiocatori

  // API-Football risponde 200 anche quando rifiuta: l'errore sta nel corpo.
  const errori = dati.errors
  if (errori && !Array.isArray(errori) && Object.keys(errori).length > 0) {
    throw new ErroreProvider(`Il provider ha rifiutato: ${JSON.stringify(errori)}`)
  }
  return dati
}

/** Sceglie la riga di statistiche della Serie A, non quelle di coppa. */
function statistichePiuRilevanti(
  statistiche: Array<Record<string, any>>,
): Record<string, any> | null {
  const inCampionato = statistiche.filter((s) => numero(s?.league?.id) === LEGA_SERIE_A)
  const candidate = inCampionato.length > 0 ? inCampionato : statistiche
  if (candidate.length === 0) return null
  // Se ne restano più d'una, vince quella con più minuti.
  return candidate.reduce((migliore, s) =>
    numero(s?.games?.minutes) > numero(migliore?.games?.minutes) ? s : migliore,
  )
}

function traduci(voce: NonNullable<RispostaGiocatori['response']>[number]): StatGrezze | null {
  const p = voce.player
  const st = statistichePiuRilevanti(voce.statistics ?? [])
  if (!p?.id || !st) return null

  const ruolo = RUOLI[String(st?.games?.position ?? '')]
  if (!ruolo) return null

  const club = String(st?.team?.name ?? '').trim()
  if (!club) return null

  const nome = [p.firstname, p.lastname].filter(Boolean).join(' ').trim() || String(p.name ?? '')
  if (!nome) return null

  return {
    idProvider: p.id,
    nome,
    club,
    ruolo,
    altezzaCm: altezza(p.height),
    minuti: numero(st?.games?.minutes),
    presenze: numero(st?.games?.appearences),
    voto: st?.games?.rating ? Number.parseFloat(String(st.games.rating)) : null,
    gol: numero(st?.goals?.total),
    tiri: numero(st?.shots?.total),
    tiriInPorta: numero(st?.shots?.on),
    passaggi: numero(st?.passes?.total),
    precisionePassaggiPct: percentuale(st?.passes?.accuracy),
    dribblingTentati: numero(st?.dribbles?.attempts),
    dribblingRiusciti: numero(st?.dribbles?.success),
    duelli: numero(st?.duels?.total),
    duelliVinti: numero(st?.duels?.won),
    contrasti: numero(st?.tackles?.total),
    intercetti: numero(st?.tackles?.interceptions),
    parate: numero(st?.goals?.saves),
    golSubiti: numero(st?.goals?.conceded),
  }
}

/**
 * Chi in questo momento non è disponibile: infortunati e squalificati.
 * Una richiesta sola, e vale per tutta la lega.
 */
export async function scaricaIndisponibili(
  chiave: string,
  stagione: number,
): Promise<Indisponibile[]> {
  const url = `${BASE}/injuries?league=${LEGA_SERIE_A}&season=${stagione}`
  const dati = (await chiedi(url, chiave)) as {
    response?: Array<{
      player?: { name?: string; type?: string; reason?: string }
      team?: { name?: string }
    }>
  }

  const fuori: Indisponibile[] = []
  const visti = new Set<string>()
  for (const v of dati.response ?? []) {
    const nome = String(v.player?.name ?? '').trim()
    if (!nome || visti.has(nome.toLowerCase())) continue
    visti.add(nome.toLowerCase())
    fuori.push({
      nome,
      club: String(v.team?.name ?? '').trim(),
      tipo: String(v.player?.type ?? ''),
      motivo: String(v.player?.reason ?? ''),
    })
  }
  return fuori
}

/**
 * Scarica tutti i calciatori di Serie A di una stagione.
 * `tettoRichieste` protegge il piano gratuito: meglio fermarsi che restare
 * a secco a metà pomeriggio.
 */
export async function scaricaSerieA(
  chiave: string,
  stagione: number,
  tettoRichieste = 60,
  registra: (msg: string) => void = () => {},
): Promise<EsitoImport> {
  const calciatori: StatGrezze[] = []
  const visti = new Set<number>()
  let pagina = 1
  let totale = 1
  let richieste = 0

  while (pagina <= totale && richieste < tettoRichieste) {
    const url = `${BASE}/players?league=${LEGA_SERIE_A}&season=${stagione}&page=${pagina}`
    const dati = await chiedi(url, chiave)
    richieste++

    totale = Math.max(1, numero(dati.paging?.total))
    for (const voce of dati.response ?? []) {
      const tradotto = traduci(voce)
      if (!tradotto || visti.has(tradotto.idProvider)) continue
      visti.add(tradotto.idProvider)
      calciatori.push(tradotto)
    }

    registra(`pagina ${pagina}/${totale} · ${calciatori.length} calciatori finora`)
    pagina++

    // Il piano gratuito non ama le raffiche.
    if (pagina <= totale) await new Promise((r) => setTimeout(r, 1200))
  }

  if (richieste >= tettoRichieste && pagina <= totale) {
    registra(`fermato al tetto di ${tettoRichieste} richieste: mancano ancora delle pagine`)
  }

  return { calciatori, stagione, richiesteFatte: richieste }
}
