/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from "react";
import { alRileggere, dichiaraPagina, ritiraPagina } from "@/lib/riposo-inattivita";

/**
 * La pagina dichiara se, dai dati che già riceve, NON c'è niente in corso
 * (vedi lib/riposo-inattivita.ts). In dubbio passare `false`: resta sveglia.
 * `aggiornataIl` (facoltativo) è l'ultima modifica della serata: se è ferma da
 * 12 ore conta come dimenticata anche se nessuno l'ha mai chiusa.
 */
export function useRiposo(niente: boolean, aggiornataIl?: string | null): void {
  const chi = useRef({});
  const quando = aggiornataIl ? Date.parse(aggiornataIl) : NaN;
  const ms = Number.isFinite(quando) ? quando : null;
  useEffect(() => {
    const io = chi.current;
    dichiaraPagina(io, { niente, aggiornataIl: ms });
    return () => ritiraPagina(io);
  }, [niente, ms]);
}

const API = ((import.meta.env.BASE_URL as string) || "/") + "api";

/**
 * Per i tavoli del casinò: un tavolo vuoto per 20 minuti è normale DURANTE una
 * serata, quindi il segnale è la serata intera (chiusa, o senza nessun iscritto).
 * Si legge ogni 5 minuti: i tavoli già leggono il proprio stato ogni secondo.
 * Finché non si sa (serata non caricata, errore) vale "in corso".
 */
export function useSerataCasinoFerma(sessionId: string | null | undefined): boolean {
  const [ferma, setFerma] = useState(false);
  useEffect(() => {
    if (!sessionId) { setFerma(false); return; }
    let vivo = true;
    const leggi = () => fetch(`${API}/gestione/casino/sessions/${sessionId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { session?: { status?: string }; players?: unknown[] } | null) => {
        if (!vivo || !s?.session || !Array.isArray(s.players)) return;
        setFerma(s.session.status === "ended" || s.players.length === 0);
      })
      .catch(() => {});
    leggi();
    const t = setInterval(leggi, 5 * 60 * 1000);
    const smetti = alRileggere(leggi);
    return () => { vivo = false; clearInterval(t); smetti(); };
  }, [sessionId]);
  return ferma;
}
