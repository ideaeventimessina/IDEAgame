/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * AXEL SI MUOVE — ANIMAZIONE A FOTOGRAMMI, COME I CARTONI.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * PERCHÉ NON UN VIDEO GENERATO. La stessa lezione già pagata su Dieghito.
 *
 * Per Dieghito la prima strada era stata mandare i disegni a Kling e farsi
 * restituire delle clip. Provata una volta e scartata guardandola fotogramma
 * per fotogramma: il modello non tiene il personaggio — i pantaloni cambiavano
 * modello, una mano diventava un moncone senza dita, e comparivano blocchi NERI
 * attaccati ai capelli, che il nostro scontornatore non toglie perché toglie il
 * verde. Costo: mezzo dollaro e tre minuti per clip, per un Diego che non è
 * Diego.
 *
 * Su Axel il rischio sarebbe PEGGIORE, non uguale. Axel ha addosso tre cose
 * che un modello video distrugge per prime: gli occhiali neri squadrati, il
 * microfono dorato in mano, e il logo rosso sulla cravatta. Sono proprio i
 * dettagli piccoli e ad alto contrasto che vanno via per primi — e senza
 * occhiali e senza microfono non è più lui, è un signore in smoking.
 *
 * Le dieci pose che Andrea ha fatto disegnare sono invece dieci render dello
 * STESSO personaggio, stessa inquadratura, stessa luce, identici in tutto
 * tranne che nella posa: sono già i fotogrammi di un'animazione. Alternarli è
 * come si animano i cartoni da sempre — costo zero, nessun rischio che il
 * personaggio cambi, fondo trasparente davvero, e parte all'istante anche con
 * la rete staccata.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * COSA CAMBIA RISPETTO A DIEGHITO: IL TEMPO.
 *
 * Dieghito balla, e i suoi fotogrammi stanno sui 190 ms. Axel non balla: Axel
 * PRESENTA. Lo Specchio Magico è oro e notte, non pista da ballo, e un
 * personaggio che a quella velocità si agita in uno specchio dorato sembra
 * nervoso, non elegante. Qui i tempi dell'attesa stanno fra 1,5 e 2,6 secondi
 * e quelli della parlata fra 180 e 420 ms: il limite sotto cui l'occhio vede
 * sfarfallio invece di movimento resta 120 ms, ma il limite SOPRA — quello
 * oltre cui si vedono due immagini separate invece di un corpo — non esiste
 * più, da quando il respiro è continuo e non dipende dai fotogrammi. Un corpo
 * che respira può restare tre secondi nella stessa posa e sembrare vivo
 * lo stesso; un corpo fermo, dopo un secondo, è una figurina.
 *
 * Ogni fotogramma si porta dietro una piccola trasformazione (un dondolio, un
 * accenno di inchino, uno schiacciamento). Non è un vezzo: due disegni che si
 * alternano e basta sembrano due cartelli che si scambiano, mentre lo stesso
 * scambio con un accenno di movimento sembra un corpo che si muove. È la
 * differenza fra «cambia immagine» e «è vivo».
 */

const T = `${import.meta.env.BASE_URL}axel/pose`;

/**
 * ────────────────────────────────────────────────────────────────────────────
 * IL MESTIERE, NON PIÙ DISEGNI.
 *
 * La prima versione alternava i dieci disegni a tempo, con un dondolio sopra.
 * Si muoveva, e non era viva. Guardata a schermo, mancavano le quattro cose
 * che distinguono un'animazione da una sequenza di immagini — e sono le
 * stesse quattro di sempre, da quando si animano i cartoni:
 *
 *  1. L'ANTICIPO. Prima di un gesto in avanti il corpo va INDIETRO. Chi alza
 *     il braccio prima si abbassa di un dito; chi si inchina prima si allunga.
 *     Senza anticipo il gesto «compare», con l'anticipo «parte». Qui è un
 *     fotogramma corto (120-180 ms) con `ruota`/`su` di segno OPPOSTO a quello
 *     del gesto che viene dopo.
 *  2. L'ACCOMPAGNAMENTO. Dopo il colpo il corpo non si ferma di netto: supera
 *     il bersaglio e torna. È un secondo fotogramma corto, OLTRE la posa di
 *     arrivo, e poi il riposo.
 *  3. I PESI DIVERSI. Un saluto è secco, un inchino è pesante, un pensiero è
 *     molle. Con una molla sola per tutto, un inchino rimbalza come un
 *     saluto — ed è esattamente quello che si vedeva. Da qui `molla`.
 *  4. IL RESPIRO CHE NON SI FERMA MAI. Sta nel componente (`AxelAvatar`) e
 *     non qui, perché deve continuare ANCHE durante gli altri movimenti: un
 *     corpo che smette di respirare mentre parla è un manichino che parla.
 * ────────────────────────────────────────────────────────────────────────────
 */

/** Il peso di un movimento: decide la molla con cui ci si arriva. */
export type Molla = 'secca' | 'normale' | 'morbida' | 'pesante';

export interface Fotogramma {
  figura: string;
  /** Per quanto resta a schermo. */
  ms: number;
  /** Gradi di rotazione (il corpo che si inclina). */
  ruota?: number;
  /** Salto verso l'alto, in frazione di altezza. Negativo = si abbassa. */
  su?: number;
  /** Spostamento laterale, in frazione di larghezza: il peso che cambia piede. */
  lato?: number;
  /** Schiacciamento/allungamento: 1 è fermo. */
  scala?: number;
  /** Con che peso ci si arriva. Senza, `normale`. */
  molla?: Molla;
}

/**
 * LE QUATTRO MOLLE. Non sono gusti: sono i quattro pesi che servono davvero.
 *
 *  secca    uno scatto che arriva e si ferma — un saluto, un «ok»
 *  normale  il passo di tutti i giorni
 *  morbida  un movimento che si posa — un pensiero, un respiro
 *  pesante  qualcosa che ha massa e rimbalza una volta — l'inchino
 */
export const MOLLE: Record<Molla, { stiffness: number; damping: number; mass: number }> = {
  secca: { stiffness: 700, damping: 26, mass: 0.5 },
  normale: { stiffness: 420, damping: 28, mass: 0.6 },
  morbida: { stiffness: 150, damping: 24, mass: 0.9 },
  pesante: { stiffness: 190, damping: 13, mass: 1.5 },
};

export type NomeAnimazioneAxel =
  | 'attende'
  | 'invita'
  | 'parla'
  | 'indica'
  | 'pensa'
  | 'esulta'
  | 'inchino';

/**
 * LE SETTE ANIMAZIONI, tutte dalle dieci pose consegnate.
 *
 * Nessuna posa è usata per una cosa sola: `fermo` fa da respiro in quattro
 * animazioni diverse, e questo è voluto. Una posa «di riposo» che torna sempre
 * è quello che tiene insieme un'animazione a fotogrammi — senza, ogni
 * animazione sembra un personaggio diverso.
 *
 * COME SI LEGGE UNA SEQUENZA. Un gesto non è un fotogramma: sono tre.
 *
 *   anticipo   corto (120-180 ms), va dalla parte SBAGLIATA
 *   colpo      la posa vera, un filo OLTRE il bersaglio
 *   ritorno    rientra, e si posa
 *
 * Se si toglie l'anticipo il gesto compare invece di partire; se si toglie il
 * ritorno il gesto si pianta. Sono i due fotogrammi che in un'animazione
 * sembrano sprecati e sono gli unici che si vedono davvero.
 */
export const ANIMAZIONI_AXEL: Record<NomeAnimazioneAxel, Fotogramma[]> = {
  /**
   * L'ATTESA: è quella che si vede per quasi tutta la serata, quindi è quella
   * che decide se la postazione sembra viva o sembra un'immagine incollata.
   *
   * IL RESPIRO NON STA PIÙ QUI. Prima l'attesa provava a fare il respiro con
   * i fotogrammi — `fermo` che saliva di otto millesimi e tornava giù — e si
   * vedeva come un sobbalzo ogni secondo, perché un respiro non è un gesto:
   * è continuo, e i fotogrammi sono a scatti. Adesso il respiro è un
   * movimento perpetuo del componente, e QUI resta solo quello che un corpo
   * fa quando aspetta per davvero: sposta il peso da un piede all'altro, si
   * guarda intorno, e ogni tanto fa una faccia.
   *
   * I TEMPI SONO DISUGUALI APPOSTA, e lunghi: 2,3 s, 1,1 s, 1,6 s... Tempi
   * uguali sono un metronomo, e un metronomo è una macchina. Una persona che
   * aspetta sta ferma a lungo e poi fa tre cose in fila.
   */
  attende: [
    { figura: `${T}/fermo.png`, ms: 2300, ruota: 0, su: 0, lato: 0, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 1700, ruota: -0.8, lato: -0.012, molla: 'morbida' },
    // Si guarda intorno: la testa prima accenna indietro (anticipo) e poi va.
    { figura: `${T}/fermo.png`, ms: 150, ruota: 0.6, lato: 0.004, molla: 'secca' },
    { figura: `${T}/pensa.png`, ms: 1400, ruota: -1.6, lato: -0.016, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 1900, ruota: 0, lato: 0, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 1500, ruota: 0.9, lato: 0.014, molla: 'morbida' },
    // L'occhiolino allo specchio: anticipo brevissimo, poi lo scatto, poi si
    // riprende con comodo. È la battuta dell'attesa, e una battuta va PRIMA
    // preparata e POI detta.
    { figura: `${T}/fermo.png`, ms: 130, ruota: -1.4, su: -0.006, molla: 'secca' },
    { figura: `${T}/occhiolino.png`, ms: 700, ruota: 2.6, su: 0.018, scala: 1.012, molla: 'secca' },
    { figura: `${T}/occhiolino.png`, ms: 260, ruota: 1.4, su: 0.006, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 2600, ruota: 0, su: 0, lato: 0, molla: 'morbida' },
  ],

  /**
   * L'INVITO: chiama qualcuno dall'altra parte della sala. Deve LEGGERSI da
   * lontano, quindi il braccio va più in là di dove serve e torna — due
   * volte, perché chi chiama insiste.
   */
  invita: [
    // Anticipo: si raccoglie indietro prima di aprire le braccia.
    { figura: `${T}/fermo.png`, ms: 160, ruota: 2, su: -0.012, scala: 0.985, molla: 'secca' },
    { figura: `${T}/accoglie.png`, ms: 380, ruota: -4, su: 0.028, scala: 1.02, molla: 'secca' },
    // Accompagnamento: supera e rientra.
    { figura: `${T}/accoglie.png`, ms: 170, ruota: -1.5, su: 0.012, molla: 'morbida' },
    { figura: `${T}/saluta.png`, ms: 340, ruota: 3.4, su: 0.008, molla: 'secca' },
    { figura: `${T}/saluta.png`, ms: 150, ruota: 1.2, su: 0.002, molla: 'morbida' },
    { figura: `${T}/accoglie.png`, ms: 360, ruota: -3, su: 0.024, molla: 'secca' },
    { figura: `${T}/fermo.png`, ms: 560, ruota: 0, su: 0, molla: 'morbida' },
  ],

  /**
   * MENTRE PARLA: gesticola, e NON a tempo. Le pause disuguali (260, 420,
   * 180...) sono quello che fa sembrare che stia dicendo delle cose invece di
   * muovere le braccia: chi parla si ferma a metà frase, poi va via veloce.
   */
  parla: [
    { figura: `${T}/parla.png`, ms: 300, ruota: -1.8, su: 0.01, lato: -0.006, molla: 'normale' },
    { figura: `${T}/fermo.png`, ms: 260, ruota: 1.2, lato: 0.004, molla: 'normale' },
    { figura: `${T}/accoglie.png`, ms: 420, ruota: 2.4, su: 0.014, lato: 0.008, molla: 'normale' },
    { figura: `${T}/parla.png`, ms: 180, ruota: -1, su: 0.004, molla: 'secca' },
    { figura: `${T}/parla.png`, ms: 340, ruota: -2.2, su: 0.012, lato: -0.01, molla: 'normale' },
    { figura: `${T}/fermo.png`, ms: 220, ruota: 0.6, molla: 'morbida' },
    // Il punto in alto: l'idea che gli viene mentre parla. Anticipo, colpo.
    { figura: `${T}/fermo.png`, ms: 120, ruota: 1.6, su: -0.008, molla: 'secca' },
    { figura: `${T}/punta-su.png`, ms: 380, ruota: -2, su: 0.026, scala: 1.015, molla: 'secca' },
    { figura: `${T}/punta-su.png`, ms: 150, ruota: -0.8, su: 0.012, molla: 'morbida' },
    { figura: `${T}/parla.png`, ms: 300, ruota: 1.4, su: 0.006, molla: 'normale' },
    { figura: `${T}/fermo.png`, ms: 380, ruota: 0, su: 0, lato: 0, molla: 'morbida' },
  ],

  /**
   * INDICA, E INSISTE. La seconda volta più in là della prima: chi ripete un
   * gesto lo fa sempre più grande, mai uguale. Due gesti identici in fila
   * sono la firma di un'animazione fatta copiando e incollando.
   */
  indica: [
    { figura: `${T}/fermo.png`, ms: 140, ruota: 2.2, su: -0.01, scala: 0.985, molla: 'secca' },
    { figura: `${T}/indica.png`, ms: 300, ruota: -3, su: 0.024, scala: 1.015, molla: 'secca' },
    { figura: `${T}/indica.png`, ms: 140, ruota: -1, su: 0.01, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 180, ruota: 1.6, su: 0, molla: 'normale' },
    { figura: `${T}/indica.png`, ms: 320, ruota: -4.4, su: 0.034, scala: 1.025, molla: 'secca' },
    { figura: `${T}/indica.png`, ms: 150, ruota: -2, su: 0.016, molla: 'morbida' },
    { figura: `${T}/punta-su.png`, ms: 420, ruota: 2.4, su: 0.01, molla: 'normale' },
    { figura: `${T}/fermo.png`, ms: 420, ruota: 0, su: 0, molla: 'morbida' },
  ],

  /**
   * MENTRE L'INTELLIGENZA ARTIFICIALE LAVORA. Deve dare l'idea che stia
   * lavorando LUI: se il personaggio resta nella posa di riposo, l'attesa
   * sembra un blocco invece di una lavorazione.
   *
   * Tutto molle e lento, e il peso che passa da un piede all'altro: è così
   * che sta uno che sta pensando davvero. Una sola cosa è secca — il momento
   * in cui gli viene in mente — perché un'idea arriva di colpo.
   */
  pensa: [
    { figura: `${T}/pensa.png`, ms: 900, ruota: -1.4, lato: -0.014, molla: 'morbida' },
    { figura: `${T}/pensa.png`, ms: 760, ruota: 1.6, lato: 0.012, su: 0.004, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 620, ruota: 0, lato: 0, molla: 'morbida' },
    { figura: `${T}/pensa.png`, ms: 840, ruota: -2.2, lato: -0.018, su: 0.008, molla: 'morbida' },
    { figura: `${T}/pensa.png`, ms: 150, ruota: -0.4, su: 0, molla: 'secca' },
    { figura: `${T}/punta-su.png`, ms: 520, ruota: 1.2, su: 0.022, molla: 'secca' },
    { figura: `${T}/fermo.png`, ms: 700, ruota: 0, su: 0, molla: 'morbida' },
  ],

  /**
   * L'ESULTANZA: pollice, occhiello, saluto. Veloce, questa sì — e con lo
   * SCHIACCIAMENTO: si abbassa (0,94) prima di saltare (1,05). È la cosa più
   * vecchia del mestiere e funziona ancora: senza lo schiacciamento, un salto
   * è una figura che si sposta in su.
   */
  esulta: [
    { figura: `${T}/fermo.png`, ms: 120, ruota: 0, su: -0.02, scala: 0.94, molla: 'secca' },
    { figura: `${T}/approva.png`, ms: 240, ruota: -5, su: 0.06, scala: 1.05, molla: 'secca' },
    { figura: `${T}/ok.png`, ms: 200, ruota: 5, su: 0.028, scala: 0.98, molla: 'secca' },
    { figura: `${T}/approva.png`, ms: 220, ruota: 3.6, su: 0.056, scala: 1.04, molla: 'secca' },
    { figura: `${T}/saluta.png`, ms: 260, ruota: -2.4, su: 0.014, molla: 'normale' },
    { figura: `${T}/ok.png`, ms: 300, ruota: 0, su: 0, scala: 1, molla: 'morbida' },
  ],

  /**
   * L'INCHINO. Non esiste una posa «inchino» fra le dieci, e non se ne inventa
   * una: si fa con la posa del saluto piegata in giù dalla trasformazione.
   * È lo stesso trucco dei cartoni — un disegno solo, tenuto vivo dal modo in
   * cui lo si muove. Serve al momento del risultato: lo Specchio ti restituisce
   * il ritratto e fa l'inchino, come un maggiordomo.
   *
   * QUI IL PESO CONTA PIÙ CHE ALTROVE. Un inchino fatto con la molla secca
   * rimbalza come un saluto e diventa comico; con la molla PESANTE scende, si
   * ferma in fondo, e risale piano. La discesa dura 560 ms, la risalita 700:
   * un inchino vero risale più lento di come scende, perché scendere lo fa la
   * gravità e risalire lo fai tu.
   */
  inchino: [
    // Anticipo: prima di piegarsi si ALLUNGA. Senza questo l'inchino è una
    // figura che si schiaccia; con questo è qualcuno che si inchina.
    { figura: `${T}/saluta.png`, ms: 220, ruota: -1.5, su: 0.03, scala: 1.03, molla: 'secca' },
    { figura: `${T}/accoglie.png`, ms: 560, ruota: 5.5, su: -0.05, scala: 0.9, molla: 'pesante' },
    // In fondo resta un momento: un inchino che risale subito è un cenno.
    { figura: `${T}/accoglie.png`, ms: 420, ruota: 4.5, su: -0.042, scala: 0.92, molla: 'morbida' },
    { figura: `${T}/saluta.png`, ms: 700, ruota: 1, su: 0.006, scala: 1.005, molla: 'morbida' },
    { figura: `${T}/fermo.png`, ms: 800, ruota: 0, su: 0, scala: 1, molla: 'morbida' },
  ],
};

/** Tutte le figure usate, per precaricarle una volta sola. */
export function figureAxelDaPrecaricare(): string[] {
  const viste = new Set<string>();
  for (const seq of Object.values(ANIMAZIONI_AXEL)) for (const f of seq) viste.add(f.figura);
  return [...viste];
}

/**
 * Quanto dura un giro completo. Serve a far combaciare un'animazione con una
 * battuta: un inchino che finisce a metà parola si nota.
 */
export function durataGiroAxel(nome: NomeAnimazioneAxel): number {
  return ANIMAZIONI_AXEL[nome].reduce((somma, f) => somma + f.ms, 0);
}
