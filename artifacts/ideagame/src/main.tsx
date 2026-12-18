/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { installaGettoni } from "./lib/gettoni";
import { installaPausaNascosta } from "./lib/pausa-nascosta";
import { installaRiposo, paginaARiposo } from "./lib/riposo-inattivita";
import { scollegaSocket, ricollegaSocket } from "./hooks/useEventSocket";

// Gettoni di regia/organizzatore/giocatore aggiunti alle chiamate API (lib/gettoni.ts).
installaGettoni();

// Una scheda dimenticata in sottofondo non tiene più acceso il server (lib/pausa-nascosta.ts).
// Se la pagina è già a riposo, tornare visibile non deve riaprire il collegamento.
installaPausaNascosta(scollegaSocket, () => { if (!paginaARiposo()) ricollegaSocket(); });

// Né una TV o una regia lasciata accesa senza serata in corso (lib/riposo-inattivita.ts).
installaRiposo(scollegaSocket, ricollegaSocket);

// ── iOS viewport-zoom reset ────────────────────────────────────────────────────
// When an iOS keyboard dismisses it can leave the viewport zoomed in.
// On every focusout (input blur) we restore scroll position so the layout snaps back.
// The 100ms rAF delay lets iOS finish its own scroll-restore first.
document.addEventListener('focusout', () => {
  requestAnimationFrame(() => {
    setTimeout(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }, 100);
  });
}, true);

createRoot(document.getElementById("root")!).render(<App />);
