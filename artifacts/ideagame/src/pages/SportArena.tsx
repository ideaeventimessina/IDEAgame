/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { ArrowLeft, Trophy, X } from 'lucide-react';

/* ─── Sport Arena — hub degli sport 3D ────────────────────────────────────────
   Primo milestone dell'import dal repo "padel": i 6 sotto-giochi Three.js sono
   INCAPSULATI as-is (serviti statici da /sport-arena/giochi/<id>/ e aperti in un
   iframe a tutto schermo). Le classifiche passano dall'API del monorepo
   (/api/sport-arena/*). La grafica definitiva è dell'ingegnere capo: qui solo
   struttura pulita, segnaposto sobri (niente emoji-contenuto), una schermata
   sola senza scroll.  ART: ../../ART.md (palette/tipografia). */

const BASE = (import.meta.env.BASE_URL as string) || '/';
const API = BASE.replace(/\/$/, '') + '/api/sport-arena';
const GIOCHI_BASE = BASE.replace(/\/$/, '') + '/sport-arena/giochi';

type Gioco = { id: string; nome: string; disciplina: string };

/* Stesso ordine/elenco del server (GIOCHI_VALIDI). */
const GIOCHI: Gioco[] = [
  { id: 'padel', nome: 'Padel', disciplina: 'Racchetta' },
  { id: 'calcio', nome: 'Calcio', disciplina: 'Tiro' },
  { id: 'basket', nome: 'Basket', disciplina: 'Canestro' },
  { id: 'nuoto', nome: 'Nuoto', disciplina: 'Vasca' },
  { id: 'equitazione', nome: 'Equitazione', disciplina: 'Galoppo' },
  { id: 'ostacoli', nome: 'Corsa a ostacoli', disciplina: 'Velocità' },
];

type RigaClassifica = { nome: string; vittorie: number };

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
          src={`${GIOCHI_BASE}/${giocoAperto}/`}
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
      <header style={styles.header}>
        <button type="button" onClick={() => navigate('/home-v4')} style={styles.backLink} aria-label="Torna alla home">
          <ArrowLeft size={16} />
        </button>
        <div style={{ flex: 1 }}>
          <h1 style={styles.title}>Sport Arena</h1>
          <p style={styles.sub}>Sei sport in 3D. Vinci e scali la classifica.</p>
        </div>
        <button type="button" onClick={() => setClassificaAperta(true)} style={styles.classificaBtn}>
          <Trophy size={16} /> Classifiche
        </button>
      </header>

      <div style={styles.griglia}>
        {GIOCHI.map((g) => (
          <button key={g.id} type="button" onClick={() => setGiocoAperto(g.id)} style={styles.card}>
            <span style={styles.segnaposto} aria-hidden="true">{g.nome.charAt(0)}</span>
            <span style={styles.cardNome}>{g.nome}</span>
            <span style={styles.cardDisc}>{g.disciplina}</span>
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
    border: '1px solid rgba(255,255,255,.14)',
    background: attiva ? '#34D399' : 'transparent',
    color: attiva ? '#04140d' : 'rgba(255,255,255,.72)',
    fontWeight: 700,
    fontSize: 13,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  };
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column',
    background: 'radial-gradient(120% 90% at 50% 0%, #0f3d2e 0%, #050d0a 70%)',
    color: '#fff', fontFamily: "'Outfit', system-ui, sans-serif",
    padding: 'max(16px, env(safe-area-inset-top)) 16px 16px', gap: 16, overflow: 'hidden',
  },
  header: { display: 'flex', alignItems: 'center', gap: 12 },
  backLink: {
    width: 44, height: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,.14)',
    background: 'rgba(255,255,255,.05)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer',
  },
  title: { margin: 0, fontSize: 'clamp(26px,5vw,40px)', fontWeight: 900, letterSpacing: '-.02em' },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'rgba(255,255,255,.55)' },
  classificaBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 14px',
    borderRadius: 12, border: '1px solid rgba(52,211,153,.4)', background: 'rgba(52,211,153,.12)',
    color: '#6EE7B7', fontWeight: 700, fontSize: 13, cursor: 'pointer',
  },
  griglia: {
    flex: 1, display: 'grid', gap: 12, minHeight: 0,
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gridAutoRows: '1fr', alignContent: 'stretch',
  },
  card: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'space-between',
    gap: 10, padding: 16, borderRadius: 18, border: '1px solid rgba(255,255,255,.1)',
    background: 'linear-gradient(160deg, rgba(255,255,255,.08), rgba(255,255,255,.02))',
    color: '#fff', cursor: 'pointer', textAlign: 'left', minHeight: 110,
  },
  segnaposto: {
    width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center',
    background: 'rgba(52,211,153,.16)', color: '#6EE7B7', fontWeight: 900, fontSize: 20,
    border: '1px solid rgba(52,211,153,.3)',
  },
  cardNome: { fontSize: 'clamp(16px,2.4vw,20px)', fontWeight: 800, lineHeight: 1.1 },
  cardDisc: { fontSize: 12, color: 'rgba(255,255,255,.5)', textTransform: 'uppercase', letterSpacing: '.12em' },

  iframeWrap: { position: 'fixed', inset: 0, background: '#000' },
  iframe: { width: '100%', height: '100%', border: 0, display: 'block' },
  esci: {
    position: 'fixed', top: 'max(12px, env(safe-area-inset-top))', right: 12, zIndex: 10,
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 16px',
    borderRadius: 999, border: '1px solid rgba(255,255,255,.2)', background: 'rgba(5,13,10,.72)',
    backdropFilter: 'blur(6px)', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer',
  },

  overlay: {
    position: 'fixed', inset: 0, zIndex: 20, display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    background: 'rgba(3,8,6,.6)', backdropFilter: 'blur(3px)', padding: 12,
  },
  pannello: {
    width: 'min(560px, 100%)', maxHeight: '82vh', display: 'flex', flexDirection: 'column',
    background: '#071a12', border: '1px solid rgba(255,255,255,.12)', borderRadius: 20, padding: 16, gap: 12,
    fontFamily: "'Outfit', system-ui, sans-serif",
  },
  pannelloTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  pannelloTitolo: { margin: 0, fontSize: 20, fontWeight: 900 },
  chiudi: {
    width: 44, height: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,.14)',
    background: 'transparent', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer',
  },
  tabs: { display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 },
  lista: { overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 80 },
  vuoto: { color: 'rgba(255,255,255,.5)', fontSize: 14, textAlign: 'center', padding: '24px 0' },
  riga: {
    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12,
    background: 'rgba(255,255,255,.04)',
  },
  pos: { width: 24, textAlign: 'center', fontWeight: 900, color: '#FCD34D' },
  nome: { flex: 1, fontWeight: 600 },
  vittorie: { fontWeight: 900, fontSize: 18 },
};
