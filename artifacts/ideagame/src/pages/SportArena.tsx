/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { ArrowLeft, Trophy, X } from 'lucide-react';

/* ─── Sport Arena — hub degli sport 3D ────────────────────────────────────────
   Stile "arcade pulito" (rif. Nintendo Switch Sports): parco sportivo chiaro e
   allegro, tessere colorate grandi con pittogramma pulito (niente emoji, niente
   monogrammi), tipografia netta, una schermata sola senza scroll, micro-entrata
   scaglionata. I 6 sotto-giochi Three.js restano INCAPSULATI as-is (serviti da
   /sport-arena/giochi/<id>/ in un iframe a tutto schermo). Classifiche via API
   del monorepo (/api/sport-arena/*). Ricetta look 3D: public/sport-arena/RECIPE-ARCADE.md. */

const BASE = (import.meta.env.BASE_URL as string) || '/';
const API = BASE.replace(/\/$/, '') + '/api/sport-arena';
const GIOCHI_BASE = BASE.replace(/\/$/, '') + '/sport-arena/giochi';

type Gioco = { id: string; nome: string; disciplina: string; c1: string; c2: string };

/* Stesso ordine/elenco del server (GIOCHI_VALIDI). Ogni sport ha il suo colore vivo. */
const GIOCHI: Gioco[] = [
  { id: 'padel', nome: 'Padel', disciplina: 'Racchetta', c1: '#2dd4bf', c2: '#0d9488' },
  { id: 'calcio', nome: 'Calcio', disciplina: 'Tiro', c1: '#4ade80', c2: '#15a34a' },
  { id: 'basket', nome: 'Basket', disciplina: 'Canestro', c1: '#fb923c', c2: '#ea6a1e' },
  { id: 'nuoto', nome: 'Nuoto', disciplina: 'Vasca', c1: '#38bdf8', c2: '#0a84d6' },
  { id: 'equitazione', nome: 'Equitazione', disciplina: 'Galoppo', c1: '#f4b858', c2: '#c07a1e' },
  { id: 'ostacoli', nome: 'Corsa a ostacoli', disciplina: 'Velocità', c1: '#c084fc', c2: '#8b3fe0' },
];

type RigaClassifica = { nome: string; vittorie: number };

/* Pittogrammi puliti, uno per sport: linee semplici, leggibili a colpo d'occhio.
   Contenuto reale (racchetta, pallone, canestro…), non icone criptiche. */
function Pittogramma({ id }: { id: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (id) {
    case 'padel':
      return (<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><ellipse cx="15" cy="12" rx="8" ry="9" {...p} /><path d="M12 9.5h6M11 13h8M13 16.5h4" {...p} /><path d="M12.5 20.5 10 29M18 20.5 20.5 29" {...p} /></svg>);
    case 'calcio':
      return (<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><circle cx="16" cy="16" r="11" {...p} /><path d="M16 9.5l4.5 3.3-1.7 5.3h-5.6l-1.7-5.3z" {...p} /><path d="M16 5v4.5M25.5 13l-4 1M22.3 24l-3.3-3.4M9.7 24l3.3-3.4M6.5 13l4 1" {...p} /></svg>);
    case 'basket':
      return (<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><circle cx="16" cy="16" r="11" {...p} /><path d="M5 16h22M16 5v22M8 8c4 3.6 4 12.4 0 16M24 8c-4 3.6-4 12.4 0 16" {...p} /></svg>);
    case 'nuoto':
      return (<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><circle cx="21" cy="9" r="2.6" {...p} /><path d="M5 17c3-2.2 5-2.2 8 0M7 13l7 2.5 3-3 5 1.5" {...p} /><path d="M3 24c2.2-2 4.4-2 6.6 0 2.2 2 4.4 2 6.6 0 2.2-2 4.4-2 6.6 0 1.4 1.3 2.8 1.7 4.2 1.3" {...p} /></svg>);
    case 'equitazione':
      return (<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M8 27c-1-5 .5-9 4-11l-2-4 4 1.5 2-3.5 1.5 4c3 .5 5 2.5 5.5 6l1.5 4.5" {...p} /><path d="M10 12l-3-2M14.5 9.2l-1-3.2" {...p} /><circle cx="17.5" cy="10.5" r="0.6" fill="currentColor" stroke="none" /></svg>);
    case 'ostacoli':
      return (<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M5 12h22M5 18h22" {...p} /><path d="M8 10v15M24 10v15M13 12v6M19 12v6" {...p} /></svg>);
    default:
      return null;
  }
}

export default function SportArena() {
  const [, navigate] = useLocation();
  const [giocoAperto, setGiocoAperto] = useState<string | null>(null);
  const [classificaAperta, setClassificaAperta] = useState(false);

  // Blocca lo scroll del body finché la pagina è montata (una schermata, no scroll).
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  if (giocoAperto) {
    return (
      <div style={styles.iframeWrap}>
        <iframe
          title={giocoAperto}
          src={`${GIOCHI_BASE}/${giocoAperto}/index.html`}
          style={styles.iframe}
          allow="accelerometer; gyroscope; fullscreen; autoplay"
        />
        <button
          type="button"
          onClick={() => setGiocoAperto(null)}
          style={styles.esci}
          aria-label="Esci dal gioco"
        >
          <ArrowLeft size={18} /> Esci
        </button>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <style>{CSS}</style>
      <header style={styles.header}>
        <button type="button" onClick={() => navigate('/home-orbita')} style={styles.backLink} aria-label="Torna alla home">
          <ArrowLeft size={18} />
        </button>
        <div style={{ flex: 1 }}>
          <h1 style={styles.title}>Sport Arena</h1>
          <p style={styles.sub}>Sei sport in 3D. Vinci e scala la classifica.</p>
        </div>
        <button type="button" onClick={() => setClassificaAperta(true)} style={styles.classificaBtn}>
          <Trophy size={16} /> Classifiche
        </button>
      </header>

      <div style={styles.griglia}>
        {GIOCHI.map((g, i) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGiocoAperto(g.id)}
            className="arena-card"
            style={{
              ...styles.card,
              background: `linear-gradient(155deg, ${g.c1} 0%, ${g.c2} 100%)`,
              boxShadow: `0 14px 28px -14px ${g.c2}cc`,
              animationDelay: `${i * 65}ms`,
            }}
          >
            <span style={styles.badge} aria-hidden="true"><Pittogramma id={g.id} /></span>
            <span style={styles.cardTesto}>
              <span style={styles.cardNome}>{g.nome}</span>
              <span style={styles.cardDisc}>{g.disciplina}</span>
            </span>
          </button>
        ))}
      </div>

      {classificaAperta && <ClassificaOverlay onClose={() => setClassificaAperta(false)} />}
    </div>
  );
}

function ClassificaOverlay({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<string>('generale');
  const [righe, setRighe] = useState<RigaClassifica[] | null>(null);
  const [errore, setErrore] = useState(false);
  const annulla = useRef(false);

  useEffect(() => {
    annulla.current = false;
    setRighe(null);
    setErrore(false);
    const url = tab === 'generale' ? `${API}/classifica-generale` : `${API}/classifica/${tab}`;
    fetch(url)
      .then((r) => r.json())
      .then((d) => { if (!annulla.current) setRighe(Array.isArray(d.classifica) ? d.classifica : []); })
      .catch(() => { if (!annulla.current) setErrore(true); });
    return () => { annulla.current = true; };
  }, [tab]);

  return (
    <div style={styles.overlay} role="dialog" aria-label="Classifiche">
      <div style={styles.pannello}>
        <div style={styles.pannelloTop}>
          <h2 style={styles.pannelloTitolo}>Classifiche</h2>
          <button type="button" onClick={onClose} style={styles.chiudi} aria-label="Chiudi"><X size={18} /></button>
        </div>
        <div style={styles.tabs}>
          <button type="button" onClick={() => setTab('generale')} style={tabStyle(tab === 'generale')}>Generale</button>
          {GIOCHI.map((g) => (
            <button key={g.id} type="button" onClick={() => setTab(g.id)} style={tabStyle(tab === g.id)}>{g.nome}</button>
          ))}
        </div>
        <div style={styles.lista}>
          {errore && <p style={styles.vuoto}>Classifica non disponibile.</p>}
          {!errore && righe === null && <p style={styles.vuoto}>Caricamento…</p>}
          {!errore && righe !== null && righe.length === 0 && <p style={styles.vuoto}>Ancora nessuna vittoria.</p>}
          {!errore && righe !== null && righe.map((r, i) => (
            <div key={r.nome} style={styles.riga}>
              <span style={styles.pos}>{i + 1}</span>
              <span style={styles.nome}>{r.nome}</span>
              <span style={styles.vittorie}>{r.vittorie}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function tabStyle(attiva: boolean): React.CSSProperties {
  return {
    padding: '8px 14px',
    minHeight: 44,
    borderRadius: 999,
    border: attiva ? '1px solid transparent' : '1px solid rgba(11,42,58,.14)',
    background: attiva ? '#0e8bb0' : '#fff',
    color: attiva ? '#fff' : 'rgba(11,42,58,.7)',
    fontWeight: 700,
    fontSize: 13,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  };
}

/* Entrata scaglionata delle tessere; rispetta "riduci movimento". */
const CSS = `
@keyframes arenaIn { from { opacity: 0; transform: translateY(16px) scale(.97); } to { opacity: 1; transform: none; } }
.arena-card { opacity: 0; animation: arenaIn .5s cubic-bezier(.16,1,.3,1) both; transition: transform .14s cubic-bezier(.34,1.56,.64,1), filter .14s ease; }
.arena-card:hover { transform: translateY(-3px); filter: brightness(1.04); }
.arena-card:active { transform: scale(.97); }
@media (prefers-reduced-motion: reduce) { .arena-card { animation: none; opacity: 1; } }
`;

const INK = '#0b2a3a';

const styles: Record<string, React.CSSProperties> = {
  page: {
    position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column',
    background: 'radial-gradient(130% 100% at 50% -10%, #d6efff 0%, #eef8ff 46%, #f6fbff 100%)',
    color: INK, fontFamily: "'Outfit', system-ui, sans-serif",
    padding: 'max(16px, env(safe-area-inset-top)) 16px 16px', gap: 16, overflow: 'hidden',
  },
  header: { display: 'flex', alignItems: 'center', gap: 12 },
  backLink: {
    width: 44, height: 44, borderRadius: 14, border: '1px solid rgba(11,42,58,.1)',
    background: '#fff', color: INK, display: 'grid', placeItems: 'center', cursor: 'pointer',
    boxShadow: '0 6px 16px -10px rgba(11,42,58,.5)',
  },
  title: { margin: 0, fontSize: 'clamp(26px,5vw,40px)', fontWeight: 900, letterSpacing: '-.02em', color: INK },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'rgba(11,42,58,.55)', fontWeight: 600 },
  classificaBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 16px',
    borderRadius: 999, border: 'none', background: '#0e8bb0',
    color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer',
    boxShadow: '0 10px 22px -12px rgba(14,139,176,.9)',
  },
  griglia: {
    flex: 1, display: 'grid', gap: 12, minHeight: 0,
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gridAutoRows: '1fr', alignContent: 'stretch',
  },
  card: {
    position: 'relative', display: 'flex', flexDirection: 'column',
    alignItems: 'flex-start', justifyContent: 'space-between',
    gap: 12, padding: 18, borderRadius: 22, border: 'none',
    color: '#fff', cursor: 'pointer', textAlign: 'left', minHeight: 118, overflow: 'hidden',
  },
  badge: {
    width: 48, height: 48, borderRadius: 15, display: 'grid', placeItems: 'center',
    background: 'rgba(255,255,255,.22)', color: '#fff',
    border: '1px solid rgba(255,255,255,.35)', backdropFilter: 'blur(2px)',
  },
  cardTesto: { display: 'flex', flexDirection: 'column', gap: 3 },
  cardNome: { fontSize: 'clamp(17px,2.4vw,21px)', fontWeight: 900, lineHeight: 1.08, letterSpacing: '-.01em', textShadow: '0 1px 8px rgba(0,0,0,.12)' },
  cardDisc: { fontSize: 11, color: 'rgba(255,255,255,.85)', textTransform: 'uppercase', letterSpacing: '.12em', fontWeight: 700 },

  iframeWrap: { position: 'fixed', inset: 0, background: '#000' },
  iframe: { width: '100%', height: '100%', border: 0, display: 'block' },
  esci: {
    position: 'fixed', top: 'max(12px, env(safe-area-inset-top))', right: 12, zIndex: 10,
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 16px',
    borderRadius: 999, border: '1px solid rgba(11,42,58,.12)', background: 'rgba(255,255,255,.88)',
    backdropFilter: 'blur(6px)', color: INK, fontWeight: 800, fontSize: 14, cursor: 'pointer',
  },

  overlay: {
    position: 'fixed', inset: 0, zIndex: 20, display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    background: 'rgba(11,42,58,.32)', backdropFilter: 'blur(3px)', padding: 12,
  },
  pannello: {
    width: 'min(560px, 100%)', maxHeight: '82vh', display: 'flex', flexDirection: 'column',
    background: '#fff', border: '1px solid rgba(11,42,58,.08)', borderRadius: 22, padding: 16, gap: 12,
    fontFamily: "'Outfit', system-ui, sans-serif", boxShadow: '0 -10px 40px -16px rgba(11,42,58,.5)',
  },
  pannelloTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  pannelloTitolo: { margin: 0, fontSize: 20, fontWeight: 900, color: INK },
  chiudi: {
    width: 44, height: 44, borderRadius: 14, border: '1px solid rgba(11,42,58,.12)',
    background: '#fff', color: INK, display: 'grid', placeItems: 'center', cursor: 'pointer',
  },
  tabs: { display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 },
  lista: { overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 80 },
  vuoto: { color: 'rgba(11,42,58,.5)', fontSize: 14, textAlign: 'center', padding: '24px 0', fontWeight: 600 },
  riga: {
    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14,
    background: 'rgba(11,42,58,.04)',
  },
  pos: { width: 24, textAlign: 'center', fontWeight: 900, color: '#e8920a' },
  nome: { flex: 1, fontWeight: 700, color: INK },
  vittorie: { fontWeight: 900, fontSize: 18, color: INK },
};
