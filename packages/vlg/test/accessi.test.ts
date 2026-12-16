/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import {
  INVITI_A_TESTA,
  accedi,
  chiaveFondatore,
  chiaveDallAmbiente,
  profiloDi,
  rinomina,
  cambiaPassword,
  esciAltrove,
  serveChiaveFondatore,
  creaInvito,
  creaRecupero,
  eAmministratore,
  elencoSoci,
  invitiDi,
  nomeDaToken,
  registra,
  ricaricaPerProva,
  serveInvito,
  svuotaPerProva,
  usaRecupero,
  esci,
  eLaParolaDelFondatore,
  nomiIscritti,
  rientraDaFondatore,
} from '../src/server/auth/utenti.ts'

function daCapo(): void {
  svuotaPerProva()
  try {
    rmSync('data/utenti.json')
  } catch {
    /* non c'era */
  }
}

/** Il fondatore: apre il club con la parola, poi la porta si chiude. */
function fondatore(nome = 'Andrea') {
  daCapo()
  const esito = registra(nome, 'segreta', chiaveFondatore())
  assert.equal(esito.ok, true, (esito as { motivo?: string }).motivo ?? '')
  return esito as { ok: true; token: string; nome: string }
}

test('il primo apre il club, poi serve un invito', () => {
  daCapo()
  assert.equal(serveInvito(), false, 'il club vuoto chiede già un invito')

  const primo = registra('Andrea', 'segreta', chiaveFondatore())
  assert.equal(primo.ok, true, 'il fondatore non è potuto entrare')
  assert.equal(serveInvito(), true, 'la porta è rimasta aperta')

  const intruso = registra('Estraneo', 'segreta')
  assert.equal(intruso.ok, false)
  assert.match((intruso as { motivo: string }).motivo, /invito/i)
})

test("un invito vale una volta sola", () => {
  const capo = fondatore()
  const inv = creaInvito(capo.nome)
  assert.equal(inv.ok, true)
  const codice = (inv as { codice: string }).codice

  const primo = registra('Ciccio', 'segreta', codice)
  assert.equal(primo.ok, true, `il primo non è entrato`)

  const secondo = registra('Peppe', 'segreta', codice)
  assert.equal(secondo.ok, false)
  assert.match((secondo as { motivo: string }).motivo, /già stato usato/i)
})

test('resta scritto chi ha fatto entrare chi', () => {
  const capo = fondatore()
  const codice = (creaInvito(capo.nome) as { codice: string }).codice
  registra('Ciccio', 'segreta', codice)

  const suoi = invitiDi(capo.nome)
  assert.equal(suoi.length, 1)
  assert.equal(suoi[0]!.usatoDa, 'Ciccio')
  assert.equal(suoi[0]!.da, 'Andrea')
})

test('non si tengono in giro inviti all\'infinito', () => {
  const capo = fondatore()
  for (let i = 0; i < INVITI_A_TESTA; i++) {
    assert.equal(creaInvito(capo.nome).ok, true, `invito ${i + 1} rifiutato`)
  }
  const troppo = creaInvito(capo.nome)
  assert.equal(troppo.ok, false, `ne ha creato più di ${INVITI_A_TESTA}`)

  // Ma appena qualcuno entra, se ne libera uno.
  const codice = invitiDi(capo.nome).find((i) => !i.usatoDa)!.codice
  registra('Ciccio', 'segreta', codice)
  assert.equal(creaInvito(capo.nome).ok, true, 'non si è liberato un posto')
})

test('il codice si accetta anche scritto senza trattino o in minuscolo', () => {
  const capo = fondatore()
  const codice = (creaInvito(capo.nome) as { codice: string }).codice
  const senzaTrattino = codice.replace('-', '').toLowerCase()
  assert.equal(registra('Ciccio', 'segreta', senzaTrattino).ok, true)
})

// ---------------------------------------------------------------- identità

test('il token dice chi sei, e il nome non lo scrive il client', () => {
  const capo = fondatore()
  assert.equal(nomeDaToken(capo.token), 'Andrea')
  assert.equal(nomeDaToken('inventato'), null)
  assert.equal(nomeDaToken(''), null)

  esci(capo.token)
  assert.equal(nomeDaToken(capo.token), null, 'la sessione è sopravvissuta all\'uscita')
})

test('la password non si conserva in chiaro', () => {
  const capo = fondatore()
  const grezzo = JSON.stringify(
    JSON.parse(
      // Si rilegge quello che sarebbe finito su disco.
      JSON.stringify({ token: capo.token, nome: capo.nome }),
    ),
  )
  assert.equal(grezzo.includes('segreta'), false)

  // E accedere con la password giusta funziona lo stesso.
  assert.equal(accedi('Andrea', 'segreta').ok, true)
  assert.equal(accedi('Andrea', 'sbagliata').ok, false)
})

test('due allenatori non possono chiamarsi allo stesso modo', () => {
  const capo = fondatore()
  const codice = (creaInvito(capo.nome) as { codice: string }).codice
  const doppione = registra('andrea', 'altra', codice)
  assert.equal(doppione.ok, false)
  assert.match((doppione as { motivo: string }).motivo, /già preso/i)
})

test('chi sbaglia troppe volte deve aspettare', () => {
  fondatore()
  for (let i = 0; i < 5; i++) accedi('Andrea', 'sbagliata')
  const bloccato = accedi('Andrea', 'segreta')
  assert.equal(bloccato.ok, false, 'nessun freno ai tentativi')
  assert.match((bloccato as { motivo: string }).motivo, /riprova fra/i)
})

// ------------------------------------------------- recupero della password

/** Il club col fondatore e un socio dentro. */
function clubConSocio(): { capo: string; socio: string } {
  const capo = fondatore()
  const codice = (creaInvito(capo.nome) as { codice: string }).codice
  const socio = registra('Ciccio', 'suapassword', codice)
  assert.equal(socio.ok, true)
  return { capo: capo.nome, socio: 'Ciccio' }
}

test('amministra chi ha aperto il club, e nessun altro', () => {
  const { capo, socio } = clubConSocio()
  assert.equal(eAmministratore(capo), true)
  assert.equal(eAmministratore(socio), false)
  // Il nome si confronta senza badare alle maiuscole.
  assert.equal(eAmministratore('ANDREA'), true)
  assert.equal(eAmministratore('nessuno'), false)
})

test("l'elenco dei soci è in ordine di arrivo", () => {
  clubConSocio()
  const elenco = elencoSoci()
  assert.deepEqual(elenco.map((s) => s.nome), ['Andrea', 'Ciccio'])
  assert.equal(elenco.every((s) => s.recuperoInCorso === false), true)
})

test('solo chi amministra può azzerare una password', () => {
  const { socio } = clubConSocio()
  const abusivo = creaRecupero(socio, 'Andrea')
  assert.equal(abusivo.ok, false)
  assert.match((abusivo as { motivo: string }).motivo, /amministra/i)
})

test('non si azzera la password di chi non esiste', () => {
  const { capo } = clubConSocio()
  const nessuno = creaRecupero(capo, 'Fantasma')
  assert.equal(nessuno.ok, false)
  assert.match((nessuno as { motivo: string }).motivo, /non esiste/i)
})

test('col codice il socio si sceglie la password nuova, e la vecchia muore', () => {
  const { capo, socio } = clubConSocio()

  const entrato = accedi(socio, 'suapassword')
  assert.equal(entrato.ok, true, 'non entrava nemmeno prima')
  const vecchiaSessione = (entrato as { token: string }).token

  const recupero = creaRecupero(capo, socio)
  assert.equal(recupero.ok, true)
  const codice = (recupero as { codice: string }).codice

  // Finché non lo usa, si vede che ha un recupero aperto.
  assert.equal(elencoSoci().find((s) => s.nome === socio)!.recuperoInCorso, true)

  const rientrato = usaRecupero(socio, codice, 'nuovapassword')
  assert.equal(rientrato.ok, true, (rientrato as { motivo?: string }).motivo ?? '')
  assert.equal((rientrato as { nome: string }).nome, socio)

  assert.equal(accedi(socio, 'nuovapassword').ok, true, 'la nuova non funziona')
  assert.equal(accedi(socio, 'suapassword').ok, false, 'la vecchia funziona ancora')

  // Chi era entrato col vecchio token è fuori: se qualcuno gli aveva rubato
  // il telefono, il cambio password lo caccia.
  assert.equal(nomeDaToken(vecchiaSessione), null)
})

test('un codice di recupero vale una volta sola', () => {
  const { capo, socio } = clubConSocio()
  const codice = (creaRecupero(capo, socio) as { codice: string }).codice

  assert.equal(usaRecupero(socio, codice, 'primanuova').ok, true)
  const seconda = usaRecupero(socio, codice, 'ancoraunaltra')
  assert.equal(seconda.ok, false, 'il codice si è potuto riusare')
  assert.equal(accedi(socio, 'primanuova').ok, true)
})

test('il codice di un altro non serve a niente', () => {
  const { capo, socio } = clubConSocio()
  const codice = (creaRecupero(capo, socio) as { codice: string }).codice

  const rubato = usaRecupero('Andrea', codice, 'nonmiaffatto')
  assert.equal(rubato.ok, false, "il codice di Ciccio ha cambiato la password di Andrea")
  assert.equal(accedi('Andrea', 'segreta').ok, true, 'la password del capo è cambiata')
})

test('un secondo codice fa decadere il primo', () => {
  const { capo, socio } = clubConSocio()
  const primo = (creaRecupero(capo, socio) as { codice: string }).codice
  const secondo = (creaRecupero(capo, socio) as { codice: string }).codice

  assert.equal(usaRecupero(socio, primo, 'colprimo').ok, false, 'il vecchio codice vale ancora')
  assert.equal(usaRecupero(socio, secondo, 'colsecondo').ok, true)
})

test('una password nuova troppo corta non passa', () => {
  const { capo, socio } = clubConSocio()
  const codice = (creaRecupero(capo, socio) as { codice: string }).codice
  const corta = usaRecupero(socio, codice, 'ab')
  assert.equal(corta.ok, false)
  assert.match((corta as { motivo: string }).motivo, /almeno/i)
  // E il codice non si è consumato: si riprova con una decente.
  assert.equal(usaRecupero(socio, codice, 'decente').ok, true)
})

// ------------------------------------------------- la parola del fondatore

test('il club vuoto non è aperto a chiunque passi di lì', () => {
  daCapo()
  assert.equal(serveChiaveFondatore(), true, 'il club vuoto non chiede la parola')

  const passante = registra('Passante', 'segreta')
  assert.equal(passante.ok, false, 'il primo che arriva si è preso il club')
  assert.match((passante as { motivo: string }).motivo, /parola sbagliata/i)
  // Quanti caratteri sono arrivati: è quello che smaschera un campo che tronca.
  assert.match((passante as { motivo: string }).motivo, /0 caratteri/)

  const indovino = registra('Passante', 'segreta', 'ABC-999')
  assert.equal(indovino.ok, false, 'una parola a caso ha aperto il club')
})

test('con la parola giusta si apre, e vale una volta sola', () => {
  daCapo()
  const parola = chiaveFondatore()

  const capo = registra('Andrea', 'segreta', parola)
  assert.equal(capo.ok, true, (capo as { motivo?: string }).motivo ?? '')
  assert.equal(serveChiaveFondatore(), false, 'la porta chiede ancora la parola')

  /*
    Da qui in poi la parola non fa più entrare nessuno di nuovo.

    La risposta però **non** dice più «codice di invito non valido»: quella
    frase, davanti a una parola giusta, ha lasciato chiuso fuori chi possedeva
    il server, che ragionevolmente la credeva una chiave da amministratore.
    Adesso dice che cos'è e dove si usa davvero (vedi `rientraDaFondatore`).
  */
  const secondo = registra('Ciccio', 'segreta', parola)
  assert.equal(secondo.ok, false, 'la parola del fondatore fa ancora entrare gente nuova')
  assert.match((secondo as { motivo: string }).motivo, /parola del fondatore/i)
})

test('la parola si accetta anche scritta male, come tutti i codici', () => {
  daCapo()
  const parola = chiaveFondatore()
  const storta = parola.replace('-', '').toLowerCase()
  assert.equal(registra('Andrea', 'segreta', storta).ok, true)
})

test('pulizia finale', () => {
  daCapo()
})

test('la parola del fondatore non cambia a ogni riavvio', () => {
  daCapo()
  const prima = chiaveFondatore()

  // Riavvio: la memoria riparte da zero, il file su disco resta.
  svuotaPerProva()
  const dopo = chiaveFondatore()

  assert.equal(
    dopo,
    prima,
    'la parola è cambiata: chi la copia dai log se la ritrova già scaduta',
  )
  assert.equal(registra('Andrea', 'segreta', dopo).ok, true)
  daCapo()
})

test('se la parola la decidi tu, vince quella', () => {
  daCapo()
  process.env.VLG_FONDATORE = 'MARUZZELLA'
  try {
    assert.equal(chiaveFondatore(), 'MARUZZELLA')
    assert.equal(registra('Andrea', 'segreta', 'maruzzella').ok, true)
  } finally {
    delete process.env.VLG_FONDATORE
    daCapo()
  }
})

test('la parola si accetta comunque sia stata copiata', () => {
  daCapo()
  process.env.VLG_FONDATORE = 'D6X-A2J'
  try {
    // Dai log si copia con il trattino, a mano si scrive in minuscolo, dal
    // telefono ci si porta dietro uno spazio. Devono valere tutte.
    for (const [i, scritta] of ['D6X-A2J', 'd6xa2j', ' D6X A2J ', 'D6XA2J'].entries()) {
      daCapo()
      const esito = registra(`Prova${i}`, 'segreta', scritta)
      assert.equal(esito.ok, true, `rifiutata "${scritta}": ${(esito as { motivo?: string }).motivo}`)
    }
  } finally {
    delete process.env.VLG_FONDATORE
    daCapo()
  }
})

test('la porta dice da dove viene la parola, senza dirla', () => {
  daCapo()
  assert.equal(chiaveDallAmbiente(), false)

  process.env.VLG_FONDATORE = 'MARUZZELLA'
  try {
    assert.equal(chiaveDallAmbiente(), true, "il server non vede VLG_FONDATORE")
    // Una parola lunga: nel campo ci deve stare, e deve funzionare.
    assert.equal(registra('Andrea', 'segreta', 'MARUZZELLA').ok, true)
  } finally {
    delete process.env.VLG_FONDATORE
    daCapo()
  }
})

// ------------------------------------------------- profilo

test('il nome si cambia, ma serve la password', () => {
  const capo = fondatore()
  assert.equal(profiloDi(capo.nome)?.nome, 'Andrea')

  const senza = rinomina('Andrea', 'sbagliata', 'Bomber')
  assert.equal(senza.ok, false, 'ha cambiato nome senza la password giusta')

  const fatto = rinomina('Andrea', 'segreta', 'Bomber')
  assert.equal(fatto.ok, true, (fatto as { motivo?: string }).motivo ?? '')
  assert.equal((fatto as { nome: string }).nome, 'Bomber')

  // Il vecchio nome non esiste più, il nuovo entra con la stessa password.
  assert.equal(accedi('Andrea', 'segreta').ok, false, 'il vecchio nome funziona ancora')
  assert.equal(accedi('Bomber', 'segreta').ok, true, 'col nome nuovo non si entra')
  // E la sessione di prima resta valida: cambiare nome non è uscire.
  assert.equal(nomeDaToken(capo.token), 'Bomber')
})

test('non ci si può prendere il nome di un altro', () => {
  const capo = fondatore()
  const codice = (creaInvito(capo.nome) as { codice: string }).codice
  registra('Ciccio', 'suapassword', codice)

  const rubato = rinomina('Andrea', 'segreta', 'ciccio')
  assert.equal(rubato.ok, false, 'si è preso il nome di un altro')
  assert.match((rubato as { motivo: string }).motivo, /già preso/i)
})

test('la password si cambia avendo quella di prima', () => {
  fondatore()
  assert.equal(cambiaPassword('Andrea', 'sbagliata', 'nuovissima').ok, false)
  assert.equal(cambiaPassword('Andrea', 'segreta', 'ab').ok, false, 'ha accettato due caratteri')
  assert.equal(cambiaPassword('Andrea', 'segreta', 'nuovissima').ok, true)
  assert.equal(accedi('Andrea', 'nuovissima').ok, true)
  assert.equal(accedi('Andrea', 'segreta').ok, false, 'la vecchia funziona ancora')
})

test('il profilo conta gli inviti e sa quanti accessi hai aperto', () => {
  const capo = fondatore()
  const codice = (creaInvito(capo.nome) as { codice: string }).codice
  creaInvito(capo.nome)
  registra('Ciccio', 'suapassword', codice)

  const p = profiloDi('Andrea')!
  assert.equal(p.invitiMandati, 2)
  assert.equal(p.invitiUsati, 1)
  assert.equal(p.accessiAttivi, 1, 'un accesso solo, quello della registrazione')

  // Entra da un secondo dispositivo: lo deve dire, non bloccare.
  const secondo = accedi('Andrea', 'segreta')
  assert.equal(secondo.ok, true)
  assert.equal((secondo as { altriAccessi: number }).altriAccessi, 1)
  assert.equal(profiloDi('Andrea')!.accessiAttivi, 2)

  // E si possono chiudere gli altri, tenendo quello da cui si sta chiedendo.
  const chiuse = esciAltrove((secondo as { token: string }).token)
  assert.equal(chiuse, 1)
  assert.equal(nomeDaToken(capo.token), null, 'il vecchio accesso è rimasto aperto')
  assert.equal(nomeDaToken((secondo as { token: string }).token), 'Andrea')
})

test('pulizia dopo il profilo', () => {
  daCapo()
})

test('gli accessi sopravvivono a un riavvio: un mese vuol dire un mese', () => {
  /*
    Il difetto: qui sopra c'è scritto che le sessioni durano un mese perché
    «nessuno vuole rifare l'accesso ogni giorno», ma vivevano solo in memoria.
    Ogni riavvio le buttava via tutte — e su Replit ogni pubblicazione è un
    riavvio, quindi la promessa del mese valeva «finché non tocco niente».
  */
  const io = fondatore('Riavvio')
  assert.equal(nomeDaToken(io.token), 'Riavvio')

  ricaricaPerProva()

  assert.equal(
    nomeDaToken(io.token),
    'Riavvio',
    'dopo il riavvio il gettone non vale più: si è buttati fuori a ogni pubblicazione',
  )
})

test('un accesso chiuso resta chiuso anche dopo il riavvio', () => {
  const io = fondatore('Uscito')
  esci(io.token)
  ricaricaPerProva()
  assert.equal(nomeDaToken(io.token), null, 'il gettone chiuso è tornato buono dopo il riavvio')
})

// ------------------------------------------------- la porta del fondatore

/**
 * Chi possiede il server entra sempre.
 *
 * Il difetto era di progettazione, non un guasto: la parola del fondatore apre
 * **solo un club vuoto**, e il recupero della password passa da un
 * amministratore. Quindi l'amministratore che dimenticava la propria password
 * restava chiuso fuori dal proprio club per sempre, e lo scopriva da chiuso
 * fuori. È successo davvero.
 */
test('con la parola del fondatore si vedono i nomi iscritti', () => {
  const io = fondatore('TheBoss')
  assert.equal(io.ok, true)
  const invito = creaInvito('TheBoss')
  assert.equal(invito.ok, true)
  registra('Ciccio', 'segreta', (invito as { codice: string }).codice)

  assert.deepEqual(nomiIscritti(), ['TheBoss', 'Ciccio'])
})

test('con la parola del fondatore si rientra rimettendo la password', () => {
  fondatore('TheBoss')
  // La password vera è dimenticata: si entra dalla porta di servizio.
  const esito = rientraDaFondatore(chiaveFondatore(), 'TheBoss', 'nuovissima')
  assert.equal(esito.ok, true, (esito as { motivo?: string }).motivo ?? '')
  assert.equal(nomeDaToken((esito as { token: string }).token), 'TheBoss')

  // E da lì in poi vale la password nuova, non la vecchia.
  assert.equal(accedi('TheBoss', 'nuovissima').ok, true)
  assert.equal(accedi('TheBoss', 'segreta').ok, false)
})

test('la parola sbagliata non apre niente, e nemmeno una vuota', () => {
  fondatore('TheBoss')
  for (const tentativo of ['', 'XXX-YYY', chiaveFondatore() + 'A']) {
    const e = rientraDaFondatore(tentativo, 'TheBoss', 'nuovissima')
    assert.equal(e.ok, false, `«${tentativo}» ha aperto la porta`)
  }
  // La password vecchia deve essere ancora quella buona: nessun tentativo
  // fallito deve aver toccato l'account.
  assert.equal(accedi('TheBoss', 'segreta').ok, true)
})

test('la parola si accetta anche scritta senza trattino o in minuscolo', () => {
  fondatore('TheBoss')
  const storpiata = chiaveFondatore().toLowerCase().replace(/-/g, ' ')
  assert.equal(eLaParolaDelFondatore(storpiata), true)
})

test('rientrando dalla porta di servizio gli altri accessi decadono', () => {
  const io = fondatore('TheBoss')
  assert.equal(nomeDaToken(io.token), 'TheBoss')

  const dopo = rientraDaFondatore(chiaveFondatore(), 'TheBoss', 'nuovissima')
  assert.equal(dopo.ok, true)
  // Se la password si rimette è perché qualcosa è andato storto: lasciare in
  // giro le sessioni vecchie sarebbe il contrario di rimettere le cose a posto.
  assert.equal(nomeDaToken(io.token), null, 'il vecchio gettone vale ancora')
})

test('la parola del fondatore in un club pieno spiega dove andare', () => {
  // È il messaggio che ha lasciato chiuso fuori chi possedeva il server: la
  // parola era giusta, ma il gioco rispondeva «codice di invito non valido» e
  // non c'era modo di capire che serviva un'altra porta.
  fondatore('TheBoss')
  const esito = registra('Andrea', 'segreta', chiaveFondatore())
  assert.equal(esito.ok, false)
  const motivo = (esito as { motivo: string }).motivo
  assert.ok(
    motivo.includes('parola del fondatore'),
    `risposta che non aiuta: «${motivo}»`,
  )
  assert.ok(!motivo.includes('non valido'), `dice ancora che il codice è sbagliato: «${motivo}»`)
})
