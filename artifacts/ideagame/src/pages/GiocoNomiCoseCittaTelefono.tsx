/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/*
 * NOMI COSE CITTÀ — telefono del giocatore (SCHELETRO, primo milestone).
 * Mostra la lettera del giro e un campo per categoria; "Invia" chiama il giudice
 * AI (rotta /nomi-cose-citta/giudica) e mostra l'esito voce per voce.
 * Struttura pulita e sobria: la grafica definitiva la fa l'ingegnere capo.
 * Vincolo rispettato: UNA schermata, niente scroll.
 */

import { useCallback, useEffect, useState } from 'react';
import { useEventSocket, getSocket } from '@/hooks/useEventSocket';

interface NccCategoria { id: string; etichetta: string; }
interface NccState {
  giro: { lettera: string; categorie: string[] } | null;
  fase: string;
  categorie: NccCategoria[];
}

const BASE = (import.meta.env.BASE_URL as string) ?? '/';
async function api(path: string, body?: unknown) {
  const url = `${BASE}api${path}`.replace(/([^:])\/\//g, '$1/');
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.ok ? r.json().catch(() => null) : null;
}

export default function GiocoNomiCoseCittaTelefono() {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const sessionId = params.get('s') ?? '';

  const [state, setState] = useState<NccState | null>(null);
  const [risposte, setRisposte] = useState<Record<string, string>>({});
  const [esiti, setEsiti] = useState<Record<string, boolean> | null>(null);
  const [inviando, setInviando] = useState(false);
  const { on, emit } = useEventSocket(null);

  const carica = useCallback(async () => {
    if (!sessionId) return;
    const d = await api(`/nomi-cose-citta/sessions/${sessionId}/state`);
    if (d) setState(d as NccState);
  }, [sessionId]);

  useEffect(() => { void carica(); }, [carica]);

  useEffect(() => {
    if (!sessionId) return;
    emit('join:home', sessionId);
    const socket = getSocket();
    const rejoin = () => emit('join:home', sessionId);
    socket.on('connect', rejoin);
    const reset = (s: NccState) => { setState(s); setRisposte({}); setEsiti(null); };
    const unsubs = [
      on<{ state: NccState }>('ncc:nuovo_giro', ({ state: s }) => reset(s)),
      on<{ state: NccState }>('ncc:state', ({ state: s }) => setState(s)),
      on<{ state: NccState }>('ncc:riepilogo', ({ state: s }) => setState(s)),
      on<{ state: NccState }>('ncc:fine', ({ state: s }) => setState(s)),
    ];
    return () => { socket.off('connect', rejoin); unsubs.forEach((u) => u()); };
  }, [sessionId, on, emit]);

  const lettera = state?.giro?.lettera ?? '—';
  const categorie = state?.giro?.categorie ?? [];
  const etichetta = (id: string) => state?.categorie.find((c) => c.id === id)?.etichetta ?? id;

  const invia = async () => {
    if (!state?.giro || inviando) return;
    const voci = categorie
      .map((c) => ({ c, p: (risposte[c] ?? '').trim() }))
      .filter((v) => v.p.length > 0);
    if (voci.length === 0) return;
    setInviando(true);
    const d = await api(`/nomi-cose-citta/giudica`, { lettera, voci, sessionId });
    setInviando(false);
    if (d && Array.isArray(d.ok)) {
      const map: Record<string, boolean> = {};
      voci.forEach((v, i) => { map[v.c] = d.ok[i] === true; });
      setEsiti(map);
    }
  };

  const giocabile = state?.fase === 'gioco' && !!state.giro;

  return (
    <div style={S.page}>
      <header style={S.header}>
        <span style={S.brand}>Nomi Cose Città</span>
        <span style={S.lettera}>{lettera}</span>
      </header>

      <main style={S.main}>
        {!sessionId ? (
          <p style={S.hint}>Apri con ?s=&lt;id sessione&gt;</p>
        ) : !giocabile ? (
          <p style={S.hint}>In attesa del prossimo giro…</p>
        ) : (
          <ul style={S.list}>
            {categorie.map((c) => {
              const esito = esiti?.[c];
              return (
                <li key={c} style={S.row}>
                  <label style={S.label}>{etichetta(c)}</label>
                  <input
                    style={{ ...S.input, ...(esito === true ? S.ok : esito === false ? S.no : {}) }}
                    value={risposte[c] ?? ''}
                    disabled={!!esiti}
                    placeholder={lettera !== '—' ? `${lettera}…` : ''}
                    onChange={(e) => setRisposte((r) => ({ ...r, [c]: e.target.value }))}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {giocabile && (
        <footer style={S.footer}>
          <button style={S.send} disabled={inviando || !!esiti} onClick={() => void invia()}>
            {esiti ? 'Inviato' : inviando ? 'Controllo…' : 'Invia'}
          </button>
        </footer>
      )}
    </div>
  );
}

/* Segnaposto sobri — NON è la grafica definitiva. */
const S: Record<string, React.CSSProperties> = {
  page: { position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#0b1020', color: '#eef2ff', fontFamily: 'system-ui, sans-serif', overflow: 'hidden' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid #1e2a4a' },
  brand: { fontSize: 15, fontWeight: 700 },
  lettera: { fontSize: 30, fontWeight: 800, color: '#7dd3fc' },
  main: { flex: 1, minHeight: 0, overflow: 'hidden', padding: '12px 16px', display: 'flex', flexDirection: 'column' },
  hint: { opacity: 0.6, margin: 'auto', fontSize: 15 },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden', flex: 1 },
  row: { display: 'flex', flexDirection: 'column', gap: 2 },
  label: { fontSize: 11, opacity: 0.7 },
  input: { fontSize: 15, padding: '8px 10px', borderRadius: 8, border: '1px solid #243357', background: '#131c35', color: '#eef2ff' },
  ok: { borderColor: '#22c55e', background: '#0f2a1a' },
  no: { borderColor: '#ef4444', background: '#2a1012' },
  footer: { padding: 14, borderTop: '1px solid #1e2a4a' },
  send: { width: '100%', fontSize: 17, fontWeight: 700, padding: '12px', borderRadius: 10, border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer' },
};
