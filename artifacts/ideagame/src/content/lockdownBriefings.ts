/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Briefing per stanza di LOCKDOWN — la spiegazione VELOCISSIMA che parte all'ingresso
 * di ogni stanza (fase room_intro), con tasto "Riascolta" e spiegazione animata.
 * Testo coerente coi numeri reali dei Lock-Euro (vedi lockdown-content.ts).
 * La `voiceLine` è il testo che la voce (ElevenLabs, quando pronta) leggerà;
 * `anim` seleziona l'animazione illustrata della stanza.
 */

export type LockdownAnim =
  | 'cucina' | 'biblioteca' | 'palestra' | 'studio' | 'cinema'
  | 'balcone' | 'salone' | 'gabinetto' | 'ufficio' | 'sfumature';

export interface RoomBriefing {
  id: string;
  name: string;
  emoji: string;
  anim: LockdownAnim;
  /** Titolo-gancio brevissimo, mostrato grande. */
  hook: string;
  /** 2 righe velocissime mostrate a schermo. */
  lines: string[];
  /** Testo integrale per la voce (hype, con stacchi). */
  voiceLine: string;
}

export const LOCKDOWN_BRIEFINGS: Record<string, RoomBriefing> = {
  cucina: {
    id: 'cucina', name: 'CUCINA', emoji: '🍳', anim: 'cucina',
    hook: 'Si cucina… a PAROLE!',
    lines: [
      'Il Cuoco sceglie l’ingrediente — tu spari più ricette che puoi.',
      '40 Lock-Euro a ricetta. Sotto le 4? Paghi 80 al Master.',
    ],
    voiceLine: "CUCINA! Qui si cucina… ma a PAROLE! Il Cuoco lancia l'ingrediente, e voi sparate più ricette che potete! Quaranta Lock-Euro a ricetta valida! Sotto le quattro… ottanta al Master! Fornelli accesi!",
  },
  biblioteca: {
    id: 'biblioteca', name: 'BIBLIOTECA', emoji: '📚', anim: 'biblioteca',
    hook: 'Silenzio… si GIOCA!',
    lines: [
      'Quiz di letteratura a coppie, 4 risposte.',
      'Primo a 5 esatte: 200 Lock-Euro. Meno di 3? Paghi 100.',
    ],
    voiceLine: "BIBLIOTECA! Silenzio… si gioca! Quiz di letteratura a coppie, quattro risposte. Prima squadra a cinque esatte: duecento Lock-Euro! Meno di tre… cento di multa!",
  },
  palestra: {
    id: 'palestra', name: 'PALESTRA', emoji: '🏋️', anim: 'palestra',
    hook: 'Pari o dispari: SCOMMETTI!',
    lines: [
      'Scommetti sul lancio dei dadi — il Master copre col doppio.',
      'Pari: incassi tutto. Dispari: va in cassa. 3 lanci!',
    ],
    voiceLine: "PALESTRA! Qui si scommette col sudore! Pari o dispari sui dadi: il Master copre col doppio! Pari, incassi puntata e copertura! Dispari… vola tutto in cassa! Tre lanci, fegato!",
  },
  studio: {
    id: 'studio', name: 'STUDIO', emoji: '🩻', anim: 'studio',
    hook: 'Indovina l’OGGETTO!',
    lines: [
      'Compare un oggetto, hai la lista: indovina cos’è.',
      'Primo a 5: 300 Lock-Euro. Sotto i 3? Paghi 150.',
    ],
    voiceLine: "STUDIO! Qui si indaga! Compare un oggetto, hai la lista: indovina cos'è! Prima squadra a cinque: trecento Lock-Euro! Sotto i tre… centocinquanta di multa!",
  },
  cinema: {
    id: 'cinema', name: 'CINEMA', emoji: '🎬', anim: 'cinema',
    hook: 'Ciak… si INVENTA!',
    lines: [
      'In 5 minuti una storia col titolo, almeno 10 parole su 20.',
      'La migliore: 300 Lock-Euro. Poche parole? Paghi 150.',
    ],
    voiceLine: "CINEMA! Azione! Cinque minuti per inventare una storia col titolo, usando almeno dieci parole su venti! Il Master premia la migliore con trecento Lock-Euro! Chi bara con poche parole… centocinquanta! Ciak!",
  },
  balcone: {
    id: 'balcone', name: 'BALCONE', emoji: '🎶', anim: 'balcone',
    hook: 'Sul balcone… si CANTA!',
    lines: [
      '5 secondi per una canzone con una delle parole estratte.',
      'L’ultimo in piedi: 200. Fuori al primo giro? Paghi 100.',
    ],
    voiceLine: "BALCONE! Qui si canta! Cinque secondi per intonare una canzone con una delle parole estratte! L'ultimo che resta in piedi vince duecento! Chi si blocca al primo giro… cento al Master! E tre, due, uno… canta!",
  },
  salone: {
    id: 'salone', name: 'SALONE', emoji: '🕺', anim: 'salone',
    hook: 'Mima il FILM!',
    lines: [
      '1 minuto per far indovinare il film, solo gesti.',
      '200 a titolo (400 con l’Attore). Passi? 100 al Master.',
    ],
    voiceLine: "SALONE! Qui si mima! Un minuto per far indovinare il film al tuo compagno, zitto, solo gesti! Duecento Lock-Euro a titolo… quattrocento con l'Attore! Passi il turno? Cento al Master!",
  },
  gabinetto: {
    id: 'gabinetto', name: 'GABINETTO', emoji: '🚽', anim: 'gabinetto',
    hook: 'Solo BUGIE!',
    lines: [
      'Domande a raffica: rispondi sempre falso.',
      'Meno punti vince 200. Più di 2 verità? Paghi 100.',
    ],
    voiceLine: "GABINETTO! Il posto più sincero della villa… dove si dicono solo bugie! Domande a raffica, rispondete sempre falso! Ogni verità che vi scappa è un punto contro! Meno punti vince duecento! Più di due scivoloni… cento!",
  },
  ufficio: {
    id: 'ufficio', name: 'UFFICIO', emoji: '💼', anim: 'ufficio',
    hook: 'In catena… si LAVORA!',
    lines: [
      'Una squadra, un solo telefono: risposta di gruppo.',
      'Primo a 3 esatte: 300 Lock-Euro. Chi perde paga 150.',
    ],
    voiceLine: "UFFICIO! Qui si lavora in catena: una squadra, un solo telefono! Risposta di gruppo più veloce e giusta segna! Prima a tre esatte: trecento Lock-Euro! Chi perde… centocinquanta di taglio! Correte!",
  },
  dieci_sfumature: {
    id: 'dieci_sfumature', name: '10 SFUMATURE', emoji: '🔥', anim: 'sfumature',
    hook: 'Luci basse… 18+!',
    lines: [
      'Gara di coppia: chi risponde giusto incassa 200.',
      'La coppia più povera paga 100… o simula la posizione.',
    ],
    voiceLine: "DIECI SFUMATURE! Luci basse… questa è per adulti! A coppie: chi risponde giusto incassa duecento! La coppia più povera paga cento… o simula la posizione che esce! Vietato ai minori, obbligatorio osare!",
  },
};

export const briefingFor = (roomId: string | null | undefined): RoomBriefing | undefined =>
  roomId ? LOCKDOWN_BRIEFINGS[roomId] : undefined;
