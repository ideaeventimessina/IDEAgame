/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

// Le musiche del tenant le chiede ogni pagina aperta (GET /home/music-config, pubblica):
// senza cache ogni richiesta era una SELECT, cioè un risveglio del database.
// 5 minuti in memoria; chi salva le impostazioni da questo processo la svuota subito.
// Con più istanze accese un'altra istanza può servire il valore vecchio fino a 5 minuti.

export const DURATA_CACHE_MUSICHE_MS = 5 * 60 * 1000;

let voce: { musiche: Record<string, string>; scadeIl: number } | null = null;

export function musicheInCache(ora: number = Date.now()): Record<string, string> | null {
  return voce && ora < voce.scadeIl ? voce.musiche : null;
}

export function ricordaMusiche(musiche: Record<string, string>, ora: number = Date.now()): void {
  voce = { musiche, scadeIl: ora + DURATA_CACHE_MUSICHE_MS };
}

export function svuotaCacheMusiche(): void {
  voce = null;
}
