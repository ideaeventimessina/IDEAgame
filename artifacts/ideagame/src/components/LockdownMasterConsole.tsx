/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * LockdownMasterConsole — la REGÌA di Lockdown sul telefono del Master.
 * Tutti i comandi che prima stavano sulla TV (avvio, prossima stanza, via alla sfida,
 * assegnazione premi/multe per giocatore, risoluzione voti, colpo di scena, accusa spia,
 * fine) vivono qui: la TV resta un display quasi senza input, i telefoni gestiscono tutto.
 * Chiama gli stessi endpoint /lockdown/<azione> del vecchio pannello TV.
 */
import { useState } from 'react';

const GOLD = '#F5B642';
const PURPLE = '#A78BFA';
const PRIZE = 50, PENALTY = 100, STEP = 25;

interface ConsolePlayer { id: string; nickname: string; lockEuro: number; characterId?: string | null; isBroke?: boolean; }
interface ConsoleLS {
  phase: string;
  players: ConsolePlayer[];
  masterBalance: number;
  currentRoomId: string | null;
  votes?: Record<string, string>;
}
interface Props {
  ls: ConsoleLS;
  busy?: boolean;
  subjective: boolean;
  post: (path: string, body?: Record<string, unknown>) => void | Promise<unknown>;
}

export default function LockdownMasterConsole({ ls, busy, subjective, post }: Props) {
  const [winnerSel, setWinnerSel] = useState<Record<string, boolean>>({});
  const [accuseOpen, setAccuseOpen] = useState(false);
  const [accuserId, setAccuserId] = useState('');
  const [suspectId, setSuspectId] = useState('');

  // I concorrenti: tutti tranne il Master (il conduttore non si premia né si accusa).
  const players = (ls.players ?? []).filter(p => p.characterId !== 'master');
  const totalVotes = Object.keys(ls.votes ?? {}).length;

  const wrap: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, width: '100%' };
  const card: React.CSSProperties = { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 12 };
  const big = (bg: string, color = '#fff'): React.CSSProperties => ({
    borderRadius: 14, padding: '14px 10px', fontSize: 16, fontWeight: 900, color, background: bg,
    border: 'none', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.5 : 1, minHeight: 50,
  });
  const chip = (bg: string, color = '#fff'): React.CSSProperties => ({
    borderRadius: 10, padding: '10px 10px', minWidth: 46, minHeight: 44, fontSize: 14, fontWeight: 900,
    color, background: bg, border: 'none', cursor: busy ? 'default' : 'pointer',
  });

  // ── ROLES: assegna/entra ──
  if (ls.phase === 'roles') {
    return (
      <div style={wrap}>
        <div style={{ textAlign: 'center', color: GOLD, fontWeight: 900, letterSpacing: '0.12em' }}>🎩 REGÌA — MASTER</div>
        <div style={{ ...card, textAlign: 'center', color: '#fff' }}>Ruoli assegnati. Quando tutti sono pronti, entra nella prima stanza.</div>
        <button disabled={busy || players.length === 0} onClick={() => void post('next-room')}
          style={big(`linear-gradient(135deg,${PURPLE},#7C3AED)`)}>🚪 Entra nella prima stanza</button>
      </div>
    );
  }

  // ── CONSOLE COMPLETA ──
  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ color: GOLD, fontWeight: 900, letterSpacing: '0.12em' }}>🎩 REGÌA</span>
        <span style={{ color: GOLD, fontWeight: 900 }}>💰 {ls.masterBalance} Ⱡ</span>
      </div>

      {/* Avanzamento + risoluzione */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button disabled={busy} onClick={() => void post('next-room')} style={big(`linear-gradient(135deg,${PURPLE},#7C3AED)`)}>▶︎ Prossima stanza</button>
        <button disabled={busy} onClick={() => void post('start-challenge')} style={big(`linear-gradient(135deg,${GOLD},#d98f1f)`, '#1a1206')}>⚡ Via alla sfida</button>
        {subjective ? (
          <button disabled={busy || totalVotes === 0} onClick={() => void post('resolve-votes')} style={big('rgba(52,211,153,0.95)', '#05140d')}>
            ✅ Assegna dai voti{totalVotes > 0 ? ` (${totalVotes})` : ''}
          </button>
        ) : (
          <button disabled={busy} onClick={() => void post('resolve-objective')} style={big('rgba(52,211,153,0.95)', '#05140d')}>✅ Risolvi (auto)</button>
        )}
        <button disabled={busy} onClick={() => { const awards = Object.keys(winnerSel).filter(id => winnerSel[id]).map(id => ({ playerId: id, amount: PRIZE })); void Promise.resolve(post('resolve-challenge', { awards })).then(() => setWinnerSel({})); }}
          style={big('rgba(52,211,153,0.28)')}>🏆 Assegna a mano</button>
        <button disabled={busy} onClick={() => void post('dpcm')} style={big(`${PURPLE}30`)}>📜 Colpo di scena</button>
        <button disabled={busy} onClick={() => setAccuseOpen(o => !o)} style={big('rgba(255,255,255,0.08)')}>🕵️ Accusa spia</button>
      </div>

      {/* Accusa */}
      {accuseOpen && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.45)' }}>ACCUSATORE</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {players.map(p => (
              <button key={p.id} onClick={() => setAccuserId(p.id)} style={chip(accuserId === p.id ? PURPLE : 'rgba(255,255,255,0.08)', accuserId === p.id ? '#000' : '#fff')}>{p.nickname}</button>
            ))}
          </div>
          <div style={{ fontSize: 11, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.45)' }}>SOSPETTO</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {players.filter(p => p.id !== accuserId).map(p => (
              <button key={p.id} onClick={() => setSuspectId(p.id)} style={chip(suspectId === p.id ? '#f87171' : 'rgba(255,255,255,0.08)', suspectId === p.id ? '#000' : '#fff')}>{p.nickname}</button>
            ))}
          </div>
          <button disabled={busy || !accuserId || !suspectId}
            onClick={() => { void Promise.resolve(post('accuse', { accuserId, suspectId })).then(() => { setAccuseOpen(false); setAccuserId(''); setSuspectId(''); }); }}
            style={big(`linear-gradient(135deg,${PURPLE},#7C3AED)`)}>🕵️ Conferma accusa</button>
        </div>
      )}

      {/* Giocatori: premi/multe/vincitore */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {players.map(pl => {
          const broke = pl.isBroke ?? pl.lockEuro <= 0;
          const isWinner = !!winnerSel[pl.id];
          return (
            <div key={pl.id} style={{ ...card, padding: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontWeight: 800, color: '#fff' }}>{pl.nickname}{pl.characterId === 'master' ? ' 🎩' : ''}</span>
                <span style={{ fontWeight: 900, color: broke ? '#f87171' : GOLD }}>{pl.lockEuro} Ⱡ</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: PRIZE })} style={chip(`${GOLD}22`, GOLD)}>+{PRIZE}</button>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: -PENALTY })} style={chip('rgba(248,113,113,0.18)', '#f87171')}>−{PENALTY}</button>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: STEP })} style={chip('rgba(255,255,255,0.08)')}>+{STEP}</button>
                <button disabled={busy} onClick={() => void post('award', { playerId: pl.id, amount: -STEP })} style={chip('rgba(255,255,255,0.08)')}>−{STEP}</button>
                <button disabled={busy} title="Penalità" onClick={() => void post('multa', { playerId: pl.id })} style={chip('rgba(248,113,113,0.12)', '#f87171')}>🚨</button>
                <button title="Vincitore sfida" onClick={() => setWinnerSel(s => ({ ...s, [pl.id]: !s[pl.id] }))} style={chip(isWinner ? GOLD : 'rgba(255,255,255,0.08)', isWinner ? '#000' : '#fff')}>🏆</button>
              </div>
            </div>
          );
        })}
      </div>

      <button disabled={busy} onClick={() => void post('end')} style={big('rgba(248,113,113,0.2)')}>🏁 Fine partita</button>
    </div>
  );
}
