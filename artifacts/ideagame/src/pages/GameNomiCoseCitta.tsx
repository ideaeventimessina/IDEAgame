/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/*
 * NOMI COSE CITTÀ — board TV (SCHELETRO, primo milestone).
 * Struttura pulita e segnaposto sobri: la grafica definitiva la fa l'ingegnere capo.
 * Vincolo rispettato: UNA schermata, niente scroll (100dvh + overflow hidden).
 *
 * Legge ?s=<home session id>. Ascolta la stanza home via socket (join:home) e
 * gli eventi ncc:*. I bottoni host (nuovo giro / chiudi / fine) compaiono con ?host=1.
 */

import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useEventSocket, getSocket } from '@/hooks/useEventSocket';

interface NccCategoria { id: string; etichetta: string; }
interface NccGiro { lettera: string; categorie: string[]; numeroGiro?: number; }
interface NccEsito { giocatore: string; puntiGiro: number; bonusVelocita: boolean; }
interface NccState {
  livello: 'bambini' | 'esperti';
  numeroGiro: number;
  giro: { lettera: string; categorie: string[] } | null;
  fase: 'attesa' | 'gioco' | 'riepilogo' | 'finita';
  esiti: NccEsito[] | null;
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

export default function GameNomiCoseCitta() {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const sessionId = params.get('s') ?? '';
  const isHost = params.get('host') === '1';

  const [state, setState] = useState<NccState | null>(null);
  const { on, emit } = useEventSocket(null);

  const carica = useCallback(async () => {
    if (!sessionId) return;
    const d = await api(`/nomi-cose-citta/sessions/${sessionId}/state`);
    if (d) setState(d as NccState);
  }, [sessionId]);

  useEffect(() => { void carica(); }, [carica]);

  // join:home + eventi ncc:*
  useEffect(() => {
    if (!sessionId) return;
    emit('join:home', sessionId);
    const socket = getSocket();
    const rejoin = () => emit('join:home', sessionId);
    socket.on('connect', rejoin);
    const unsubs = [
      on<{ state: NccState }>('ncc:state', ({ state: s }) => setState(s)),
      on<{ state: NccState }>('ncc:nuovo_giro', ({ state: s }) => setState(s)),
      on<{ state: NccState }>('ncc:riepilogo', ({ state: s }) => setState(s)),
      on<{ state: NccState }>('ncc:fine', ({ state: s }) => setState(s)),
    ];
    return () => { socket.off('connect', rejoin); unsubs.forEach((u) => u()); };
  }, [sessionId, on, emit]);

  const lettera = state?.giro?.lettera ?? '—';
  const categorie = state?.giro?.categorie ?? state?.categorie.map((c) => c.id) ?? [];
  const etichetta = (id: string) => state?.categorie.find((c) => c.id === id)?.etichetta ?? id;

  // URL che i telefoni inquadrano per entrare in partita
  const joinUrl = sessionId && typeof window !== 'undefined'
    ? `${window.location.origin}/nomi-cose-citta/telefono?s=${sessionId}`
    : '';
  const mostraQr = !!sessionId && state?.fase !== 'finita';

  return (
    <div style={S.page}>
      <header style={S.header}>
        <span style={S.brand}>Nomi Cose Città</span>
        <span style={S.meta}>
          {state ? `${state.livello === 'bambini' ? 'Bambini' : 'Esperti'} · giro ${state.numeroGiro}` : 'in attesa'}
        </span>
      </header>

      <main style={S.main}>
        {!sessionId ? (
          <p style={S.hint}>Apri questa pagina con ?s=&lt;id sessione&gt;</p>
        ) : state?.fase === 'riepilogo' && state.esiti ? (
          <div style={S.riepilogo}>
            <h2 style={S.riepH}>Riepilogo lettera {lettera}</h2>
            <ol style={S.classifica}>
              {[...state.esiti].sort((a, b) => b.puntiGiro - a.puntiGiro).map((e) => (
                <li key={e.giocatore} style={S.rigaClassifica}>
                  <span>{e.giocatore}{e.bonusVelocita ? ' ⚡' : ''}</span>
                  <b>{e.puntiGiro}</b>
                </li>
              ))}
            </ol>
          </div>
        ) : state?.fase === 'finita' ? (
          <h2 style={S.riepH}>Partita finita</h2>
        ) : (
          <div style={S.arena}>
            <div style={S.letteraBox} aria-label={`Lettera ${lettera}`}>{lettera}</div>
            <ul style={S.catList}>
              {categorie.map((id) => (
                <li key={id} style={S.catItem}>{etichetta(id)}</li>
              ))}
            </ul>
          </div>
        )}
      </main>

      {mostraQr && (
        <div style={S.qrBox}>
          <QRCodeSVG value={joinUrl} size={104} bgColor="#ffffff" fgColor="#0b1020" level="M" includeMargin />
          <span style={S.qrLabel}>Inquadra per entrare</span>
        </div>
      )}

      {isHost && (
        <footer style={S.footer}>
          <button style={S.btn} onClick={() => void api(`/nomi-cose-citta/sessions/${sessionId}/init`, { livello: state?.livello ?? 'esperti' }).then(carica)}>Reset</button>
          <button style={S.btn} onClick={() => void api(`/nomi-cose-citta/sessions/${sessionId}/nuovo-giro`, {}).then(carica)}>Nuovo giro</button>
          <button style={S.btn} onClick={() => void api(`/nomi-cose-citta/sessions/${sessionId}/end`, {}).then(carica)}>Fine</button>
        </footer>
      )}
    </div>
  );
}

/* Segnaposto sobri — NON è la grafica definitiva. */
const S: Record<string, React.CSSProperties> = {
  page: { position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#0b1020', color: '#eef2ff', fontFamily: 'system-ui, sans-serif', overflow: 'hidden' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2vh 3vw', borderBottom: '1px solid #1e2a4a' },
  brand: { fontSize: '2.4vh', fontWeight: 700, letterSpacing: '0.04em' },
  meta: { fontSize: '1.8vh', opacity: 0.7 },
  main: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, padding: '2vh' },
  hint: { opacity: 0.6, fontSize: '2vh' },
  arena: { display: 'flex', alignItems: 'center', gap: '4vw', maxWidth: '92vw' },
  letteraBox: { width: '34vh', height: '34vh', display: 'grid', placeItems: 'center', fontSize: '22vh', fontWeight: 800, color: '#0b1020', background: 'linear-gradient(135deg,#7dd3fc,#a5b4fc)', borderRadius: '4vh', flex: '0 0 auto' },
  catList: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: '1.2vh 2vw', listStyle: 'none', margin: 0, padding: 0 },
  catItem: { fontSize: '2.2vh', padding: '1vh 1.4vw', background: '#131c35', borderRadius: '1vh', border: '1px solid #243357' },
  riepilogo: { width: 'min(90vw, 60vh)', maxHeight: '100%', display: 'flex', flexDirection: 'column' },
  riepH: { fontSize: '3vh', margin: '0 0 2vh', textAlign: 'center' },
  classifica: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '1vh', overflow: 'auto' },
  rigaClassifica: { display: 'flex', justifyContent: 'space-between', padding: '1.2vh 2vw', background: '#131c35', borderRadius: '1vh', fontSize: '2.2vh' },
  qrBox: { position: 'absolute', right: '2.4vw', bottom: '2.4vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6vh', padding: '1.1vh', background: '#ffffff', borderRadius: '1.2vh', boxShadow: '0 0.6vh 2vh rgba(0,0,0,0.4)' },
  qrLabel: { fontSize: '1.3vh', fontWeight: 700, color: '#0b1020' },
  footer: { display: 'flex', gap: '1vw', justifyContent: 'center', padding: '2vh', borderTop: '1px solid #1e2a4a' },
  btn: { fontSize: '1.9vh', padding: '1vh 2vw', borderRadius: '1vh', border: '1px solid #3b4d7a', background: '#1b2744', color: '#eef2ff', cursor: 'pointer' },
};
