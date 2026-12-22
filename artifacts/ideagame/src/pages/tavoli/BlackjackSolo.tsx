/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * BLACKJACK DAL PARCO — lanciatore del TAVOLO VERO del casinò.
 *
 * Come la roulette: crea al volo una sessione-tavolo leggera e apre la VISTA-TAVOLO
 * reale (BlackjackMonitor sull'80" touch), che porta già il "QR iscrizione giocatori"
 * → selfie + nome → 500 fiche → seduto al tavolo. Niente ricostruzioni.
 *
 * Flusso: POST /gestione/casino/sessions → POST .../bj-tables → redirect a
 * /gestione/casino?bj=<displayCode>. Una sola schermata, niente scroll.
 */

import { useEffect, useRef, useState } from 'react';

const BASE = (import.meta.env.BASE_URL as string) || '/';
const API = BASE + 'api';
const ORIGIN = window.location.origin + BASE;

export default function BlackjackSolo() {
  const [err, setErr] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const sRes = await fetch(`${API}/gestione/casino/sessions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Blackjack', dealers: 0, startFish: 500 }),
        });
        const session = await sRes.json();
        if (!session?.id || !session?.masterCode) throw new Error('sessione non creata');
        const tRes = await fetch(`${API}/gestione/casino/sessions/${session.id}/bj-tables`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-master-code': session.masterCode },
          body: JSON.stringify({ name: 'Blackjack', seats: 7 }),
        });
        const j = await tRes.json();
        const code = j?.table?.displayCode ?? j?.displayCode;
        if (!code) throw new Error('tavolo non creato');
        window.location.replace(`${ORIGIN}gestione/casino?bj=${code}`);
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'errore sconosciuto');
      }
    })();
  }, []);

  return (
    <div style={{
      position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: 22, overflow: 'hidden',
      background: 'radial-gradient(1200px 800px at 50% 30%, #0f3326 0%, #0a1f18 55%, #060f0b 100%)',
      color: '#f4e9d0', fontFamily: 'Georgia, "Times New Roman", serif', textAlign: 'center', padding: 24,
    }}>
      {!err ? (
        <>
          <div style={{
            width: 96, height: 96, borderRadius: '50%',
            border: '6px solid rgba(197,151,77,0.25)', borderTopColor: '#c5974d',
            animation: 'bjSpin 0.9s linear infinite',
          }} />
          <div style={{ fontSize: 'clamp(22px,3.6vw,40px)', fontWeight: 800, letterSpacing: 1, color: '#e9c877' }}>
            Preparo il tavolo…
          </div>
          <div style={{ fontSize: 'clamp(13px,1.4vw,18px)', opacity: 0.7, maxWidth: 520 }}>
            Tra un istante: tavolo sul grande schermo e <b>QR per sedersi</b> (nome + selfie).
          </div>
          <style>{`@keyframes bjSpin{to{transform:rotate(360deg)}}`}</style>
        </>
      ) : (
        <>
          <div style={{ fontSize: 'clamp(20px,3vw,34px)', fontWeight: 800, color: '#e9c877' }}>Tavolo non disponibile</div>
          <div style={{ fontSize: 15, opacity: 0.75 }}>{err}</div>
          <a href={`${ORIGIN}home-orbita`} style={{ marginTop: 8, color: '#e9c877', fontWeight: 800, fontSize: 16 }}>← Torna alla home</a>
        </>
      )}
    </div>
  );
}
