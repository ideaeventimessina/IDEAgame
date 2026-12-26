/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * LockdownMasterConsole — la REGÌA di Lockdown sul telefono del Master.
 * Tutti i comandi che prima stavano sulla TV (avvio, prossima stanza, via alla sfida,
 * assegnazione premi/multe per giocatore, risoluzione voti, colpo di scena, accusa spia,
 * fine) vivono qui: la TV resta un display quasi senza input, i telefoni gestiscono tutto.
 * Chiama gli stessi endpoint /lockdown/<azione> del vecchio pannello TV.
 * Stile fedele al design book: petrolio + oro + crema, serif per i titoli, facce del cast.
 */
import { useState, useRef, useLayoutEffect } from 'react';

// Auto-shrink: scala TUTTA la console perché entri in UNA schermata senza scroll
// (regola ferrea "una schermata"). Palco a dimensione naturale + transform:scale,
// con l'altezza di layout ridotta di pari passo così la pagina non scrolla mai.
function FitColumn({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState<{ scale: number; h: number | null }>({ scale: 1, h: null });
  useLayoutEffect(() => {
    const measure = () => {
      if (!outer.current || !inner.current) return;
      const top = outer.current.getBoundingClientRect().top;
      const avail = Math.max(120, window.innerHeight - top - 14);
      const need = inner.current.scrollHeight;
      const scale = need > avail && need > 0 ? Math.max(0.46, avail / need) : 1;
      setDims({ scale, h: Math.ceil(need * scale) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (inner.current) ro.observe(inner.current);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('orientationchange', measure); };
  }, []);
  return (
    <div ref={outer} style={{ width: '100%', height: dims.h ?? undefined, overflow: 'hidden' }}>
      <div ref={inner} style={{ width: '100%', transformOrigin: 'top center', transform: dims.scale < 1 ? `scale(${dims.scale})` : undefined }}>
        {children}
      </div>
    </div>
  );
}

// ── Palette del book ─────────────────────────────────────────────────────────
const GOLD = '#E2BD77';
const GOLD_HI = '#F0D9A0';
const CREAM = '#F5E9D3';
const MUTED = '#B8CBC5';
const INK = '#0B2528';
const PURPLE = '#A78BFA';
const SERIF = '"Baskerville Lockdown", Baskerville, Georgia, serif';
// I ritratti scontornati del cast stanno in public/lockdown/design/cast/head/<ruolo>.png
const CAST_IDS = new Set(['cuoco','prostituta','maestra','politico','influencer','attore','cantante','figlio_di_papa','dottore','cinefilo','master']);
const PRIZE = 50, PENALTY = 100, STEP = 25;

interface ConsolePlayer { id: string; nickname: string; lockEuro: number; characterId?: string | null; isBroke?: boolean; avatarColor?: string; avatarUrl?: string | null; }
interface ConsoleLS {
  phase: string;
  players: ConsolePlayer[];
  masterBalance: number;
  currentRoomId: string | null;
  currentChallenge?: { rollCount?: number;[k: string]: unknown } | null;
  votes?: Record<string, string>;
  tvView?: 'mappa' | 'classifica' | null;
  marketOpen?: boolean;
}
interface Props {
  ls: ConsoleLS;
  busy?: boolean;
  subjective: boolean;
  post: (path: string, body?: Record<string, unknown>) => void | Promise<unknown>;
}

function Face({ p, size = 40 }: { p: ConsolePlayer; size?: number }) {
  const cid = p.characterId ?? '';
  const st: React.CSSProperties = {
    width: size, height: size, borderRadius: '50%', flex: `0 0 ${size}px`,
    backgroundSize: 'cover', backgroundPosition: 'center top',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 800, fontSize: Math.round(size * 0.34), color: INK,
    boxShadow: `inset 0 0 0 1.5px ${GOLD}66`,
  };
  if (p.avatarUrl) st.backgroundImage = `url(${p.avatarUrl})`;
  else if (CAST_IDS.has(cid)) st.backgroundImage = `url(/lockdown/design/cast/head/${cid}.png)`;
  else st.background = p.avatarColor || '#2a3b3d';
  const initials = !p.avatarUrl && !CAST_IDS.has(cid);
  return <span style={st}>{initials ? p.nickname.slice(0, 2).toUpperCase() : ''}</span>;
}

export default function LockdownMasterConsole({ ls, busy, subjective, post }: Props) {
  const [winnerSel, setWinnerSel] = useState<Record<string, boolean>>({});
  const [accuseOpen, setAccuseOpen] = useState(false);
  const [accuserId, setAccuserId] = useState('');
  const [suspectId, setSuspectId] = useState('');

  // I concorrenti: tutti tranne il Master (il conduttore non si premia né si accusa).
  const players = (ls.players ?? []).filter(p => p.characterId !== 'master');
  const totalVotes = Object.keys(ls.votes ?? {}).length;

  const wrap: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8, width: '100%' };
  const card: React.CSSProperties = { background: 'rgba(6,24,26,0.55)', border: `1px solid ${GOLD}2e`, borderRadius: 14, padding: 9, backdropFilter: 'blur(2px)' };
  const big = (bg: string, color = CREAM): React.CSSProperties => ({
    borderRadius: 14, padding: '11px 10px', fontSize: 15, fontWeight: 700, letterSpacing: '.01em', color, background: bg,
    border: 'none', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.5 : 1, minHeight: 46,
  });
  const gold = (): React.CSSProperties => ({ ...big(GOLD, INK), fontWeight: 800 });
  const secondary = (): React.CSSProperties => ({ ...big('#153D40', CREAM), boxShadow: 'inset 0 0 0 1px #78918a66' });
  const chip = (bg: string, color = CREAM): React.CSSProperties => ({
    borderRadius: 10, padding: '8px 4px', flex: 1, minWidth: 0, minHeight: 40, fontSize: 13, fontWeight: 800,
    color, background: bg, border: 'none', cursor: busy ? 'default' : 'pointer',
  });
  const kick: React.CSSProperties = { fontSize: 11, letterSpacing: '.22em', textTransform: 'uppercase', color: GOLD, fontWeight: 700 };

  // Testata del book: brand serif a sinistra, Cassa del Master a destra.
  const header = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 2 }}>
      <span style={{ fontFamily: SERIF, color: GOLD, fontSize: 22, fontWeight: 700, letterSpacing: '.02em' }}>LOCKDOWN</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 50, border: `1.5px solid ${GOLD}`, color: GOLD_HI, fontWeight: 800, fontSize: 14 }}>
        🎩 {ls.masterBalance} <span style={{ opacity: .8, fontWeight: 600 }}>L€</span>
      </span>
    </div>
  );

  // ── ROLES: assegna/entra ──
  if (ls.phase === 'roles') {
    return (
      <div style={wrap}>
        {header}
        <div style={{ margin: '2px 0 2px' }}>
          <div style={kick}>Regìa · Master</div>
          <div style={{ fontFamily: SERIF, color: CREAM, fontSize: 30, lineHeight: 1.05, fontWeight: 700 }}>Tutto pronto.</div>
        </div>
        <div style={{ ...card, color: MUTED, fontSize: 14 }}>Ruoli assegnati. Quando i concorrenti sono pronti, apri la prima stanza: comandi tu da qui, la TV mostra soltanto.</div>
        <button disabled={busy || players.length === 0} onClick={() => void post('next-room')} style={gold()}>🚪 Apri la prima stanza</button>
      </div>
    );
  }

  // ── CONSOLE COMPLETA ──
  return (
    <FitColumn>
    <div style={wrap}>
      {header}
      <div style={kick}>Regìa · comandi di gioco</div>

      {/* Guida: cosa deve fare il Master ADESSO (cambia per fase). La TV resta solo informativa. */}
      {(() => {
        const g =
          ls.phase === 'room_intro' ? 'Presenta la stanza ai concorrenti, poi premi ⚡ Via alla sfida.'
          : ls.phase === 'challenge' ? (ls.currentRoomId === 'palestra'
              ? 'Palestra: lancia i dadi (max 3), poi assegna il premio.'
              : subjective
                ? 'I concorrenti si esibiscono. Guarda le prove; quando hanno finito premi ✅ Assegna dai voti.'
                : 'I concorrenti rispondono dal telefono. Allo scadere del tempo premi ✅ Risolvi.')
          : ls.phase === 'result' ? 'Stanza chiusa. Premi ▶︎ Prossima stanza per proseguire.'
          : ls.phase === 'dpcm' ? 'Colpo di scena lanciato. Quando vuoi, riprendi con ▶︎ Prossima stanza.'
          : ls.phase === 'accuse' ? 'Accusa in corso: il verdetto appare sulla TV.'
          : 'Comandi tu la serata da qui. La TV mostra soltanto.';
        return (
          <div style={{ ...card, borderLeft: `3px solid ${GOLD}`, color: CREAM, fontSize: 13.5, lineHeight: 1.4, margin: '2px 0' }}>
            <b style={{ color: GOLD }}>Adesso: </b>{g}
          </div>
        );
      })()}

      {/* Avanzamento + risoluzione */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button disabled={busy} onClick={() => void post('next-room')} style={secondary()}>▶︎ Prossima stanza</button>
        <button disabled={busy} onClick={() => void post('start-challenge')} style={gold()}>⚡ Via alla sfida</button>
        {ls.currentRoomId === 'palestra' ? (
          <button disabled={busy || (ls.currentChallenge?.rollCount ?? 0) >= 3} onClick={() => void post('roll-dice')} style={big('#1c6a5e', '#d5fff6')}>
            🎲 Lancia i dadi ({ls.currentChallenge?.rollCount ?? 0}/3)
          </button>
        ) : subjective ? (
          <button disabled={busy || totalVotes === 0} onClick={() => void post('resolve-votes')} style={big('#1c6a5e', '#d5fff6')}>
            ✅ Assegna dai voti{totalVotes > 0 ? ` (${totalVotes})` : ''}
          </button>
        ) : (
          <button disabled={busy} onClick={() => void post('resolve-objective')} style={big('#1c6a5e', '#d5fff6')}>✅ Risolvi (auto)</button>
        )}
        <button disabled={busy} onClick={() => { const awards = Object.keys(winnerSel).filter(id => winnerSel[id]).map(id => ({ playerId: id, amount: PRIZE })); void Promise.resolve(post('resolve-challenge', { awards })).then(() => setWinnerSel({})); }}
          style={big('rgba(28,106,94,0.3)', CREAM)}>🏆 Assegna a mano</button>
        <button disabled={busy} onClick={() => void post('dpcm')} style={big(`${PURPLE}26`, CREAM)}>📜 Colpo di scena</button>
        <button disabled={busy} onClick={() => setAccuseOpen(o => !o)} style={secondary()}>🕵️ Accusa spia</button>
      </div>

      {/* Mercato dei personaggi: apre/chiude; i concorrenti vendono e comprano dal telefono */}
      <button disabled={busy} onClick={() => void post('market', { open: !ls.marketOpen })}
        style={ls.marketOpen ? gold() : big('#2a1c3e', '#e9d9ff')}>
        {ls.marketOpen ? '🔒 Chiudi il mercato' : '🛒 Apri il mercato dei personaggi'}
      </button>

      {/* Pilota la TV: mappa / classifica / torna al gioco (solo display) */}
      <div style={kick}>Sulla TV</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <button disabled={busy} onClick={() => void post('tv-view', { view: ls.tvView === 'mappa' ? null : 'mappa' })}
          style={ls.tvView === 'mappa' ? gold() : secondary()}>🗺️ Mappa</button>
        <button disabled={busy} onClick={() => void post('tv-view', { view: ls.tvView === 'classifica' ? null : 'classifica' })}
          style={ls.tvView === 'classifica' ? gold() : secondary()}>🏆 Classifica</button>
        <button disabled={busy || !ls.tvView} onClick={() => void post('tv-view', { view: null })}
          style={secondary()}>▶︎ Gioco</button>
      </div>

      {/* Accusa */}
      {accuseOpen && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={kick}>Accusatore</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {players.map(p => (
              <button key={p.id} onClick={() => setAccuserId(p.id)} style={chip(accuserId === p.id ? PURPLE : '#153D40', accuserId === p.id ? '#000' : CREAM)}>{p.nickname}</button>
            ))}
          </div>
          <div style={kick}>Sospetto</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {players.filter(p => p.id !== accuserId).map(p => (
              <button key={p.id} onClick={() => setSuspectId(p.id)} style={chip(suspectId === p.id ? '#f87171' : '#153D40', suspectId === p.id ? '#000' : CREAM)}>{p.nickname}</button>
            ))}
          </div>
          <button disabled={busy || !accuserId || !suspectId}
            onClick={() => { void Promise.resolve(post('accuse', { accuserId, suspectId })).then(() => { setAccuseOpen(false); setAccuserId(''); setSuspectId(''); }); }}
            style={gold()}>🕵️ Conferma accusa</button>
        </div>
      )}

      {/* Giocatori: facce del cast + premi/multe/vincitore */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {players.map(pl => {
          const broke = pl.isBroke ?? pl.lockEuro <= 0;
          const isWinner = !!winnerSel[pl.id];
          return (
            <div key={pl.id} style={card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Face p={pl} size={32} />
                <span style={{ fontWeight: 700, color: CREAM, flex: 1, fontSize: 15 }}>{pl.nickname}</span>
                <span style={{ fontWeight: 800, color: broke ? '#f87171' : GOLD_HI }}>{pl.lockEuro} <span style={{ fontSize: 12, opacity: .8 }}>L€</span></span>
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: PRIZE })} style={chip(`${GOLD}26`, GOLD_HI)}>+{PRIZE}</button>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: -PENALTY })} style={chip('rgba(248,113,113,0.18)', '#f87171')}>−{PENALTY}</button>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: STEP })} style={chip('#153D40')}>+{STEP}</button>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: -STEP })} style={chip('#153D40')}>−{STEP}</button>
                <button disabled={busy} title="Penalità" onClick={() => void post('multa', { playerId: pl.id })} style={chip('rgba(248,113,113,0.14)', '#f87171')}>🚨</button>
                <button title="Vincitore sfida" onClick={() => setWinnerSel(s => ({ ...s, [pl.id]: !s[pl.id] }))} style={chip(isWinner ? GOLD : '#153D40', isWinner ? INK : CREAM)}>🏆</button>
              </div>
            </div>
          );
        })}
      </div>

      <button disabled={busy} onClick={() => void post('end')} style={big('rgba(248,113,113,0.18)', '#fca5a5')}>🏁 Fine partita</button>
    </div>
    </FitColumn>
  );
}
