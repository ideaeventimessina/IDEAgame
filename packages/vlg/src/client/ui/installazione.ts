/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Mettere VLG sulla schermata iniziale.
 *
 * Non è un vezzo estetico: **su iPhone le notifiche esistono solo dentro
 * un'app installata**. Finché VLG resta una pagina aperta in Safari, non c'è
 * modo di avvisare nessuno che il mercato ha aperto o che un amico è in campo.
 * Quindi l'installazione non è il primo passo verso le notifiche: è l'unico.
 *
 * E qui casca il vincolo che decide come dev'essere fatto questo pezzo.
 * Su Android il browser mette a disposizione un evento (`beforeinstallprompt`)
 * che permette di aprire il pannello d'installazione con un tocco, dal nostro
 * pulsante. **Su iPhone quell'evento non esiste**: Safari non lascia a nessuno
 * la possibilità di avviare l'installazione da codice. L'unica strada è il
 * menù Condividi → «Aggiungi alla schermata Home», e deve farlo la persona.
 *
 * Un pulsante che promette di installare e poi non installa è peggio di
 * niente. Quindi qui si fanno due cose diverse a seconda di dove si è: su
 * Android si installa davvero, su iPhone si spiegano i due passaggi, con le
 * parole esatte che si leggono sullo schermo.
 */

/** L'evento di Chrome, che TypeScript non conosce perché non è standard. */
interface EventoInstalla extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let sospeso: EventoInstalla | null = null

/** Da chiamare una volta all'avvio: mette da parte l'occasione di installare. */
export function ascoltaInstallazione(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Senza questo Chrome mostra la sua barretta, e finiscono per essercene due.
    e.preventDefault()
    sospeso = e as EventoInstalla
  })
  window.addEventListener('appinstalled', () => {
    sospeso = null
  })
}

/** VLG sta già girando come app installata? */
export function giaInstallata(): boolean {
  if (window.matchMedia('(display-mode: standalone)').matches) return true
  // Safari su iPhone non conosce display-mode: usa una sua proprietà.
  return (window.navigator as { standalone?: boolean }).standalone === true
}

/**
 * Riconoscere un apparecchio Apple dal solo testo del browser.
 *
 * Sta a parte e prende i dati come argomenti perché è **la porta di tutta la
 * faccenda**: se sbaglia, o si mostrano istruzioni per iPhone a chi ha un
 * Android, o — peggio — non si mostra niente a chi ha un iPhone e quello non
 * riceverà mai una notifica senza capire perché.
 *
 * Il caso insidioso è l'iPad recente: si presenta come un Mac, e l'unico modo
 * per distinguerlo è che risponde al tocco.
 */
export function eApple(ua: string, tocchi: number): boolean {
  if (/iPad|iPhone|iPod/.test(ua)) return true
  return /Macintosh/.test(ua) && tocchi > 1
}

export function suIPhone(): boolean {
  return eApple(navigator.userAgent, navigator.maxTouchPoints)
}

/** Si può installare con un tocco, senza spiegare niente? */
export function installazioneConUnTocco(): boolean {
  return sospeso !== null
}

/**
 * Installa, dove si può.
 * Restituisce vero se la persona ha accettato, falso in ogni altro caso —
 * compreso quello in cui il browser non ce lo lascia nemmeno chiedere.
 */
export async function installa(): Promise<boolean> {
  if (!sospeso) return false
  const e = sospeso
  sospeso = null
  await e.prompt()
  const { outcome } = await e.userChoice
  return outcome === 'accepted'
}

/** Registra il service worker: senza, niente notifiche e niente installazione. */
export function registraServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  // Non blocca l'avvio: se fallisce, il gioco funziona lo stesso.
  void navigator.serviceWorker.register('/sw.js').catch((e) => {
    console.warn('[app] service worker non registrato:', e)
  })
}
