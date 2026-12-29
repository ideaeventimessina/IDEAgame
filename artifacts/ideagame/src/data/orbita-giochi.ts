/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Tassonomia dei giochi IDEAgame per la NUOVA HOME ("home-orbita").
   Jonny al centro, i giochi in orbita, divisi in 3 famiglie: APP / TV / TOUCHSCREEN.
   Questo file è la FONTE UNICA della lista: la scena 3D e le future card leggono da qui.
   NON è la lista di avvio partita (quella resta in HomeGame/HomeSetupPage): qui descriviamo
   l'identità e l'appartenenza di ciascun gioco per il nuovo volto della home. */

/** Le tre famiglie della nuova home.
 *  - app:   il TELEFONO è il gioco (il contenuto vive sullo schermo di ciascun giocatore).
 *  - tv:    il GRANDE SCHERMO è il palco/tabellone; il telefono è buzzer/controller.
 *  - touch: UN SOLO dispositivo a sfioramento (monitor 80"/tavolo interattivo);
 *           il telefono, se c'è, è solo una postazione di puntata. */
export type FamigliaGioco = 'app' | 'tv' | 'touch';

export type StatoGioco = 'attivo' | 'in-arrivo';

export interface GiocoOrbita {
  /** slug canonico già usato nel motore (dove esiste). */
  slug: string;
  /** nome mostrato. */
  nome: string;
  /** famiglia di appartenenza nella nuova home. */
  famiglia: FamigliaGioco;
  /** colore-accento del nodo in orbita (hex). */
  colore: string;
  /** già nel repo o in import. */
  stato: StatoGioco;
  /** rotta esistente, se raggiungibile oggi (solo informativa per la home). */
  rotta?: string;
  /** una riga di motivazione della famiglia. */
  perche: string;
}

/** Metadati delle tre famiglie: etichetta, tagline e tinta della fascia orbitale. */
export const FAMIGLIE: Record<FamigliaGioco, { etichetta: string; tagline: string; tinta: string }> = {
  app: {
    etichetta: 'Giochi APP',
    tagline: 'Il telefono è il gioco',
    tinta: '#8B9CFF', // periwinkle
  },
  tv: {
    etichetta: 'Giochi TV',
    tagline: 'Il grande schermo è il palco',
    tinta: '#5EEAD4', // menta aurora
  },
  touch: {
    etichetta: 'Giochi TOUCHSCREEN',
    tagline: 'Un tavolo, si gioca col dito',
    tinta: '#FFB37A', // ambra corallo
  },
};

export const GIOCHI_ORBITA: GiocoOrbita[] = [
  // ── Famiglia TV: lo spettacolo accade sul maxi-schermo ────────────────────────
  { slug: 'serata-live', nome: 'Serata Live', famiglia: 'tv', colore: '#34D399', stato: 'attivo', rotta: '/home',
    perche: 'Ex "Percorso a Risate": contenitore-show di gruppo, sfide e reazioni sul grande schermo.' },
  { slug: 'quizzone', nome: 'Quizzone', famiglia: 'tv', colore: '#F5B642', stato: 'attivo',
    perche: 'Domande sul maxi-schermo, buzzer sul telefono: la tensione è collettiva, sta in TV.' },
  { slug: 'saramusica', nome: 'SaraMusica', famiglia: 'tv', colore: '#60A5FA', stato: 'attivo',
    perche: 'Indovina la canzone: audio e tabellone sono un momento da palco condiviso.' },
  { slug: 'sfida-ballo', nome: 'Sfida di Ballo', famiglia: 'tv', colore: '#A78BFA', stato: 'attivo',
    perche: 'Video a schermo + sensore sul telefono, overlay stile Guitar Hero: è un numero da TV.' },
  { slug: 'lockdown', nome: 'Lockdown', famiglia: 'tv', colore: '#818CF8', stato: 'attivo',
    perche: 'Deduzione sociale: la villa e gli indizi vivono sul grande schermo, i ruoli sul telefono.' },
  { slug: 'karaoke-battle', nome: 'Karaoke', famiglia: 'tv', colore: '#FF2EA6', stato: 'attivo',
    perche: 'Diventa sezione a sé ("palco elettrico"): testo che scorre in TV, microfono sul telefono.' },
  { slug: 'nomi-cose-citta', nome: 'Nomi Cose Città', famiglia: 'tv', colore: '#F97316', stato: 'attivo', rotta: '/nomicose/index.html',
    perche: 'Il gioco originale: dieci secondi a testa, una lettera nuova ogni giro. Giudice interno (vocabolario), zero costo AI.' },

  // ── Famiglia APP: il telefono di ciascuno È il gioco ──────────────────────────
  { slug: 'gioco-coppie', nome: 'Gioco delle Coppie', famiglia: 'app', colore: '#F472B6', stato: 'attivo',
    perche: 'Memory card da scoprire sul proprio telefono: l\'azione è privata, in mano.' },
  { slug: 'parola-alle-spalle', nome: 'Parola alle Spalle', famiglia: 'app', colore: '#22D3EE', stato: 'attivo',
    perche: 'La parola appare sui telefoni degli altri: il gioco passa di schermo in schermo.' },
  { slug: 'adult-only', nome: 'Adult Only', famiglia: 'app', colore: '#F87171', stato: 'attivo',
    perche: 'Sfide osé 18+: contenuto riservato e personale, vive sul telefono, mai in TV.' },
  { slug: 'buona-la-prima', nome: 'Buona la prima', famiglia: 'app', colore: '#FBBF24', stato: 'attivo', rotta: '/buona-la-prima/index.html',
    perche: 'Gioco da telefono per fotografi di matrimonio: si gioca da soli sul proprio schermo, classifica della giornata, zero costo AI.' },

  // ── Famiglia TOUCHSCREEN: un solo dispositivo a sfioramento (80"/tavolo) ───────
  { slug: 'biliardo', nome: 'Biliardo Club', famiglia: 'touch', colore: '#2DD4BF', stato: 'attivo', rotta: '/biliardo-tavolo',
    perche: 'Flagship: tavolo 3D su monitor 80", stecca dal telefono. Esperienza da sala, single-device.' },
  { slug: 'sport-arena', nome: 'Sport Arena', famiglia: 'touch', colore: '#FACC15', stato: 'attivo', rotta: '/sport-arena',
    perche: 'Hub di 6 sport (padel/calcio/basket/nuoto/equitazione/ostacoli): single-device touch.' },
  { slug: 'vlg', nome: 'VLG · Verso la Gloria', famiglia: 'touch', colore: '#2563EB', stato: 'attivo', rotta: '/vlg',
    perche: 'Calcio 3D semi-realistico: partita a schermo, controlli sul dispositivo. Single-device.' },
  { slug: 'casino-tavoli', nome: 'Casinò · Tavoli', famiglia: 'touch', colore: '#4ADE80', stato: 'attivo', rotta: '/gestione/casino',
    perche: 'La serata-casinò completa (Master + più tavoli): si tocca il tavolo, si punta dal telefono.' },
  { slug: 'roulette', nome: 'Roulette', famiglia: 'touch', colore: '#E11D48', stato: 'attivo', rotta: '/tavolo/roulette',
    perche: 'Tavolo vero sugli 80": la ruota è il banco, ci si siede col QR (nome + selfie).' },
  { slug: 'blackjack', nome: 'Blackjack', famiglia: 'touch', colore: '#0EA5E9', stato: 'attivo', rotta: '/tavolo/blackjack',
    perche: 'Tavolo vero 80" touch: ci si siede col QR (nome + selfie), il dealer digitale distribuisce.' },
  { slug: 'sette-mezzo', nome: 'Sette e Mezzo', famiglia: 'touch', colore: '#C084FC', stato: 'attivo', rotta: '/tavolo/sette-mezzo',
    perche: 'Carte siciliane sugli 80": ci si siede col QR (nome + selfie), mazziere ibrido fisico/digitale.' },
  { slug: 'burraco', nome: 'Burraco', famiglia: 'touch', colore: '#38BDF8', stato: 'attivo', rotta: '/gestione/burraco',
    perche: 'Gestionale tornei (regia + TV tavoli): postazione a sfioramento, estende il Gestione esistente.' },
];

/** Icona (emoji) per ogni gioco. Fonte unica: la usano la home in orbita e la pagina host. */
export const ICONE_GIOCHI: Record<string, string> = {
  'serata-live': '🎉', quizzone: '❓', saramusica: '🎵', 'sfida-ballo': '💃',
  lockdown: '🔒', 'karaoke-battle': '🎤', 'nomi-cose-citta': '✏️', 'gioco-coppie': '💞',
  'parola-alle-spalle': '🗣️', 'adult-only': '🔥', 'buona-la-prima': '📸', biliardo: '🎱',
  'sport-arena': '⚽', 'casino-tavoli': '🎰', burraco: '🃏', vlg: '🏆',
  roulette: '🎡', blackjack: '♠️', 'sette-mezzo': '🎴',
};

/** Immagine-icona (badge cosmico generato con AI) per ogni gioco. Fonte unica: home in orbita + host.
 *  Se manca il file, la UI ricade sull'emoji di ICONE_GIOCHI. */
export const IMMAGINI_GIOCHI: Record<string, string> = {
  'serata-live': '/icone/serata-live.png', quizzone: '/icone/quizzone.png',
  saramusica: '/icone/saramusica.png', 'sfida-ballo': '/icone/sfida-ballo.png',
  lockdown: '/icone/lockdown.png', 'karaoke-battle': '/icone/karaoke-battle.png',
  'nomi-cose-citta': '/icone/nomi-cose-citta.png', 'gioco-coppie': '/icone/gioco-coppie.png',
  'parola-alle-spalle': '/icone/parola-alle-spalle.png', 'adult-only': '/icone/adult-only.png',
  'buona-la-prima': '/icone/buona-la-prima.png',
  biliardo: '/icone/biliardo.png', 'sport-arena': '/icone/sport-arena.png',
  'casino-tavoli': '/icone/casino-tavoli.png', burraco: '/icone/burraco.png', vlg: '/icone/vlg.png',
  // Tavoli casinò singoli: condividono l'icona-casinò coerente (ruota+fiche+carte) invece dell'emoji.
  roulette: '/icone/casino-tavoli.png', blackjack: '/icone/casino-tavoli.png', 'sette-mezzo': '/icone/casino-tavoli.png',
};

/** Giochi GRATIS: girano in tier demo (costo di esercizio ~0: giudice interno o contenuto statico).
 *  Tutti gli altri sono PREMIUM e richiedono FULL (sbloccato per serata col tasto PayPal nel gestionale). */
export const GIOCHI_GRATIS: ReadonlySet<string> = new Set<string>([
  'quizzone', 'nomi-cose-citta', 'gioco-coppie', 'sfida-ballo', 'parola-alle-spalle', 'sport-arena',
  'buona-la-prima',
]);

/** True se il gioco è giocabile gratis (in demo); false = premium (serve FULL/PayPal per serata). */
export function isGiocoGratis(slug: string): boolean {
  return GIOCHI_GRATIS.has(slug);
}

/** Raggruppa i giochi per famiglia mantenendo l'ordine di dichiarazione. */
export function giochiPerFamiglia(f: FamigliaGioco): GiocoOrbita[] {
  return GIOCHI_ORBITA.filter((g) => g.famiglia === f);
}

/** Trova un gioco per slug. */
export function giocoPerSlug(slug: string): GiocoOrbita | undefined {
  return GIOCHI_ORBITA.find((g) => g.slug === slug);
}
