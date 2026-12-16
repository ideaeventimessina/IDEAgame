/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CREDITI_INIZIALI,
  GRANDEZZA_ROSA,
  MS_CHIAMATA,
  MS_RILANCIO,
  ROSA,
  avanza,
  chiama,
  creaAsta,
  disponibili,
  offertaMassima,
  quantiPerRuolo,
  rilancia,
  rosaCompleta,
  slotLiberi,
  type StatoAsta,
} from '../src/shared/lega/asta.ts'
import { CALCIATORI, PER_ID, capienzaLega, perRuolo } from '../src/shared/dati/serieA.ts'

function astaDiProva(quanti = 4): StatoAsta {
  const gente = Array.from({ length: quanti }, (_, i) => ({
    id: `all-${i}`,
    nome: `Allenatore ${i}`,
  }))
  return creaAsta(gente, 12345)
}

function diTurno(stato: StatoAsta) {
  return stato.allenatori[stato.turno]!
}

// ---------------------------------------------------------------- il listone

test('il listone basta per una lega vera', () => {
  assert.ok(CALCIATORI.length >= 200, `listone troppo corto: ${CALCIATORI.length}`)
  assert.ok(capienzaLega() >= 8, `si compongono solo ${capienzaLega()} squadre`)
  for (const r of ['P', 'D', 'C', 'A'] as const) {
    assert.ok(perRuolo(r).length >= ROSA[r] * 8, `pochi ${r}: ${perRuolo(r).length}`)
  }
})

test('nel listone non ci sono doppioni', () => {
  const nomi = CALCIATORI.map((c) => c.nome.toLowerCase())
  assert.equal(new Set(nomi).size, nomi.length, 'stesso calciatore due volte')
  const id = CALCIATORI.map((c) => c.id)
  assert.equal(new Set(id).size, id.length, 'due cartellini con lo stesso id')
})

test('gli attributi restano in un intervallo sensato', () => {
  for (const c of CALCIATORI) {
    for (const [nome, v] of Object.entries(c.attributi)) {
      assert.ok(v >= 5 && v <= 99, `${c.nome}: ${nome} fuori scala (${v})`)
    }
    // Un portiere para meglio di quanto non tiri, e viceversa per un attaccante.
    if (c.ruolo === 'P') assert.ok(c.attributi.parata > c.attributi.precisione)
    if (c.ruolo === 'A') assert.ok(c.attributi.precisione > c.attributi.parata)
  }
})

// ---------------------------------------------------------------- apertura

test('si apre con mille crediti a testa e nessuno in rosa', () => {
  const asta = astaDiProva(6)
  assert.equal(asta.allenatori.length, 6)
  for (const a of asta.allenatori) {
    assert.equal(a.crediti, CREDITI_INIZIALI)
    assert.equal(a.rosa.length, 0)
    assert.equal(slotLiberi(a), GRANDEZZA_ROSA)
  }
  assert.equal(asta.fase, 'chiamata')
})

test("l'ordine di chiamata è mescolato, non quello di iscrizione", () => {
  const gente = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, nome: `N${i}` }))
  const a = creaAsta(gente, 1)
  const b = creaAsta(gente, 2)
  const ordine = (s: StatoAsta) => s.allenatori.map((x) => x.id).join()
  assert.notEqual(ordine(a), ordine(b), 'due semi diversi danno lo stesso ordine')
  // Ma nessuno sparisce per strada.
  assert.deepEqual([...a.allenatori.map((x) => x.id)].sort(), gente.map((x) => x.id).sort())
})

// ---------------------------------------------------------------- chiamata

test('chiama solo chi è di turno, e solo chi gli serve', () => {
  const asta = astaDiProva()
  const mio = diTurno(asta)
  const altro = asta.allenatori.find((a) => a.id !== mio.id)!
  const attaccante = perRuolo('A')[0]!

  assert.equal(chiama(asta, altro.id, attaccante.id).ok, false, 'ha chiamato fuori turno')

  const esito = chiama(asta, mio.id, attaccante.id)
  assert.equal(esito.ok, true)
  assert.equal(asta.fase, 'rilanci')
  assert.equal(asta.lotto?.miglioreOfferente, mio.id)
  assert.equal(asta.lotto?.offerta, attaccante.prezzoBase)
})

test('un calciatore già venduto non si può richiamare', () => {
  const asta = astaDiProva()
  const c = perRuolo('C')[0]!
  chiama(asta, diTurno(asta).id, c.id)
  avanza(asta, MS_RILANCIO)
  avanza(asta, 5000)

  const esito = chiama(asta, diTurno(asta).id, c.id)
  assert.equal(esito.ok, false)
  assert.match((esito as { motivo: string }).motivo, /già assegnato/i)
})

// ---------------------------------------------------------------- rilanci

test("chi rilancia deve superare l'offerta e non può rilanciare su se stesso", () => {
  const asta = astaDiProva()
  const mio = diTurno(asta)
  const altro = asta.allenatori.find((a) => a.id !== mio.id)!
  const c = perRuolo('A')[0]!
  chiama(asta, mio.id, c.id)

  assert.equal(rilancia(asta, mio.id, c.prezzoBase + 10).ok, false, 'rilancio su se stesso')
  assert.equal(rilancia(asta, altro.id, c.prezzoBase).ok, false, 'offerta non superiore')

  assert.equal(rilancia(asta, altro.id, c.prezzoBase + 1).ok, true)
  assert.equal(asta.lotto?.miglioreOfferente, altro.id)
})

test('ogni rilancio riapre i giochi', () => {
  const asta = astaDiProva()
  const mio = diTurno(asta)
  const altro = asta.allenatori.find((a) => a.id !== mio.id)!
  chiama(asta, mio.id, perRuolo('A')[0]!.id)

  avanza(asta, MS_RILANCIO - 500)
  assert.equal(asta.fase, 'rilanci', 'chiusa troppo presto')

  rilancia(asta, altro.id, 500)
  assert.equal(asta.msRimanenti, MS_RILANCIO, 'il tempo non è stato riaperto')
})

test('nessuno può spendere tutto e restare con la rosa incompleta', () => {
  const asta = astaDiProva()
  const a = diTurno(asta)
  // Con 12 posti liberi e 1000 crediti, il massimo è 1000 - 11 = 989.
  assert.equal(offertaMassima(a), CREDITI_INIZIALI - (GRANDEZZA_ROSA - 1))

  const c = perRuolo('A')[0]!
  chiama(asta, a.id, c.id)
  const altro = asta.allenatori.find((x) => x.id !== a.id)!
  const troppo = rilancia(asta, altro.id, CREDITI_INIZIALI)
  assert.equal(troppo.ok, false)
  assert.match((troppo as { motivo: string }).motivo, /credito per ogni posto/i)
})

// ---------------------------------------------------------------- assegnazione

test('chi vince paga e si porta a casa il calciatore', () => {
  const asta = astaDiProva()
  const mio = diTurno(asta)
  const altro = asta.allenatori.find((a) => a.id !== mio.id)!
  const c = perRuolo('A')[0]!

  chiama(asta, mio.id, c.id)
  rilancia(asta, altro.id, 120)
  avanza(asta, MS_RILANCIO)

  assert.equal(altro.crediti, CREDITI_INIZIALI - 120)
  assert.deepEqual(altro.rosa, [c.id])
  assert.equal(asta.venduti[c.id], altro.id)
  assert.equal(mio.crediti, CREDITI_INIZIALI, 'ha pagato chi non doveva')
  assert.match(asta.registro[asta.registro.length - 1]!.testo, /per 120/)
})

test('se nessuno chiama, chiama il sistema e l\'asta non si pianta', () => {
  const asta = astaDiProva()
  const primaDisponibili = disponibili(asta).length

  avanza(asta, MS_CHIAMATA)
  assert.equal(asta.fase, 'rilanci', 'il sistema non ha chiamato nessuno')

  avanza(asta, MS_RILANCIO)
  avanza(asta, 5000)
  assert.equal(disponibili(asta).length, primaDisponibili - 1)
})

// ---------------------------------------------------------------- fino in fondo

test('lasciata correre da sola, l\'asta finisce con tutte le rose complete', () => {
  const asta = astaDiProva(4)
  let giri = 0
  const MASSIMO = 20_000
  while (asta.fase !== 'finita' && giri < MASSIMO) {
    avanza(asta, 1000)
    giri++
  }

  assert.equal(asta.fase, 'finita', 'asta mai conclusa')
  for (const a of asta.allenatori) {
    assert.ok(rosaCompleta(a), `${a.nome} è rimasto con ${a.rosa.length} calciatori`)
    assert.ok(a.crediti >= 0, `${a.nome} è andato sotto zero`)
    for (const r of ['P', 'D', 'C', 'A'] as const) {
      assert.equal(quantiPerRuolo(a, r), ROSA[r], `${a.nome}: ${r} sbagliati`)
    }
  }
})

test('chi resta senza crediti riceve gli invenduti a sorte', () => {
  const asta = astaDiProva(4)
  // Si svuota il portafoglio di uno: non potrà più comprare nulla.
  const povero = asta.allenatori[1]!
  povero.crediti = 3

  while (asta.fase !== 'finita') avanza(asta, 1000)

  assert.ok(rosaCompleta(povero), `è rimasto con ${povero.rosa.length} calciatori`)
  for (const r of ['P', 'D', 'C', 'A'] as const) {
    assert.equal(quantiPerRuolo(povero, r), ROSA[r], `${r} sbagliati`)
  }
  assert.ok(povero.crediti >= 0, 'è andato sotto zero')

  // E gli assegnati d'ufficio non li ha pagati.
  assert.ok(povero.crediti <= 3)
  assert.ok(
    asta.registro.some((v) => v.tipo === 'invenduto'),
    'il registro non dice che sono stati assegnati degli invenduti',
  )

  // Nemmeno così qualcuno finisce in due rose.
  const tutti = asta.allenatori.flatMap((a) => a.rosa)
  assert.equal(new Set(tutti).size, tutti.length)
})

test('nessun calciatore finisce in due rose diverse', () => {
  const asta = astaDiProva(6)
  while (asta.fase !== 'finita') avanza(asta, 1000)

  const tutti = asta.allenatori.flatMap((a) => a.rosa)
  assert.equal(new Set(tutti).size, tutti.length, 'un cartellino venduto due volte')
  for (const [idCartellino, idAllenatore] of Object.entries(asta.venduti)) {
    const a = asta.allenatori.find((x) => x.id === idAllenatore)!
    assert.ok(a.rosa.includes(idCartellino), 'registro e rose non coincidono')
    assert.ok(PER_ID.has(idCartellino), 'venduto un cartellino inesistente')
  }
})

test('quello che paghi è esattamente quello che hai offerto', () => {
  const asta = astaDiProva(5)
  // Si guarda l'offerta un attimo prima che venga aggiudicata, e la si confronta
  // con i crediti spariti dal portafoglio del vincitore.
  const pagato = new Map<string, number>()

  while (asta.fase !== 'finita') {
    const lotto = asta.lotto ? { ...asta.lotto } : null
    const prima = new Map(asta.allenatori.map((a) => [a.id, a.crediti]))
    avanza(asta, 1000)

    if (lotto && asta.venduti[lotto.idCartellino] !== undefined && !pagato.has(lotto.idCartellino)) {
      pagato.set(lotto.idCartellino, lotto.offerta)
      const vincitore = asta.allenatori.find((a) => a.id === lotto.miglioreOfferente)!
      const differenza = prima.get(vincitore.id)! - vincitore.crediti
      assert.equal(
        differenza,
        lotto.offerta,
        `${vincitore.nome} ha offerto ${lotto.offerta} ma gli sono stati tolti ${differenza}`,
      )
    }
  }

  for (const a of asta.allenatori) {
    const speso = a.rosa.reduce((somma, id) => somma + (pagato.get(id) ?? 0), 0)
    assert.equal(a.crediti + speso, CREDITI_INIZIALI, `i conti di ${a.nome} non tornano`)
    assert.ok(a.rosa.every((id) => PER_ID.has(id)))
  }
})
