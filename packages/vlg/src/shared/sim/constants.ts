/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Costanti della simulazione VLG.
 *
 * Unità: metri, secondi. Il campo è visto dall'alto:
 *   x = lunghezza (porta a x = -PITCH.halfLength e x = +PITCH.halfLength)
 *   y = larghezza
 *   z = altezza (solo la palla la usa)
 *
 * Origine al centro del campo. La squadra 0 attacca verso +x, la squadra 1 verso -x.
 */

/** Frequenza fissa della simulazione. Client e server girano identici. */
export const TICK_HZ = 60
export const DT = 1 / TICK_HZ

/** Ogni quanti tick il server manda uno snapshot ai client. */
export const SNAPSHOT_EVERY = 3 // 20 Hz

/** Campo chiuso, stile calcio di strada: la palla rimbalza sulle sponde. */
/**
 * Campo da calcio di strada: stretto e corto, perché il 4v4 deve stare tutto
 * dentro lo schermo di un telefono e restare fitto di contatti.
 */
export const PITCH = {
  length: 32,
  width: 17,
  halfLength: 16,
  halfWidth: 8.5,
  /**
   * Larghezza porta (da -goalHalfWidth a +goalHalfWidth).
   *
   * Erano 1,9 metri per lato: uno specchio così stretto premia solo chi arriva
   * davanti al portiere, perché da fuori non ci passa niente. Allargata, il tiro
   * da lontano torna a essere una scelta — ed è il portiere, non il palo, a
   * dover dire di no.
   */
  goalHalfWidth: 2.7,
  /** Altezza porta: sopra questa quota il tiro è alto e non è gol. */
  goalHeight: 2.45,
  /** Profondità dell'area del portiere. */
  areaDepth: 4.5,
  areaHalfWidth: 4.6,
} as const

export const MATCH = {
  /** Due tempi da 3 minuti. */
  halfDurationSec: 180,
  halves: 2,
  /** Secondi di esultanza/riposizionamento dopo un gol. */
  celebrationSec: 2.5,
  /** Formato 4 contro 4. */
  playersPerTeam: 4,
  /** Il primo giocatore di ogni squadra è il portiere. */
  keeperIndex: 0,
} as const

/**
 * L'arbitro.
 *
 * Regola di fondo: **si può essere puniti solo per un tasto premuto apposta**.
 * Il contrasto è l'unica azione che può diventare fallo; gli scontri fra due
 * corpi che corrono no. Su un telefono, con un joystick virtuale, punire i
 * contatti involontari significa punire chi non li ha voluti.
 */
export const ARBITRO = {
  /**
   * Quanto spesso un contrasto fallito diventa fallo, per chi ha contrasto 0 e
   * per chi ha contrasto 100. Un difensore forte entra pulito quasi sempre: è
   * la prima volta che quell'attributo si sente in due modi diversi.
   *
   * Sembrano numeri piccoli e non lo sono: in un 4 contro 4 si contrasta di
   * continuo. Con il 40% misurato al primo tentativo venivano 52 falli e 32
   * espulsioni a partita — una rissa, non una partita.
   */
  falloDaScarso: 0.042,
  falloDaBravo: 0.007,
  /**
   * Sopra questa frazione della corsa massima l'entrata è "a tutta".
   * Alta di proposito: in un arcade si corre sempre a tutta, e col 78% del
   * primo tentativo quasi ogni fallo diventava giallo — e due gialli fanno un
   * rosso, quindi venivano quasi quattro espulsioni a partita.
   */
  velocitaDura: 0.9,
  /** Coseno oltre il quale l'entrata è considerata da dietro. */
  daDietro: -0.3,
  /**
   * Fermo prima della punizione, e quanto stanno lontani gli avversari.
   *
   * Su un campo da 32 metri una barriera a tre metri con un secondo e mezzo di
   * fermo è un tiro libero: la prima taratura portava il punteggio da 7,7 a 9,5
   * gol a partita, cioè l'arbitro stava scrivendo i risultati.
   */
  attesaPunizioneSec: 1.2,
  distanzaBarriera: 2.4,
  attesaRigoreSec: 2,
  /**
   * Espulsione, regola del calcio a 5 accorciata: si resta in inferiorità un
   * minuto, o fino al gol subito. In un 4 contro 4 perdere un uomo è perdere un
   * quarto della squadra, e fino alla fine sarebbe una condanna.
   */
  espulsioneSec: 60,
  /** Gialli che fanno scattare un turno di squalifica in campionato. */
  gialliPerSqualifica: 3,
} as const

export const PLAYER = {
  radius: 0.45,
  /** Velocità massima: da 4.8 a 8.2 m/s a seconda dell'attributo velocità. */
  speedMin: 4.8,
  speedMax: 8.2,
  /** Moltiplicatore in scatto. */
  sprintMul: 1.28,
  /**
   * Accelerazione e frenata alte di proposito: il calciatore deve rispondere
   * al pollice nello stesso istante, non "scivolare" come un pattinatore.
   */
  accel: 52,
  decel: 46,
  /** Quanto ruota velocemente la direzione di corsa (rad/s). */
  turnRate: 20,
  /** Distanza entro cui si prende il controllo della palla. */
  controlRadius: 1.2,
  /** Quanto avanti al giocatore viene tenuta la palla in conduzione. */
  dribbleOffset: 0.5,
  /** Il portatore rallenta un po'. */
  carryingSpeedMul: 0.96,
  /** Raggio del contrasto. */
  tackleRadius: 1.5,
  tackleCooldownSec: 0.7,
  /** Dopo un tiro/passaggio il giocatore non può riprendere subito la palla. */
  kickCooldownSec: 0.28,
  /** Stamina: 1.0 pieno, scende in scatto e risale a riposo. */
  sprintDrainPerSec: 0.26,
  staminaRecoverPerSec: 0.13,
  /** Sotto questa soglia lo scatto non parte più. */
  sprintMinStamina: 0.08,
} as const

/**
 * Gioco aereo.
 *
 * I passaggi lunghi si alzano da soli: è quello che crea le palle da stacco.
 * Chi le vince lo decide l'elevazione, non chi arriva primo.
 */
export const AEREO = {
  /** Fra queste due quote la palla è "di testa". */
  altezzaMin: 1.3,
  altezzaMax: 2.5,
  /** Quanto lontano si arriva di testa. */
  raggio: 1.15,
  /** Dopo uno stacco la palla è intoccabile di testa per questo tempo. */
  riposoPallaSec: 0.7,
  /** Durata dello stacco: in quei tick non si corre e non si viene contrastati. */
  duratoStaccoSec: 0.42,
  /** Pausa prima di poter rifare uno stacco. */
  riposoSec: 0.7,
  /** Velocità del colpo di testa: dipende da potenza ed elevazione. */
  velocitaMin: 8,
  velocitaMax: 17,
  /**
   * Alzate, espresse in velocità verticale (m/s), non in altezza.
   * L'apice si ricava da vz²/(2·gravità): con gravità 18, vz 8 arriva a 1,78 m.
   * Ci ero cascato: mettere qui l'altezza voluta fa alzare il pallone di pochi
   * centimetri e il gioco aereo non parte mai.
   */
  alzataVersoPorta: 2.4,
  alzataSpazzata: 7.4,
  /** Oltre questa distanza dalla porta, di testa non si tira: si spazza. */
  raggioTestaInPorta: 8.5,
  /**
   * Chi tiene premuto TIRA sotto una palla alta ci va su davvero.
   * È il modo di partecipare al duello aereo senza un terzo tasto da imparare.
   */
  bonusStacco: 16,
  /** Il portiere in area ha le mani: vale come se saltasse molto più in alto. */
  vantaggioPortiere: 28,
} as const

export const BALL = {
  radius: 0.16,
  /** Attrito al suolo (frazione di velocità persa al secondo). */
  groundFriction: 0.72,
  /** Attrito in aria, molto minore. */
  airFriction: 0.06,
  gravity: 18,
  /** Quanta energia resta dopo un rimbalzo a terra. */
  bounce: 0.52,
  /** Quanta energia resta dopo un rimbalzo sulle sponde. */
  wallBounce: 0.68,
  /** Potenza del tiro: da 14 a 26 m/s a seconda dell'attributo tiro. */
  shotSpeedMin: 14,
  shotSpeedMax: 26,
  /** Alzata del tiro, in m/s: resta raso terra, apice sotto il mezzo metro. */
  shotLift: 3,
  passSpeedMin: 9,
  passSpeedMax: 17,
  /** Alzata del passaggio corto, in m/s: praticamente raso terra. */
  passLift: 1.2,
  /**
   * Alzata del passaggio lungo. Da questa distanza in su il pallone si alza
   * davvero, e diventa una palla da stacco invece che un rasoterra.
   */
  distanzaPassaggioAlto: 9,
  /** vz 8.6 → apice 2,05 m: un cross vero, dentro la zona di testa. */
  passLiftAlto: 8.6,
  maxSpeed: 30,
} as const

/**
 * Il portiere.
 *
 * Aveva un buco grosso come una casa: **contro chi arrivava palla al piede non
 * poteva fare niente**. Un pallone condotto non è "libero", quindi non passava
 * mai da chi raccoglie i palloni liberi, e il portiere non aveva nessun altro
 * modo di intervenire: bastava puntarlo dritto per dritto ed era gol ogni volta.
 *
 * Adesso ha l'uscita: quando l'attaccante entra in area conducendo, si tuffa sui
 * suoi piedi. È un duello vero — parata contro dribbling — e si può perdere: se
 * la sbaglia resta a terra e la porta è spalancata. Quello che non si può più
 * fare è ignorarlo.
 */
export const KEEPER = {
  /** Raggio entro cui il portiere para. */
  catchRadius: 1.6,
  /**
   * Quanto si allontana dalla linea di porta.
   *
   * **Non oltre la propria area**, che è profonda 4,5: lì fuori non ha le mani,
   * e infatti l'uscita sui piedi non gli è permessa. Alzandolo a 5,2 il portiere
   * usciva fuori area e da lì non poteva più tuffarsi — misurato, ci lasciava
   * un gol su tre.
   */
  maxAdvance: 4.1,
  /** Velocità laterale del portiere sulla linea. */
  speedBonus: 1.14,
  /** Rinvio del portiere. */
  clearanceSpeed: 17,
  /** Il rilancio del portiere è un campanile: apice sopra i due metri. */
  clearanceLift: 9,
  /** Entro questa distanza dal portatore, il portiere si tuffa. */
  uscitaRaggio: 2.4,
  /**
   * Fra un'uscita e l'altra.
   *
   * Era quasi un secondo, e un secondo è tutta la finestra: chi arriva a dodici
   * metri al secondo resta a tiro per tre decimi, quindi il portiere aveva un
   * solo tentativo per azione. Sbagliato quello, era gol. Adesso ne ha due o
   * tre, come chi si rituffa sui piedi finché non la prende.
   */
  uscitaPausaSec: 0.3,
  /** Quanto resta a terra dopo un'uscita sbagliata: lì la porta è vuota. */
  uscitaATerraSec: 0.75,
  /** Presa in uscita, da portiere scarso a fenomeno. */
  presaMin: 0.52,
  presaMax: 0.92,
  /** Quanto lo salta chi ci prova, da attaccante lento di piedi a funambolo. */
  fugaMin: 0.24,
  fugaMax: 0.62,
  /**
   * Il premio per chi arriva **dritto per dritto**.
   *
   * È la regola che rende il duello una scelta invece che un dado. Puntare il
   * portiere in linea retta è la cosa più facile da fare e deve essere la
   * peggiore: lui sa già dove passerai e ti prende la palla dai piedi. Per
   * batterlo bisogna tagliargli davanti — e allora il bonus si spegne.
   */
  bonusFrontale: 0.42,
  /** Sopra questo allineamento fra corsa e portiere si comincia a regalargliela. */
  frontaleDa: 0.55,
  /**
   * Quanta della tua capacità di saltarlo sparisce, arrivando dritto.
   *
   * È la metà che conta. Il portiere ha **un tuffo solo** — se lo sbaglia resta
   * a terra tre quarti di secondo e tu sei dentro, misurato: non ne fa mai un
   * secondo — quindi non basta dargli un premio, bisogna togliere a te la via
   * di fuga. E ha senso: il dribbling è cambiare direzione. Se vai dritto non
   * stai dribblando, gli stai consegnando la palla.
   */
  fugaTolta: 0.72,
  /**
   * Da quanto lontano esce ad accorciare, e quanto vicino dev'essere un nostro
   * difensore perché **non** sia il caso di uscire.
   *
   * Uscire su chiunque conduca a otto metri sembrava giusto e ha portato la
   * partita da 7,7 a 12 gol: il portiere abbandonava la porta anche quando
   * l'attaccante era marcato o largo, e bastava scaricarla per trovarla vuota.
   * Si esce solo su chi è **davvero** solo davanti.
   */
  raggioUscitaAlta: 6.5,
  coperturaDifensore: 2.6,
} as const

/**
 * La scivolata.
 *
 * Il contrasto in piedi si fa solo appiccicati; questa si lancia da tre metri e
 * arriva dove il piede non arrivava. Costa: chi scivola resta a terra un secondo
 * buono, e prende fallo molto più spesso. È la mossa che ti fa recuperare la
 * palla o ti fa espellere, e va bene così.
 */
export const SCIVOLATA = {
  raggio: 3.2,
  velocita: 12.5,
  duratoSec: 0.42,
  recuperoSec: 0.8,
  pausaSec: 1.4,
  /** Quanto è più efficace di un contrasto in piedi, se arriva sulla palla. */
  bonusForza: 0.2,
  /** Quante volte più spesso diventa fallo. */
  moltiplicatoreFallo: 2.6,
} as const

/**
 * Il gioco acrobatico: colpo di testa e rovesciata, sullo stesso tasto.
 *
 * La quota decide quale delle due: se la palla è all'altezza della testa si
 * incorna, se è più su ci si butta di rovesciata. Non c'è un tasto in più da
 * imparare, ed è il pallone a dire cosa succede.
 */
export const ACROBAZIA = {
  /** Sotto questa quota il tasto non fa niente di aereo. */
  altezzaMin: 1.15,
  /** Sopra questa quota è rovesciata invece che colpo di testa. */
  altezzaRovesciata: 1.8,
  altezzaMax: 3.4,
  raggio: 1.6,
  duratoSec: 0.55,
  riposoSec: 0.9,
  /** La rovesciata parte forte: è il colpo più potente del gioco. */
  velocitaMin: 17,
  velocitaMax: 27,
  alzata: 3.4,
  /** ...e il meno preciso: moltiplica l'errore di mira. */
  imprecisione: 1.9,
} as const

/**
 * L'extraball.
 *
 * Ogni fallo che ferma il gioco non diventa una punizione ma un uno contro uno:
 * chi ha subito parte dalla propria porta e ha una manciata di secondi per
 * arrivare dall'altra parte e battere il portiere, da solo, con tutto il resto
 * del campo sgombro e le gambe che vanno il doppio.
 *
 * Una punizione ferma la partita e la restituisce identica; questa la ferma e
 * regala un momento. In una gara da tre minuti è l'unico modo per cui un fallo
 * valga la pena di essere fischiato.
 */
/**
 * I superpoteri.
 *
 * Vivono quasi tutti **dentro l'extraball**, ed è voluto: è il momento in cui la
 * partita si ferma e diventa un'altra cosa, e una cosa spettacolare che puoi
 * fare sempre smette di essere spettacolare al terzo minuto. Fuori di lì resta
 * solo il calcio rotante, in versione umana, perché una combo che si può usare
 * tre volte a partita non la impara nessuno.
 *
 * Le combo sono due tasti insieme, mai sequenze: su un telefono una sequenza
 * cronometrata non si esegue, si subisce.
 */
export const SUPER = {
  /** TIRA + SCIVOLA insieme: il calcio rotante. */
  rotanteVelocita: 25,
  rotanteVelocitaExtra: 38,
  /**
   * Quanto largo del palo parte, in metri: è lo spazio che la curva deve
   * recuperare. La rotazione poi **si calcola** perché il conto torni, invece
   * di sperare che torni: con un valore fisso il tiro rientrava troppo da
   * vicino e troppo poco da lontano, e in quaranta tentativi non è mai entrato.
   */
  rotanteLargo: 1.7,
  rotanteLargoExtra: 2.6,
  /** Tetto alla rotazione: oltre, la palla farebbe il giro dell'oca. */
  curvaMax: 46,
  /** Quanto in fretta la rotazione si esaurisce (frazione al secondo). */
  curvaSvanisce: 1.1,
  /**
   * TIRA + PASSA insieme: **l'alzata**.
   *
   * Si sputa il pallone in verticale davanti a sé e ci si corre sotto. Serve
   * perché la super rovesciata, altrimenti, non si può proprio innescare: in un
   * extraball la palla ce l'hai ai piedi e non c'è nessuno che te la crossi.
   * Due gesti in fila, ed è la cosa più difficile e più bella che si può fare.
   */
  alzataSu: 9.4,
  alzataAvanti: 3.4,
  /**
   * Pausa dopo l'alzata, e dev'essere **corta**.
   *
   * Ci ero cascato: mezzo secondo abbondante sembrava ragionevole, ma il
   * pallone alzato arriva all'apice in meno di mezzo secondo — quindi quando
   * tornava colpibile la pausa era ancora in corso, e la rovesciata non partiva
   * mai. Quaranta tentativi, zero rovesciate, e non c'era niente di rotto nella
   * rovesciata.
   */
  alzataPausaSec: 0.16,
  /** La super rovesciata dell'extraball: si tira da centrocampo e arriva. */
  rovesciataVelocita: 40,
  /** SCIVOLA + PASSA insieme, in extraball: lo scatto fulmineo. */
  scattoMul: 2.3,
  scattoSec: 0.55,
  scattoPausaSec: 2.2,
  /**
   * Quanto lo scatto ti aiuta a sfilargli via.
   *
   * Non è immunità: al primo tentativo lo scatto rendeva impossibile l'uscita e
   * finiva 40 gol su 40 — un tasto che vince da solo non è un superpotere, è un
   * interruttore. Toglie il malus di chi arriva dritto e allarga la fuga, ma il
   * portiere può ancora prendertela.
   */
  scattoFuga: 1.7,
  /** Sopra questa velocità la palla lascia il campo infuocato dietro di sé. */
  velocitaFuoco: 24,

  // ---- il portiere, quando l'extraball è contro di lui
  /** Gambe: in extraball para uno che corre il doppio, e deve poterlo seguire. */
  portiereVelocitaMul: 1.4,
  /** Quanto lontano dal centro dell'area può spingersi in tuffo. */
  portiereFuoriArea: 2.6,
  /** Con quanto anticipo legge il tiro. */
  previsioneSec: 1.1,
  /** Il tuffo: quanto copre di lato, quanto dura, quanto vale la pausa dopo. */
  tuffoRaggio: 2.6,
  tuffoVelocita: 8,
  tuffoSec: 0.5,
  tuffoPausaSec: 0.55,
  /**
   * Quanto si allarga la sua presa mentre è per aria.
   *
   * Era 1,75, e con la presa base già a due metri contro una porta larga 2,7 per
   * lato copriva **tutto**: quaranta extraball, quaranta parate. Un portiere
   * imbattibile non è un portiere forte, è un muro, e il duello smette di
   * esistere. Il tuffo lo sposta già di suo — il premio in più dev'essere
   * piccolo.
   */
  tuffoPresaMul: 1.0,
  /**
   * Quanto si stringe la sua presa **dentro l'extraball**.
   *
   * Fuori di lì un raggio di due metri va bene: para tiri normali su una porta
   * normale. Lì dentro però è veloce il doppio, legge il tiro in anticipo e si
   * tuffa: con due metri di mani in più copriva tutta la porta e le quaranta
   * conclusioni misurate finivano quaranta volte fra le sue braccia. Deve
   * arrivarci **sopra**, non vicino.
   */
  presaExtraMul: 0.58,
  /**
   * Quanto la presa si stringe sui palloni forti.
   *
   * A quaranta metri al secondo si para dove si è, non dove si vorrebbe: è
   * questo che dà un senso ai super tiri, altrimenti tirare più forte non
   * cambia niente e tanto vale appoggiarla.
   */
  presaDurezzaDa: 26,
  presaDurezzaScala: 22,
  presaDurezzaMin: 0.42,
} as const

export const EXTRABALL = {
  /** Fermo iniziale, quello in cui si accende la scritta. */
  attesaSec: 1.8,
  /** Se non succede niente, finisce comunque. */
  durataMaxSec: 13,
  /** Le gambe: si corre come non si corre mai in partita. */
  velocitaMul: 1.55,
  /** Il tiro: parte più forte del normale. */
  tiroMul: 1.3,
  /** Da quanto lontano dalla propria porta parte chi ha subito il fallo. */
  partenza: 2.2,
  /** Pausa a fine extraball, prima che si riprenda a giocare in otto. */
  riposoSec: 1.6,
} as const

/** Direzione di attacco della squadra: 0 attacca verso +x, 1 verso -x. */
export function attackDir(team: 0 | 1): 1 | -1 {
  return team === 0 ? 1 : -1
}

/** Coordinata x della porta che la squadra deve difendere. */
export function ownGoalX(team: 0 | 1): number {
  return team === 0 ? -PITCH.halfLength : PITCH.halfLength
}

/** Coordinata x della porta che la squadra deve attaccare. */
export function targetGoalX(team: 0 | 1): number {
  return team === 0 ? PITCH.halfLength : -PITCH.halfLength
}
