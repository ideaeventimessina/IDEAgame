/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il motore dell'asta.
 *
 * Macchina a stati pura: nessun timer, nessuna rete, nessuna data di sistema.
 * Il tempo entra solo da `avanza(stato, millisecondi)`, così l'asta si può far
 * scorrere in un test in un millesimo di secondo e si comporta identica.
 *
 * Chi comanda è il server: il client disegna e basta.
 */

import { CALCIATORI, PER_ID, type Cartellino, type Ruolo } from '../dati/serieA.ts'
import { creaRng } from '../sim/rng.ts'

/** Crediti a testa all'apertura. */
export const CREDITI_INIZIALI = 1000

/** Come dev'essere composta la rosa a fine asta: dodici calciatori. */
export const ROSA: Record<Ruolo, number> = { P: 2, D: 4, C: 3, A: 3 }
export const GRANDEZZA_ROSA = Object.values(ROSA).reduce((s, n) => s + n, 0)

export const MIN_ALLENATORI = 4
export const MAX_ALLENATORI = 30

/** Quanto si ha per chiamare un calciatore quando tocca a te. */
export const MS_CHIAMATA = 30_000
/** Quanto resta aperta l'offerta dopo l'ultimo rilancio. */
export const MS_RILANCIO = 8_000
/** Pausa dopo l'aggiudicazione, per far leggere cos'è successo. */
export const MS_PAUSA = 2_500

export type FaseAsta = 'attesa' | 'chiamata' | 'rilanci' | 'aggiudicato' | 'finita'

export interface Allenatore {
  id: string
  nome: string
  crediti: number
  /** id dei cartellini acquistati. */
  rosa: string[]
}

export interface Lotto {
  idCartellino: string
  offerta: number
  /** id dell'allenatore che al momento è in testa. */
  miglioreOfferente: string
}

export interface VoceRegistro {
  tipo: 'aggiudicato' | 'invenduto' | 'apertura' | 'fine'
  testo: string
}

export interface StatoAsta {
  fase: FaseAsta
  allenatori: Allenatore[]
  /** Indice nell'array `allenatori` di chi deve chiamare. */
  turno: number
  lotto: Lotto | null
  msRimanenti: number
  /** idCartellino → idAllenatore. */
  venduti: Record<string, string>
  seme: number
  registro: VoceRegistro[]
}

export type Esito = { ok: true } | { ok: false; motivo: string }

const MAX_REGISTRO = 60

// ---------------------------------------------------------------- lettura

export function allenatore(stato: StatoAsta, id: string): Allenatore | undefined {
  return stato.allenatori.find((a) => a.id === id)
}

export function quantiPerRuolo(a: Allenatore, ruolo: Ruolo): number {
  return a.rosa.filter((id) => PER_ID.get(id)?.ruolo === ruolo).length
}

/** Quanti posti restano da riempire in tutta la rosa. */
export function slotLiberi(a: Allenatore): number {
  return GRANDEZZA_ROSA - a.rosa.length
}

export function serveAncora(a: Allenatore, ruolo: Ruolo): boolean {
  return quantiPerRuolo(a, ruolo) < ROSA[ruolo]
}

/**
 * Quanto può spingersi al massimo un allenatore.
 * Deve restargli un credito per ogni posto ancora da riempire, altrimenti si
 * ritroverebbe con una rosa incompleta e la lega non partirebbe.
 */
export function offertaMassima(a: Allenatore): number {
  const restanti = slotLiberi(a)
  if (restanti <= 0) return 0
  return Math.max(0, a.crediti - (restanti - 1))
}

export function rosaCompleta(a: Allenatore): boolean {
  return slotLiberi(a) === 0
}

/** I cartellini ancora liberi. */
export function disponibili(stato: StatoAsta): Cartellino[] {
  return CALCIATORI.filter((c) => !(c.id in stato.venduti))
}

export function puoChiamare(stato: StatoAsta, a: Allenatore, c: Cartellino): Esito {
  if (c.id in stato.venduti) return { ok: false, motivo: 'Calciatore già assegnato' }
  if (!serveAncora(a, c.ruolo)) return { ok: false, motivo: `Hai già tutti i ${c.ruolo}` }
  if (offertaMassima(a) < c.prezzoBase) {
    return { ok: false, motivo: 'Non ti bastano i crediti per il prezzo base' }
  }
  return { ok: true }
}

// ---------------------------------------------------------------- creazione

export function creaAsta(
  partecipanti: Array<{ id: string; nome: string }>,
  seme: number,
): StatoAsta {
  const allenatori: Allenatore[] = partecipanti.map((p) => ({
    id: p.id,
    nome: p.nome,
    crediti: CREDITI_INIZIALI,
    rosa: [],
  }))

  // L'ordine di chiamata si mescola: chi chiama per primo ha un piccolo
  // vantaggio, quindi non deve deciderlo l'ordine di iscrizione.
  const rng = creaRng(seme)
  for (let i = allenatori.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    const t = allenatori[i]!
    allenatori[i] = allenatori[j]!
    allenatori[j] = t
  }

  return {
    fase: 'chiamata',
    allenatori,
    turno: 0,
    lotto: null,
    msRimanenti: MS_CHIAMATA,
    venduti: {},
    seme: rng.stato(),
    registro: [
      {
        tipo: 'apertura',
        testo: `Asta aperta: ${allenatori.length} allenatori, ${CREDITI_INIZIALI} crediti a testa.`,
      },
    ],
  }
}

function annota(stato: StatoAsta, voce: VoceRegistro): void {
  stato.registro.push(voce)
  if (stato.registro.length > MAX_REGISTRO) stato.registro.shift()
}

// ---------------------------------------------------------------- azioni

/** Chiama un calciatore all'asta: è anche la prima offerta, al prezzo base. */
export function chiama(stato: StatoAsta, idAllenatore: string, idCartellino: string): Esito {
  if (stato.fase !== 'chiamata') return { ok: false, motivo: 'Non è il momento di chiamare' }

  const a = allenatore(stato, idAllenatore)
  if (!a) return { ok: false, motivo: 'Allenatore sconosciuto' }
  if (stato.allenatori[stato.turno]?.id !== idAllenatore) {
    return { ok: false, motivo: 'Non è il tuo turno' }
  }

  const c = PER_ID.get(idCartellino)
  if (!c) return { ok: false, motivo: 'Calciatore sconosciuto' }

  const consentito = puoChiamare(stato, a, c)
  if (!consentito.ok) return consentito

  stato.lotto = {
    idCartellino: c.id,
    offerta: c.prezzoBase,
    miglioreOfferente: a.id,
  }
  stato.fase = 'rilanci'
  stato.msRimanenti = MS_RILANCIO
  return { ok: true }
}

/** Rilancia sul calciatore in asta. */
export function rilancia(stato: StatoAsta, idAllenatore: string, offerta: number): Esito {
  if (stato.fase !== 'rilanci' || !stato.lotto) {
    return { ok: false, motivo: 'Nessuna offerta aperta' }
  }

  const a = allenatore(stato, idAllenatore)
  if (!a) return { ok: false, motivo: 'Allenatore sconosciuto' }
  if (stato.lotto.miglioreOfferente === a.id) {
    return { ok: false, motivo: 'Sei già tu il migliore offerente' }
  }

  const c = PER_ID.get(stato.lotto.idCartellino)!
  if (!serveAncora(a, c.ruolo)) return { ok: false, motivo: `Hai già tutti i ${c.ruolo}` }

  if (!Number.isInteger(offerta)) return { ok: false, motivo: 'Offerta non valida' }
  if (offerta <= stato.lotto.offerta) return { ok: false, motivo: 'Devi superare l\'offerta' }
  if (offerta > offertaMassima(a)) {
    return { ok: false, motivo: 'Devi tenere un credito per ogni posto libero' }
  }

  stato.lotto.offerta = offerta
  stato.lotto.miglioreOfferente = a.id
  // Ogni rilancio riapre i giochi.
  stato.msRimanenti = MS_RILANCIO
  return { ok: true }
}

/**
 * Passa il turno a chi ha ancora qualcosa da comprare.
 * Ritorna false se non è rimasto nessuno: a quel punto l'asta è chiusa.
 */
function prossimoTurno(stato: StatoAsta): boolean {
  const quanti = stato.allenatori.length
  for (let passo = 1; passo <= quanti; passo++) {
    const i = (stato.turno + passo) % quanti
    const a = stato.allenatori[i]!
    if (!rosaCompleta(a) && haQualcunoDaChiamare(stato, a)) {
      stato.turno = i
      return true
    }
  }
  completaRose(stato)
  stato.fase = 'finita'
  annota(stato, { tipo: 'fine', testo: 'Asta conclusa. Le rose sono chiuse.' })
  return false
}

/**
 * Chi è rimasto senza crediti prima della fine non resta con la rosa a metà:
 * gli si assegnano a sorte i calciatori invenduti, gratis, nei ruoli che gli
 * mancano. Una rosa incompleta non potrebbe nemmeno schierare una formazione.
 */
function completaRose(stato: StatoAsta): void {
  const incompleti = stato.allenatori.filter((a) => !rosaCompleta(a))
  if (incompleti.length === 0) return

  const rng = creaRng(stato.seme)
  let assegnati = 0

  // Si serve prima chi ha più posti scoperti: è quello messo peggio.
  for (const a of [...incompleti].sort((x, y) => slotLiberi(y) - slotLiberi(x))) {
    for (const ruolo of ['P', 'D', 'C', 'A'] as Ruolo[]) {
      while (serveAncora(a, ruolo)) {
        const liberi = disponibili(stato).filter((c) => c.ruolo === ruolo)
        if (liberi.length === 0) break
        const scelto = liberi[Math.floor(rng.next() * liberi.length)]!
        a.rosa.push(scelto.id)
        stato.venduti[scelto.id] = a.id
        assegnati++
      }
    }
  }

  stato.seme = rng.stato()
  if (assegnati > 0) {
    annota(stato, {
      tipo: 'invenduto',
      testo: `${assegnati} calciatori invenduti assegnati a sorte a chi era rimasto senza crediti.`,
    })
  }
}

function haQualcunoDaChiamare(stato: StatoAsta, a: Allenatore): boolean {
  const tetto = offertaMassima(a)
  return disponibili(stato).some((c) => serveAncora(a, c.ruolo) && c.prezzoBase <= tetto)
}

/** Il calciatore più economico fra quelli che servono: la chiamata d'ufficio. */
function chiamataAutomatica(stato: StatoAsta, a: Allenatore): Cartellino | undefined {
  const tetto = offertaMassima(a)
  return disponibili(stato)
    .filter((c) => serveAncora(a, c.ruolo) && c.prezzoBase <= tetto)
    .sort((x, y) => x.prezzoBase - y.prezzoBase || x.id.localeCompare(y.id))[0]
}

function aggiudica(stato: StatoAsta): void {
  const lotto = stato.lotto
  if (!lotto) return
  const c = PER_ID.get(lotto.idCartellino)!
  const vincitore = allenatore(stato, lotto.miglioreOfferente)!

  vincitore.crediti -= lotto.offerta
  vincitore.rosa.push(c.id)
  stato.venduti[c.id] = vincitore.id

  annota(stato, {
    tipo: 'aggiudicato',
    testo: `${vincitore.nome} prende ${c.nome} (${c.squadraReale}) per ${lotto.offerta}`,
  })

  stato.fase = 'aggiudicato'
  stato.msRimanenti = MS_PAUSA
}

/**
 * Fa scorrere il tempo. Va chiamata dal server a ogni battito.
 * Ritorna true se qualcosa è cambiato e vale la pena avvisare i client.
 */
export function avanza(stato: StatoAsta, ms: number): boolean {
  if (stato.fase === 'finita' || stato.fase === 'attesa') return false

  stato.msRimanenti -= ms
  if (stato.msRimanenti > 0) return false

  switch (stato.fase) {
    case 'chiamata': {
      // Tempo scaduto senza chiamata: chiama il sistema, così l'asta non si pianta.
      const a = stato.allenatori[stato.turno]!
      const c = chiamataAutomatica(stato, a)
      if (!c) {
        if (prossimoTurno(stato)) stato.msRimanenti = MS_CHIAMATA
        return true
      }
      stato.lotto = { idCartellino: c.id, offerta: c.prezzoBase, miglioreOfferente: a.id }
      stato.fase = 'rilanci'
      stato.msRimanenti = MS_RILANCIO
      return true
    }

    case 'rilanci':
      aggiudica(stato)
      return true

    case 'aggiudicato': {
      stato.lotto = null
      if (prossimoTurno(stato)) {
        stato.fase = 'chiamata'
        stato.msRimanenti = MS_CHIAMATA
      }
      return true
    }

    default:
      return false
  }
}

/** Tutte le rose sono complete? */
export function asteFinite(stato: StatoAsta): boolean {
  return stato.fase === 'finita' || stato.allenatori.every(rosaCompleta)
}
