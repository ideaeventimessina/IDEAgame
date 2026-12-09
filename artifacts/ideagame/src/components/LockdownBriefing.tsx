/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * LockdownBriefing — all'ingresso di ogni stanza (fase room_intro, sulla TV) parte il
 * VIDEO-SPIEGAZIONE della stanza: scena animata + personaggio-presentatore animato +
 * voce (Andrea Gentile) + musica, tutto già montato in /lockdown/video-spiegazione/<id>.mp4.
 * Tasto 🔂 Riascolta (riparte il video) e VIA ▶ (entra nel gioco).
 * Se il video manca, fallback a una scena animata illustrata + testo del briefing.
 */
import { useEffect, useRef, useState } from 'react';
import { briefingFor, type LockdownAnim } from '@/content/lockdownBriefings';

const C = {
  gold: '#ffd766', gold2: '#c9972f', goldhi: '#ffe08a',
  ivory: '#f3ead2', serif: "'Baskerville Lockdown',Georgia,'Times New Roman',serif",
};

const SCENE: Record<LockdownAnim, { emoji: string; motion: string }> = {
  cucina: { emoji: '🍳', motion: 'lkb-shake' }, palestra: { emoji: '🎲', motion: 'lkb-bounce' },
  cinema: { emoji: '🎬', motion: 'lkb-spin' }, balcone: { emoji: '🎤', motion: 'lkb-sway' },
  biblioteca: { emoji: '📚', motion: 'lkb-sway' }, studio: { emoji: '🩻', motion: 'lkb-bounce' },
  salone: { emoji: '🕺', motion: 'lkb-sway' }, gabinetto: { emoji: '🚽', motion: 'lkb-shake' },
  ufficio: { emoji: '💼', motion: 'lkb-bounce' }, sfumature: { emoji: '🔥', motion: 'lkb-sway' },
};

interface Props {
  roomId: string | null | undefined;
  busy?: boolean;
  onStart: () => void;
}

export default function LockdownBriefing({ roomId, busy, onStart }: Props) {
  const b = briefingFor(roomId);
  const [mode, setMode] = useState<'video' | 'fallback'>('video');
  const [needsTap, setNeedsTap] = useState(false);
  const vidRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setMode('video');
    setNeedsTap(false);
  }, [roomId]);

  // prova autoplay con audio; se il browser lo blocca, mostra il tasto ▶
  useEffect(() => {
    if (mode !== 'video') return;
    const v = vidRef.current;
    if (!v) return;
    v.currentTime = 0;
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => setNeedsTap(true));
  }, [mode, roomId]);

  if (!b) return null;

  const btnR: React.CSSProperties = {
    fontFamily: C.serif, cursor: 'pointer', border: 'none', borderRadius: 999,
    padding: '13px 26px', fontSize: 'clamp(16px,1.6vw,22px)', fontWeight: 700, color: C.goldhi,
    letterSpacing: '0.04em', background: 'rgba(14,10,4,.78)', boxShadow: `inset 0 0 0 2px ${C.gold2}99`,
  };
  const btnGo: React.CSSProperties = {
    fontFamily: C.serif, cursor: busy ? 'default' : 'pointer', border: 'none', borderRadius: 999,
    padding: '13px 40px', fontSize: 'clamp(18px,1.9vw,24px)', fontWeight: 700, color: '#1a1206',
    letterSpacing: '0.04em', opacity: busy ? 0.5 : 1,
    background: `linear-gradient(135deg,${C.goldhi},${C.gold2})`, boxShadow: `0 0 36px ${C.gold}66`,
  };

  const replay = () => {
    const v = vidRef.current;
    if (!v) return;
    v.currentTime = 0;
    setNeedsTap(false);
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => setNeedsTap(true));
  };

  // ── MODO VIDEO: la spiegazione completa già montata ──────────────────────────
  if (mode === 'video') {
    return (
      <div style={{ position: 'relative', width: '100%', maxWidth: 1280, aspectRatio: '16/9',
        margin: '0 auto', borderRadius: 18, overflow: 'hidden', background: '#03090d',
        boxShadow: `inset 0 0 0 2px ${C.gold2}4d, 0 24px 70px rgba(0,0,0,.6)`, fontFamily: C.serif }}>
        <video ref={vidRef} key={b.id} autoPlay playsInline preload="auto"
          onPlay={() => setNeedsTap(false)}
          onError={() => setMode('fallback')}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}>
          <source src={`/lockdown/video-spiegazione/${b.id}.mp4`} type="video/mp4" />
        </video>

        {needsTap && (
          <button onClick={replay} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
            border: 'none', cursor: 'pointer', background: 'rgba(3,9,13,.55)', color: C.goldhi,
            fontFamily: C.serif, fontSize: 'clamp(28px,4vw,56px)', fontWeight: 700 }}>
            ▶ Avvia la spiegazione
          </button>
        )}

        <div style={{ position: 'absolute', right: 20, bottom: 18, display: 'flex', gap: 14, zIndex: 3 }}>
          <button onClick={replay} style={btnR}>🔂 Riascolta</button>
          <button onClick={onStart} disabled={busy} style={btnGo}>{busy ? '⏳' : 'VIA ▶'}</button>
        </div>
      </div>
    );
  }

  // ── FALLBACK: scena illustrata + testo (se il video manca) ───────────────────
  const sc = SCENE[b.anim];
  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: 1180, display: 'grid',
      gridTemplateColumns: 'minmax(260px,500px) 1fr', gap: 'clamp(24px,3vw,52px)',
      alignItems: 'center', fontFamily: C.serif, color: C.ivory }}>
      <style>{`
        @keyframes lkb-shake{0%,100%{transform:translate(-50%,-50%) rotate(-6deg)}50%{transform:translate(-50%,-52%) rotate(6deg)}}
        @keyframes lkb-bounce{0%,100%{transform:translate(-50%,-46%)}50%{transform:translate(-50%,-56%)}}
        @keyframes lkb-spin{to{transform:translate(-50%,-50%) rotate(360deg)}}
        @keyframes lkb-sway{0%,100%{transform:translate(-54%,-50%) rotate(-8deg)}50%{transform:translate(-46%,-50%) rotate(8deg)}}
        @keyframes lkb-in{to{opacity:1;transform:none}}
        .lkb-em{animation:${sc.motion} ${sc.motion === 'lkb-spin' ? '6s linear' : '1.6s ease-in-out'} infinite}
      `}</style>
      <div style={{ position: 'relative', aspectRatio: '1.15/1', borderRadius: 24, overflow: 'hidden',
        background: 'linear-gradient(180deg,#0b1621,#060d14)', boxShadow: `inset 0 0 0 2px ${C.gold2}59` }}>
        <div className="lkb-em" style={{ position: 'absolute', left: '50%', top: '46%', transform: 'translate(-50%,-50%)',
          fontSize: 'clamp(90px,16vw,200px)' }}>{sc.emoji}</div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: 14, paddingTop: 34,
          textAlign: 'center', background: 'linear-gradient(0deg,rgba(3,9,13,.78),transparent)',
          fontSize: 'clamp(18px,2vw,26px)', fontWeight: 700, letterSpacing: '0.14em', color: C.goldhi }}>
          {b.emoji} {b.name}
        </div>
      </div>
      <div>
        <div style={{ fontSize: 'clamp(18px,2vw,28px)', fontWeight: 700, letterSpacing: '0.2em', color: C.gold }}>{b.name}</div>
        <div style={{ fontSize: 'clamp(34px,4.6vw,62px)', fontWeight: 700, lineHeight: 1.03, margin: '8px 0 22px', color: C.ivory }}>{b.hook}</div>
        {b.lines.map((t, i) => (
          <p key={i} style={{ fontSize: 'clamp(18px,2.1vw,28px)', lineHeight: 1.5, color: '#e9dec4',
            opacity: 0, animation: 'lkb-in .6s forwards', animationDelay: `${0.2 + i * 0.4}s` }}>{t}</p>
        ))}
        <div style={{ display: 'flex', gap: 14, marginTop: 'clamp(20px,3vh,40px)' }}>
          <button onClick={onStart} disabled={busy} style={btnGo}>{busy ? '⏳' : 'VIA ▶'}</button>
        </div>
      </div>
    </div>
  );
}
