/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

// PAUSA DELLE SCHEDE DIMENTICATE (14/12/2026). Ogni pagina aperta teneva un
// collegamento dal vivo col server e lo richiamava ogni pochi secondi: bastava
// una scheda lasciata in sottofondo perché server e database restassero accesi
// (e a pagamento) per giorni. Se la pagina resta NASCOSTA per 15 minuti si
// scollega e smette di chiedere; appena la si riguarda si ricollega da sola e
// rientra nelle stanze (gli ascoltatori di "connect" lo fanno già).
// Una pagina VISIBILE — TV, proiettore, telefono in mano — non va mai in pausa.

export const PAUSA_DOPO_MS = 15 * 60 * 1000;

export interface Mondo {
  nascosta: () => boolean;
  scollega: () => void;
  ricollega: () => void;
  aspetta: (fn: () => void, ms: number) => unknown;
  annulla: (id: unknown) => void;
}

/** Il cuore, senza browser: si prova in pausa-nascosta.test.ts. */
export function creaPausa(m: Mondo) {
  let inPausa = false;
  let attesa: unknown = null;
  const cambia = () => {
    if (attesa !== null) { m.annulla(attesa); attesa = null; }
    if (m.nascosta()) {
      if (inPausa) return;
      attesa = m.aspetta(() => {
        attesa = null;
        if (!m.nascosta()) return;
        inPausa = true;
        m.scollega();
      }, PAUSA_DOPO_MS);
    } else if (inPausa) {
      inPausa = false;
      m.ricollega();
    }
  };
  return { cambia, inPausa: () => inPausa };
}

/** Solo le letture periodiche verso la nostra API: salvataggi e file passano sempre. */
export function daFermare(url: string, metodo: string, origine: string): boolean {
  if (metodo.toUpperCase() !== "GET") return false;
  try {
    const u = new URL(url, origine);
    return u.origin === origine && u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

export function installaPausaNascosta(scollega: () => void, ricollega: () => void): void {
  const pausa = creaPausa({
    nascosta: () => document.hidden,
    scollega,
    ricollega,
    aspetta: (fn, ms) => window.setTimeout(fn, ms),
    annulla: (id) => window.clearTimeout(id as number),
  });
  const fetchVero = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (pausa.inPausa()) {
      const url = input instanceof Request ? input.url : String(input);
      const metodo = init?.method ?? (input instanceof Request ? input.method : "GET");
      // Stesso errore di una rete che manca: le pagine lo gestiscono già.
      if (daFermare(url, metodo, window.location.origin)) {
        return Promise.reject(new TypeError("Pagina in pausa: scheda nascosta"));
      }
    }
    return fetchVero(input, init);
  };
  document.addEventListener("visibilitychange", pausa.cambia);
  pausa.cambia();
}
