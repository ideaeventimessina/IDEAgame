/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * La pagina rimasta indietro.
 *
 * Client e server parlano una versione di protocollo che deve coincidere. Se
 * non coincide il server rifiuta, e finché il rifiuto restava un cartello —
 * *«Versione del gioco diversa: ricarica la pagina»* — succedeva questo: uno
 * teneva il gioco aperto sul telefono, nel frattempo pubblicavamo, e al primo
 * tocco si ritrovava un velo con una scritta e la partita che non partiva. Nel
 * caso peggiore, senza sapere cosa fosse una versione di protocollo.
 *
 * **Se il gioco sa esattamente cos'è successo e cosa serve fare, deve farlo
 * lui.** Qui ricarica da solo.
 *
 * Con un solo tentativo, però. Se dopo la ricarica il disaccordo resta — perché
 * il browser continua a servire un pezzo vecchio dalla cache, o perché a essere
 * indietro è il server — ricaricare all'infinito farebbe una pagina che
 * sbatte e non dice niente. Al secondo giro si smette e si torna a spiegare.
 */

const CHIAVE = 'vlg-ricaricata'

function saDiVersione(messaggio: string): boolean {
  return /versione del gioco/i.test(messaggio)
}

/**
 * Ricarica se il messaggio dice che la pagina è vecchia.
 * Restituisce vero se sta ricaricando: chi chiama può smettere di fare altro.
 */
export function ricaricaSePaginaVecchia(messaggio: string): boolean {
  if (!saDiVersione(messaggio)) return false
  try {
    if (sessionStorage.getItem(CHIAVE)) return false
    sessionStorage.setItem(CHIAVE, String(Date.now()))
  } catch {
    // Navigazione privata senza sessionStorage: si ricarica una volta e basta,
    // che è comunque meglio del cartello.
  }
  location.reload()
  return true
}

/** Da chiamare quando il collegamento riesce: il prossimo disaccordo si cura da sé. */
export function versioniDaccordo(): void {
  try {
    sessionStorage.removeItem(CHIAVE)
  } catch {
    /* pazienza */
  }
}

/** Vero se abbiamo già provato a ricaricare e non è bastato. */
export function ricaricaGiaProvata(): boolean {
  try {
    return sessionStorage.getItem(CHIAVE) !== null
  } catch {
    return false
  }
}
