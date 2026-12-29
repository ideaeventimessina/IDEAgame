/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* GameHostPage — /host/:slug
   La pagina HOST per l'AVVIO PARTITA di un singolo gioco, raggiunta cliccando la bolla
   nella nuova home "planetario". Grafica coerente col planetario (fondale cosmico +
   tinta del colore-gioco + bolla di vetro con l'icona), UNA schermata senza scroll.

   Comportamento per tipo di gioco:
   - home-session (quizzone, saramusica, sfida-ballo, lockdown, karaoke, gioco-coppie,
     parola-alle-spalle, adult-only): crea la sessione reale
     (POST /api/home/sessions {hostName, selectedGames:[slug]}) e porta in /home-lobby/:code.
   - wizard (serata-live): apre il wizard multi-gioco /home-setup.
   - gestione (casino-tavoli, burraco): apre il loro host dedicato /gestione/*.
   - in-arrivo (nomi-cose-citta, biliardo, sport-arena): schermata "in arrivo", nessun avvio. */

import { useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import {
  FAMIGLIE,
  ICONE_GIOCHI,
  IMMAGINI_GIOCHI,
  isGiocoGratis,
  giocoPerSlug,
  type GiocoOrbita,
} from '@/data/orbita-giochi';
import { ricordaHostHome } from '@/lib/gettoni';

const BG = `${import.meta.env.BASE_URL}home-orbita-bg.png`;

type Tipo = 'home-session' | 'wizard' | 'gestione' | 'diretto' | 'ncc' | 'statico' | 'in-arrivo';

function tipoDi(g: GiocoOrbita): Tipo {
  if (g.stato === 'in-arrivo') return 'in-arrivo';
  if (g.slug === 'serata-live') return 'wizard';
  if (g.rotta && g.rotta.startsWith('/gestione')) return 'gestione';
  // Nomi Cose Città: flusso-isola (crea sessione + inizializza + va alla sua TV,
  // che fa da console host e mostra il QR per i telefoni).
  if (g.slug === 'nomi-cose-citta') return 'ncc';
  // Buona la prima: gioco statico da telefono (client in public/buona-la-prima/,
  // classifica dal server /api/buona-la-prima/*). Si apre a pagina intera, fuori dallo SPA.
  if (g.slug === 'buona-la-prima') return 'statico';
  // Giochi single-device (VLG, Biliardo, Sport Arena): la bolla apre dritto il
  // gioco sulla sua rotta, senza creare una sessione di gruppo.
  if (g.rotta) return 'diretto';
  return 'home-session';
}

const COME_FUNZIONA: Record<string, string> = {
  app: 'Ogni giocatore gioca sul proprio telefono. Basta il telefono.',
  tv: 'Il grande schermo è il palco; ogni telefono è buzzer e controller.',
  touch: 'Un solo dispositivo a sfioramento (monitor 80"/tavolo); il telefono punta.',
};

function scurisci(hex: string, k = 0.45): string {
  const m = hex.replace('#', '');
  const r = Math.round(parseInt(m.slice(0, 2), 16) * k);
  const g = Math.round(parseInt(m.slice(2, 4), 16) * k);
  const b = Math.round(parseInt(m.slice(4, 6), 16) * k);
  return `rgb(${r},${g},${b})`;
}

export default function GameHostPage() {
  const [, params] = useRoute('/host/:slug');
  const [, navigate] = useLocation();
  const slug = params?.slug ?? '';
  const gioco = giocoPerSlug(slug);

  const [hostName, setHostName] = useState('');
  const [liveCode, setLiveCode] = useState('');
  const [mostraCodice, setMostraCodice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!gioco) {
    return (
      <div style={wrap(BG, '#6366F1')}>
        <div style={{ zIndex: 2, textAlign: 'center', color: '#EAF0FF' }}>
          <div style={{ fontSize: 26, fontWeight: 900 }}>Gioco non trovato</div>
          <a href="/home-orbita" style={linkStyle}>← Torna al planetario</a>
        </div>
      </div>
    );
  }

  const tipo = tipoDi(gioco);
  const col = gioco.colore;
  const icona = ICONE_GIOCHI[slug] ?? '✨';
  const iconaImg = IMMAGINI_GIOCHI[slug];
  const gratis = isGiocoGratis(slug);
  const fam = FAMIGLIE[gioco.famiglia];

  const avviaSessione = async () => {
    if (!hostName.trim()) { setError('Inserisci il nome del conduttore.'); return; }
    setError(''); setLoading(true);
    try {
      const res = await fetch('/api/home/sessions', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: hostName.trim(),
          selectedGames: [slug],
          ...(liveCode.trim() ? { liveCode: liveCode.trim() } : {}),
        }),
      });
      if (res.status === 402) { setError('Codice serata non valido, già usato o scaduto.'); setLoading(false); return; }
      if (!res.ok) throw new Error('Errore nella creazione della partita.');
      const s = await res.json() as { id: string; joinCode: string; hostToken?: string };
      if (s.hostToken) ricordaHostHome(s.id, s.hostToken);
      navigate(`/home-lobby/${s.joinCode}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore di rete.');
      setLoading(false);
    }
  };

  // Nomi Cose Città: apre il GIOCO ORIGINALE di Andrea, caricato così com'era
  // (client statico in public/nomicose/, stanze dal server /api/ncc-pop/*).
  // Navigazione a pagina intera: è un'app a sé, fuori dallo SPA.
  const apriNcc = () => {
    window.location.href = `${import.meta.env.BASE_URL}nomicose/index.html`;
  };

  // Buona la prima: apre il gioco statico (public/buona-la-prima/) a pagina intera,
  // fuori dallo SPA, esattamente come il lancio diretto di Nomi Cose Città.
  const apriStatico = () => {
    window.location.href = `${import.meta.env.BASE_URL}buona-la-prima/index.html`;
  };

  const CTA = (label: string, onClick: () => void, disabled = false) => (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        width: '100%', padding: '15px 20px', borderRadius: 16, border: 'none',
        background: disabled ? 'rgba(255,255,255,0.14)' : `linear-gradient(180deg, ${col}, ${scurisci(col, 0.72)})`,
        color: disabled ? 'rgba(255,255,255,0.5)' : '#0B0B1A',
        fontWeight: 900, fontSize: 18, letterSpacing: '-0.01em',
        cursor: disabled || loading ? 'default' : 'pointer',
        boxShadow: disabled ? 'none' : `0 10px 30px ${col}55`,
        fontFamily: "'Outfit',system-ui,sans-serif",
      }}
    >
      {loading ? 'Avvio…' : label}
    </button>
  );

  return (
    <div style={wrap(BG, col)}>
      {/* velo tinta-gioco sopra la pittura */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 1, background: `radial-gradient(circle at 50% 42%, ${col}22 0%, transparent 55%), linear-gradient(180deg, rgba(7,10,26,0.55), rgba(7,10,26,0.82))` }} />

      <a href="/home-orbita" style={{ ...linkStyle, position: 'absolute', top: 20, left: 22, zIndex: 5 }}>← Planetario</a>

      <div style={{ position: 'relative', zIndex: 3, width: 'min(92vw, 540px)', textAlign: 'center', color: '#EAF0FF', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        {/* bolla di vetro con icona */}
        <div
          style={{
            width: 132, height: 132, borderRadius: '50%',
            background: `radial-gradient(circle at 32% 26%, rgba(255,255,255,0.55), ${col} 44%, ${scurisci(col, 0.5)} 100%)`,
            boxShadow: `0 0 70px ${col}99, inset -10px -12px 28px rgba(0,0,0,0.4), inset 7px 9px 20px rgba(255,255,255,0.22)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 66, lineHeight: 1,
          }}
        >
          {iconaImg ? (
            <img
              src={iconaImg}
              alt=""
              style={{ width: '82%', height: '82%', borderRadius: '50%', objectFit: 'cover', filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.45))' }}
              onError={(e) => {
                const el = e.currentTarget as HTMLImageElement;
                el.outerHTML = `<span style="font-size:66px;line-height:1;filter:drop-shadow(0 2px 6px rgba(0,0,0,0.4))">${icona}</span>`;
              }}
            />
          ) : (
            <span style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.4))' }}>{icona}</span>
          )}
        </div>

        <span style={{
          padding: '3px 12px', borderRadius: 999, fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: gratis ? '#0b1f12' : '#2a1206', background: gratis ? '#53e08a' : '#f5c451',
        }}>{gratis ? 'Gratis' : 'Premium'}</span>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: col }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: col, boxShadow: `0 0 10px ${col}` }} />
          {fam.etichetta}
        </div>

        <div style={{ fontSize: 'clamp(30px, 6vw, 46px)', fontWeight: 900, letterSpacing: '-0.02em', lineHeight: 1.02 }}>
          {gioco.nome}
        </div>

        <div style={{ fontSize: 14.5, opacity: 0.72, maxWidth: 440, lineHeight: 1.4 }}>{gioco.perche}</div>

        <div style={{ fontSize: 13, opacity: 0.6, display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
          <span>🎛️</span>{COME_FUNZIONA[gioco.famiglia]}
        </div>

        {/* AZIONE per tipo */}
        <div style={{ width: '100%', marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tipo === 'home-session' && (
            <>
              <input
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                placeholder="Nome del conduttore"
                onKeyDown={(e) => { if (e.key === 'Enter') avviaSessione(); }}
                style={inputStyle}
              />
              {mostraCodice ? (
                <input
                  value={liveCode}
                  onChange={(e) => setLiveCode(e.target.value)}
                  placeholder="Codice serata (opzionale)"
                  style={inputStyle}
                />
              ) : (
                <button onClick={() => setMostraCodice(true)} style={{ background: 'none', border: 'none', color: 'rgba(234,240,255,0.5)', fontSize: 12.5, cursor: 'pointer', fontWeight: 700 }}>
                  + Ho un codice serata
                </button>
              )}
              {error && <div style={{ color: '#FCA5A5', fontSize: 13 }}>{error}</div>}
              {CTA('▶  Avvia partita', avviaSessione)}
            </>
          )}

          {tipo === 'ncc' && (
            <>
              <div style={{ fontSize: 13, opacity: 0.62 }}>Dieci secondi a testa, una lettera nuova ogni giro. I telefoni entrano col QR; giudice interno (vocabolario), senza costi AI.</div>
              {CTA('▶  Apri Nomi Cose Città', apriNcc)}
            </>
          )}

          {tipo === 'statico' && (
            <>
              <div style={{ fontSize: 13, opacity: 0.62 }}>Si gioca da soli sul proprio telefono: parte subito, con la classifica della giornata.</div>
              {CTA(`▶  Apri ${gioco.nome}`, apriStatico)}
            </>
          )}

          {tipo === 'wizard' && (
            <>
              <div style={{ fontSize: 13, opacity: 0.62 }}>Più giochi in una sola serata, con la scaletta dello show.</div>
              {CTA('Crea la serata', () => navigate('/home-setup'))}
            </>
          )}

          {tipo === 'gestione' && gioco.rotta && (
            <>
              <div style={{ fontSize: 13, opacity: 0.62 }}>Apri la regìa dedicata per avviare e gestire i tavoli.</div>
              {CTA(`Apri ${gioco.nome}`, () => navigate(gioco.rotta!))}
            </>
          )}

          {tipo === 'diretto' && gioco.rotta && (
            <>
              <div style={{ fontSize: 13, opacity: 0.62 }}>Un solo dispositivo: parte subito, si gioca a schermo.</div>
              {CTA(`Gioca · ${gioco.nome}`, () => navigate(gioco.rotta!))}
            </>
          )}

          {tipo === 'in-arrivo' && (
            <>
              <div style={{ display: 'inline-block', margin: '0 auto', padding: '6px 14px', borderRadius: 99, background: `${col}22`, border: `1px solid ${col}66`, color: col, fontSize: 12.5, fontWeight: 800, letterSpacing: '0.08em' }}>
                IN ARRIVO
              </div>
              {CTA('Non ancora disponibile', () => {}, true)}
              <a href="/home-orbita" style={{ ...linkStyle, marginTop: 2 }}>← Torna al planetario</a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function wrap(bg: string, col: string): React.CSSProperties {
  return {
    position: 'fixed', inset: 0, overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: `#070A1A url(${bg}) center / cover no-repeat`,
    fontFamily: "'Outfit', system-ui, sans-serif",
    // tinta usata solo come riferimento (il velo lo applica il componente)
    ['--col' as string]: col,
  };
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '13px 16px', borderRadius: 13,
  background: 'rgba(12,14,30,0.6)', border: '1.5px solid rgba(255,255,255,0.16)',
  color: '#EAF0FF', fontSize: 15.5, outline: 'none', textAlign: 'center',
  fontFamily: "'Outfit',system-ui,sans-serif",
};

const linkStyle: React.CSSProperties = {
  color: 'rgba(234,240,255,0.6)', textDecoration: 'none', fontSize: 13, fontWeight: 700,
};
