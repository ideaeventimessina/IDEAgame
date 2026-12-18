/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

// RIPOSO DELLE PAGINE LASCIATE ACCESE (19/12/2026). La pausa delle schede nascoste
// (pausa-nascosta.ts) non copre la TV, il proiettore o la regia lasciati aperti e
// VISIBILI: fuori serata continuavano a chiamare il server ogni pochi secondi e a
// tenere aperto il collegamento dal vivo, così server e database non dormivano mai.
// Una pagina va a riposo solo se, per 20 minuti di fila, nessuno l'ha toccata E i
// dati che riceve dicono che non c'è niente in corso. In dubbio resta sveglia: una
// pagina che non dichiara il suo stato (useRiposo) non va MAI a riposo.
// A riposo ogni 15 minuti dà un'occhiata: se nel frattempo è partita una serata
// si risveglia da sola.

import { daFermare } from "./pausa-nascosta.ts";

export const RIPOSO_DOPO_MS = 20 * 60 * 1000;
export const CONTROLLO_OGNI_MS = 15 * 60 * 1000;
/** Quanto dura l'occhiata: deve bastare a un avvio a freddo del server più un giro di letture. */
export const OCCHIATA_MS = 30 * 1000;
/** Una serata mai chiusa ma invariata da 12 ore è una serata dimenticata, non una in corso. */
export const DIMENTICATA_DOPO_MS = 12 * 60 * 60 * 1000;

export interface MondoRiposo {
  ora: () => number;
  scollega: () => void;
  ricollega: () => void;
  mostra: () => void;
  nascondi: () => void;
  /** Avvisa chi legge di rado (o vuole rileggere subito) che è il momento di farlo. */
  rileggi: () => void;
}

/** Cosa dichiara una pagina: niente in corso, oppure dati fermi da `aggiornataIl`. */
export interface StatoPagina {
  niente: boolean;
  aggiornataIl?: number | null;
}

/** Il cuore, senza browser: si prova in riposo-inattivita.test.ts. */
export function creaRiposo(m: MondoRiposo) {
  const pagine = new Map<unknown, StatoPagina>();
  let fermoDa: number | null = null;
  let toccataIl = m.ora();
  let aRiposo = false;
  let occhiataFinoA: number | null = null;
  let ultimoControllo = 0;

  const ferma = (p: StatoPagina, ora: number) =>
    p.niente || (typeof p.aggiornataIl === "number" && ora - p.aggiornataIl >= DIMENTICATA_DOPO_MS);
  // Nessuna pagina dichiarata = non sappiamo niente = sveglia.
  const tuttoFermo = (ora: number) => pagine.size > 0 && [...pagine.values()].every((p) => ferma(p, ora));

  const sveglia = () => {
    if (!aRiposo) return;
    aRiposo = false;
    occhiataFinoA = null;
    m.ricollega();
    m.nascondi();
    m.rileggi();
  };

  const valuta = () => {
    const ora = m.ora();
    if (tuttoFermo(ora)) {
      if (fermoDa === null) fermoDa = ora;
    } else {
      fermoDa = null;
      sveglia();
    }
  };

  return {
    dichiara(chi: unknown, stato: StatoPagina) { pagine.set(chi, stato); valuta(); },
    ritira(chi: unknown) { pagine.delete(chi); valuta(); },
    /** Tocco, tasto o puntatore: la pagina è in uso. */
    tocco() { toccataIl = m.ora(); sveglia(); },
    /** Da chiamare ogni pochi secondi. */
    tic() {
      valuta();
      const ora = m.ora();
      if (!aRiposo) {
        if (fermoDa !== null && ora - fermoDa >= RIPOSO_DOPO_MS && ora - toccataIl >= RIPOSO_DOPO_MS) {
          aRiposo = true;
          occhiataFinoA = null;
          ultimoControllo = ora;
          m.scollega();
          m.mostra();
        }
        return;
      }
      if (occhiataFinoA !== null) {
        if (ora >= occhiataFinoA) occhiataFinoA = null;
      } else if (ora - ultimoControllo >= CONTROLLO_OGNI_MS) {
        // Per mezzo minuto le letture della pagina ripassano: se trovano una serata
        // partita la pagina dichiara "in corso" e valuta() la risveglia.
        ultimoControllo = ora;
        occhiataFinoA = ora + OCCHIATA_MS;
        m.rileggi();
      }
    },
    aRiposo: () => aRiposo,
    /** A riposo le letture verso la nostra API non partono, tranne durante l'occhiata. */
    lettureFerme: () => aRiposo && occhiataFinoA === null,
  };
}

// ── Parte col browser ────────────────────────────────────────────────────────

type Riposo = ReturnType<typeof creaRiposo>;
let riposo: Riposo | null = null;
const inAscolto = new Set<() => void>();
// Le pagine possono dichiararsi prima che main.tsx installi il riposo.
const inAttesa = new Map<unknown, StatoPagina>();

export function dichiaraPagina(chi: unknown, stato: StatoPagina): void {
  if (riposo) riposo.dichiara(chi, stato); else inAttesa.set(chi, stato);
}
export function ritiraPagina(chi: unknown): void {
  if (riposo) riposo.ritira(chi); else inAttesa.delete(chi);
}
/** Chiamata all'occhiata e alla ripresa: per chi vuole rileggere subito. Torna la funzione per smettere. */
export function alRileggere(fn: () => void): () => void {
  inAscolto.add(fn);
  return () => { inAscolto.delete(fn); };
}
export function paginaARiposo(): boolean { return riposo?.aRiposo() ?? false; }

const ID_SCHERMO = "ideagame-riposo";

function mostraSchermo(): void {
  if (document.getElementById(ID_SCHERMO)) return;
  const d = document.createElement("div");
  d.id = ID_SCHERMO;
  d.setAttribute("role", "button");
  d.setAttribute("aria-label", "In pausa, tocca per riprendere");
  // Stessi colori della schermata di caricamento dell'app (App.tsx, PageFallback).
  d.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;" +
    "justify-content:center;gap:14px;background:#030010;color:#fff;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;" +
    "text-align:center;padding:24px;cursor:pointer;user-select:none;-webkit-user-select:none";
  const titolo = document.createElement("div");
  titolo.textContent = "In pausa";
  titolo.style.cssText = "font-size:clamp(28px,5vw,64px);font-weight:700;letter-spacing:0.02em;color:#F5B642";
  const sotto = document.createElement("div");
  sotto.textContent = "Tocca per riprendere";
  sotto.style.cssText = "font-size:clamp(15px,2vw,26px);color:rgba(255,255,255,0.6)";
  d.append(titolo, sotto);
  document.body.appendChild(d);
}

function nascondiSchermo(): void {
  document.getElementById(ID_SCHERMO)?.remove();
}

export function installaRiposo(scollega: () => void, ricollega: () => void): void {
  if (riposo) return;
  const r = creaRiposo({
    ora: () => Date.now(),
    scollega,
    ricollega,
    mostra: mostraSchermo,
    nascondi: nascondiSchermo,
    rileggi: () => { for (const fn of [...inAscolto]) { try { fn(); } catch { /* una pagina rotta non blocca le altre */ } } },
  });
  riposo = r;
  for (const [chi, stato] of inAttesa) r.dichiara(chi, stato);
  inAttesa.clear();

  const fetchVero = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (r.lettureFerme()) {
      const url = input instanceof Request ? input.url : String(input);
      const metodo = init?.method ?? (input instanceof Request ? input.method : "GET");
      // Come in pausa-nascosta: stesso errore di una rete che manca, e solo le letture.
      if (daFermare(url, metodo, window.location.origin)) {
        return Promise.reject(new TypeError("Pagina a riposo: nessuna serata in corso"));
      }
    }
    return fetchVero(input, init);
  };

  // In cattura: il tocco che risveglia non deve dipendere da chi ferma l'evento più in basso.
  for (const ev of ["pointerdown", "keydown", "touchstart", "wheel"]) {
    window.addEventListener(ev, () => r.tocco(), { capture: true, passive: true });
  }
  window.setInterval(() => r.tic(), 10_000);
}
