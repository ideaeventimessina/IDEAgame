/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * HomeGame — Modalità HOME (TV/Proiettore)
 *
 * Flusso:
 *   welcome → join (QR + giocatori) → board (8 giochi) → playing → board → ... → champion
 *
 * URL: /home?s=SESSION_ID
 */

import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, Component } from 'react';
import { createPortal } from 'react-dom';
import type { ErrorInfo, ReactNode } from 'react';
import { useLocation } from 'wouter';
import { motion, AnimatePresence, useAnimation } from 'framer-motion';
import {
  Sparkles, Users, QrCode, Trophy, Timer,
  Play, SkipForward, Home, Loader2, Check, X, Music,
  Laugh, Star, Mic, ShieldAlert, Zap, MessageSquare, ChevronRight,
} from 'lucide-react';
import { QrPlaceholder } from '@/components/QrPlaceholder';
import { QRCodeSVG } from 'qrcode.react';
import { JonnyAvatar } from '@/components/JonnyAvatar';
import { useEventSocket, getSocket } from '@/hooks/useEventSocket';
import { RISATE_MISSIONS, YOGA_POSES, type RisateState } from '@/data/risate-missions';
import { FreestyleBeat, playTabooBeep } from '@/audio/FreestyleBeat';
import { computeFitScale } from '@/lib/fitScale';
import {
  type KaraokeHomeState, type KaraokePerformanceResult, type KaraokeAward,
  POSITIVE_REACTIONS, NEGATIVE_REACTIONS, DURATION_OPTIONS,
  formatCountdown, remainingSessionSeconds, computeAwards,
} from '@/data/karaoke-home';
import { GameFlowEngine } from '@/components/GameFlowEngine';
import { AudioManager } from '@/audio/AudioManager';
import { JonnyVoice } from '@/audio/JonnyVoice';
import LockdownBriefing from '@/components/LockdownBriefing';
import { jonnySpeak } from '@/hooks/useJonnyVoice';
import { playCue } from '@/jonny/orchestrator';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { useAudioSettings } from '@/contexts/AudioContext';
import { IS_LOW_POWER, IS_PS4 } from '@/hooks/useLowPower';
import { useRiposo } from '@/hooks/useRiposo';

// Gate verbose logs in production
const _log: typeof console.log = import.meta.env.DEV ? console.log.bind(console) : () => {};

// ── Types ─────────────────────────────────────────────────────────────────────

interface HomeSession {
  id: string;
  joinCode: string;
  hostName: string;
  gameSlug: string | null;
  gameConfig: Record<string, unknown>;
  status: 'lobby' | 'playing' | 'ended';
  currentRound: number;
  totalRounds: number;
  roundPayload: Record<string, unknown>;
}

interface HomePlayer {
  id: string;
  nickname: string;
  avatarColor: string;
  avatarUrl?: string | null;
  score: number;
  isConnected: boolean;
}

type TabooAlarmEvent = { playerId: string; nickname: string; round: number; timestamp: number };

// ── Game catalogue ─────────────────────────────────────────────────────────────

const ALL_GAMES = [
  {
    slug: 'percorso-a-risate',
    name: 'Serata Live',
    icon: <Laugh className="h-7 w-7" />,
    emoji: '😂',
    color: '#34D399',
    description: 'Sfide, mimo, reazioni esilaranti di gruppo',
  },
  {
    slug: 'gioco-coppie',
    name: 'Gioco delle Coppie',
    icon: <Zap className="h-7 w-7" />,
    emoji: '💞',
    color: '#F472B6',
    description: 'Memory card: trova le coppie prima degli altri!',
  },
  {
    slug: 'quizzone',
    name: 'Quizzone',
    icon: <Star className="h-7 w-7" />,
    emoji: '⭐',
    color: '#F5B642',
    description: 'Domande e risposte — chi sa di più vince!',
  },
  {
    slug: 'saramusica',
    name: 'SaraMusica',
    icon: <Music className="h-7 w-7" />,
    emoji: '🎵',
    color: '#60A5FA',
    description: 'Indovina la canzone dal suggerimento!',
  },
  {
    slug: 'adult-only',
    name: 'Adult Only',
    icon: <ShieldAlert className="h-7 w-7" />,
    emoji: '🔞',
    color: '#F87171',
    description: 'Sfide osé per adulti coraggiosi — 18+',
  },
  {
    slug: 'sfida-ballo',
    name: 'Sfida di Ballo',
    icon: <span className="text-2xl">💃</span>,
    emoji: '💃',
    color: '#A78BFA',
    description: 'Chi ha più ritmo sale sul podio!',
  },
  {
    slug: 'parola-alle-spalle',
    name: 'Parola alle Spalle',
    icon: <MessageSquare className="h-7 w-7" />,
    emoji: '💬',
    color: '#22D3EE',
    description: 'Fai indovinare la parola sulla tua schiena!',
  },
  {
    slug: 'karaoke-battle',
    name: 'Karaoke Battle',
    icon: <Mic className="h-7 w-7" />,
    emoji: '🎤',
    color: '#FB923C',
    description: 'Canta + Freestyle rap alternati!',
  },
  {
    slug: 'lockdown',
    name: 'Lockdown BoardGame',
    icon: <span className="text-2xl">🔒</span>,
    emoji: '🔒',
    color: '#818CF8',
    description: 'Master, Lock-Euro, spia segreta: sopravvivi al lockdown!',
  },
];

const AVATAR_RING = ['#F5B642','#FF69B4','#60A5FA','#A78BFA','#34D399','#F87171','#F472B6','#FB923C','#22D3EE','#4ADE80'];

const FREESTYLE_TRACKS = [
  'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
  'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3',
  'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-11.mp3',
  'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-14.mp3',
] as const;



// ── Wheel arena helpers ────────────────────────────────────────────────────────

interface WheelGame {
  slug: string;
  label: string;
  short: string;
  color: string;
  glow: string;
  done: boolean;
  kind: 'auto' | 'crowd';
  locked?: boolean; // tier "demo": gioco visibile ma bloccato (es. Karaoke Live → solo Full)
}

// Giochi a PUNTEGGIO AUTOMATICO (a risposta/individuali: funzionano anche in pochi).
// Tutti gli altri sono da fare CON TANTI OSPITI (performance + pubblico che giudica/vota).
const AUTO_SCORE_GAMES = new Set(['quizzone', 'saramusica', 'gioco-coppie']);

// BUG MUSICA (Andrea "musica non garantita per ogni gioco"): i giochi che passano dal
// FLOW universale (quizzone, saramusica) emettono un `home:round` ma — a differenza del
// ballo — nessun ramo faceva ripartire il loop del gioco, quindi restava in play il loop
// della LOBBY per tutta la partita (traccia sbagliata). Mappa mode→slug audio: lo slug
// corrisponde alla cartella Suno già committata (artifacts/ideagame/public/audio/
// jonny-world/<slug>/round_loop.mp3); se il file manca, l'AudioManager garantisce
// comunque il bed procedurale. Si usa il MODE del round (sempre fresco in d.payload),
// non la closure `session` (stale). Esclusi: ballo (video YouTube, gestito a parte),
// adult (AdultOnlyBoard pilota la musica per livello), karaoke (canzone/video),
// e i bypass che già avviano il proprio loop a game_started.
const ROUND_MODE_AUDIO_SLUG: Record<string, string> = {
  'home-quiz':      'quizzone',
  'home-quizzone':  'quizzone',
  'home-saramusica':'saramusica',
  'home-lockdown':  'lockdown',
  'lockdown':       'lockdown',
};
const gameKind = (slug: string): 'auto' | 'crowd' => AUTO_SCORE_GAMES.has(slug) ? 'auto' : 'crowd';
const GAME_KIND_BADGE: Record<'auto' | 'crowd', { label: string; emoji: string; color: string }> = {
  auto:  { label: 'Punteggio automatico', emoji: '🤖', color: '#4ADE80' },
  crowd: { label: 'Meglio con tanti ospiti', emoji: '👥', color: '#FB923C' },
};

const WHEEL_EXTRAS: Record<string, { short: string; glow: string }> = {
  'percorso-a-risate':  { short: 'PERCORSO', glow: '#4ADE80' },
  'gioco-coppie':       { short: 'COPPIE',   glow: '#F9A8D4' },
  'quizzone':           { short: 'QUIZZONE', glow: '#FCD34D' },
  'saramusica':         { short: 'SARA',     glow: '#93C5FD' },
  'adult-only':         { short: 'ADULT',    glow: '#FCA5A5' },
  'sfida-ballo':        { short: 'BALLO',    glow: '#C4B5FD' },
  'parola-alle-spalle': { short: 'PAROLA',   glow: '#67E8F9' },
  'karaoke-battle':     { short: 'KARAOKE',  glow: '#FDB175' },
  'lockdown':           { short: 'LOCKDOWN', glow: '#A5B4FC' },
};

function polarPt(cx:number,cy:number,r:number,deg:number){
  const rad=((deg-90)*Math.PI)/180;
  return{x:cx+r*Math.cos(rad),y:cy+r*Math.sin(rad)};
}
function sectorPath(cx:number,cy:number,r:number,ri:number,a1:number,a2:number){
  const o1=polarPt(cx,cy,r,a1),o2=polarPt(cx,cy,r,a2);
  const i1=polarPt(cx,cy,ri,a1),i2=polarPt(cx,cy,ri,a2);
  const lg=a2-a1>180?1:0;
  return`M${o1.x},${o1.y} A${r},${r},0,${lg},1,${o2.x},${o2.y} L${i2.x},${i2.y} A${ri},${ri},0,${lg},0,${i1.x},${i1.y} Z`;
}
function midPoint(cx:number,cy:number,r:number,a1:number,a2:number){
  return polarPt(cx,cy,r,(a1+a2)/2);
}

const WHEEL_ICONS: Record<string,React.ReactNode> = {
  'percorso-a-risate':  <><rect x="-9" y="-10" width="18" height="20" rx="3" fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="2.2"/><circle cx="-4" cy="-4" r="2" fill="white"/><circle cx="4" cy="0" r="2" fill="white"/><circle cx="-4" cy="4" r="2" fill="white"/></>,
  'gioco-coppie':       <><rect x="-11" y="-9" width="13" height="18" rx="2" fill="rgba(255,255,255,0.28)" stroke="rgba(255,255,255,0.88)" strokeWidth="2"/><rect x="-2" y="-9" width="13" height="18" rx="2" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.88)" strokeWidth="2"/></>,
  'quizzone':           <><circle cx="0" cy="0" r="11" fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="2.2"/><text textAnchor="middle" dominantBaseline="central" fontSize="15" fontWeight="900" fill="white">?</text></>,
  'saramusica':         <><ellipse cx="0" cy="-6" rx="5.5" ry="8" fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="2.2"/><line x1="0" y1="2" x2="0" y2="10" stroke="rgba(255,255,255,0.88)" strokeWidth="2.2"/><path d="M-7,10 Q0,14 7,10" fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="2.2"/></>,
  'adult-only':         <path d="M0,-13 C-3,-7 -10,-5 -7,2 C-5,7 -2,11 0,13 C2,11 5,7 7,2 C10,-5 3,-7 0,-13 Z" fill="rgba(255,255,255,0.9)"/>,
  'sfida-ballo':        <path d="M3,-13 L-3,-1 L2,-1 L-4,13 L8,1 L2,1 Z" fill="rgba(255,255,255,0.92)"/>,
  'parola-alle-spalle': <><path d="M-11,-9 Q-11,-13 -7,-13 L7,-13 Q11,-13 11,-9 L11,1 Q11,5 7,5 L2,5 L-1,11 L-3,5 L-7,5 Q-11,5 -11,1 Z" fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="2.2"/><circle cx="-3" cy="-4" r="1.8" fill="white"/><circle cx="0" cy="-4" r="1.8" fill="white"/><circle cx="3" cy="-4" r="1.8" fill="white"/></>,
  'karaoke-battle':     <polygon points="0,-11 2.8,-3.5 11,-3.5 4.8,1.3 7.2,9 0,4.5 -7.2,9 -4.8,1.3 -11,-3.5 -2.8,-3.5" fill="rgba(255,255,255,0.92)"/>,
  'lockdown':           <><rect x="-7" y="-1" width="14" height="11" rx="2" fill="rgba(255,255,255,0.92)"/><path d="M-4,-1 v-3 a4,4 0 0 1 8,0 v3" fill="none" stroke="rgba(255,255,255,0.92)" strokeWidth="2.2"/></>,
};

function WheelSectorIcon({ slug }:{ slug:string }) {
  return <>{WHEEL_ICONS[slug] ?? <circle cx="0" cy="0" r="8" fill="rgba(255,255,255,0.7)"/>}</>;
}

function HomeGameWheel({ selected, onSelect, spinning, games }:{
  selected: WheelGame; onSelect:(g:WheelGame)=>void; spinning:boolean; games:WheelGame[];
}) {
  const cx=220,cy=220,r=183,ri=62;
  const controls = useAnimation();
  const BULBS=48, bulbR=r+17;
  // Track cumulative rotation so each subsequent spin starts from where the last left off.
  // Using a ref avoids stale-closure issues inside the effect; the state drives label re-render.
  const currentRotationRef = useRef(0);
  const [currentRotation, setCurrentRotation] = useState(0);

  useEffect(()=>{
    if(!spinning) return;
    const idx = Math.max(0, games.findIndex(g=>g.slug===selected.slug));
    const sliceAngle = games.length > 0 ? 360/games.length : 45;
    // Correct spin math: CSS rotate(R) moves sector at angle θ to screen angle θ+R.
    // Pointer is at 0° (top). Sector idx center is at (idx+0.5)*sliceAngle.
    // For it to reach the top: (idx+0.5)*sliceAngle + R ≡ 0 (mod 360)
    // → R_target_mod = (360 - ((idx+0.5)*sliceAngle % 360)) % 360
    const targetMod = (360 - (((idx+0.5)*sliceAngle) % 360)) % 360;
    const currentMod = ((currentRotationRef.current % 360) + 360) % 360;
    let diff = targetMod - currentMod;
    if (diff <= 0) diff += 360;   // always spin at least one full extra step forward
    const spinAmount = 1440 + diff; // 4 full spins + precision landing
    const newTotal = currentRotationRef.current + spinAmount;
    void controls.start({
      rotate: newTotal,
      transition: { duration: 2.8, ease: 'easeInOut' as const }
    }).then(()=>{
      currentRotationRef.current = newTotal;
      setCurrentRotation(newTotal);
    });
  },[spinning,selected,controls,games]);

  return (
    <div style={{width:'100%',height:'100%',transform:'perspective(900px) rotateX(6deg)',transformOrigin:'center bottom',position:'relative'}}>
      <motion.div animate={controls} style={{transformOrigin:'center',width:'100%',height:'100%'}}>
        <svg viewBox="0 0 440 440" width="100%" height="100%">
          <defs>
            {games.map(g=>(
              <radialGradient key={g.slug} id={`hw-${g.slug}`} cx="38%" cy="28%" r="75%">
                <stop offset="0%" stopColor={g.glow} stopOpacity="1"/>
                <stop offset="55%" stopColor={g.color} stopOpacity="1"/>
                <stop offset="100%" stopColor={g.color} stopOpacity="0.75"/>
              </radialGradient>
            ))}
            <linearGradient id="hw-ring1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF4A0"/><stop offset="25%" stopColor="#F5B642"/>
              <stop offset="50%" stopColor="#FFE066"/><stop offset="75%" stopColor="#C8810A"/>
              <stop offset="100%" stopColor="#FFF4A0"/>
            </linearGradient>
            <linearGradient id="hw-ring2" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8B5E00"/><stop offset="50%" stopColor="#F5B642"/>
              <stop offset="100%" stopColor="#8B5E00"/>
            </linearGradient>
            <radialGradient id="hw-hub" cx="40%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#3B1280"/><stop offset="100%" stopColor="#0A0320"/>
            </radialGradient>
            <filter id="hw-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="6" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="hw-bulbglow" x="-150%" y="-150%" width="400%" height="400%">
              <feGaussianBlur stdDeviation="2.5" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="hw-txt">
              <feDropShadow dx="0" dy="1" stdDeviation="2.5" floodColor="rgba(0,0,0,1)" floodOpacity="1"/>
            </filter>
          </defs>

          {/* Gold metallic ring — no dark halo ellipse */}
          <circle cx={cx} cy={cy} r={r+22} fill="none" stroke="url(#hw-ring2)" strokeWidth="5"/>
          <circle cx={cx} cy={cy} r={r+14} fill="rgba(0,0,0,0.6)" stroke="none"/>
          <circle cx={cx} cy={cy} r={r+12} fill="none" stroke="url(#hw-ring1)" strokeWidth="11"
            style={{filter:'drop-shadow(0 0 10px rgba(245,182,66,0.95))'}}/>
          <circle cx={cx} cy={cy} r={r+5} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5"/>

          {/* Sectors — icon only, no text (text is in static overlay) */}
          {games.map((g,i)=>{
            const sliceAng=360/games.length;
            const a1=i*sliceAng,a2=(i+1)*sliceAng;
            const isSel=g.slug===selected.slug;
            const iconPt=midPoint(cx,cy,r*0.58,a1,a2);
            const clickable = !g.done && !g.locked;
            return (
              <g key={g.slug} onClick={()=>clickable&&onSelect(g)} style={{cursor:clickable?'pointer':'default',opacity:g.done?0.45:g.locked?0.4:1}}>
                <path d={sectorPath(cx,cy,r,ri,a1,a2)} fill="rgba(0,0,0,0.35)" style={{transform:'translate(2px,3px)'}}/>
                <path d={sectorPath(cx,cy,r-(isSel?0:4),ri+(isSel?0:3),a1,a2)}
                  fill={g.done?'rgba(52,211,153,0.38)':g.locked?'rgba(120,120,140,0.32)':`url(#hw-${g.slug})`}
                  stroke={isSel&&!g.locked?'rgba(255,255,255,0.75)':g.done?'rgba(52,211,153,0.55)':g.locked?'rgba(255,255,255,0.28)':'rgba(0,0,0,0.6)'}
                  strokeWidth={isSel?2.5:1.5}
                  filter={isSel&&!g.done&&!g.locked?'url(#hw-glow)':undefined}/>
                {g.done ? (
                  <text x={iconPt.x} y={iconPt.y} textAnchor="middle" dominantBaseline="middle"
                    fontSize="24" fill="rgba(52,211,153,0.95)" filter="url(#hw-txt)" style={{userSelect:'none'}}>✓</text>
                ) : g.locked ? (
                  <text x={iconPt.x} y={iconPt.y} textAnchor="middle" dominantBaseline="middle"
                    fontSize="22" filter="url(#hw-txt)" style={{userSelect:'none'}}>🔒</text>
                ) : (
                  <g transform={`translate(${iconPt.x},${iconPt.y}) scale(0.92)`}>
                    <WheelSectorIcon slug={g.slug}/>
                  </g>
                )}
              </g>
            );
          })}

          {/* Dividers */}
          {games.map((_,i)=>{
            const sliceAng=360/games.length;
            const p1=polarPt(cx,cy,ri+4,i*sliceAng),p2=polarPt(cx,cy,r-4,i*sliceAng);
            return <line key={i} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="rgba(0,0,0,0.65)" strokeWidth="1.5"/>;
          })}

          {/* Bulb ring */}
          {Array.from({length:BULBS},(_,i)=>{
            const ang=i*(360/BULBS);
            const pt=polarPt(cx,cy,bulbR,ang);
            const lit=i%2===0;
            return (
              <motion.circle key={i} cx={pt.x} cy={pt.y} r={lit?5:3.5}
                fill={lit?'#FFE55C':'#7A5200'}
                style={{filter:lit?'url(#hw-bulbglow)':undefined}}
                animate={lit?{opacity:[0.65,1,0.65]}:{}}
                transition={lit?{duration:1.1+((i%7)*0.18),repeat:Infinity,delay:(i%9)*0.12,ease:'easeInOut' as const}:{}}/>
            );
          })}

          {/* Hub — Johhy's World logo instead of text */}
          <circle cx={cx} cy={cy} r={ri+5} fill="rgba(0,0,0,0.85)"/>
          <circle cx={cx} cy={cy} r={ri} fill="url(#hw-hub)" stroke="url(#hw-ring1)" strokeWidth="3"
            style={{filter:'drop-shadow(0 0 12px rgba(168,85,247,0.7))'}}/>
          <circle cx={cx} cy={cy} r={ri-6} fill="transparent" stroke="rgba(255,255,255,0.12)" strokeWidth="1"/>
          <image href="/jonny-world-logo-nobg.png"
            x={cx-50} y={cy-36} width={100} height={72}
            preserveAspectRatio="xMidYMid meet"
            style={{filter:'drop-shadow(0 0 8px rgba(245,182,66,0.6))'}}/>
        </svg>
      </motion.div>

      {/* ── Static label overlay — does NOT rotate, always readable ── */}
      {/* Labels are positioned at the CURRENT screen angle of each sector  */}
      {/* Screen angle = original angle + cumulative rotation                */}
      <svg style={{position:'absolute',inset:0,pointerEvents:'none'}}
        viewBox="0 0 440 440" width="100%" height="100%">
        <defs>
          <filter id="hw-txt2">
            <feDropShadow dx="0" dy="1" stdDeviation="2.5" floodColor="rgba(0,0,0,1)" floodOpacity="1"/>
          </filter>
        </defs>
        {!spinning && games.map((g,i)=>{
          const sliceAng=360/games.length;
          // After CSS rotate(currentRotation), sector i's center moved from (i+0.5)*sliceAng to that + currentRotation
          const screenAngle=(i+0.5)*sliceAng + currentRotation;
          const lbl=polarPt(cx,cy,r*0.72,screenAngle);
          const isSel=g.slug===selected.slug;
          return (
            <text key={g.slug} x={lbl.x} y={lbl.y} textAnchor="middle" dominantBaseline="middle"
              fontSize={isSel?13:11} fontWeight="900" fontFamily="'Outfit','Arial Black',sans-serif"
              fill={g.done?'rgba(52,211,153,0.85)':g.locked?'rgba(255,255,255,0.55)':isSel?'#FFE066':'white'}
              stroke="rgba(0,0,0,0.95)" strokeWidth="3.5" paintOrder="stroke"
              filter="url(#hw-txt2)" style={{userSelect:'none',letterSpacing:'0.06em'}}>
              {g.short}
            </text>
          );
        })}
      </svg>

      {/* Pointer */}
      <div style={{position:'absolute',top:'-3%',left:'50%',transform:'translateX(-50%)',zIndex:10,pointerEvents:'none'}}>
        <svg width="28" height="38" viewBox="0 0 28 38">
          <defs>
            <linearGradient id="hw-ptr" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFE55C"/><stop offset="100%" stopColor="#D97706"/>
            </linearGradient>
          </defs>
          <polygon points="14,36 0,6 28,6" fill="url(#hw-ptr)"
            style={{filter:'drop-shadow(0 0 8px rgba(245,182,66,1)) drop-shadow(0 2px 4px rgba(0,0,0,0.8))'}}/>
          <polygon points="14,36 3,9 25,9" fill="rgba(255,255,255,0.2)"/>
        </svg>
      </div>
    </div>
  );
}

function HomeArenaClassifica({ players }:{ players: HomePlayer[] }) {
  const COLORS = AVATAR_RING;
  const sorted = useMemo(()=>[...players].sort((a,b)=>b.score-a.score),[players]);
  const glowFor  = (i:number)=>i===0?'rgba(245,182,66,0.7)':i===1?'rgba(192,192,192,0.5)':i===2?'rgba(205,127,50,0.45)':undefined;
  const borderFor= (i:number)=>i===0?'rgba(245,182,66,0.5)':i===1?'rgba(192,192,192,0.35)':i===2?'rgba(205,127,50,0.35)':'rgba(255,255,255,0.07)';
  const bgFor    = (i:number)=>i===0?'linear-gradient(135deg,rgba(245,182,66,0.22),rgba(245,182,66,0.06))':i===1?'linear-gradient(135deg,rgba(192,192,192,0.12),rgba(192,192,192,0.04))':i===2?'linear-gradient(135deg,rgba(205,127,50,0.12),rgba(205,127,50,0.04))':'rgba(255,255,255,0.04)';
  const rankLabel= (i:number)=>(['🥇','🥈','🥉'][i])??`${i+1}`;
  return (
    <div className="rounded-2xl overflow-hidden flex flex-col h-full"
      style={{background:'rgba(12,4,32,0.82)',border:'1.5px solid rgba(255,255,255,0.11)',backdropFilter:'blur(12px)',boxShadow:'0 4px 40px rgba(0,0,0,0.6),inset 0 1px 0 rgba(255,255,255,0.08)'}}>
      <div className="px-4 py-2.5 font-black uppercase shrink-0 flex items-center gap-2"
        style={{background:'linear-gradient(135deg,rgba(245,182,66,0.3),rgba(245,182,66,0.08))',borderBottom:'1px solid rgba(245,182,66,0.25)'}}>
        <Trophy className="h-5 w-5 text-yellow-400"/>
        <span style={{fontSize:'1rem',letterSpacing:'0.16em',color:'#F5B642'}}>Classifica Live</span>
        <motion.span className="ml-auto rounded-full px-2.5 py-1 font-black"
          animate={{opacity:[1,0.5,1]}} transition={{duration:1.4,repeat:Infinity}}
          style={{background:'rgba(245,182,66,0.2)',color:'#F5B642',fontSize:'0.8rem'}}>LIVE</motion.span>
      </div>
      <div className="flex flex-col p-2 gap-1.5 flex-1 overflow-hidden">
        {sorted.length===0?(
          <div className="flex-1 flex flex-col items-center justify-center gap-2 opacity-50">
            <Users className="h-5 w-5 text-purple-400"/>
            <span style={{fontSize:'0.7rem',color:'rgba(255,255,255,0.4)',textAlign:'center'}}>Nessun giocatore<br/>connesso</span>
          </div>
        ):sorted.map((p,i)=>{
          const color=COLORS[i%COLORS.length];
          return (
            <motion.div key={p.id} className="flex items-center gap-2 rounded-xl px-2.5 py-1.5"
              initial={{x:-30,opacity:0}} animate={{x:0,opacity:1}}
              transition={{delay:i*0.05,ease:'easeOut' as const}}
              style={{background:bgFor(i),border:`1px solid ${borderFor(i)}`,boxShadow:glowFor(i)?`0 0 18px ${glowFor(i)}`:undefined}}>
              <span className="shrink-0 text-center" style={{fontSize:i<3?'1.5rem':'1.15rem',width:i<3?30:24,lineHeight:1}}>{rankLabel(i)}</span>
              <div className={`${i<3?'w-14 h-14':'w-11 h-11'} rounded-full flex items-center justify-center font-black shrink-0`}
                style={{background:`${color}2A`,border:`2.5px solid ${color}${i<3?'cc':'66'}`,color,fontSize:i<3?'1.35rem':'1.1rem',boxShadow:i<3?`0 0 14px ${color}66`:undefined}}>
                {p.nickname[0]?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-black text-white truncate" style={{fontSize:i<3?'1.5rem':'1.25rem'}}>{p.nickname}</div>
              </div>
              {p.score>0&&(
                <div className="font-black shrink-0"
                  style={{color:i===0?'#F5B642':i===1?'#C8C8C8':i===2?'#CD7F32':'rgba(255,255,255,0.55)',fontSize:i<3?'1.5rem':'1.2rem',textShadow:i<3?`0 0 12px ${color}`:undefined}}>
                  {p.score}pt
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
      <div className="mx-3 mb-3 rounded-xl px-3 py-2 flex items-center gap-2 shrink-0"
        style={{background:'rgba(124,58,237,0.2)',border:'1px solid rgba(124,58,237,0.35)'}}>
        <Users className="h-3 w-3 text-purple-400 shrink-0"/>
        <span className="font-black text-white" style={{fontSize:'0.72rem'}}>
          <span style={{color:'#A855F7'}}>{sorted.length}</span> Giocatori
        </span>
        <motion.div className="ml-auto w-2 h-2 rounded-full bg-green-400 shrink-0"
          animate={{opacity:[1,0,1]}} transition={{duration:1.2,repeat:Infinity}}/>
      </div>
    </div>
  );
}

function HomeWheelGameCard({ game, onPlay, loading }:{
  game: WheelGame; onPlay:()=>void; loading:boolean;
}) {
  return (
    <AnimatePresence mode="wait">
      <motion.div key={game.slug} className="rounded-2xl"
        style={{background:'rgba(8,2,24,0.88)',border:`1.5px solid ${game.color}99`,boxShadow:`0 0 30px ${game.color}44,0 0 60px ${game.color}18`}}
        initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}
        transition={{duration:0.22}}>
        <div className="px-4 py-3.5">
          <div className="font-black text-white mb-1.5"
            style={{fontSize:'clamp(0.9rem,1.3vw,1.1rem)',fontFamily:"'Outfit','Arial Black',sans-serif",textShadow:`0 0 20px ${game.glow}88`}}>
            {game.label}
          </div>
          {/* Nota grafica: tipo di gioco (punteggio automatico vs con tanti ospiti) */}
          {(() => { const b = GAME_KIND_BADGE[game.kind]; return (
            <div className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 mb-2 font-black"
              style={{ background:`${b.color}22`, border:`1px solid ${b.color}66`, color:b.color, fontSize:'0.66rem', letterSpacing:'0.02em' }}>
              <span>{b.emoji}</span>{b.label.toUpperCase()}
            </div>
          ); })()}
          {game.locked ? (
            <div className="w-full rounded-xl py-2.5 font-black flex flex-col items-center justify-center gap-0.5"
              style={{background:'rgba(120,120,140,0.12)',border:'1px solid rgba(255,255,255,0.18)',color:'rgba(255,255,255,0.55)',fontSize:'0.82rem'}}>
              <span>🔒 Solo in Full</span>
              <span style={{fontSize:'0.6rem',fontWeight:700,opacity:0.7}}>Sblocca con IDEAeventi</span>
            </div>
          ) : game.done ? (
            <motion.button onClick={onPlay} disabled={loading}
              className="w-full rounded-xl py-2.5 font-black flex items-center justify-center gap-2 disabled:opacity-40"
              style={{background:'rgba(52,211,153,0.15)',border:'1px solid rgba(52,211,153,0.45)',color:'#34D399',fontSize:'0.82rem'}}
              whileHover={{scale:loading?1:1.02}} whileTap={{scale:loading?1:0.97}}>
              {loading?<Loader2 className="h-4 w-4 animate-spin"/>:<>✓ Rigioca</>}
            </motion.button>
          ) : (
            <motion.button onClick={onPlay} disabled={loading}
              className="w-full rounded-xl py-2.5 font-black text-white flex items-center justify-center gap-2 disabled:opacity-40"
              style={{background:`linear-gradient(135deg,${game.color} 0%,${game.glow} 100%)`,boxShadow:`0 0 18px ${game.color}55`,border:'none',fontSize:'0.82rem'}}
              whileHover={{scale:loading?1:1.02}} whileTap={{scale:loading?1:0.97}}>
              {loading?<Loader2 className="h-4 w-4 animate-spin"/>:<><Play className="h-4 w-4"/> Inizia</>}
            </motion.button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

// ── Socket ─────────────────────────────────────────────────────────────────────

function useHomeSocket(sessionId: string | null) {
  const { on, emit } = useEventSocket(null);
  useEffect(() => {
    if (!sessionId) return;
    const sid = sessionId;
    emit('join:home', sid);
    // Re-join home room on socket reconnect — useEventSocket only re-joins event:* rooms
    const socket = getSocket();
    const onReconnect = () => {
      _log('[HomeFlow] TV socket reconnected — re-joining home room', sid);
      emit('join:home', sid);
    };
    socket.on('connect', onReconnect);
    return () => {
      socket.off('connect', onReconnect);
      emit('leave:home', sid);
    };
  }, [sessionId, emit]);
  return { on, emit };
}

// ── isSafeToShowTvMessages ────────────────────────────────────────────────────
// Returns true when it is safe to show the TV message batch overlay.
// Unsafe = any moment where players are actively performing / answering.
function isSafeToShowTvMessages(session: HomeSession | null, phase: string): boolean {
  if (!session) return false;
  if (phase === 'board' || phase === 'champion') return true;
  if (session.status !== 'playing') return true;

  const rp = session.roundPayload as Record<string, unknown>;
  const mode = String(rp['mode'] ?? '');

  if (!mode) return true; // no game active

  if (mode === 'home-karaoke') {
    // v3: stato in gameConfig.karaokeHomeState (campo karaokePhase); v2: roundPayload.karaokeState (campo phase).
    const ks3 = (session.gameConfig as Record<string, unknown> | undefined)?.['karaokeHomeState'] as Record<string, unknown> | undefined;
    const ks2 = rp['karaokeState'] as Record<string, unknown> | undefined;
    const kp = String((ks3?.['karaokePhase']) ?? ks2?.['phase'] ?? '');
    // Fuori dal canto: coda/voto/transizione/finale → chat visibile. Durante il canto no (copre il video).
    return kp === 'voting' || kp === 'transition' || kp === 'queue_open' || kp === 'finale';
  }
  if (mode === 'home-ballo') {
    const bp = String(rp['balloPhase'] ?? '');
    return bp === 'result' || bp === 'booking' || bp === '';
  }
  if (mode === 'home-wordback-setup') return false; // setup board handles interactions internally
  if (mode === 'home-wordback-booking') return true;
  if (mode === 'home-wordback') return String(rp['phase'] ?? '') === 'result';
  if (mode === 'home-quizzone') {
    const qp = String(rp['phase'] ?? '');
    return qp === 'result' || qp === 'podium';
  }
  if (mode === 'home-percorso') {
    return rp['timerStartedAt'] === null || rp['timerStartedAt'] === undefined;
  }
  if (mode === 'home-flow') {
    const gfp = String(rp['gameFlowPhase'] ?? '');
    return gfp === 'booking' || gfp === 'theme_select';
  }
  if (mode === 'home-adult') return false;
  if (mode === 'home-saramusica') return false; // board handles all phases internally
  if (mode === 'home-freestyle') {
    const fp = String(rp['phase'] ?? '');
    return fp !== 'performing' && fp !== 'battle';
  }
  return false; // default unsafe (home-coppie, unknown modes)
}

// ── Main ──────────────────────────────────────────────────────────────────────

type Phase = 'welcome' | 'join' | 'board' | 'playing' | 'champion';

const BUILD_STAMP = `2026-08-22-prova1 · QA+pausa+yoga+karaokeVol · HomeGame`;
// ── Jonny padrone di casa (NUOVO avatar biondo, non il vecchio Axel) ──────────
// Usa le pose reali generate dal ritratto del nuovo Jonny (public/jonny/pose/*),
// scegliendo la posa che corrisponde al gioco in corso.
const JONNY_POSE_BASE = `${import.meta.env.BASE_URL}jonny/pose`;
function jonnyPoseFor(mode: string): string {
  if (mode === 'home-saramusica' || mode === 'home-karaoke' || mode === 'home-freestyle') return 'canta';
  if (mode === 'home-ballo') return 'flessioni';
  if (mode === 'home-adult') return 'selfie';
  if (mode === 'home-quizzone' || mode === 'home-coppie' || mode.startsWith('home-wordback')) return 'quiz';
  return 'accoglie';
}
function JonnyHost({ mode = '', size, className }: { mode?: string; size: number; className?: string }) {
  return (
    <img src={`${JONNY_POSE_BASE}/${jonnyPoseFor(mode)}.png`} alt="Jonny" draggable={false}
      className={`w-auto max-w-none select-none ${className ?? ''}`}
      style={{ height: size, objectFit: 'contain', filter: 'drop-shadow(0 12px 28px rgba(0,0,0,0.55))' }} />
  );
}

export default function HomeGame() {
  useEffect(() => {
    _log('[BuildCheck] HomeGame BUILD=' + BUILD_STAMP);
  }, []);
  const [, navigate] = useLocation();
  const urlParams = new URLSearchParams(window.location.search);
  const urlSessionId = urlParams.get('s');
  const liveCode = urlParams.get('live') ?? '';
  // Mini-schermo di controllo del presenter (?mute=1): nessun audio, così in Live
  // non si accavalla col proiettore. L'audio esce solo dalla TV.
  const isMuted = urlParams.get('mute') === '1';

  // No sessionId → redirect to the current home (planetario); sessionId present → wait for load effect
  const [phase, setPhase] = useState<Phase>('board');
  useEffect(() => {
    if (!urlSessionId) {
      _log('[RoutingCheck] /home without session redirected to /home-orbita');
      navigate('/home-orbita');
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps
  const [session, setSession] = useState<HomeSession | null>(null);
  // Telefono (stretto o basso): layout compatto — QR in flusso, barre ridotte,
  // tabellone ridisegnato in verticale. TV/PC restano identici.
  const { compact: compactScreen, portrait: portraitScreen } = useCompactScreen();
  // QR d'ingresso UNICO per tutti i giochi (karaoke incluso): badge piccolo accanto
  // ad "Attiva audio". Basta la sessione: niente più eccezioni per-gioco.
  const showSessionQR = !!session;
  const [players, setPlayers] = useState<HomePlayer[]>([]);
  // Aggiorna il roster SOLO con un array valido: una risposta del server che
  // omette `players` (es. un round force-avanzato) non deve mai azzerarlo a
  // undefined, altrimenti ogni `players.map(...)` del tabellone va in crash.
  const applyPlayers = useCallback((list?: HomePlayer[] | null) => {
    if (Array.isArray(list)) setPlayers(list);
  }, []);
  // Riposo (lib/riposo-inattivita.ts): serata chiusa.
  // Una sala d'attesa VUOTA non riposa: è la TV accesa prima che arrivino gli ospiti,
  // e la schermata di pausa coprirebbe il QR d'ingresso.
  // Una partita "in corso" non riposa mai, salvo sia ferma da 12 ore (mai chiusa): la
  // data vale solo in partita, perché in lobby gli ingressi non la aggiornano.
  useRiposo(
    !!session && session.status === 'ended',
    session?.status === 'playing' ? (session as { updatedAt?: string }).updatedAt : null,
  );
  const [loading, setLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  // Live remote: comandi da Presenter/Regia sul runtime Home (iframe TV)
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [showRanking, setShowRanking] = useState(false);
  // Ballo: brano YouTube di sottofondo scelto dal prescelto/presentatore
  const balloVideoRef = useRef<{ videoId: string; title: string } | null>(null);
  // Timer autoritativo: chiave del round in corso + istante di fine (ms epoch)
  const timerKeyRef = useRef<string>('');
  const timerEndsAtRef = useRef<number>(0);
  const [addTimeFlash, setAddTimeFlash] = useState<{ id: number; seconds: number } | null>(null);
  const [selectingGame, setSelectingGame] = useState<string | null>(null);
  const [jonnyMood, setJonnyMood] = useState<'idle' | 'excited' | 'thinking' | 'winner' | 'scoreboard' | 'correct'>('excited');
  const [jonnyMsg, setJonnyMsg] = useState('Benvenuti a JOHHY\'S WORLD!');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Tracks the last known roundPayload.mode so home:state can detect flow→ballo transition
  // even when slug/round haven't changed (both stay at sfida-ballo / 0 through the whole flow).
  const currentModeRef = useRef<string>('');
  // Tracks last known gameFlowPhase so playing-phase poll can detect home-flow transitions
  const flowPhaseRef = useRef<string>('');
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [audioWarning, setAudioWarning] = useState(false);
  const { audioEnabled, setAudioEnabled } = useAudioSettings();
  // Mirror muto: silenzia l'AudioManager all'avvio (l'audio esce solo dal proiettore)
  useEffect(() => { if (isMuted) { setAudioEnabled(false); AudioManager.stopLoop(true); } }, [isMuted, setAudioEnabled]);
  // Pausa autoritativa dal server (roundPayload.paused): copre riconnessioni e telefoni.
  useEffect(() => {
    const p = !!((session?.roundPayload as Record<string, unknown> | undefined)?.["paused"]);
    setPaused(p); pausedRef.current = p;
  }, [session]);
  const [postGame, setPostGame] = useState<{gameSlug:string;players:HomePlayer[]}|null>(null);
  const [balloEnergies, setBalloEnergies] = useState<Record<string, number>>({});     // peak — for winner/sorting
  const [balloCurrent, setBalloCurrent]   = useState<Record<string, number>>({});     // current live — for bars
  const [balloResult, setBalloResult] = useState<{
    winnerId: string | null; winnerNickname: string | null; points: number;
    teamResult?: { winnerTeamId: string; winnerTeamPlayers: { id: string; nickname: string }[]; perPlayer: number; teamScores: { teamId: string; players: { id: string; nickname: string }[]; totalEnergy: number }[] } | null;
  } | null>(null);
  const [saraMusicaWinner, setSaraMusicaWinner] = useState<{ nickname: string; points: number; round: number } | null>(null);
  // Reset saraMusicaWinner when the round changes
  useEffect(() => { setSaraMusicaWinner(null); }, [session?.currentRound]);
  const [wordbackTimeoutOverlay, setWordbackTimeoutOverlay] = useState<{ reason: string; guesserNickname: string; word: string; bonusNicknames: string[]; bonusPoints: number } | null>(null);
  const [wordbackWrongOverlay, setWordbackWrongOverlay] = useState<{ guesserNickname: string; wrongAttempts: number; remainingAttempts: number } | null>(null);
  // Reset wordback overlays when round changes
  // BUG PAROLE (Andrea "resta sempre bloccato"): dopo un timeout/3-errori il server ora
  // ruota la coppia cambiando roundPayload.mode/roundIndex MA non session.currentRound,
  // quindi questo effetto va agganciato anche a mode+roundIndex, altrimenti l'overlay
  // "TEMPO SCADUTO / in attesa…" resterebbe appiccicato sulla nuova fase di booking.
  useEffect(() => { setWordbackTimeoutOverlay(null); setWordbackWrongOverlay(null); }, [
    session?.currentRound,
    (session?.roundPayload as Record<string, unknown>)?.mode,
    (session?.roundPayload as Record<string, unknown>)?.roundIndex,
  ]);
  const [spinning, setSpinning] = useState(false);
  // Il riempimento del maxi-schermo (prima `tvZoom` sulla sola larghezza, causa dei
  // tasti tagliati in basso sulle TV) è ora gestito da <AutoFitBoard> che scala il
  // tabellone su larghezza E altezza con transform:scale → vedi RoundBoard.
  const [wheelSelected, setWheelSelected] = useState<string | null>(null);
  const [postSpinModal, setPostSpinModal] = useState(false);
  const [postGameCountdown, setPostGameCountdown] = useState<number>(5);
  // ── Home media (intro videos per game) ────────────────────────────────────
  type HomeMediaItem = { id: string; name: string; kind: string; url: string; tags: string[] };
  const [homeMedia, setHomeMedia] = useState<HomeMediaItem[]>([]);
  const [introVideo, setIntroVideo] = useState<{ url: string; slug: string; timeLimit: number } | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const introStartedRef    = useRef(false);
  const introMaxTimerRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const introStallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { on, emit } = useHomeSocket(session?.id ?? null);
  const [tabooAlarm, setTabooAlarm] = useState<TabooAlarmEvent | null>(null);
  const tabooDebounceRef = useRef<Map<string, number>>(new Map());
  const [balloSensitivity, setBalloSensitivity] = useState(1.0);
  const [sensorReadyMap, setSensorReadyMap] = useState<Record<string, boolean>>({});
  // Spectator votes per dancer: Record<dancerId, { total: number; count: number }>
  const [balloVotes, setBalloVotes] = useState<Record<string, { total: number; count: number }>>({});

  // ── Live mode Accedi ──────────────────────────────────────────────────────
  const [showAccedi, setShowAccedi] = useState(false);
  const [showPresenterQR, setShowPresenterQR] = useState(false);
  const [liveMeta, setLiveMeta] = useState<{ id: string; tvCode: string; presenterCode: string } | null>(null);
  const accediGameRef        = useRef<HTMLDivElement>(null);
  const accediGameTriggerRef = useRef<HTMLButtonElement>(null);
  const [accediGamePos, setAccediGamePos] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!liveCode) return;
    fetch(`/api/live-sessions/by-code/${liveCode}`)
      .then(r => r.ok ? r.json() as Promise<{ id: string; tvCode: string; presenterCode: string }> : null)
      .then(d => {
        if (d) {
          setLiveMeta(d);
          console.log('[LiveAccess] liveMeta loaded (HomeGame)', { liveCode, id: d.id, presenterCode: d.presenterCode, tvCode: d.tvCode });
        }
      })
      .catch(() => {});
  }, [liveCode]);

  // ── Join live session socket room → receive presenter commands (audio, blackout…) ──
  useEffect(() => {
    if (!liveMeta?.id) return;
    const liveSessionId = liveMeta.id;
    emit('live:join', { sessionId: liveSessionId });
    console.log('[LiveCmd] TV joined live socket room', liveSessionId);
    return () => { emit('live:leave', { sessionId: liveSessionId }); };
  }, [liveMeta?.id, emit]);

  useEffect(() => {
    return on('live:command', (evt: unknown) => {
      const e = evt as { command: string; payload?: Record<string, unknown> };
      console.log('[LiveCmd] received', e.command, e.payload);
      if (e.command === 'stop_audio') {
        setAudioEnabled(false);
      } else if (e.command === 'toggle_audio') {
        setAudioEnabled(!audioEnabled);
      } else if (e.command === 'set_audio_muted') {
        setAudioEnabled(!(e.payload?.muted ?? true));
      }
    });
  }, [on, setAudioEnabled, audioEnabled]);

  // ── home:command — presenter bridges game-flow commands through /home-command ──
  useEffect(() => {
    const sid = session?.id;
    if (!sid) return;
    const BASE = (import.meta.env.BASE_URL as string) ?? '/';
    const homePost = (path: string, body?: unknown) =>
      fetch(`${BASE}api/home/sessions/${sid}/${path}`.replace(/\/\//g, '/'), {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
    return on('home:command', (evt: unknown) => {
      const e = evt as { command: string; payload?: Record<string, unknown> };
      console.log('[HomeCmd] TV received', e.command, e.payload);
      if (e.command === 'select_game' && e.payload?.gameSlug) {
        void homePost('select-game', { gameSlug: e.payload.gameSlug });
      } else if (e.command === 'restart_game') {
        // Riavvia manche: riporta il gioco corrente alla prima schermata
        const slug = (e.payload?.gameSlug as string | undefined) ?? session?.gameSlug ?? undefined;
        if (slug) void homePost('select-game', { gameSlug: slug, restart: true });
      } else if (e.command === 'next_phase') {
        void homePost('next');
      } else if (e.command === 'end_game') {
        void homePost('end-game');
      } else if (e.command === 'set_audio_muted') {
        setAudioEnabled(!(e.payload?.muted ?? true));
      } else if (e.command === 'force_reveal') {
        if (timerRef.current) clearInterval(timerRef.current);
        setRevealed(true);
        setJonnyMood('correct');
      } else if (e.command === 'force_ranking') {
        // toggle esplicito se payload.show è definito, altrimenti alterna
        setShowRanking(prev => (typeof e.payload?.show === 'boolean' ? (e.payload!.show as boolean) : !prev));
      } else if (e.command === 'pause') {
        pausedRef.current = true;
        setPaused(true);
      } else if (e.command === 'resume') {
        pausedRef.current = false;
        setPaused(false);
      }
    });
  }, [on, session?.id, setAudioEnabled]);
  // Close Accedi portal panel on outside click
  useEffect(() => {
    if (!showAccedi) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      const insidePanel   = accediGameRef.current?.contains(target) ?? false;
      const insideTrigger = accediGameTriggerRef.current?.contains(target) ?? false;
      if (!insidePanel && !insideTrigger) setShowAccedi(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showAccedi]);

  // ── TV Messaggi Segreti state ─────────────────────────────────────────────
  interface TvChatMsg { id: string; senderNickname: string; isAnonymous: boolean; text: string; createdAt: string; }
  const [tvChatQueue, setTvChatQueue] = useState<TvChatMsg[]>([]);
  const [tvChatBatch, setTvChatBatch] = useState<TvChatMsg[]>([]);
  const [tvChatVisible, setTvChatVisible] = useState(false);
  const tvChatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleBalloSensitivity = useCallback((s: number) => {
    setBalloSensitivity(s);
    if (session?.id) emit('home:set_ballo_sensitivity', { sessionId: session.id, sensitivity: s });
  }, [emit, session?.id]);

  // Derived
  const gamesPlayed = useMemo<string[]>(() => {
    const cfg = session?.gameConfig ?? {};
    return (cfg.gamesPlayed as string[]) ?? [];
  }, [session]);

  // ── Tier gate (demo / full) ────────────────────────────────────────────────
  // "demo" = showroom gratuito: niente Adult, Karaoke Live bloccato, temi custom off.
  // Default demo se il tier manca; le sessioni "full" del ponte restano complete.
  const tier = String((session?.gameConfig as Record<string, unknown> | undefined)?.tier ?? 'demo');
  const isDemo = tier !== 'full';
  // Selfie/avatar dei giocatori (mappa in gameConfig): usati nelle pill/classifiche.
  const playerAvatars = ((session?.gameConfig as Record<string, unknown> | undefined)?.playerAvatars ?? {}) as Record<string, string>;
  // Giocatori arricchiti con l'avatar, da passare ai board (così usano pl.avatarUrl).
  const playersWithAvatars = useMemo(() => players.map(p => ({ ...p, avatarUrl: playerAvatars[p.id] ?? p.avatarUrl })), [players, playerAvatars]);

  // Lockdown NON è un gioco della ruota: è una MODALITÀ a sé (accanto a Home/Live/
  // Burraco). Una "stanza Lockdown" è una sessione con selectedGames === ['lockdown']:
  // lì si avvia Lockdown diretto, senza ruota. In tutte le altre stanze Lockdown è
  // escluso dalla ruota dei party game.
  const lockdownRoom = useMemo(() => {
    const sel = (session?.gameConfig?.selectedGames as string[] | undefined) ?? [];
    return sel.length === 1 && sel[0] === 'lockdown';
  }, [session]);

  const visibleGames = useMemo(() => {
    const cfg = session?.gameConfig ?? {};
    const demo = String((cfg as Record<string, unknown>).tier ?? 'demo') !== 'full';
    const selected = (cfg.selectedGames as string[] | undefined) ?? [];
    let list = selected.length > 0 ? ALL_GAMES.filter(g => selected.includes(g.slug)) : ALL_GAMES;
    // Lockdown fuori dalla ruota (è una modalità a sé).
    list = list.filter(g => g.slug !== 'lockdown');
    // In demo l'Adult è nascosto del tutto (Karaoke resta visibile ma bloccato → vedi wheelGames).
    if (demo) list = list.filter(g => g.slug !== 'adult-only');
    return list;
  }, [session]);

  const cfgPhase = useMemo(() => {
    const cfg = session?.gameConfig ?? {};
    return (cfg.phase as string) ?? 'join';
  }, [session]);

  // Ballo: video di sottofondo. Nuovo flow "tutti ballano" → payload.currentVideo
  // (uno per manche); fallback al vecchio gameConfig.balloVideo per compatibilità.
  const balloVideo = useMemo<{ videoId: string; title: string; startSeconds?: number } | null>(() => {
    const rp = session?.roundPayload as Record<string, unknown> | undefined;
    const cv = rp?.["currentVideo"] as { videoId: string; title: string; startSeconds?: number } | null | undefined;
    if (cv?.videoId) return cv;
    const cfg = session?.gameConfig ?? {};
    return (cfg.balloVideo as { videoId: string; title: string; startSeconds?: number } | null) ?? null;
  }, [session]);
  useEffect(() => { balloVideoRef.current = balloVideo; }, [balloVideo]);
  const balloActive = useMemo(() => {
    const rp = session?.roundPayload as Record<string, unknown> | undefined;
    return String(rp?.mode ?? '') === 'home-ballo';
  }, [session]);

  // ── Wheel arena ─────────────────────────────────────────────────────────────
  const wheelGames = useMemo<WheelGame[]>(() =>
    visibleGames.map(g => ({
      slug:  g.slug,
      label: g.name,
      short: WHEEL_EXTRAS[g.slug]?.short ?? g.name.split(' ')[0].toUpperCase().slice(0,7),
      color: g.color,
      glow:  WHEEL_EXTRAS[g.slug]?.glow ?? g.color,
      done:  gamesPlayed.includes(g.slug),
      kind:  gameKind(g.slug),
      // In demo Karaoke Live e Lockdown sono visibili ma bloccati (🔒 "Solo in Full").
      locked: isDemo && (g.slug === 'karaoke-battle' || g.slug === 'lockdown'),
    }))
  , [visibleGames, gamesPlayed, isDemo]);

  const wheelSelectedGame = useMemo<WheelGame>(() => {
    const bySlug = wheelGames.find(g => g.slug === wheelSelected);
    if (bySlug && !bySlug.locked) return bySlug;
    return wheelGames.find(g => !g.done && !g.locked) ?? wheelGames.find(g => !g.locked) ?? wheelGames[0] ?? {
      slug:'quizzone',label:'Quizzone',short:'QUIZZONE',color:'#F5B642',glow:'#FCD34D',done:false,kind:'auto'
    };
  }, [wheelGames, wheelSelected]);

  const handleWheelSpin = useCallback(() => {
    if (spinning || wheelGames.length === 0) return;
    const playable = wheelGames.filter(g => !g.locked);
    const available = playable.filter(g => !g.done);
    const pool = available.length > 0 ? available : (playable.length > 0 ? playable : wheelGames);
    // Single game available — skip animation, go straight to modal
    if (pool.length === 1) {
      setWheelSelected(pool[0].slug);
      setPostSpinModal(true);
      return;
    }
    const rnd = pool[Math.floor(Math.random() * pool.length)];
    setWheelSelected(rnd.slug);
    setSpinning(true);
    setTimeout(() => { setSpinning(false); setPostSpinModal(true); }, 3000);
  }, [spinning, wheelGames]);

  // ── Audio unlock ────────────────────────────────────────────────────────────
  const unlockAudio = useCallback((_src?: string) => {
    setAudioUnlocked(true);
    AudioManager.stopLoop(true);
    void AudioManager.playLoop('hub', 'lobby_loop').then(started => {
      if (!started) setAudioWarning(true);
    });
  }, []);

  // ── Load session from URL ────────────────────────────────────────────────────
  useEffect(() => {
    if (!urlSessionId) return;
    fetch(`/api/home/sessions/${urlSessionId}`)
      .then(r => r.ok ? r.json() : null)
      .then((data: { session: HomeSession; players: HomePlayer[] } | null) => {
        if (!data) { navigate('/home-setup'); return; }
        setSession(data.session);
        applyPlayers(data.players);
        const cfg = data.session.gameConfig ?? {};
        const p = (cfg.phase as string) ?? 'join';
        if (data.session.status === 'ended') {
          setPhase('champion');
        } else if (data.session.status === 'playing') {
          if (p === 'board') {
            // Between games: show board UI + start lobby music
            _log('[AudioFlowDebug] load-session status=playing phase=board — playLoop hub/lobby_loop');
            setPhase('board');
            AudioManager.stopLoop(true);
            void AudioManager.playLoop('hub', 'lobby_loop');
          } else {
            // Game in progress — restore correct music based on mode
            const flowMode = String(data.session.roundPayload?.mode ?? '');
            _log('[AudioFlowDebug] load-session status=playing phase=playing flowMode=' + flowMode + ' slug=' + (data.session.gameSlug ?? 'null'));
            setPhase('playing');
            setRevealed(false);
            if (flowMode === 'home-flow') {
              // Flow phases (theme_select/booking/confirm/countdown) use lobby music
              void AudioManager.playLoop('hub', 'lobby_loop');
            } else {
              AudioManager.stopLoop(true);
              void AudioManager.playLoop(data.session.gameSlug ?? 'hub', 'round_loop');
            }
          }
        } else if (p === 'board') {
          setPhase('board');
          AudioManager.stopLoop(true);
          void AudioManager.playLoop('hub', 'lobby_loop');
        } else {
          // Session is in lobby/waiting state — hand off to the lobby page
          navigate(`/home-lobby/${data.session.joinCode}`);
          return;
        }
      })
      .catch(() => navigate('/home-setup'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSessionId]);

  // ── Socket listeners ─────────────────────────────────────────────────────────
  useEffect(() => {
    const u1 = on<{ session: HomeSession; players: HomePlayer[] }>('home:state', (d) => {
      const newMode  = String(d.session.roundPayload?.mode ?? '');
      const newFlowPhase = String(d.session.roundPayload?.gameFlowPhase ?? '');
      const prevMode = currentModeRef.current;
      _log('[HomeFlow] TV received home:state — mode:', newMode, '| gameFlowPhase:', newFlowPhase, '| status:', d.session.status);
      // ── Fallback: flow→ballo detected in home:state (handles missed home:round) ──
      // currentModeRef is set by home:round first in the normal path, so this only fires
      // when home:round was truly missed.
      if (prevMode === 'home-flow' && newMode === 'home-ballo') {
        _log('[BalloFlow] home:state (TV): flow→ballo fallback — starting ballo timer');
        currentModeRef.current = newMode;
        flowPhaseRef.current = newFlowPhase;
        setBalloEnergies({});
        setBalloCurrent({});
        setBalloResult(null);
        startTimer(Number(d.session.roundPayload?.timeLimit ?? 15), String(d.session.roundPayload?.roundStartedAt ?? 'ballo'));
        AudioManager.stopLoop(true);
        const hasBalloVideo = !!((d.session.gameConfig as Record<string, unknown> | undefined)?.balloVideo);
        if (!hasBalloVideo) void AudioManager.playLoop('sfida-ballo', 'round_loop');
      } else {
        currentModeRef.current = newMode;
        flowPhaseRef.current = newFlowPhase;
      }
      setSession(d.session);
      applyPlayers(d.players);
    });
    const u2 = on<{ session: HomeSession; players: HomePlayer[] }>('home:board', (d) => {
      setSession(d.session);
      applyPlayers(d.players);
      setPhase('board');
      setJonnyMood('excited');
      setJonnyMsg('Scegli il tuo gioco!');
      _log('[AudioTrace] home:board — stopLoop then playLoop hub/lobby_loop');
      setBalloResult(null);
      AudioManager.stopLoop(true);
      void AudioManager.playLoop('hub', 'lobby_loop');
    });
    const u3 = on<{ session: HomeSession; players: HomePlayer[]; payload: Record<string, unknown> }>('home:game_started', (d) => {
      setSession(d.session);
      applyPlayers(d.players);
      setPhase('playing');
      setRevealed(false);
      setBalloEnergies({});
      setBalloCurrent({});
      setBalloResult(null);
      setJonnyMood('thinking');
      // Flow pilot: skip timer + audio — music stays as lobby, switches on first home:round
      if (String(d.session.roundPayload?.mode ?? '') === 'home-flow') {
        _log('[HomeAudioFlow] home:game_started flow — skipping timer+audio, phase=theme_select');
        return;
      }
      startTimer(Number(d.payload?.timeLimit ?? 30), String(d.payload?.roundStartedAt ?? `gs${d.session.currentRound}`));
      _log('[AudioTrace] home:game_started — stopLoop then playLoop', { slug: d.session.gameSlug ?? 'global', type: 'round_loop' });
      AudioManager.stopLoop(true);
      void AudioManager.playLoop(d.session.gameSlug ?? 'global', 'round_loop');
      // Johhy presenta il gioco con la sua voce (abbassa la musica mentre parla).
      // Via orchestratore: solo sul monitor (audience public, niente eco sui telefoni) e
      // un solo playback per presentazione (dedup su slug+avvio, no replay da re-delivery).
      if (d.session.gameSlug) {
        playCue(
          { id: `gs:${d.session.gameSlug}:${String(d.payload?.roundStartedAt ?? d.session.currentRound)}`, scriptKey: d.session.gameSlug, audience: 'public' },
          { role: 'public' },
        );
      }
    });
    const u4 = on<{ round: number; payload: Record<string, unknown> }>('home:round', (d) => {
      const roundMode = String(d.payload?.mode ?? '');
      const prevMode  = currentModeRef.current;
      currentModeRef.current = roundMode;
      _log('[BalloFlow] home:round (TV) → mode:', roundMode, '| prevMode:', prevMode, '| round:', d.round);
      setSession(prev => prev ? { ...prev, currentRound: d.round, roundPayload: d.payload } : prev);
      setRevealed(false);
      setBalloEnergies({});
      setBalloCurrent({});
      setBalloResult(null);
      setBalloVotes({});
      startTimer(Number(d.payload?.timeLimit ?? 30), String(d.payload?.roundStartedAt ?? `r${d.round}`));
      setJonnyMood('thinking');
      // Audio switch: covers both normal ballo AND flow→ballo transition
      if (roundMode === 'home-ballo') {
        AudioManager.stopLoop(true);
        // Se il prescelto/presentatore ha scelto un brano YouTube, il video fornisce
        // la musica → NON avviare il loop audio del ballo.
        if (balloVideoRef.current) {
          _log('[HomeAudioFlow] home:round home-ballo — brano YouTube attivo, skip loop');
        } else {
          _log('[HomeAudioFlow] home:round home-ballo — switching to ballo audio');
          void AudioManager.playLoop('sfida-ballo', 'round_loop');
        }
      } else if (ROUND_MODE_AUDIO_SLUG[roundMode]) {
        // Giochi del flow (quizzone/saramusica): ora fanno partire il LORO loop invece
        // di restare sulla musica della lobby. playLoop è idempotente sullo stesso
        // slug/type, quindi i round successivi non ricreano l'elemento audio.
        const slug = ROUND_MODE_AUDIO_SLUG[roundMode]!;
        _log('[HomeAudioFlow] home:round', roundMode, '— switching to', slug, 'round_loop');
        AudioManager.stopLoop(true);
        void AudioManager.playLoop(slug, 'round_loop');
      }
    });
    const u5 = on<{ session: HomeSession; players: HomePlayer[]; gameSlug: string }>('home:game_ended', (d) => {
      setSession(d.session);
      applyPlayers(d.players);
      setJonnyMood('winner');
      setJonnyMsg(`${ALL_GAMES.find(g => g.slug === d.gameSlug)?.name ?? 'Gioco'} completato! 🎉`);
      _log('[AudioFlowDebug] home:game_ended — stopLoop then playLoop hub/lobby_loop for post-game screen');
      AudioManager.stopLoop(true);
      void AudioManager.playLoop('hub', 'lobby_loop');
      setPostGame({ gameSlug: d.gameSlug, players: d.players });
    });
    const u6 = on<{ session: HomeSession; players: HomePlayer[] }>('home:champion', (d) => {
      setSession(d.session);
      applyPlayers(d.players);
      setPhase('champion');
      setJonnyMood('winner');
      AudioManager.stopLoop(true);
      void AudioManager.playStinger('global', 'podium_theme');
    });
    const u7 = on<{ payload: Record<string, unknown>; players: HomePlayer[] }>('home:card_flip', (d) => {
      setSession(prev => prev ? { ...prev, roundPayload: d.payload } : prev);
      if (d.players) applyPlayers(d.players);
    });
    const u8 = on<{ currentEnergies: Record<string, number>; peakEnergies: Record<string, number>; round: number }>('home:ballo_live', (d) => {
      _log('[BalloTrace:tv] received home:ballo_live', { current: d.currentEnergies, peak: d.peakEnergies });
      setBalloCurrent(d.currentEnergies);
      setBalloEnergies(d.peakEnergies);
    });
    const u9 = on<{ winnerId: string | null; winnerNickname: string | null; points: number; energies: Record<string, number>; teamResult?: { winnerTeamId: string; winnerTeamPlayers: { id: string; nickname: string }[]; perPlayer: number; teamScores: { teamId: string; players: { id: string; nickname: string }[]; totalEnergy: number }[] } | null }>('home:ballo_result', (d) => {
      _log('[BalloTrace:tv] received home:ballo_result', { winnerId: d.winnerId, teamResult: d.teamResult });
      // Optimistic score update for solo winner
      if (d.winnerId) setPlayers(prev => prev.map(p => p.id === d.winnerId ? { ...p, score: p.score + d.points } : p));
      // Optimistic score update for team winners
      if (d.teamResult) setPlayers(prev => prev.map(p => d.teamResult?.winnerTeamPlayers.some(m => m.id === p.id) ? { ...p, score: p.score + d.teamResult!.perPlayer } : p));
      setBalloEnergies(d.energies ?? {});
      setBalloResult({ winnerId: d.winnerId, winnerNickname: d.winnerNickname, points: d.points, teamResult: d.teamResult ?? null });
      setRevealed(true);
      if (timerRef.current) clearInterval(timerRef.current);
      setJonnyMood('winner');
    });
    const u10 = on<{ sessionId: string; round: number; correctIndex: number }>('home:quiz_all_answered', (d) => {
      _log('[QuizTrace:tv] received home:quiz_all_answered', d);
      // NON rivelare in anticipo: "tutti hanno risposto" è solo un indicatore.
      // La risposta si mostra allo scadere del tempo o quando l'host clicca "Rivela".
      setJonnyMood('excited');
    });
    const u11 = on<{ playerId: string; nickname: string; round: number; points: number }>('home:saramusica_winner', (d) => {
      _log('[SaraTrace:tv] received home:saramusica_winner', d);
      setSaraMusicaWinner({ nickname: d.nickname, points: d.points, round: d.round });
      setPlayers(prev => prev.map(p => p.id === d.playerId ? { ...p, score: p.score + d.points } : p));
      setRevealed(true);
      if (timerRef.current) clearInterval(timerRef.current);
      setJonnyMood('excited');
    });

    const u12 = on<{ sessionId: string; playerId: string; sensorReady: boolean }>('home:player_sensor_ready', (d) => {
      setSensorReadyMap(prev => ({ ...prev, [d.playerId]: d.sensorReady }));
    });

    const u13 = on<TabooAlarmEvent>('home:wordback_taboo_alarm', (d) => {
      const now = Date.now();
      const last = tabooDebounceRef.current.get(d.playerId) ?? 0;
      if (now - last < 2000) return;
      tabooDebounceRef.current.set(d.playerId, now);
      setTabooAlarm(d);
      AudioManager.playGlobalStinger('taboo_alarm');
      setTimeout(() => setTabooAlarm(prev => prev?.timestamp === d.timestamp ? null : prev), 3000);
    });

    const u14 = on<{ round: number; totals: Record<string, { total: number; count: number }> }>('home:ballo_vote_update', (d) => {
      setBalloVotes(d.totals);
    });

    const u15 = on<{ reason: string; guesserId: string; suggesterId: string; guesserNickname?: string; word: string; wrongAttempts?: number; bonusPlayerIds: string[]; bonusNicknames: string[]; bonusPoints: number }>('home:wordback_timeout', (d) => {
      setWordbackTimeoutOverlay({ reason: d.reason, guesserNickname: d.guesserNickname ?? '', word: d.word, bonusNicknames: d.bonusNicknames, bonusPoints: d.bonusPoints });
      if (timerRef.current) clearInterval(timerRef.current);
    });

    const u16 = on<{ guesserId: string; guesserNickname: string; word: string; wrongAttempts: number; remainingAttempts: number; penalty: number }>('home:wordback_wrong', (d) => {
      setWordbackWrongOverlay({ guesserNickname: d.guesserNickname, wrongAttempts: d.wrongAttempts, remainingAttempts: d.remainingAttempts });
      setTimeout(() => setWordbackWrongOverlay(null), 2500);
    });

    const u17 = on<{ queue: unknown[] }>('home:chat_tv_queue_update', (d) => {
      setTvChatQueue(d.queue as TvChatMsg[]);
    });
    // Secondi aggiuntivi da Regia/Presenter → estende il countdown + mostra "+Ns" verde
    const u18 = on<{ seconds: number }>('home:add_time', (d) => addTimerSeconds(Number(d.seconds ?? 15)));
    return () => { u1?.(); u2?.(); u3?.(); u4?.(); u5?.(); u6?.(); u7?.(); u8?.(); u9?.(); u10?.(); u11?.(); u12?.(); u13?.(); u14?.(); u15?.(); u16?.(); u17?.(); u18?.(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  // ── TV Messaggi Segreti: safe-window batch display ───────────────────────────
  useEffect(() => {
    if (tvChatQueue.length === 0 || tvChatVisible) return;
    if (!isSafeToShowTvMessages(session, phase)) return;
    const batch = tvChatQueue.slice(0, 5);
    setTvChatBatch(batch);
    setTvChatVisible(true);
    setTvChatQueue(prev => prev.slice(batch.length));
    if (session?.id) emit('home:chat_tv_batch_shown', { sessionId: session.id, messageIds: batch.map(m => m.id) });
    if (tvChatTimerRef.current) clearTimeout(tvChatTimerRef.current);
    tvChatTimerRef.current = setTimeout(() => { setTvChatVisible(false); setTvChatBatch([]); }, 6000);
  }, [tvChatQueue.length, tvChatVisible, session, phase, emit]);

  // ── Polling fallback in playing phase (home-flow sessions only) ──────────────
  // Catches gameFlowPhase transitions (theme_select→booking, booking→confirm, etc.)
  // that socket delivery may miss after a reconnect.
  useEffect(() => {
    if (phase !== 'playing' || !session?.id) return;
    const sid = session.id;
    const interval = setInterval(() => {
      if (document.hidden) return;
      fetch(`/api/home/sessions/${sid}`)
        .then(r => r.ok ? r.json() : null)
        .then((d: { session: HomeSession; players: HomePlayer[] } | null) => {
          if (!d) return;
          const polledMode = String(d.session.roundPayload?.mode ?? '');
          const polledPhase = String(d.session.roundPayload?.gameFlowPhase ?? '');
          const isFlow = polledMode === 'home-flow' || currentModeRef.current === 'home-flow';
          const phaseChanged = isFlow && polledPhase !== flowPhaseRef.current;
          // P3: During booking, always refresh — bookedPlayers may change without the
          // gameFlowPhase changing, so a phase-diff check alone misses new bookings.
          const bookingRefresh = isFlow && polledPhase === 'booking';
          if (phaseChanged || bookingRefresh) {
            _log('[HomeFlow] TV polling: phase', flowPhaseRef.current, '→', polledPhase, '| bookingRefresh:', bookingRefresh);
            flowPhaseRef.current = polledPhase;
            currentModeRef.current = polledMode;
            setSession(d.session);
            applyPlayers(d.players);
          }
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, session?.id]);

  // ── Polling fallback in join ──────────────────────────────────────────────────
  useEffect(() => {
    if ((phase !== 'join' && phase !== 'board') || !session?.id) return;
    const sid = session.id;
    const interval = setInterval(() => {
      if (document.hidden) return;
      fetch(`/api/home/sessions/${sid}`)
        .then(r => r.ok ? r.json() : null)
        .then((d: { session: HomeSession; players: HomePlayer[] } | null) => {
          if (!d) return;
          applyPlayers(d.players);
          setSession(d.session);
          if (d.session.status === 'playing') {
            setPhase('playing');
            setRevealed(false);
            startTimer(Number(d.session.roundPayload?.timeLimit ?? 30), String(d.session.roundPayload?.roundStartedAt ?? `poll${d.session.currentRound}`));
          } else if (d.session.status === 'ended') {
            setPhase('champion');
          }
        })
        .catch(() => {});
    }, 4000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, session?.id]);

  // ── Timer ────────────────────────────────────────────────────────────────────
  // Timer autoritativo basato su un istante di fine. `key` identifica il round
  // (di solito roundStartedAt): se il timer per la STESSA key è già in corso non
  // viene resettato → niente più countdown che rimbalzano (30→20→30) quando
  // socket/poll riconsegnano lo stesso round.
  const startTimer = useCallback((seconds: number, key?: string) => {
    const k = key ?? '';
    if (k && k === timerKeyRef.current && timerRef.current) return;
    timerKeyRef.current = k;
    if (timerRef.current) clearInterval(timerRef.current);
    timerEndsAtRef.current = Date.now() + seconds * 1000;
    setTimeLeft(seconds);
    const tick = () => {
      if (pausedRef.current) { timerEndsAtRef.current += 250; return; } // pausa: sposta la fine
      const rem = Math.max(0, Math.ceil((timerEndsAtRef.current - Date.now()) / 1000));
      setTimeLeft(rem);
      if (rem <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        setRevealed(true);
        setJonnyMood('correct');
      }
    };
    tick();
    timerRef.current = setInterval(tick, 250);
  }, []);

  // Aggiunge secondi al countdown in corso (solo Regia/Presenter via home:add_time).
  const addTimerSeconds = useCallback((n: number) => {
    if (timerEndsAtRef.current) {
      timerEndsAtRef.current += n * 1000;
      setTimeLeft(Math.max(0, Math.ceil((timerEndsAtRef.current - Date.now()) / 1000)));
    }
    setAddTimeFlash({ id: Date.now(), seconds: n });
  }, []);
  useEffect(() => {
    if (!addTimeFlash) return;
    const t = setTimeout(() => setAddTimeFlash(null), 1500);
    return () => clearTimeout(t);
  }, [addTimeFlash]);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  // ── WordBack timer-zero: notify server when TV countdown hits 0 ──────────────
  // The server will close the round, award +50 to eligible players, and emit
  // home:wordback_timeout so all clients (phone + TV) lock the round.
  const wordbackTimeoutFiredRef = useRef(false);
  useEffect(() => {
    if (timeLeft !== 0) { wordbackTimeoutFiredRef.current = false; return; }
    if (!session?.id) return;
    const mode = String(session.roundPayload?.mode ?? '');
    if (mode !== 'home-wordback') return;
    if (wordbackTimeoutFiredRef.current) return;
    wordbackTimeoutFiredRef.current = true;
    _log('[WordBackTimer:tv] timeLeft=0 — POST /wordback-timeout');
    fetch(`/api/home/sessions/${session.id}/wordback-timeout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    }).catch((err) => _log('[WordBackTimer:tv] timeout POST failed', err));
  }, [timeLeft, session?.id, session?.roundPayload?.mode]);

  // ── Fetch home media (intro videos tagged home_intro_{slug}) ───────────────
  useEffect(() => {
    fetch('/api/media')
      .then(r => r.ok ? r.json() : [])
      .then((items: HomeMediaItem[]) => {
        setHomeMedia(items.filter(m => m.kind === 'video' && m.tags?.some(t => t.startsWith('home_intro_'))));
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getIntroVideoUrl = useCallback((slug: string): string | null => {
    const tag = `home_intro_${slug}`;
    return homeMedia.find(m => m.tags?.includes(tag))?.url ?? null;
  }, [homeMedia]);

  /**
   * Single protected entry-point for starting the game after the intro video.
   * Idempotent: uses introStartedRef so it fires at most once per intro, regardless
   * of how many failsafe paths (onEnded, timeout, stall, error) converge.
   */
  const safeStartGame = useCallback((video: { url: string; slug: string; timeLimit: number }) => {
    if (introStartedRef.current) return;
    introStartedRef.current = true;
    if (introMaxTimerRef.current)   { clearTimeout(introMaxTimerRef.current);   introMaxTimerRef.current   = null; }
    if (introStallTimerRef.current) { clearTimeout(introStallTimerRef.current); introStallTimerRef.current = null; }
    setIntroVideo(null);
    setVideoLoading(false);
    setPhase('playing');
    setRevealed(false);
    setJonnyMood('thinking');
    startTimer(video.timeLimit);
    AudioManager.stopLoop(true);
    void AudioManager.playLoop(video.slug, 'round_loop');
  }, [startTimer]);

  // ── Intro-video lifecycle: reset guard, start 20 s max-duration failsafe ─────
  useEffect(() => {
    if (!introVideo) return;
    introStartedRef.current = false;
    setVideoLoading(true);
    const snapshot = introVideo;
    introMaxTimerRef.current = setTimeout(() => {
      console.warn('[IntroVideo] 20 s timeout — force-starting game');
      safeStartGame(snapshot);
    }, 20_000);
    return () => {
      if (introMaxTimerRef.current)   { clearTimeout(introMaxTimerRef.current);   introMaxTimerRef.current   = null; }
      if (introStallTimerRef.current) { clearTimeout(introStallTimerRef.current); introStallTimerRef.current = null; }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introVideo?.url]);

  // Dissolvi la musica di fondo mentre parte il video introduttivo (ha audio suo).
  // Johhy smette di parlare: la sua voce non deve sovrapporsi all'audio del video.
  useEffect(() => {
    if (!introVideo) return;
    JonnyVoice.stop();
    AudioManager.duck();
    return () => AudioManager.unduck();
  }, [introVideo?.url]);

  // ── Board phase audio catchall — covers all paths to board (session load,
  //    socket, post-game, goToBoard) with a single reactive trigger ──────────────
  useEffect(() => {
    if (phase !== 'board' || !session?.id) return;
    AudioManager.stopLoop(true);
    void AudioManager.playLoop('hub', 'lobby_loop');
  }, [phase, session?.id]);

  // ── API ───────────────────────────────────────────────────────────────────────

  const createSession = async () => {
    unlockAudio();
    setLoading(true);
    try {
      const r = await fetch('/api/home/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostName: 'Casa' }),
      });
      const s: HomeSession = await r.json();
      setSession(s);
      setPhase('join');
      navigate(`/home?s=${s.id}`, { replace: true });
      setJonnyMood('excited');
      setJonnyMsg('Aspettiamo i giocatori!');
    } finally { setLoading(false); }
  };

  const goToBoard = async () => {
    if (!session) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/ready`, { method: 'POST' });
      const d = await r.json() as { session: HomeSession; players: HomePlayer[] };
      setSession(d.session);
      applyPlayers(d.players);
      setPhase('board');
      setJonnyMood('excited');
      setJonnyMsg('Scegli il gioco!');
      AudioManager.stopLoop(true);
      void AudioManager.playLoop('hub', 'lobby_loop');
    } finally { setLoading(false); }
  };

  const selectGame = async (slug: string) => {
    if (!session || selectingGame) return;
    // Tier gate: in demo Adult e Karaoke Live non sono avviabili (difesa lato client).
    // Lockdown è la sua modalità dedicata: nella stanza Lockdown si avvia sempre.
    // Giochi bloccati in demo → invece di un lucchetto muto, invito a passare a Live.
    if (isDemo && (slug === 'adult-only' || slug === 'karaoke-battle')) { navigate('/passa-a-live'); return; }
    if (isDemo && slug === 'lockdown' && !lockdownRoom) { navigate('/passa-a-live'); return; }
    setSelectingGame(slug);
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/select-game`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameSlug: slug }),
      });
      if (!r.ok) { alert('Errore nell\'avvio del gioco'); return; }
      const d = await r.json() as { session: HomeSession; players: HomePlayer[] };
      setSession(d.session);
      applyPlayers(d.players);
      const game = ALL_GAMES.find(g => g.slug === slug);
      setJonnyMsg(`${game?.name ?? slug} iniziato!`);

      // ── GameFlowEngine pilot: theme_select → booking → confirm → countdown ──
      // Do NOT start timer, do NOT switch audio, do NOT show intro video.
      // Music keeps playing (lobby_loop). Audio switches on first home:round.
      if (String(d.session.roundPayload?.mode ?? '') === 'home-flow') {
        _log('[HomeAudioFlow] flow mode detected in selectGame — keeping lobby audio, entering theme_select');
        setPhase('playing');
        return;
      }

      // ── Normal path ──────────────────────────────────────────────────────────
      const timeLimit = Number(d.session.roundPayload?.timeLimit ?? 30);
      // Hard stop board music before anything
      AudioManager.stopLoop(true);
      const videoUrl = getIntroVideoUrl(slug);
      if (videoUrl) {
        // Show fullscreen intro video — game starts when video ends/errors/skipped
        setIntroVideo({ url: videoUrl, slug, timeLimit });
      } else {
        // No video — start game immediately
        setPhase('playing');
        setRevealed(false);
        startTimer(timeLimit);
        setJonnyMood('thinking');
        void AudioManager.playLoop(slug, 'round_loop');
      }
    } finally { setSelectingGame(null); }
  };

  // Stanza Lockdown: appena si arriva al tabellone, avvia Lockdown diretto (niente
  // ruota). Una volta sola per sessione (finché non è già in lockdown).
  const lockdownAutostarted = useRef(false);
  useEffect(() => {
    if (!lockdownRoom) return;
    if (session?.gameSlug === 'lockdown') { lockdownAutostarted.current = true; return; }
    // Avvia appena il board è attivo (board O playing senza gioco): NON dipende più
    // solo dalla fase 'board' (era la causa del caricamento perenno di Lockdown).
    if (phase !== 'board' && phase !== 'playing') return;
    if (lockdownAutostarted.current || selectingGame) return;
    lockdownAutostarted.current = true;
    void selectGame('lockdown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockdownRoom, phase, session?.gameSlug]);

  // Gioco singolo lanciato DIRETTO (dalla bolla della home / dopo il QR): la stanza ha
  // un solo gioco selezionato → NIENTE ruota di scelta. Appena si arriva al tabellone,
  // si avvia subito quell'unico gioco, come fa Lockdown. La SERATA LIVE (più giochi) e
  // Lockdown (effetto dedicato sopra) restano invariati. Fonte: selectedGames.length === 1.
  const singleGameSlug = useMemo<string | null>(() => {
    const sel = (session?.gameConfig?.selectedGames as string[] | undefined) ?? [];
    if (sel.length !== 1) return null;
    if (sel[0] === 'lockdown') return null; // già gestito dall'auto-start Lockdown
    return sel[0] ?? null;
  }, [session]);

  const singleGameAutostarted = useRef(false);
  useEffect(() => {
    if (!singleGameSlug) return;
    if (session?.gameSlug === singleGameSlug) { singleGameAutostarted.current = true; return; }
    // Avvia appena il tabellone è attivo (board, o playing senza gioco in corso).
    if (phase !== 'board' && phase !== 'playing') return;
    if (singleGameAutostarted.current || selectingGame) return;
    singleGameAutostarted.current = true;
    void selectGame(singleGameSlug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [singleGameSlug, phase, session?.gameSlug]);

  // Musica DEDICATA della stanza Lockdown (prima mancava del tutto): ambient inquietante
  // in attesa, tensione urgente quando il gioco è in corso. File: audio/jonny-world/lockdown/.
  useEffect(() => {
    if (!lockdownRoom || isMuted) return;
    const inGame = session?.gameSlug === 'lockdown' && phase === 'playing';
    // In gioco la musica è PER STANZA e la pilota LockdownBoard (conosce la stanza
    // corrente); qui gestiamo solo l'attesa/lobby.
    if (inGame) return;
    AudioManager.stopLoop(true);
    void AudioManager.playLoop('lockdown', 'lobby_loop');
  }, [lockdownRoom, phase, session?.gameSlug, isMuted]);

  const nextRound = async () => {
    if (!session) return;
    const finishedSlug = session.gameSlug;
    setLoading(true);
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/next`, { method: 'POST' });
      if (!r.ok) {
        console.warn('nextRound rejected', r.status);
        return;
      }
      const d = await r.json() as { gameEnded?: boolean; session: HomeSession; payload?: Record<string, unknown>; players?: HomePlayer[] };
      if (d.gameEnded) {
        setSession(d.session);
        if (d.players) applyPlayers(d.players);
        setJonnyMood('winner');
        _log('[AudioFlowDebug] nextRound gameEnded — stopLoop then playLoop hub/lobby_loop for post-game screen');
        AudioManager.stopLoop(true);
        void AudioManager.playLoop('hub', 'lobby_loop');
        setPostGame({ gameSlug: finishedSlug ?? '', players: d.players ?? players });
      } else {
        setSession(d.session);
        setRevealed(false);
        startTimer(Number(d.payload?.timeLimit ?? 30), String(d.payload?.roundStartedAt ?? `next${d.session.currentRound}`));
        setJonnyMood('thinking');
      }
    } finally { setLoading(false); }
  };

  // ── Ballo tournament: call ballo-round-end when dance timer hits zero ─────────
  // This scores the round and sets balloPhase:'result' WITHOUT advancing the round.
  // The host then clicks "PROSSIMA SFIDA" (ballo-stage-next) or "FINE BALLO" (end-game).
  const balloRoundEndedRef = useRef(false);
  useEffect(() => { balloRoundEndedRef.current = false; }, [session?.id, session?.currentRound]);
  // BUG BALLO (Andrea "i giocatori non scelgono MAI"): prima questo backup si basava
  // sul timer GLOBALE `timeLeft`, che però parte in fase 'preparing' e non viene mai
  // riallineato alla manche. Quando l'host premeva VIA, `timeLeft` era già 0 e il
  // backup chiudeva la manche NELL'ISTANTE in cui iniziava → mappa energie vuota,
  // nessuno balla, risultato a 0. Fix radice: il backup si aggancia al `danceEndsAt`
  // REALE della manche (lo stesso che usa il server) e scatta DOPO il timer del
  // server (grazia +0.5s), restando solo una rete di sicurezza, mai una chiusura
  // anticipata. Durante preparing/get_ready danceEndsAt è null → non parte nulla.
  useEffect(() => {
    if (String(session?.roundPayload?.mode ?? '') !== 'home-ballo') return;
    const rp = session?.roundPayload as Record<string, unknown> | undefined;
    if (String(rp?.balloPhase ?? '') !== 'dancing') return;
    const endsRaw = rp?.danceEndsAt ? String(rp.danceEndsAt) : '';
    const danceEndsAt = endsRaw ? new Date(endsRaw).getTime() : 0;
    if (!danceEndsAt || Number.isNaN(danceEndsAt)) return;
    const sid = session?.id;
    if (!sid) return;
    const fire = () => {
      if (balloRoundEndedRef.current) return;
      balloRoundEndedRef.current = true;
      void fetch(`/api/home/sessions/${sid}/ballo/finish-manche`, { method: 'POST', credentials: 'include' });
    };
    const ms = danceEndsAt - Date.now();
    if (ms <= 0) { fire(); return; }
    // +0.5s: lasciamo chiudere PRIMA il timer autorevole del server; questo è backup.
    const t = setTimeout(fire, ms + 500);
    return () => clearTimeout(t);
  }, [session?.id, (session?.roundPayload as Record<string,unknown>)?.balloPhase, (session?.roundPayload as Record<string,unknown>)?.danceEndsAt, session?.roundPayload?.mode]);

  const endGame = async () => {
    if (!session) return;
    const finishedSlug = session.gameSlug;
    setLoading(true);
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/end-game`, { method: 'POST' });
      const d = await r.json() as { session: HomeSession; players: HomePlayer[] };
      setSession(d.session);
      applyPlayers(d.players);
      setJonnyMood('winner');
      _log('[AudioFlowDebug] endGame — stopLoop then playLoop hub/lobby_loop for post-game screen');
      AudioManager.stopLoop(true);
      void AudioManager.playLoop('hub', 'lobby_loop');
      setPostGame({ gameSlug: finishedSlug ?? '', players: d.players });
    } finally { setLoading(false); }
  };

  const goToChampion = async () => {
    if (!session) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/champion`, { method: 'POST' });
      const d = await r.json() as { session: HomeSession; players: HomePlayer[] };
      setSession(d.session);
      applyPlayers(d.players);
      setPhase('champion');
      setJonnyMood('winner');
      AudioManager.stopLoop(true);
      void AudioManager.playStinger('global', 'podium_theme');
    } finally { setLoading(false); }
  };

  const joinUrl = session ? `${window.location.origin}/home/join?s=${session.joinCode}` : '';
  // I giochi bloccati (Karaoke in demo) non contano per il completamento della serata.
  const playableGames = visibleGames.filter(g => !(isDemo && (g.slug === 'karaoke-battle' || g.slug === 'lockdown')));
  const allDone = playableGames.length > 0 && playableGames.every(g => gamesPlayed.includes(g.slug));

  // ── Post-game overlay: 2 s (last game → champion) or 5 s (→ board) ──────────
  useEffect(() => {
    if (!postGame) return;
    const sid = session?.id;
    const done = gamesPlayed.length >= visibleGames.length;
    const totalSeconds = done ? 2 : 5;
    setPostGameCountdown(totalSeconds);
    let c = totalSeconds;
    const countdown = setInterval(() => {
      c -= 1;
      setPostGameCountdown(c);
      if (c <= 0) clearInterval(countdown);
    }, 1000);
    const timer = setTimeout(async () => {
      clearInterval(countdown);
      setPostGame(null);
      if (done && sid) {
        setLoading(true);
        try {
          const r = await fetch(`/api/home/sessions/${sid}/champion`, { method: 'POST' });
          const d = await r.json() as { session: HomeSession; players: HomePlayer[] };
          setSession(d.session);
          applyPlayers(d.players);
          setPhase('champion');
          setJonnyMood('winner');
          AudioManager.stopLoop(true);
          void AudioManager.playStinger('global', 'podium_theme');
        } finally { setLoading(false); }
      } else {
        setPhase('board');
        setJonnyMood('excited');
        setJonnyMsg('Scegli il gioco!');
        AudioManager.stopLoop(true);
        void AudioManager.playLoop('hub', 'lobby_loop');
      }
    }, totalSeconds * 1000);
    return () => { clearTimeout(timer); clearInterval(countdown); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postGame]);

  // ── Render ────────────────────────────────────────────────────────────────────

  // LOCKDOWN: dal momento in cui si gioca Lockdown, TUTTO l'ambiente /home si
  // uniforma (sfondo petrolio, niente stelle/esagoni viola di Jonny's World) e
  // lobby+partita+fine passano al palco del design book, non alla ruota generica.
  const isLockdown = session?.gameSlug === 'lockdown'
    || String((session?.roundPayload as Record<string, unknown>)?.mode ?? '') === 'home-lockdown';
  // KARAOKE: chat e overlay seguono l'identità "palco elettrico" (neon magenta/ciano).
  const isKaraoke = session?.gameSlug === 'karaoke-battle'
    || String((session?.roundPayload as Record<string, unknown>)?.mode ?? '') === 'home-karaoke';

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden"
      style={isLockdown
        ? { background: `linear-gradient(160deg,${LKT_INK} 0%,${LKT_INK2} 60%,#040f10 100%)` }
        : { background: 'linear-gradient(-45deg,#07061a,#1d0545,#0a1845,#1a0800,#07061a)', backgroundSize: '500% 500%', animation: 'hgAurora 18s ease infinite' }}>

      <style>{`
        @keyframes hgAurora { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
        @keyframes hgPulse { 0%,100%{box-shadow:0 0 24px #F5B64255,0 0 60px #F5B64218} 50%{box-shadow:0 0 48px #F5B642aa,0 0 100px #F5B64235} }
        @keyframes hgFloat { 0%,100%{transform:translateY(0px) rotate(-1deg)} 50%{transform:translateY(-14px) rotate(1deg)} }
        @keyframes hgBlink { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes hgSlideUp { from{opacity:0;transform:translateY(30px)} to{opacity:1;transform:translateY(0)} }
        @keyframes hgAddTime { 0%{opacity:0;transform:translateX(-50%) translateY(10px) scale(0.8)} 20%{opacity:1;transform:translateX(-50%) translateY(0) scale(1.1)} 100%{opacity:0;transform:translateX(-50%) translateY(-70px) scale(1)} }
        .hg-pulse{animation:hgPulse 2.8s ease infinite}
        .hg-float{animation:hgFloat 4s ease-in-out infinite}
        .hg-blink{animation:hgBlink 1.4s ease infinite}
      `}</style>

      {/* Hex overlay + stelle colorate: SOLO fuori da Lockdown (lì l'ambiente è petrolio) */}
      {!isLockdown && (
      <div className="pointer-events-none absolute inset-0 z-0"
        style={{ opacity:0.04, backgroundImage:`url("data:image/svg+xml,%3Csvg width='56' height='48' viewBox='0 0 56 48' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M28 2L54 16L54 44L28 58L2 44L2 16Z' fill='none' stroke='white' stroke-width='1'/%3E%3C/svg%3E")`, backgroundSize:'56px 48px' }} />
      )}

      {!isLockdown && (
      <div className="pointer-events-none absolute inset-0 z-0">
        {Array.from({length:50}).map((_,i)=>{const cs=['#fff','#F5B642','#A855F7','#22D3EE','#F472B6','#34D399'];return<div key={i} className="absolute rounded-full" style={{left:`${(i*37+11)%100}%`,top:`${(i*53+7)%100}%`,width:1.5+(i%3),height:1.5+(i%3),background:cs[i%cs.length],opacity:0.10+(i%5)*0.05}}/>;})}
      </div>
      )}

      {/* ── Ballo: video YouTube VISIBILE a tutto schermo (si imitano i passi) ── */}
      {phase === 'playing' && balloActive && balloVideo &&
        String((session?.roundPayload as Record<string,unknown>)?.balloPhase ?? '') === 'dancing' && (
        <BalloVideoBg videoId={balloVideo.videoId}
          startSeconds={balloVideo.startSeconds ?? 0}
          roundKey={String((session?.roundPayload as Record<string,unknown>)?.manche ?? '')} />
      )}

      {/* ── +Ns verde (Regia/Presenter ha aggiunto tempo) — sale e sfuma ── */}
      {addTimeFlash && (
        <div key={addTimeFlash.id} className="pointer-events-none fixed left-1/2 top-16 z-[9997]"
          style={{ transform: 'translateX(-50%)', animation: 'hgAddTime 1.5s ease-out forwards' }}>
          <div className="text-6xl font-black" style={{ color: '#34D399', textShadow: '0 0 30px rgba(52,211,153,0.7)', fontFamily: "'Outfit','Arial Black',sans-serif" }}>
            +{addTimeFlash.seconds}s
          </div>
        </div>
      )}

      {/* ── Live remote: overlay PAUSA (comandato da Presenter/Regia) ── */}
      {paused && (
        <div className="pointer-events-none fixed inset-0 z-[9995] flex items-center justify-center"
          style={{ background:'rgba(7,6,26,0.72)', backdropFilter:'blur(6px)' }}>
          <div className="hg-blink text-6xl font-black" style={{ color:'#F5B642', textShadow:'0 0 40px #F5B64288', fontFamily:"'Outfit','Arial Black',sans-serif" }}>
            ⏸ PAUSA
          </div>
        </div>
      )}

      {/* ── Live remote: overlay CLASSIFICA (comandato da Presenter/Regia) ── */}
      {showRanking && (
        <div className="fixed inset-0 z-[9996] flex items-center justify-center"
          style={{ background:'rgba(7,6,26,0.94)', backdropFilter:'blur(8px)' }}>
          <div className="w-full max-w-2xl px-8">
            <div className="mb-6 text-center text-4xl font-black" style={{ color:'#F5B642', textShadow:'0 0 30px #F5B64288', fontFamily:"'Outfit','Arial Black',sans-serif" }}>
              🏆 CLASSIFICA
            </div>
            <div className="flex flex-col gap-2">
              {[...players].sort((a, b) => b.score - a.score).map((p, i) => (
                <div key={p.id} className="flex items-center gap-4 rounded-2xl px-5 py-3"
                  style={{ background:i===0?'rgba(245,182,66,0.18)':'rgba(255,255,255,0.06)', border:`1px solid ${i===0?'rgba(245,182,66,0.55)':'rgba(255,255,255,0.12)'}` }}>
                  <span className="w-8 text-xl font-black" style={{ color:i===0?'#F5B642':'#ffffff88' }}>{i + 1}</span>
                  <span className="h-4 w-4 shrink-0 rounded-full" style={{ background:p.avatarColor }} />
                  <span className="flex-1 truncate text-lg font-bold text-white">{p.nickname}</span>
                  <span className="text-xl font-black" style={{ color:'#F5B642' }}>{p.score}</span>
                </div>
              ))}
              {players.length === 0 && <div className="text-center text-white/50">Nessun giocatore collegato</div>}
            </div>
          </div>
        </div>
      )}

      {/* ── Messaggi Segreti: TV batch overlay ── */}
      {tvChatVisible && tvChatBatch.length > 0 && (
        <div className="fixed inset-x-6 z-[9990] rounded-2xl p-5 shadow-2xl"
          style={{top:80,
            background: isKaraoke ? 'rgba(14,6,24,0.93)' : 'rgba(7,6,26,0.93)',
            border: isKaraoke ? '1px solid rgba(39,231,255,0.5)' : '1px solid rgba(168,85,247,0.45)',
            boxShadow: isKaraoke ? '0 0 40px rgba(255,46,166,0.25)' : undefined,
            backdropFilter:'blur(20px)'}}>
          <div className="mb-3 text-center text-xs font-black uppercase tracking-widest" style={{color: isKaraoke ? '#27E7FF' : '#A855F7'}}>
            💌 Messaggi dalla sala
          </div>
          <div className="flex flex-col gap-2">
            {tvChatBatch.map(msg => (
              <div key={msg.id} className="rounded-xl px-4 py-2.5 text-sm"
                style={{background:'rgba(255,255,255,0.06)', border: isKaraoke ? '1px solid rgba(39,231,255,0.18)' : undefined}}>
                <span className="font-black" style={{color: isKaraoke ? '#FF2EA6' : '#F5B642'}}>
                  {msg.isAnonymous ? '🎭 Anonimo' : msg.senderNickname}
                </span>
                <span className="ml-2 text-white/80">{msg.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Global audio toggle — bottom-right (nascosto in Lockdown: TV display-only) ── */}
      {!(isLockdown && (phase === 'board' || phase === 'playing' || phase === 'champion')) && (
      <div className={`absolute z-50 flex flex-row items-end gap-2 ${compactScreen ? 'right-2' : 'bottom-5 right-5'}`}
        style={compactScreen ? { bottom: 'max(8px, env(safe-area-inset-bottom))' } : undefined}>

        {/* QR d'ingresso UNICO: badge piccolo accanto ad "Attiva audio" — zona pulita e
            costante in tutti i giochi. Sostituisce i QR sparsi (TV/telefono/karaoke). */}
        {showSessionQR && session && <HomeJoinBadge joinCode={session.joinCode} compact={compactScreen} />}

        {/* Grouped [Attiva audio] [Silenzio] toggle pair */}
        <div
          className="flex items-center rounded-2xl overflow-hidden"
          style={{
            border: '1px solid rgba(245,182,66,0.35)',
            backdropFilter: 'blur(10px)',
            background: 'rgba(6,2,19,0.72)',
            boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
          }}
        >
          {/* Attiva audio */}
          <button
            onClick={() => {
              // Call resumeContext() synchronously (gesture must be sync)
              // then update settings BEFORE starting the loop so playLoop
              // reads muted=false and creates the element already unmuted.
              AudioManager.resumeContext();
              setAudioEnabled(true);          // AudioManager.applySettings called sync → muted=false
              if (!audioUnlocked) {
                setAudioUnlocked(true);
                void AudioManager.playLoop('hub', 'lobby_loop').then(started => {
                  if (!started) setAudioWarning(true);
                });
              }
            }}
            className={`flex items-center gap-1.5 text-sm font-black transition-all duration-200 active:scale-95 select-none ${compactScreen ? 'px-3 py-2.5' : 'px-4 py-2.5'}`}
            style={{
              color:      audioEnabled ? '#F5B642' : 'rgba(255,255,255,0.28)',
              background: audioEnabled ? 'rgba(245,182,66,0.18)' : 'transparent',
              borderRight: '1px solid rgba(245,182,66,0.20)',
            }}
          >
            🎵{!compactScreen && ' Attiva audio'}
          </button>

          {/* Silenzio */}
          <button
            aria-label="Silenzio"
            onClick={() => setAudioEnabled(false)}
            className={`flex items-center gap-1.5 text-sm font-black transition-all duration-200 active:scale-95 select-none ${compactScreen ? 'px-3 py-2.5' : 'px-4 py-2.5'}`}
            style={{
              color:      !audioEnabled ? '#f87171' : 'rgba(255,255,255,0.28)',
              background: !audioEnabled ? 'rgba(239,68,68,0.18)' : 'transparent',
            }}
          >
            🔇{!compactScreen && ' Silenzio'}
          </button>
        </div>

        {/* No-track warning — shown only after unlock if no MP3 uploaded */}
        {audioUnlocked && audioWarning && (
          <div className="flex items-center gap-3 rounded-2xl px-4 py-2.5 text-xs font-bold"
            style={{background:'rgba(245,182,66,0.10)',border:'1px solid rgba(245,182,66,0.30)',color:'rgba(245,182,66,0.70)',backdropFilter:'blur(10px)',maxWidth:260}}>
            <span className="shrink-0">🔇</span>
            <span>Nessun MP3 caricato — vai su <span className="underline">/admin</span></span>
            <button onClick={() => setAudioWarning(false)} className="ml-1 shrink-0 opacity-50 hover:opacity-100">✕</button>
          </div>
        )}
      </div>
      )}

      <AnimatePresence mode="wait">

        {/* Lancio a GIOCO SINGOLO: niente ruota. Solo un attimo d'attesa, poi il gioco
            (l'auto-start commuta a 'playing'). Evita il lampo della ruota di scelta. */}
        {phase === 'board' && session && !isLockdown && singleGameSlug && (
          <motion.div key="board-loading" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 flex flex-1 items-center justify-center">
            <Loader2 className="h-11 w-11 animate-spin" style={{ color: '#F5B642' }} />
          </motion.div>
        )}

        {/* ══ BOARD — Wheel Arena ══ (solo serata con più giochi: con un gioco solo è saltata) */}
        {phase === 'board' && session && !isLockdown && !singleGameSlug && (
          <motion.div key="board" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 flex-1 overflow-hidden"
            style={{display:'grid',gridTemplateColumns:'22% 1fr 26%',gridTemplateRows:'auto 1fr auto'}}>

            {/* TOP-LEFT: logo + status */}
            <div className="flex items-center pl-5 pt-3 pb-1 z-20 gap-3">
              <img src="/jonny-master-nobg.png" alt="Johhy" className="h-10 w-auto object-contain"
                style={{filter:'drop-shadow(0 0 18px #F5B64265)'}}/>
              <div>
                <img src="/jonny-world-logo-nobg.png" alt="Johhy's World" className="h-9 w-auto object-contain"
                  style={{filter:'drop-shadow(0 0 12px rgba(245,182,66,0.65))'}}/>
                <div className="flex items-center gap-2 mt-0.5">
                  <div className="text-[10px] font-bold tracking-widest uppercase" style={{color:'rgba(168,85,247,0.75)'}}>
                    {gamesPlayed.length}/{playableGames.length} completati
                  </div>
                  {/* Tier badge: DEMO (showroom) vs FULL */}
                  {isDemo ? (
                    <button onClick={() => navigate('/passa-a-live')}
                      className="flex items-center gap-1.5 rounded-full px-3 py-1 transition-all hover:scale-105"
                      style={{background:'linear-gradient(135deg,rgba(168,85,247,0.35),rgba(124,58,237,0.25))',border:'1px solid rgba(168,85,247,0.6)',cursor:'pointer'}}>
                      <span className="text-[9px] font-black tracking-widest uppercase" style={{color:'#E9D5FF'}}>🔒 Demo</span>
                      <span className="text-[9px] font-black" style={{color:'#fff'}}>
                        ✨ Sblocca tutto con Live →
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-full px-2 py-0.5"
                      style={{background:'rgba(52,211,153,0.15)',border:'1px solid rgba(52,211,153,0.4)'}}>
                      <span className="text-[9px] font-black tracking-widest uppercase" style={{color:'#6EE7B7'}}>✨ Full</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* TOP-CENTER: Johhy message */}
            <div className="flex items-center justify-center pt-2 pb-0 z-20">
              <div className="flex items-center gap-2 rounded-2xl px-4 py-1.5"
                style={{background:'rgba(10,2,28,0.7)',border:'1px solid rgba(245,182,66,0.2)',backdropFilter:'blur(12px)'}}>
                <JonnyHost size={34} />
                <div className="text-sm italic font-bold text-white/50 max-w-[260px] truncate">"{jonnyMsg}"</div>
              </div>
            </div>

            {/* TOP-RIGHT: player count + actions */}
            <div className="flex items-center justify-end pr-4 pt-2 pb-1 gap-2 z-20 flex-wrap">
              <div className="rounded-xl px-3 py-1.5 text-sm font-black"
                style={{background:'rgba(245,182,66,0.15)',border:'1px solid rgba(245,182,66,0.35)',color:'#F5B642'}}>
                <Users className="inline h-4 w-4 mr-1"/>{players.length}
              </div>

              {/* 🔑 Accedi — live mode only (portal approach: panel rendered at body level) */}
              {liveCode && (
                <>
                  <button
                    ref={accediGameTriggerRef}
                    onClick={() => {
                      if (!showAccedi && accediGameTriggerRef.current) {
                        const r = accediGameTriggerRef.current.getBoundingClientRect();
                        setAccediGamePos({ top: r.bottom + 6, right: window.innerWidth - r.right });
                      }
                      setShowAccedi(v => !v);
                    }}
                    className="rounded-xl px-3 py-1.5 text-xs font-black transition-all hover:scale-105 active:scale-95"
                    style={{ background: showAccedi ? 'rgba(245,182,66,0.22)' : 'rgba(245,182,66,0.12)', border: `1px solid ${showAccedi ? 'rgba(245,182,66,0.7)' : 'rgba(245,182,66,0.4)'}`, color:'#F5B642', cursor:'pointer' }}>
                    🔑 Accedi
                  </button>

                  {showAccedi && accediGamePos && createPortal(
                    <div ref={accediGameRef} style={{
                      position: 'fixed',
                      top: accediGamePos.top,
                      right: accediGamePos.right,
                      zIndex: 99999,
                      background: 'rgba(8,4,24,0.97)',
                      border: '1.5px solid rgba(255,255,255,0.14)',
                      borderRadius: 18,
                      backdropFilter: 'blur(28px)',
                      boxShadow: '0 16px 60px rgba(0,0,0,0.8)',
                      padding: '13px 13px 11px',
                      display: 'flex', flexDirection: 'column', gap: 7,
                      minWidth: 226,
                    }}>
                      <div style={{ fontSize:'0.57rem', fontWeight:900, letterSpacing:'0.2em', color:'rgba(245,182,66,0.65)', textTransform:'uppercase', textAlign:'center', paddingBottom:4, borderBottom:'1px solid rgba(255,255,255,0.07)', marginBottom:2 }}>
                        🔴 Modalità Live
                      </div>

                      <button
                        onClick={() => { console.log('[LiveAccess] Admin clicked (game)'); window.open('/admin/live', '_blank'); }}
                        style={{ display:'flex', alignItems:'center', gap:9, padding:'10px 14px', background:'rgba(99,102,241,0.15)', border:'1.5px solid rgba(99,102,241,0.4)', borderRadius:11, color:'#a5b4fc', fontSize:'0.82rem', fontWeight:800, cursor:'pointer', width:'100%', transition:'all 0.15s' }}
                        onMouseEnter={e=>{e.currentTarget.style.background='rgba(99,102,241,0.28)';e.currentTarget.style.borderColor='rgba(99,102,241,0.7)';}}
                        onMouseLeave={e=>{e.currentTarget.style.background='rgba(99,102,241,0.15)';e.currentTarget.style.borderColor='rgba(99,102,241,0.4)';}}>
                        🛠 Admin <span style={{marginLeft:'auto',fontSize:'0.58rem',opacity:0.45}}>↗ nuova tab</span>
                      </button>

                      <button
                        onClick={() => {
                          const sid = session?.id ?? urlSessionId;
                          const url = `/home?s=${sid}${liveCode ? `&live=${liveCode}` : ''}`;
                          console.log('[LiveAccess] Regia/TV clicked (game)', { url });
                          window.open(url, '_blank');
                        }}
                        style={{ display:'flex', alignItems:'center', gap:9, padding:'10px 14px', background:'rgba(245,182,66,0.13)', border:'1.5px solid rgba(245,182,66,0.4)', borderRadius:11, color:'#F5B642', fontSize:'0.82rem', fontWeight:800, cursor:'pointer', width:'100%', transition:'all 0.15s' }}
                        onMouseEnter={e=>{e.currentTarget.style.background='rgba(245,182,66,0.25)';e.currentTarget.style.borderColor='rgba(245,182,66,0.7)';}}
                        onMouseLeave={e=>{e.currentTarget.style.background='rgba(245,182,66,0.13)';e.currentTarget.style.borderColor='rgba(245,182,66,0.4)';}}>
                        🖥 Schermo TV / Regia <span style={{marginLeft:'auto',fontSize:'0.58rem',opacity:0.45}}>↗ nuova tab</span>
                      </button>

                      <button
                        onClick={() => {
                          if (!liveMeta) return;
                          console.log('[LiveAccess] Presenter clicked (game)', { presenterCode: liveMeta.presenterCode });
                          window.open(`/live-presenter?s=${liveMeta.presenterCode}`, '_blank');
                        }}
                        disabled={!liveMeta}
                        style={{ display:'flex', alignItems:'center', gap:9, padding:'10px 14px', background: liveMeta ? 'rgba(52,211,153,0.12)' : 'rgba(255,255,255,0.04)', border: liveMeta ? '1.5px solid rgba(52,211,153,0.4)' : '1.5px solid rgba(255,255,255,0.08)', borderRadius:11, color: liveMeta ? '#6ee7b7' : 'rgba(255,255,255,0.25)', fontSize:'0.82rem', fontWeight:800, cursor: liveMeta ? 'pointer' : 'default', width:'100%', transition:'all 0.15s' }}
                        onMouseEnter={e=>{if(liveMeta){e.currentTarget.style.background='rgba(52,211,153,0.24)';e.currentTarget.style.borderColor='rgba(52,211,153,0.7)';}}}
                        onMouseLeave={e=>{if(liveMeta){e.currentTarget.style.background='rgba(52,211,153,0.12)';e.currentTarget.style.borderColor='rgba(52,211,153,0.4)';}}}>
                        🎤 Presentatore <span style={{marginLeft:'auto',fontSize:'0.58rem',opacity:0.45}}>{liveMeta?'↗ nuova tab':'…'}</span>
                      </button>

                      {liveMeta && (
                        <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:5, paddingTop:3 }}>
                          <div style={{ background:'#fff', borderRadius:9, padding:6, lineHeight:0, boxShadow:'0 0 16px rgba(52,211,153,0.22)' }}>
                            <QRCodeSVG value={`${window.location.origin}/live-presenter?s=${liveMeta.presenterCode}`} size={104} bgColor="#ffffff" fgColor="#03000f" level="M"/>
                          </div>
                          <div style={{ fontSize:'0.55rem', fontWeight:700, color:'rgba(255,255,255,0.32)', textAlign:'center' }}>/live-presenter?s={liveMeta.presenterCode}</div>
                        </div>
                      )}
                    </div>,
                    document.body
                  )}
                </>
              )}
              {gamesPlayed.length > 0 && players.length > 0 && (
                <button disabled={loading}
                  onClick={async()=>{
                    if(window.confirm('Vuoi chiudere la partita e mostrare la classifica con i punteggi attuali?')){
                      await goToChampion();
                    }
                  }}
                  className="flex items-center gap-2 rounded-2xl px-3 py-1.5 text-xs font-black disabled:opacity-40"
                  style={{background:'rgba(245,182,66,0.12)',border:'1px solid rgba(245,182,66,0.35)',color:'rgba(245,182,66,0.9)'}}>
                  <Trophy className="h-3.5 w-3.5"/> Chiudi &amp; classifica
                </button>
              )}
            </div>

            {/* LEFT: live ranking */}
            <div className="flex flex-col pl-4 pr-2 pb-2 z-20">
              <HomeArenaClassifica players={players}/>
            </div>

            {/* CENTER: wheel */}
            <div className="flex flex-col items-center justify-center relative z-10 py-1">
              <motion.div className="relative"
                style={{width:'min(44vw,60vh)',height:'min(44vw,60vh)'}}
                animate={{y:[0,-6,0]}}
                transition={{duration:4,repeat:Infinity,ease:'easeInOut' as const}}>
                <HomeGameWheel
                  selected={wheelSelectedGame}
                  onSelect={g => setWheelSelected(g.slug)}
                  spinning={spinning}
                  games={wheelGames}/>
                <div className="absolute pointer-events-none"
                  style={{bottom:'-12%',left:'15%',right:'15%',height:20,background:'rgba(0,0,0,0.6)',borderRadius:'50%',filter:'blur(14px)'}}/>
              </motion.div>
            </div>

            {/* RIGHT: selected game card */}
            <div className="flex flex-col pr-3 pl-1 pb-2 z-20 justify-end">
              <HomeWheelGameCard
                game={wheelSelectedGame}
                onPlay={() => selectGame(wheelSelectedGame.slug)}
                loading={!!selectingGame}/>
            </div>

            {/* Johhy — enlarged scenic presence */}
            <div className="absolute pointer-events-none select-none"
              style={{right:'0%',bottom:'6vh',zIndex:12,width:'30%'}}>
              <div style={{position:'absolute',bottom:-4,left:'8%',right:'8%',height:28,background:'rgba(0,0,0,0.65)',borderRadius:'50%',filter:'blur(20px)'}}/>
              <div style={{position:'absolute',bottom:2,left:'5%',right:'5%',height:12,background:'linear-gradient(90deg,transparent,rgba(168,85,247,0.8),rgba(245,182,66,0.6),rgba(168,85,247,0.8),transparent)',borderRadius:'50%',filter:'blur(8px)'}}/>
              <div style={{position:'absolute',bottom:0,left:'-20%',right:'-10%',top:'5%',background:`radial-gradient(ellipse 65% 75% at 52% 65%,${wheelSelectedGame.glow}30 0%,rgba(168,85,247,0.15) 55%,transparent 80%)`,pointerEvents:'none'}}/>
              <motion.img src="/jonny-master-nobg.png" alt="Johhy host"
                style={{height:'min(74vh,600px)',display:'block',objectFit:'contain',width:'100%',filter:`drop-shadow(0 0 65px ${wheelSelectedGame.glow}dd) drop-shadow(-6px 0 28px rgba(168,85,247,0.6)) drop-shadow(0 12px 40px rgba(0,0,0,0.75))`}}
                animate={{y:[0,-10,0]}}
                transition={{duration:3.5,repeat:Infinity,ease:'easeInOut' as const}}/>
            </div>

            {/* BOTTOM-LEFT: spacer */}
            <div className="z-20"/>

            {/* BOTTOM-CENTER: arcade buttons */}
            <div className="flex items-center justify-center gap-4 pb-3 z-20">
              {/* Spin */}
              <motion.button onClick={handleWheelSpin} disabled={spinning || allDone}
                className="relative overflow-hidden font-black rounded-full flex items-center justify-center gap-3 text-white disabled:opacity-40"
                style={{background:'linear-gradient(135deg,#5B21B6 0%,#7C3AED 100%)',border:'3px solid #A855F7',boxShadow:'0 0 30px #7C3AED66,0 6px 0 rgba(0,0,0,0.5)',padding:'0 2.2vw',height:'7vh',fontSize:'clamp(0.8rem,1.4vw,1.1rem)',minWidth:'16vw'}}
                whileHover={{scale:1.05}} whileTap={{scale:0.97,y:3}}>
                <div className="absolute inset-0 opacity-25 pointer-events-none rounded-full" style={{background:'radial-gradient(ellipse 80% 40% at 50% 5%,rgba(255,255,255,0.7),transparent)'}}/>
                <span className="relative z-10 flex items-center gap-2"><Zap className="h-5 w-5" style={{fill:'white'}}/> GIRA LA RUOTA</span>
              </motion.button>

              {/* Play selected / Classifica finale */}
              {allDone ? (
                <motion.button onClick={goToChampion} disabled={loading}
                  className="relative overflow-hidden font-black rounded-full flex items-center justify-center gap-3 text-white disabled:opacity-40"
                  style={{background:'linear-gradient(135deg,#92400E 0%,#D97706 100%)',border:'3px solid #F5B642',boxShadow:'0 0 30px #F5B64266,0 6px 0 rgba(0,0,0,0.5)',padding:'0 2.2vw',height:'7vh',fontSize:'clamp(0.8rem,1.4vw,1.1rem)',minWidth:'16vw'}}
                  whileHover={{scale:1.05}} whileTap={{scale:0.97,y:3}}>
                  <div className="absolute inset-0 opacity-25 pointer-events-none rounded-full" style={{background:'radial-gradient(ellipse 80% 40% at 50% 5%,rgba(255,255,255,0.7),transparent)'}}/>
                  <span className="relative z-10 flex items-center gap-2"><Trophy className="h-5 w-5" style={{fill:'white'}}/> CLASSIFICA FINALE</span>
                </motion.button>
              ) : (
                <motion.button
                  onClick={() => void selectGame(wheelSelectedGame.slug)}
                  disabled={!!selectingGame || loading || !!wheelSelectedGame.locked}
                  className="relative overflow-hidden font-black rounded-full flex items-center justify-center gap-3 text-white disabled:opacity-40"
                  style={{background:`linear-gradient(135deg,${wheelSelectedGame.color} 0%,${wheelSelectedGame.glow} 100%)`,border:`3px solid ${wheelSelectedGame.color}`,boxShadow:`0 0 30px ${wheelSelectedGame.color}66,0 6px 0 rgba(0,0,0,0.5)`,padding:'0 2.2vw',height:'7vh',fontSize:'clamp(0.8rem,1.4vw,1.1rem)',minWidth:'16vw'}}
                  whileHover={{scale:1.05}} whileTap={{scale:0.97,y:3}}>
                  <div className="absolute inset-0 opacity-25 pointer-events-none rounded-full" style={{background:'radial-gradient(ellipse 80% 40% at 50% 5%,rgba(255,255,255,0.7),transparent)'}}/>
                  <span className="relative z-10 flex items-center gap-2">
                    {wheelSelectedGame.locked
                      ? <>🔒 SOLO IN FULL</>
                      : <>
                          {selectingGame === wheelSelectedGame.slug
                            ? <Loader2 className="h-5 w-5 animate-spin"/>
                            : <Play className="h-5 w-5" style={{fill:'white'}}/>}
                          {wheelSelectedGame.done ? '✓ RIGIOCA' : 'GIOCA ORA'}
                        </>}
                  </span>
                </motion.button>
              )}
            </div>

            {/* BOTTOM-RIGHT: spacer */}
            <div className="z-20"/>

            {/* ── Post-spin game confirmation modal ── */}
            <AnimatePresence>
              {postSpinModal && !wheelSelectedGame.done && (
                <motion.div key="postspin"
                  initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
                  className="absolute inset-0 z-50 flex items-center justify-center"
                  style={{background:'rgba(4,0,18,0.82)',backdropFilter:'blur(18px)'}}>
                  <motion.div
                    initial={{scale:0.85,y:40,opacity:0}} animate={{scale:1,y:0,opacity:1}}
                    exit={{scale:0.9,y:-20,opacity:0}}
                    transition={{type:'spring',damping:22,stiffness:300}}
                    className="relative rounded-3xl overflow-hidden max-w-sm w-full mx-6"
                    style={{background:'linear-gradient(160deg,rgba(18,6,44,0.98),rgba(10,2,28,0.98))',border:`2px solid ${wheelSelectedGame.color}80`,boxShadow:`0 0 80px ${wheelSelectedGame.glow}55, 0 30px 80px rgba(0,0,0,0.8)`}}>
                    {/* Top accent bar */}
                    <div style={{height:5,background:`linear-gradient(90deg,transparent,${wheelSelectedGame.color},${wheelSelectedGame.glow},${wheelSelectedGame.color},transparent)`}}/>
                    <div className="px-8 py-7 flex flex-col items-center gap-5 text-center">
                      {/* Game emoji */}
                      <div className="text-6xl leading-none" style={{filter:`drop-shadow(0 0 24px ${wheelSelectedGame.glow})`}}>
                        {visibleGames.find(g=>g.slug===wheelSelectedGame.slug)?.emoji ?? '🎮'}
                      </div>
                      {/* Title */}
                      <div>
                        <div className="text-[11px] font-black tracking-widest uppercase mb-1.5"
                          style={{color:wheelSelectedGame.color}}>La ruota ha scelto</div>
                        <div className="text-3xl font-black text-white leading-tight"
                          style={{textShadow:`0 0 30px ${wheelSelectedGame.glow}88`}}>
                          {wheelSelectedGame.label}
                        </div>
                      </div>
                      {/* Description */}
                      {visibleGames.find(g=>g.slug===wheelSelectedGame.slug)?.description && (
                        <div className="text-sm text-white/50 leading-relaxed">
                          {visibleGames.find(g=>g.slug===wheelSelectedGame.slug)?.description}
                        </div>
                      )}
                      {/* CTA */}
                      <motion.button
                        onClick={() => { setPostSpinModal(false); void selectGame(wheelSelectedGame.slug); }}
                        disabled={!!selectingGame}
                        className="w-full rounded-2xl py-4 font-black text-lg text-white disabled:opacity-50"
                        style={{background:`linear-gradient(135deg,${wheelSelectedGame.color},${wheelSelectedGame.glow})`,boxShadow:`0 0 40px ${wheelSelectedGame.color}66,0 6px 0 rgba(0,0,0,0.4)`}}
                        whileHover={{scale:1.03}} whileTap={{scale:0.97}}>
                        {selectingGame ? <Loader2 className="inline h-5 w-5 animate-spin mr-2"/> : <Play className="inline h-5 w-5 mr-2" style={{fill:'white'}}/>}
                        Avvia gioco
                      </motion.button>
                      {/* Dismiss */}
                      <button onClick={() => setPostSpinModal(false)}
                        className="text-xs text-white/25 hover:text-white/50 transition-colors">
                        ← Torna alla ruota
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ══ LOCKDOWN ══ tutto l'ambiente (lobby+partita+fine) è il palco del book, a tutto schermo */}
        {(phase === 'board' || phase === 'playing' || phase === 'champion') && session && isLockdown && (
          <motion.div key="lockdown-env" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 flex min-h-0 flex-1">
            <LockdownBoard session={session} players={players} />
          </motion.div>
        )}

        {/* ══ PLAYING ══ */}
        {phase === 'playing' && session && !isLockdown && (
          <motion.div key="playing" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 flex min-h-0 flex-1 flex-col">

            {/* QR d'ingresso: ora è un badge UNICO accanto all'audio (vedi HomeJoinBadge). */}
            {/* Top bar */}
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3"
              style={{background:'rgba(0,0,0,0.5)',backdropFilter:'blur(14px)',borderBottom:'1px solid rgba(255,255,255,0.06)'}}>
              <div className="flex shrink-0 items-center gap-3">
                <JonnyHost mode={String((session.roundPayload as Record<string,unknown>)?.mode ?? '')} size={46} />
                <div>
                  <div className="text-xs uppercase tracking-widest text-white/30">
                    {ALL_GAMES.find(g=>g.slug===session.gameSlug)?.name ?? session.gameSlug}
                  </div>
                  <div className="text-xl font-black text-white">
                    {session.currentRound+1}<span className="text-lg text-white/30"> / {session.totalRounds}</span>
                  </div>
                </div>
              </div>

              {/* Timer — hidden for modes with their own internal timer */}
              {!(['home-percorso','home-coppie','home-quizzone','home-saramusica','home-adult','home-ballo','home-flow','home-wordback','home-wordback-booking','home-wordback-setup','home-freestyle'].includes(
                  String((session.roundPayload as Record<string,unknown>)?.mode ?? '')) ||
                (session.gameSlug === 'karaoke-battle' &&
                  ((session.gameConfig as Record<string,unknown>)?.karaokeHomeState as {version?:number}|undefined)?.version === 3)
              ) && (
              <div className="rounded-2xl px-7 py-2 text-center transition-all"
                style={timeLeft!==null&&timeLeft<=5
                  ? {background:'rgba(239,68,68,0.22)',border:'2px solid rgba(239,68,68,0.65)',boxShadow:'0 0 35px rgba(239,68,68,0.35)'}
                  : {background:'rgba(255,255,255,0.08)',border:'1px solid rgba(255,255,255,0.14)'}}>
                <div className="flex items-center gap-2">
                  <Timer className="h-4 w-4" style={{color:timeLeft!==null&&timeLeft<=5?'#F87171':'rgba(255,255,255,0.4)'}}/>
                  <div className="text-4xl font-black tabular-nums"
                    style={{color:timeLeft!==null&&timeLeft<=5?'#F87171':'#fff'}}>
                    {timeLeft ?? '—'}
                  </div>
                </div>
              </div>
              )}

              <div className="flex gap-2">
                {!(['home-percorso','home-coppie','home-quizzone','home-saramusica','home-adult','home-ballo'].includes(
                    String((session.roundPayload as Record<string,unknown>)?.mode ?? '')) ||
                  (session.gameSlug === 'karaoke-battle' &&
                    ((session.gameConfig as Record<string,unknown>)?.karaokeHomeState as {version?:number}|undefined)?.version === 3)
                ) && (
                <button onClick={nextRound}
                  disabled={loading}
                  className="flex items-center gap-2 rounded-2xl px-5 py-2 text-sm font-bold disabled:opacity-40"
                  style={{background:'rgba(255,255,255,0.08)',border:'1px solid rgba(255,255,255,0.14)',color:'rgba(255,255,255,0.65)'}}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin"/> : <SkipForward className="h-4 w-4"/>} Avanti
                </button>
                )}
                <button onClick={endGame} disabled={loading}
                  className="flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold disabled:opacity-40"
                  style={{background:'rgba(239,68,68,0.12)',border:'1px solid rgba(239,68,68,0.35)',color:'rgba(239,68,68,0.7)'}}>
                  <X className="h-4 w-4"/> Fine gioco
                </button>
                <button
                  disabled={loading || players.length === 0}
                  onClick={async () => {
                    if (window.confirm('Vuoi chiudere la partita e mostrare la classifica con i punteggi attuali?')) {
                      await goToChampion();
                    }
                  }}
                  className="flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold disabled:opacity-40"
                  style={{background:'rgba(245,182,66,0.12)',border:'1px solid rgba(245,182,66,0.35)',color:'rgba(245,182,66,0.8)'}}>
                  <Trophy className="h-4 w-4"/> Chiudi &amp; classifica
                </button>
              </div>
            </div>

            {/* JONNY PADRONE DI CASA — presenza host sul palco (solo TV/schermo grande,
                nel margine libero a sinistra, non invade il tabellone né i tasti). */}
            {!compactScreen && (
              <div className="pointer-events-none absolute left-5 z-30 flex items-end gap-2"
                style={{ bottom: '92px' }}>
                <JonnyHost mode={String((session.roundPayload as Record<string,unknown>)?.mode ?? '')} size={158} />
                {jonnyMsg && (
                  <div className="mb-8 max-w-[210px] rounded-2xl px-4 py-2 text-sm italic font-bold text-white/80"
                    style={{ background: 'rgba(10,2,28,0.82)', border: '1px solid rgba(245,182,66,0.3)', backdropFilter: 'blur(10px)', boxShadow: '0 8px 30px rgba(0,0,0,0.4)' }}>
                    "{jonnyMsg}"
                  </div>
                )}
              </div>
            )}

            {/* Content — fit-to-screen: il tabellone RIEMPIE il maxi-schermo senza
                mai tagliare i tasti in basso (vedi AutoFitBoard). */}
            <div className={`relative flex min-h-0 flex-1 overflow-hidden ${compactScreen ? (portraitScreen ? 'flex-col gap-2 px-2 py-2' : 'flex-row gap-2 px-2 py-1') : 'px-6 py-3'}`}>
              <div className="relative min-h-0 min-w-0 flex-1">
              <div className="absolute inset-0">
              <AutoFitBoard designWidth={compactScreen && portraitScreen ? BOARD_DESIGN_WIDTH_PORTRAIT : BOARD_DESIGN_WIDTH}>
              <GameBoardErrorBoundary
                key={session.currentRound}
                gameSlug={session.gameSlug ?? ''}
                mode={String((session.roundPayload as Record<string,unknown>)?.mode ?? '')}
                roundPayload={(session.roundPayload as Record<string,unknown>) ?? {}}>
              <RoundBoard key={session.currentRound} session={session} revealed={revealed}
                onReveal={() => { setRevealed(true); if(timerRef.current) clearInterval(timerRef.current); setJonnyMood('correct'); }}
                onNext={nextRound} players={playersWithAvatars} balloEnergies={balloEnergies} balloCurrent={balloCurrent} balloResult={balloResult}
                balloVotes={balloVotes}
                onBalloReset={async () => {
                  if (!session?.id) return;
                  try {
                    await fetch(`/api/home/sessions/${session.id}/ballo-reset-booking`, { method: 'POST' });
                    setBalloVotes({});
                    setBalloEnergies({});
                    setBalloCurrent({});
                    setBalloResult(null);
                  } catch { /* server broadcasts state update */ }
                }}
                onStageNext={async () => {
                  if (!session?.id) return;
                  await fetch(`/api/home/sessions/${session.id}/ballo-stage-next`, { method: 'POST', credentials: 'include' });
                  setBalloVotes({});
                  setBalloEnergies({});
                  setBalloCurrent({});
                  setBalloResult(null);
                  balloRoundEndedRef.current = false;
                }}
                onEndBallo={endGame}
                saraMusicaWinner={saraMusicaWinner}
                balloSensitivity={balloSensitivity} onSensitivity={handleBalloSensitivity} sensorReadyMap={sensorReadyMap}
                tabooAlarm={tabooAlarm}
                wordbackTimeoutOverlay={wordbackTimeoutOverlay}
                wordbackWrongOverlay={wordbackWrongOverlay}
                onScore={async (pid,pts) => {
                  // Optimistic update — score appears immediately in bar + partial leaderboard
                  setPlayers(prev => prev.map(p => p.id === pid ? { ...p, score: pts } : p));
                  await fetch(`/api/home/sessions/${session.id}/score`, {
                    method:'POST', headers:{'Content-Type':'application/json'},
                    body: JSON.stringify({ playerId:pid, points:pts }),
                  });
                  // Socket broadcastState reconciles with authoritative server state
                }}/>
              </GameBoardErrorBoundary>
              </AutoFitBoard>
              </div>
              </div>
            </div>

            {/* Score bar */}
            <div className={`flex shrink-0 items-center overflow-x-auto ${compactScreen ? 'gap-2 py-1.5 pl-2 pr-28' : 'gap-3 px-6 py-3'}`}
              style={{background:'rgba(0,0,0,0.55)',backdropFilter:'blur(14px)',borderTop:'1px solid rgba(255,255,255,0.06)',paddingBottom:compactScreen?'max(6px, env(safe-area-inset-bottom))':undefined}}>
              {[...players].sort((a,b)=>b.score-a.score).map((p,i)=>(
                <div key={p.id} className={`flex shrink-0 items-center rounded-2xl ${compactScreen ? 'gap-2 px-2.5 py-1.5' : 'gap-3 px-5 py-3'}`}
                  style={{background:`linear-gradient(135deg,${AVATAR_RING[i%AVATAR_RING.length]}22,transparent)`,border:`1px solid ${AVATAR_RING[i%AVATAR_RING.length]}45`}}>
                  <PlayerAvatar nickname={p.nickname} avatarColor={AVATAR_RING[i%AVATAR_RING.length]} avatarUrl={playerAvatars[p.id]} size={compactScreen ? 30 : 52} ring={`${AVATAR_RING[i%AVATAR_RING.length]}`} />
                  <div>
                    <div className={`${compactScreen ? 'text-sm' : 'text-2xl'} font-black text-white leading-tight`}>{p.nickname}</div>
                    <div className={`${compactScreen ? 'text-xs' : 'text-xl'} font-black leading-tight`} style={{color:'#F5B642'}}>{p.score}pt</div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* ══ CHAMPION ══ */}
        {phase === 'champion' && !isLockdown && (
          <motion.div key="champion" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 flex flex-1 flex-col items-center justify-center gap-8 px-8 text-center">

            <motion.div initial={{scale:0,rotate:-20}} animate={{scale:1,rotate:0}}
              transition={{type:'spring',stiffness:180}}>
              <img src="/jonny-world-logo-nobg.png" alt="Johhy's World" className="mx-auto mb-2 h-36 w-auto object-contain"
                style={{filter:'drop-shadow(0 0 60px rgba(245,182,66,0.85))'}}/>
            </motion.div>

            <div>
              <h2 className="text-display text-7xl font-black"
                style={{background:'linear-gradient(135deg,#fff,#F5B642)',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',filter:'drop-shadow(0 0 40px #F5B64270)'}}>
                Champion!
              </h2>
              <div className="mt-2 text-xl text-white/45">🏆 Classifica Suprema di JOHHY'S WORLD 🏆</div>
            </div>

            <div className="flex w-full max-w-xl flex-col gap-3">
              {[...players].sort((a,b)=>b.score-a.score).map((p,i)=>{
                const BG=['linear-gradient(135deg,#F5B642,#FF8C00)','linear-gradient(135deg,#94A3B8,#64748B)','linear-gradient(135deg,#CD7F32,#8B4513)'];
                const GLOW=['rgba(245,182,66,0.35)','rgba(148,163,184,0.22)','rgba(205,127,50,0.22)'];
                const MEDALS=['🥇','🥈','🥉'];
                return (
                  <motion.div key={p.id}
                    initial={{x:-80,opacity:0}} animate={{x:0,opacity:1}}
                    transition={{delay:i*0.13,type:'spring',stiffness:120}}
                    className="flex items-center gap-4 rounded-2xl px-5 py-4"
                    style={i<3?{background:BG[i],boxShadow:`0 0 40px ${GLOW[i]}`}:{background:'rgba(255,255,255,0.05)',border:'1px solid rgba(255,255,255,0.1)'}}>
                    <div className="text-4xl w-12 text-center">{MEDALS[i]??`#${i+1}`}</div>
                    <PlayerAvatar nickname={p.nickname} avatarColor={AVATAR_RING[i%AVATAR_RING.length]} avatarUrl={playerAvatars[p.id]} size={56} />
                    <div className="flex-1 text-left">
                      <div className={`text-xl font-black ${i===0?'text-black':'text-white'}`}>{p.nickname}</div>
                    </div>
                    <div className={`text-3xl font-black ${i===0?'text-black':'text-yellow-400'}`}>{p.score} pt</div>
                  </motion.div>
                );
              })}
            </div>

            {/* Games summary */}
            <div className="flex gap-2 flex-wrap justify-center">
              {ALL_GAMES.map(g => (
                <div key={g.slug} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black"
                  style={gamesPlayed.includes(g.slug)
                    ? {background:`${g.color}25`,border:`1px solid ${g.color}55`,color:g.color}
                    : {background:'rgba(255,255,255,0.05)',border:'1px solid rgba(255,255,255,0.1)',color:'rgba(255,255,255,0.3)'}}>
                  {gamesPlayed.includes(g.slug) && <Check className="h-3 w-3"/>}
                  {g.emoji} {g.name}
                </div>
              ))}
            </div>

            <div className="flex gap-4 flex-wrap justify-center">
              <motion.button whileHover={{scale:1.05}} whileTap={{scale:0.96}}
                onClick={() => navigate('/home-setup')}
                className="flex items-center gap-3 rounded-2xl px-8 py-4 font-black text-black"
                style={{background:'linear-gradient(135deg,#F5B642,#FF8C00)',boxShadow:'0 0 45px #F5B64255'}}>
                <Sparkles className="h-5 w-5"/> Nuova Serata
              </motion.button>
              {isDemo && (
                <motion.button whileHover={{scale:1.05}} whileTap={{scale:0.96}}
                  onClick={() => navigate('/passa-a-live')}
                  className="flex items-center gap-3 rounded-2xl px-8 py-4 font-black text-white"
                  style={{background:'linear-gradient(135deg,#A855F7,#7c3aed)',boxShadow:'0 0 45px rgba(168,85,247,0.4)'}}>
                  ✨ Ti è piaciuto? Sblocca tutto con Live
                </motion.button>
              )}
            </div>
          </motion.div>
        )}

      </AnimatePresence>

      {/* ══ INTRO VIDEO ══ */}
      {introVideo && (
        <motion.div
          key="intro-video"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black">

          {/* Loading state — shown until onLoadedMetadata fires */}
          {videoLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 z-10 pointer-events-none">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-[#F5B642]"/>
              <span className="text-sm font-bold tracking-widest text-white/50 uppercase">
                Prepariamo lo spettacolo…
              </span>
            </div>
          )}

          <video
            key={introVideo.url}
            src={introVideo.url}
            autoPlay
            playsInline
            className={`h-full w-full object-contain transition-opacity duration-300 ${videoLoading ? 'opacity-0' : 'opacity-100'}`}
            onLoadedMetadata={(e) => {
              const dur = (e.target as HTMLVideoElement).duration;
              // Metadata validation: invalid duration → skip intro immediately
              if (!isFinite(dur) || isNaN(dur) || dur === 0) {
                safeStartGame(introVideo);
                return;
              }
              setVideoLoading(false);
            }}
            onEnded={() => safeStartGame(introVideo)}
            onError={() => safeStartGame(introVideo)}
            onStalled={() => {
              // Clear any existing stall timer before setting a new one
              if (introStallTimerRef.current) clearTimeout(introStallTimerRef.current);
              introStallTimerRef.current = setTimeout(() => safeStartGame(introVideo), 3000);
            }}
            onWaiting={() => {
              if (!introStallTimerRef.current) {
                introStallTimerRef.current = setTimeout(() => safeStartGame(introVideo), 3000);
              }
            }}
            onPlaying={() => {
              if (introStallTimerRef.current) { clearTimeout(introStallTimerRef.current); introStallTimerRef.current = null; }
            }}
            onCanPlay={() => {
              if (introStallTimerRef.current) { clearTimeout(introStallTimerRef.current); introStallTimerRef.current = null; }
            }}
          />

          <button
            onClick={() => safeStartGame(introVideo)}
            className="absolute bottom-8 right-8 rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-black text-white/60 backdrop-blur-sm transition-colors hover:text-white/90">
            Salta ▶
          </button>
        </motion.div>
      )}

      {/* ══ POST-GAME LEADERBOARD OVERLAY ══ */}
      <AnimatePresence>
        {postGame && (
          <motion.div
            key="postGame"
            initial={{opacity:0, scale:0.92}}
            animate={{opacity:1, scale:1}}
            exit={{opacity:0, scale:0.92}}
            transition={{type:'spring', stiffness:220, damping:28}}
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{background:'rgba(4,2,20,0.9)', backdropFilter:'blur(22px)'}}>

            <div className="flex w-full max-w-lg flex-col items-center gap-6 px-8 text-center">

              {/* Game completed header */}
              <motion.div initial={{y:-20,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:0.1}}>
                <div className="text-5xl mb-2">
                  {ALL_GAMES.find(g => g.slug === postGame.gameSlug)?.emoji ?? '🎮'}
                </div>
                <div className="text-xl font-black tracking-wide text-white">
                  {ALL_GAMES.find(g => g.slug === postGame.gameSlug)?.name ?? postGame.gameSlug}
                </div>
                <div className="mt-1 text-xs font-black tracking-[0.3em] uppercase"
                  style={{color:'#F5B642'}}>completato!</div>
              </motion.div>

              <div className="text-[10px] font-black tracking-[0.35em] uppercase text-white/30">
                — Classifica Parziale —
              </div>

              {/* Ranking rows */}
              <div className="flex w-full flex-col gap-2">
                {[...postGame.players].sort((a,b) => b.score - a.score).map((p, i) => (
                  <motion.div
                    key={p.id}
                    initial={{x:-30,opacity:0}}
                    animate={{x:0,opacity:1}}
                    transition={{delay: 0.15 + i * 0.07}}
                    className="flex items-center gap-4 rounded-2xl px-5 py-3"
                    style={{
                      background: i === 0
                        ? 'linear-gradient(135deg,rgba(245,182,66,0.22),rgba(245,182,66,0.06))'
                        : i === 1
                        ? 'linear-gradient(135deg,rgba(203,213,225,0.14),rgba(203,213,225,0.04))'
                        : i === 2
                        ? 'linear-gradient(135deg,rgba(205,127,50,0.14),rgba(205,127,50,0.04))'
                        : 'rgba(255,255,255,0.04)',
                      border: i === 0
                        ? '1px solid rgba(245,182,66,0.38)'
                        : '1px solid rgba(255,255,255,0.08)',
                    }}>
                    <div className="w-8 text-center text-2xl font-black">
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : <span className="text-base text-white/30">{i+1}</span>}
                    </div>
                    <PlayerAvatar nickname={p.nickname} avatarColor={AVATAR_RING[i%AVATAR_RING.length]} avatarUrl={playerAvatars[p.id]} size={38} />
                    <div className="flex-1 text-left">
                      <div className="font-black text-white">{p.nickname}</div>
                    </div>
                    <div className="text-xl font-black tabular-nums" style={{color:'#F5B642'}}>{p.score}<span className="text-xs text-white/40 ml-1">pt</span></div>
                  </motion.div>
                ))}
              </div>

              {/* Footer */}
              <div className="flex items-center gap-2 text-xs text-white/25">
                <Loader2 className="h-3 w-3 animate-spin"/>
                {allDone
                  ? `Classifica finale in ${postGameCountdown}…`
                  : `Torno alla lavagna in ${postGameCountdown}…`}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── RoundBoard ─────────────────────────────────────────────────────────────────

// ── GameBoardErrorBoundary ────────────────────────────────────────────────────

interface GBEBProps {
  children: ReactNode;
  gameSlug: string;
  mode: string;
  roundPayload: Record<string, unknown>;
}
interface GBEBState { hasError: boolean; errorMsg: string }

class GameBoardErrorBoundary extends Component<GBEBProps, GBEBState> {
  constructor(props: GBEBProps) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error: Error): GBEBState {
    return { hasError: true, errorMsg: String(error?.message ?? error) };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    const { gameSlug, mode, roundPayload } = this.props;
    console.error('[GameBoardError]', {
      gameSlug,
      mode,
      roundPayloadSummary: {
        mode: roundPayload.mode,
        roundIndex: roundPayload.roundIndex,
        word: roundPayload.word,
        bookingOpenUntil: roundPayload.bookingOpenUntil,
      },
      error: String(error),
      stack: error.stack,
      componentStack: info.componentStack,
    });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center gap-6 text-center px-6 py-10">
          <div className="text-6xl">⚠️</div>
          <div className="text-2xl font-black text-white">Errore schermata gioco — recupero in corso</div>
          <div className="text-sm text-white/40 max-w-xs break-words">{this.state.errorMsg}</div>
          <button
            onClick={() => { this.setState({ hasError: false, errorMsg: '' }); window.location.reload(); }}
            className="rounded-2xl px-8 py-3 text-base font-black text-white"
            style={{ background: 'linear-gradient(135deg,#A78BFA,#7C3AED)', boxShadow: '0 0 30px rgba(167,139,250,0.4)' }}>
            Ricarica stato
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── AutoFitBoard ────────────────────────────────────────────────────────────────
// BUG TV SMART (Andrea): sui browser delle TV i tasti in basso sparivano perché il
// tabellone veniva INGRANDITO con `zoom: tvZoom` calcolato SOLO sulla larghezza
// (fino a 1.5x su 1920px). Ingrandito del 50% su un box centrato con overflow, il
// fondo del tabellone (dove stanno i pulsanti del gioco) finiva fuori schermo e,
// non essendoci scroll col telecomando, i tasti diventavano irraggiungibili.
//
// Fix alla radice: si abbandona `zoom` (non standard, resa incoerente sui browser TV
// Tizen/WebOS) e si scala il tabellone con `transform: scale()` (supportato ovunque)
// calcolando il fattore sul MIN fra larghezza e ALTEZZA disponibili → il contenuto
// RIENTRA SEMPRE nel box visibile in entrambe le dimensioni. Il tabellone è disegnato
// su una tela larga DESIGN_W e scalato per riempire la TV senza mai tagliare il fondo.
const BOARD_DESIGN_WIDTH = 1180;
// Telefono in verticale: una tela da 1180px scalata su ~390px rende tutto al 33%
// (il tasto "Prossima" diventava 47×17px: impossibile da premere → partita ferma).
// Su schermo stretto il tabellone si RIDISEGNA su una tela stretta: i contenuti si
// impilano e restano leggibili/toccabili.
const BOARD_DESIGN_WIDTH_PORTRAIT = 500;

/** Schermo "da telefono": stretto (<700px) oppure basso (<500px, telefono sdraiato). */
function useCompactScreen(): { compact: boolean; portrait: boolean } {
  const read = () => {
    if (typeof window === 'undefined') return { compact: false, portrait: false };
    const w = window.innerWidth, h = window.innerHeight;
    return { compact: w < 700 || h < 500, portrait: h >= w };
  };
  const [v, setV] = useState(read);
  useEffect(() => {
    const on = () => setV(prev => { const n = read(); return n.compact === prev.compact && n.portrait === prev.portrait ? prev : n; });
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('orientationchange', on); };
  }, []);
  return v;
}

function AutoFitBoard({ children, maxScale = 1.5, minScale = 0.3, designWidth = BOARD_DESIGN_WIDTH }: {
  children: ReactNode; maxScale?: number; minScale?: number; designWidth?: number;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const box = boxRef.current, inner = innerRef.current;
    if (!box || !inner) return;
    let raf = 0;
    const recompute = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const bw = box.clientWidth, bh = box.clientHeight;
        // Dimensioni naturali: transform:scale NON altera scroll/clientHeight,
        // quindi misuriamo l'altezza vera (non scalata) → nessun loop di feedback.
        const nw = inner.scrollWidth || designWidth;
        const nh = inner.scrollHeight;
        if (!bw || !bh || !nh) return;
        const s = computeFitScale(bw, bh, nw, nh, { minScale, maxScale });
        setScale(prev => Math.abs(prev - s) > 0.004 ? s : prev);
      });
    };
    const ro = new ResizeObserver(recompute);
    ro.observe(box); ro.observe(inner);
    recompute();
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [maxScale, minScale, designWidth]);
  return (
    <div ref={boxRef} className="relative flex h-full w-full items-center justify-center overflow-hidden">
      <div ref={innerRef}
        style={{ width: designWidth, flex: '0 0 auto', transform: `scale(${scale})`, transformOrigin: 'center center' }}>
        {/* Centratore orizzontale: i board con max-w-* restavano ancorati a sinistra
            del palco fisso (vuoto a destra). Così ogni board è centrato nel palco. */}
        <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// ── RoundBoard ────────────────────────────────────────────────────────────────

function RoundBoard({ session, revealed, onReveal, onNext, players, onScore, balloEnergies, balloCurrent, balloResult, balloVotes, onBalloReset, onStageNext, onEndBallo, saraMusicaWinner, balloSensitivity, onSensitivity, sensorReadyMap, tabooAlarm, wordbackTimeoutOverlay, wordbackWrongOverlay }: {
  session: HomeSession;
  revealed: boolean;
  onReveal: () => void;
  onNext?: () => void;
  players: HomePlayer[];
  onScore: (playerId: string, points: number) => Promise<void>;
  balloEnergies?: Record<string, number>;
  balloCurrent?: Record<string, number>;
  balloResult?: { winnerId: string | null; winnerNickname: string | null; points: number; teamResult?: { winnerTeamId: string; winnerTeamPlayers: { id: string; nickname: string }[]; perPlayer: number; teamScores: { teamId: string; players: { id: string; nickname: string }[]; totalEnergy: number }[] } | null } | null;
  balloVotes?: Record<string, { total: number; count: number }>;
  onBalloReset?: () => void;
  onStageNext?: () => Promise<void>;
  onEndBallo?: () => void;
  saraMusicaWinner?: { nickname: string; points: number; round: number } | null;
  balloSensitivity?: number;
  onSensitivity?: (s: number) => void;
  sensorReadyMap?: Record<string, boolean>;
  tabooAlarm?: TabooAlarmEvent | null;
  wordbackTimeoutOverlay?: { reason: string; guesserNickname: string; word: string; bonusNicknames: string[]; bonusPoints: number } | null;
  wordbackWrongOverlay?: { guesserNickname: string; wrongAttempts: number; remainingAttempts: number } | null;
}) {
  const p = session.roundPayload;
  const mode = String(p.mode ?? 'home-quiz');
  const _ks_probe = session.gameConfig?.karaokeHomeState as KaraokeHomeState | undefined;

  if (mode === 'home-flow')       return <GameFlowEngine session={session} players={players} sensorReadyMap={sensorReadyMap}/>;
  if (mode === 'home-quiz')       return <QuizBoard payload={p} revealed={revealed} onReveal={onReveal}/>;
  if (mode === 'home-quizzone')   return <QuizzoneBoard payload={p} session={session} players={players}/>;
  if (mode === 'home-ballo')      return <BalloBoard session={session} payload={p} players={players} balloEnergies={balloEnergies ?? {}} balloCurrent={balloCurrent ?? {}} balloResult={balloResult ?? null} balloVotes={balloVotes ?? {}} onReset={onBalloReset} onStageNext={onStageNext} onEndBallo={onEndBallo} sensitivity={balloSensitivity ?? 1} onSensitivity={onSensitivity}/>;
  if (mode === 'home-percorso')   return <PercorsoBoard sessionId={session.id} payload={p} onReveal={onReveal} players={players} onScore={onScore}/>;
  if (mode === 'home-lockdown')   return <LockdownBoard session={session} players={players} />;
  if (mode === 'home-coppie')     return <CoppieBoard payload={p} onNext={onNext} sessionId={session.id} players={players}/>;
  if (mode === 'home-saramusica') return <SaraMusicaBoard payload={p} session={session} players={players}/>;
  if (mode === 'home-adult')      return <AdultOnlyBoard payload={p} session={session} players={players}/>;
  if (mode === 'home-wordback-setup') return <WordBackSetupBoard payload={p} sessionId={session.id}/>;
  if (mode === 'home-wordback' || mode === 'home-wordback-booking')   return <WordBackBoard payload={p} players={players} onScore={onScore} onReveal={onReveal} tabooAlarm={tabooAlarm ?? null} sessionId={session.id} timeoutOverlay={wordbackTimeoutOverlay} wrongOverlay={wordbackWrongOverlay}/>;
  // FIX: version=3 check MUST come before mode-based routing (mode is still 'home-karaoke' even for new system)
  const ks = _ks_probe;
  if (session.gameSlug === 'karaoke-battle' && ks?.version === 3) {
    // QR d'ingresso: badge UNICO accanto all'audio (HomeJoinBadge), come gli altri giochi.
    return (
      <>
        <KaraokeLiveBoard sessionId={session.id} state={ks} players={players} />
      </>
    );
  }
  if (mode === 'home-karaoke')    return <KaraokeBoard payload={p} onReveal={onReveal} players={players} onScore={onScore}/>;
  if (mode === 'home-freestyle')  return <FreestyleBoard payload={p} onReveal={onReveal} players={players} onScore={onScore}/>;

  return <div className="text-white/40 text-2xl">Caricamento gioco…</div>;
}

// ── QuizBoard ─────────────────────────────────────────────────────────────────

function QuizBoard({ payload, revealed, onReveal }: { payload: Record<string,unknown>; revealed: boolean; onReveal: () => void }) {
  const answers = (payload.answers as string[]) ?? [];
  const correct = Number(payload.correctIndex ?? 0);
  const points = Number(payload.points ?? 200);
  const LETTERS = ['A','B','C','D'];
  const ANS_COLORS = ['#3B82F6','#EC4899','#EAB308','#10B981'];
  const ANS_GLOW   = ['rgba(59,130,246,0.55)','rgba(236,72,153,0.55)','rgba(234,179,8,0.55)','rgba(16,185,129,0.55)'];

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <motion.div key={String(payload.roundIndex)} initial={{y:24,opacity:0}} animate={{y:0,opacity:1}}
        className="rounded-3xl p-8 text-center"
        style={{background:'linear-gradient(135deg,rgba(168,85,247,0.22),rgba(245,182,66,0.08))',border:'1px solid rgba(168,85,247,0.45)',backdropFilter:'blur(14px)'}}>
        <div className="mb-2 text-xs font-black uppercase tracking-widest" style={{color:'rgba(245,182,66,0.8)'}}>
          {String(payload.category ?? 'Quiz')}
        </div>
        <div className="text-display text-2xl font-black leading-snug text-white">{String(payload.question ?? '')}</div>
        <div className="mt-4">
          <span className="rounded-full px-4 py-1.5 text-sm font-black"
            style={{background:'rgba(245,182,66,0.18)',color:'#F5B642',border:'1px solid rgba(245,182,66,0.4)'}}>
            {points} punti
          </span>
        </div>
      </motion.div>
      <div className="grid grid-cols-2 gap-4">
        {answers.map((ans,i) => {
          const isCorrect = i===correct;
          let bg: string, border: string, shadow: string, textCol: string;
          if (revealed) {
            if (isCorrect) { bg='linear-gradient(135deg,#22c55e,#16a34a)'; border='2px solid #4ade80'; shadow='0 0 45px rgba(34,197,94,0.55)'; textCol='#fff'; }
            else { bg='rgba(255,255,255,0.04)'; border='2px solid rgba(255,255,255,0.08)'; shadow='none'; textCol='rgba(255,255,255,0.3)'; }
          } else {
            bg=`linear-gradient(135deg,${ANS_COLORS[i]},${ANS_COLORS[i]}cc)`;
            border=`2px solid ${ANS_COLORS[i]}`; shadow=`0 0 35px ${ANS_GLOW[i]}`; textCol='#fff';
          }
          return (
            <motion.div key={i} initial={{scale:0.88,opacity:0}} animate={{scale:1,opacity:1}} transition={{delay:i*0.07}}
              className="flex items-center gap-4 rounded-2xl px-6 py-5 text-left"
              style={{background:bg,border,boxShadow:shadow}}>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-black"
                style={{background:'rgba(0,0,0,0.3)',color:revealed&&isCorrect?'#4ade80':textCol}}>
                {LETTERS[i]}
              </div>
              <div className="flex-1 text-base font-black leading-snug" style={{color:textCol}}>{ans}</div>
              {revealed && isCorrect && <Check className="h-6 w-6 shrink-0 text-white"/>}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

// ── QuizzoneBoard — full live show TV view ────────────────────────────────────

const QZ = '#F5B642';
const QZ_GLOW = 'rgba(245,182,66,0.55)';
const TYPE_BADGE: Record<string, { label: string; emoji: string; color: string }> = {
  multiple_choice:  { label: 'Risposta Multipla', emoji: '❓', color: '#A78BFA' },
  true_false:       { label: 'Vero o Falso',       emoji: '⚖️', color: '#60A5FA' },
  image_vs_image:   { label: 'Immagine vs Immagine',emoji: '🖼️', color: '#F472B6' },
  speed_round:      { label: 'Speed Round ⚡',      emoji: '⚡', color: '#F97316' },
  progressive_clue: { label: 'Indizi Progressivi',  emoji: '🔍', color: '#34D399' },
  order_choice:     { label: 'Metti in Ordine',     emoji: '📋', color: '#818CF8' },
  final_bomb:       { label: '🔥 DOMANDA FINALE',   emoji: '💣', color: '#EF4444' },
};
const QZ_THEMES_CLIENT = [
  { id:'cultura_generale', label:'Cultura Generale', emoji:'🎓' },
  { id:'cinema',           label:'Cinema',           emoji:'🎬' },
  { id:'musica',           label:'Musica',           emoji:'🎵' },
  { id:'sport',            label:'Sport',            emoji:'⚽' },
  { id:'matrimonio',       label:'Matrimonio',       emoji:'💍' },
  { id:'anni90',           label:'Anni 90',          emoji:'📼' },
  { id:'sicilia',          label:'Sicilia',          emoji:'🍋' },
  { id:'bambini',          label:'Bambini',          emoji:'🎈' },
  { id:'custom',           label:'Custom Mix',       emoji:'✨' },
];
interface QzQuestion {
  id: string; type: string; question: string;
  answers: string[]; correctAnswerIndex: number;
  imageA?: string; imageB?: string; clues?: string[];
  points: number; timeLimit: number;
}
interface QzRevealData {
  correctAnswerIndex: number;
  playerResults: { playerId: string; nickname: string; answerIndex: number | null; correct: boolean; points: number }[];
}
interface QzRankingEntry { playerId: string; nickname: string; score: number; delta: number; avatarColor: string }

function QuizzoneBoard({ payload, session, players }: {
  payload: Record<string,unknown>;
  session: HomeSession;
  players: HomePlayer[];
}) {
  const [busy, setBusy] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [selectedDiff, setSelectedDiff] = useState<"easy"|"medium"|"hard">("medium");
  // Argomenti salvati dal presentatore Live (toggle "visibile in Home")
  const [savedTopics, setSavedTopics] = useState<{ id: string; label: string }[]>([]);

  // Tier gate: in demo solo temi preset dal banco (niente custom/free-text/Live).
  const isDemo = String((session.gameConfig as Record<string, unknown> | undefined)?.tier ?? 'demo') !== 'full';

  const phase = String(payload.phase ?? 'setup_theme');
  useEffect(() => {
    if (phase !== 'setup_theme') return;
    fetch('/api/home/quiz-topics')
      .then(r => r.ok ? r.json() : { topics: [] })
      .then((d: { topics?: { id: string; label: string }[] }) => setSavedTopics(d.topics ?? []))
      .catch(() => {});
  }, [phase]);
  const questions = (payload.questions as QzQuestion[]) ?? [];
  const currentIndex = Number(payload.currentIndex ?? -1);
  const currentQ = currentIndex >= 0 && currentIndex < questions.length ? questions[currentIndex] : null;
  const questionCount = Number(payload.questionCount ?? 10);
  const allAnswered = Boolean(payload.allAnsweredForCurrent);
  const answeredCount = Number(payload.answeredCount ?? 0);
  const revealData = payload.revealData as QzRevealData | null;
  const rankingData = (payload.rankingData as QzRankingEntry[]) ?? null;
  const countdownValue = payload.countdownValue as number | null;
  const currentClueIndex = Number(payload.currentClueIndex ?? 0);
  const themeName = String(payload.themeName ?? '');

  // Client-side countdown timer — uses questionEndsAt when available (unified source of truth)
  useEffect(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (phase !== 'question' || !currentQ) { setTimeLeft(null); return; }
    const endsAt = payload.questionEndsAt
      ? new Date(String(payload.questionEndsAt)).getTime()
      : payload.questionStartedAt
        ? new Date(String(payload.questionStartedAt)).getTime() + (currentQ.timeLimit * 1000)
        : null;
    if (!endsAt) { setTimeLeft(null); return; }
    const tick = () => { setTimeLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))); };
    tick();
    timerRef.current = setInterval(tick, 250);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  // questionEndsAt nelle deps: il "+15s/+30s" (add_time) estende il deadline → il countdown si aggiorna.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, currentIndex, payload.questionEndsAt]);

  const post = async (path: string, body?: Record<string,unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fetch(`/api/home/sessions/${session.id}${path}`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body ?? {}) }); }
    finally { setBusy(false); }
  };

  const badge = currentQ ? (TYPE_BADGE[currentQ.type] ?? TYPE_BADGE['multiple_choice']!) : null;
  const LETTERS = ['A','B','C','D'];
  const ANS_COLORS = ['#3B82F6','#EC4899','#EAB308','#10B981'];

  // ── setup_theme ────────────────────────────────────────────────────────────
  if (phase === 'setup_theme') {
    const suggestions = (payload.quizSuggestions as { playerId: string; nickname: string; text: string }[] | undefined) ?? [];
    // Count occurrences per suggestion text (case-insensitive)
    const suggCounts: Record<string, { text: string; count: number; nicks: string[] }> = {};
    for (const s of suggestions) {
      const k = s.text.trim().toLowerCase();
      if (!suggCounts[k]) suggCounts[k] = { text: s.text, count: 0, nicks: [] };
      suggCounts[k]!.count++;
      if (!suggCounts[k]!.nicks.includes(s.nickname)) suggCounts[k]!.nicks.push(s.nickname);
    }
    const topSuggs = Object.values(suggCounts).sort((a, b) => b.count - a.count).slice(0, 5);
    const bestThemeId = topSuggs[0]?.text
      ? (QZ_THEMES_CLIENT.find(t => t.label.toLowerCase() === topSuggs[0]!.text.toLowerCase())?.id ?? 'custom')
      : 'random';
    return (
      <div className="flex flex-col items-center gap-6 w-full max-w-4xl">
        <div className="text-center">
          <div className="text-display text-4xl font-black text-white mb-2">Che tema vuoi per il</div>
          <div className="text-display text-5xl font-black" style={{ color: QZ, textShadow: `0 0 40px ${QZ_GLOW}` }}>QUIZZONE?</div>
          <div className="text-sm text-white/40 mt-2">{isDemo ? 'Scegli un tema dal banco (temi personalizzati solo in Full)' : 'I giocatori propongono il tema dal telefono'}</div>
        </div>

        {/* Errore generazione (es. tema non generabile) — riporta qui l'host */}
        {typeof payload.quizError === 'string' && payload.quizError && (
          <div className="w-full rounded-2xl px-5 py-4 text-center font-bold"
            style={{ background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.5)', color: '#FCA5A5' }}>
            ⚠️ {payload.quizError}
          </div>
        )}

        {/* Player suggestions — solo in Full (in demo i temi custom sono off) */}
        {!isDemo && topSuggs.length > 0 && (
          <div className="w-full rounded-2xl p-5" style={{ background: `${QZ}12`, border: `1px solid ${QZ}33` }}>
            <div className="text-xs font-black uppercase tracking-widest mb-3" style={{ color: QZ }}>
              💬 Proposte dei giocatori ({suggestions.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {topSuggs.map(s => (
                <button key={s.text} onClick={() => void post('/quiz/select-theme', { themeId: QZ_THEMES_CLIENT.find(t => t.label.toLowerCase() === s.text.toLowerCase())?.id ?? s.text })}
                  disabled={busy}
                  className="flex items-center gap-2 rounded-xl px-4 py-2 font-black text-sm transition-all hover:scale-105 disabled:opacity-50"
                  style={{ background: `${QZ}25`, border: `2px solid ${QZ}66`, color: QZ }}>
                  {s.text}
                  {s.count > 1 && <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: `${QZ}33` }}>×{s.count}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Theme grid — card HOLO: foto reale a tutto campo + etichetta, niente emoji.
            In demo il tema "custom" è nascosto (solo banco preset). */}
        <div className="grid grid-cols-3 gap-4 w-full">
          {QZ_THEMES_CLIENT.filter(t => !isDemo || t.id !== 'custom').map(t => {
            const hasImg = t.id !== 'custom';
            return (
              <button key={t.id} onClick={() => void post('/quiz/select-theme', { themeId: t.id })}
                disabled={busy}
                className="group relative overflow-hidden rounded-3xl transition-all hover:scale-[1.03] disabled:opacity-50"
                style={{ aspectRatio: '4 / 3', border: '1px solid rgba(255,255,255,0.1)' }}>
                {/* fondo base: se la foto manca o non c'è (custom), resta questo */}
                <div className="absolute inset-0" style={{ background: hasImg ? 'linear-gradient(135deg,#2a2438,#15121f)' : `linear-gradient(135deg,${QZ},#F97316)` }} />
                {hasImg && (
                  <img src={`${import.meta.env.BASE_URL}quiz-temi/${t.id}.jpg`} alt=""
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                )}
                {/* velo scuro in basso per far risaltare l'etichetta bianca */}
                <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.28) 48%, rgba(0,0,0,0.05) 100%)' }} />
                <div className="absolute left-4 right-4 bottom-3 text-left text-xl font-black text-white leading-tight"
                  style={{ textShadow: '0 2px 10px rgba(0,0,0,0.65)' }}>{t.label}</div>
              </button>
            );
          })}
        </div>

        {/* Argomenti salvati dal Live (visibili in Home) — custom, solo in Full */}
        {!isDemo && savedTopics.length > 0 && (
          <div className="w-full rounded-2xl p-5" style={{ background: 'rgba(96,165,250,0.10)', border: '1px solid rgba(96,165,250,0.3)' }}>
            <div className="text-xs font-black uppercase tracking-widest mb-3" style={{ color: '#60A5FA' }}>
              ✨ Argomenti creati dal vivo
            </div>
            <div className="flex flex-wrap gap-2">
              {savedTopics.map(t => (
                <button key={t.id} onClick={() => void post('/quiz/select-theme', { themeId: t.id })}
                  disabled={busy}
                  className="rounded-xl px-4 py-2 font-black text-sm transition-all hover:scale-105 disabled:opacity-50"
                  style={{ background: 'rgba(96,165,250,0.2)', border: '2px solid rgba(96,165,250,0.5)', color: '#93C5FD' }}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* GENERA QUIZZONE CTA */}
        <button onClick={() => void post('/quiz/select-theme', { themeId: bestThemeId })}
          disabled={busy}
          className="w-full rounded-2xl py-5 text-xl font-black text-black transition-all hover:scale-[1.02] disabled:opacity-40"
          style={{ background: `linear-gradient(135deg,${QZ},#F97316)`, boxShadow: `0 0 50px ${QZ_GLOW}` }}>
          {busy ? '⏳ Caricamento…' : suggestions.length > 0
            ? `⚡ GENERA QUIZZONE — "${topSuggs[0]?.text ?? '?'}"`
            : '⚡ GENERA QUIZZONE — Tema Casuale'}
        </button>
      </div>
    );
  }

  // ── setup_count ────────────────────────────────────────────────────────────
  if (phase === 'setup_count') {
    const DIFFS: { id: "easy"|"medium"|"hard"; label: string; emoji: string; desc: string }[] = [
      { id:"easy",   label:"Facile",  emoji:"🟢", desc:"Più tempo · Meno punti" },
      { id:"medium", label:"Medio",   emoji:"🟡", desc:"Bilanciato" },
      { id:"hard",   label:"Difficile",emoji:"🔴", desc:"Meno tempo · Più punti" },
    ];
    return (
      <div className="flex flex-col items-center gap-8 w-full max-w-2xl">
        <div className="text-center">
          <div className="text-xl font-bold text-white/50 mb-1">Tema: <span style={{ color: QZ }}>{themeName}</span></div>
          <div className="text-display text-4xl font-black text-white">Difficoltà e domande</div>
        </div>
        <div className="flex gap-3 w-full">
          {DIFFS.map(d => (
            <button key={d.id} onClick={() => setSelectedDiff(d.id)}
              className="flex-1 flex flex-col items-center gap-1 rounded-2xl py-4 px-2 transition-all hover:scale-105 border-2"
              style={{
                background: selectedDiff === d.id ? `${QZ}22` : 'rgba(255,255,255,0.04)',
                borderColor: selectedDiff === d.id ? QZ : 'rgba(255,255,255,0.1)',
                boxShadow: selectedDiff === d.id ? `0 0 20px ${QZ}44` : 'none',
              }}>
              <span className="text-2xl">{d.emoji}</span>
              <span className="font-black text-white text-sm">{d.label}</span>
              <span className="text-xs text-white/40">{d.desc}</span>
            </button>
          ))}
        </div>
        <div className="text-white/50 text-sm font-bold">Quante domande?</div>
        <div className="grid grid-cols-2 gap-5 w-full">
          {[5,10,15,20].map(n => (
            <button key={n} onClick={() => void post('/quiz/select-count', { count: n, difficulty: selectedDiff })}
              disabled={busy}
              className="flex flex-col items-center gap-1 rounded-3xl py-8 transition-all hover:scale-105"
              style={{ background:`linear-gradient(135deg,${QZ}22,${QZ}08)`, border:`2px solid ${QZ}55`, boxShadow: busy ? 'none' : `0 0 30px ${QZ}22` }}>
              <span className="text-display text-6xl font-black" style={{ color: QZ }}>{n}</span>
              <span className="text-sm font-bold text-white/50">domande</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── generating ─────────────────────────────────────────────────────────────
  if (phase === 'generating') return (
    <div className="flex flex-col items-center gap-8 text-center">
      <motion.div animate={{ scale:[1,1.05,1], opacity:[0.7,1,0.7] }} transition={{ repeat:Infinity, duration:1.8 }}
        className="text-8xl">⭐</motion.div>
      <div className="text-display text-3xl font-black text-white">Johhy sta creando</div>
      <div className="text-display text-4xl font-black" style={{ color: QZ }}>la gara perfetta…</div>
      <div className="flex gap-2 mt-2">
        {[0,1,2,3,4].map(i => (
          <motion.div key={i} className="h-3 w-3 rounded-full" style={{ background: QZ }}
            animate={{ y:[0,-10,0] }} transition={{ repeat:Infinity, duration:0.8, delay:i*0.15 }} />
        ))}
      </div>
      {/* Barra di caricamento indeterminata + rassicurazione tempi */}
      <div className="mt-4 w-full max-w-xl overflow-hidden rounded-full" style={{ height: 12, background: 'rgba(255,255,255,0.08)' }}>
        <motion.div style={{ height: '100%', width: '40%', borderRadius: 999, background: `linear-gradient(90deg,transparent,${QZ},transparent)` }}
          animate={{ x: ['-45%', '260%'] }} transition={{ repeat: Infinity, duration: 1.5, ease: 'easeInOut' }} />
      </div>
      <div className="text-lg font-bold text-white/45">Preparo le domande… può richiedere fino a un minuto</div>
    </div>
  );

  // ── countdown ──────────────────────────────────────────────────────────────
  if (phase === 'countdown') return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="text-xl font-bold text-white/50">{questionCount} domande · {themeName}</div>
      <motion.div key={countdownValue} initial={{ scale:0.4, opacity:0 }} animate={{ scale:1, opacity:1 }}
        exit={{ scale:1.4, opacity:0 }} transition={{ type:'spring', stiffness:300, damping:18 }}
        className="text-display font-black" style={{ fontSize:'18rem', lineHeight:1, color: QZ, textShadow:`0 0 120px ${QZ_GLOW}` }}>
        {countdownValue ?? ''}
      </motion.div>
      <div className="text-2xl font-bold text-white/60">Preparatevi!</div>
    </div>
  );

  // ── question ───────────────────────────────────────────────────────────────
  if (phase === 'question' && currentQ) {
    const endsAt = payload.questionEndsAt ? new Date(String(payload.questionEndsAt)).getTime() : null;
    const startAt = payload.questionStartedAt ? new Date(String(payload.questionStartedAt)).getTime() : null;
    const totalDuration = endsAt && startAt ? Math.max(1, (endsAt - startAt) / 1000) : currentQ.timeLimit;
    const timerPct = timeLeft !== null ? timeLeft / totalDuration : 1;
    const timerColor = timerPct > 0.5 ? '#4ade80' : timerPct > 0.25 ? '#facc15' : '#ef4444';
    const clues = currentQ.clues ?? [];
    const visibleClues = clues.slice(0, currentClueIndex + 1);
    return (
      <div className="flex flex-col gap-5 w-full max-w-4xl">
        {/* Header row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {badge && (
              <div className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black"
                style={{ background:`${badge.color}22`, border:`1px solid ${badge.color}55`, color: badge.color }}>
                {badge.emoji} {badge.label}
              </div>
            )}
            <div className="rounded-full px-3 py-1 text-sm font-bold" style={{ background:'rgba(255,255,255,0.08)', color:'rgba(255,255,255,0.5)' }}>
              {currentIndex + 1} / {questionCount}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {allAnswered && <div className="rounded-full px-4 py-2 text-sm font-black text-white" style={{ background:'rgba(34,197,94,0.2)', border:'1px solid rgba(34,197,94,0.5)' }}>✅ Tutti hanno risposto!</div>}
            {!allAnswered && <div className="text-sm font-bold text-white/40">{answeredCount} risposto</div>}
            {timeLeft !== null && (
              <div className="text-3xl font-black" style={{ color: timerColor, textShadow:`0 0 20px ${timerColor}88` }}>
                {timeLeft === 0 ? '⏰ SCADUTO' : `${timeLeft}s`}
              </div>
            )}
          </div>
        </div>
        {/* Timer bar */}
        <div className="h-2 w-full rounded-full overflow-hidden" style={{ background:'rgba(255,255,255,0.08)' }}>
          <motion.div className="h-full rounded-full" style={{ background: timerColor, width:`${timerPct * 100}%`, transition:'width 0.25s linear' }} />
        </div>
        {/* Question */}
        <div className="rounded-3xl p-7 text-center" style={{ background:`linear-gradient(135deg,${badge?.color ?? QZ}18,rgba(0,0,0,0.3))`, border:`1px solid ${badge?.color ?? QZ}44` }}>
          {currentQ.type === 'progressive_clue' ? (
            <div className="flex flex-col gap-3">
              {visibleClues.map((clue, ci) => (
                <div key={ci} className="text-lg font-bold" style={{ color: ci < currentClueIndex ? 'rgba(255,255,255,0.45)' : 'white' }}>
                  {ci === 0 ? '🔍' : ci === 1 ? '🔎' : '💡'} Indizio {ci+1}: {clue}
                </div>
              ))}
              <div className="text-display text-2xl font-black text-white/70 mt-2">{currentQ.question}</div>
            </div>
          ) : currentQ.type === 'image_vs_image' ? (
            <div>
              <div className="text-display text-2xl font-black text-white mb-4">{currentQ.question}</div>
              <div className="flex gap-4 justify-center">
                {currentQ.imageA && <img src={currentQ.imageA} alt="A" className="h-40 w-48 rounded-2xl object-cover" />}
                <div className="text-3xl font-black text-white/40 self-center">VS</div>
                {currentQ.imageB && <img src={currentQ.imageB} alt="B" className="h-40 w-48 rounded-2xl object-cover" />}
              </div>
            </div>
          ) : (
            <div className="text-display text-5xl font-black text-white leading-snug">{currentQ.question}</div>
          )}
        </div>
        {/* Answers */}
        {currentQ.type === 'image_vs_image' ? (
          <div className="flex gap-4">
            {[0, 1].map(i => {
              const imgSrc = i === 0 ? currentQ.imageA : currentQ.imageB;
              const label = currentQ.answers[i] ?? (i === 0 ? 'A' : 'B');
              const color = ANS_COLORS[i] ?? QZ;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-2 rounded-2xl overflow-hidden"
                  style={{ border:`2px solid ${color}55`, background:`${color}12` }}>
                  {/* Fallback pulito SEMPRE dietro (nessuna dipendenza da servizi esterni):
                      se la foto non carica, l'img si nasconde e resta la lettera + etichetta. */}
                  <div className="relative w-full" style={{ height:'180px' }}>
                    <div className="absolute inset-0 flex items-center justify-center"
                      style={{ background:`linear-gradient(135deg,${color}33,${color}0d)` }}>
                      <span className="text-5xl font-black" style={{ color }}>{i === 0 ? 'A' : 'B'}</span>
                    </div>
                    {imgSrc && (
                      <img src={imgSrc} alt={label}
                        className="absolute inset-0 w-full h-full object-cover"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    )}
                  </div>
                  <div className="pb-3 px-3 text-center font-black text-lg text-white leading-snug">{label}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={currentQ.type === 'true_false' ? 'flex gap-4' : 'grid grid-cols-2 gap-3'}>
            {currentQ.answers.map((ans, i) => (
              <div key={i} className="flex items-center gap-4 rounded-2xl px-7 py-6"
                style={{ background:`${ANS_COLORS[i] ?? QZ}18`, border:`2px solid ${ANS_COLORS[i] ?? QZ}44`, flex: currentQ.type === 'true_false' ? '1' : undefined }}>
                {currentQ.type !== 'true_false' && (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl font-black text-2xl"
                    style={{ background: ANS_COLORS[i] ?? QZ, color:'#000' }}>{LETTERS[i]}</div>
                )}
                <div className="font-black text-3xl text-white text-center flex-1">{ans}</div>
              </div>
            ))}
          </div>
        )}
        {/* Host controls */}
        <div className="flex items-center justify-between mt-1">
          {currentQ.type === 'progressive_clue' && currentClueIndex < (clues.length - 1) && (
            <button onClick={() => void post('/quiz/next-clue')} disabled={busy}
              className="rounded-xl px-5 py-3 text-sm font-black"
              style={{ background:'rgba(52,211,153,0.15)', border:'1px solid rgba(52,211,153,0.4)', color:'#34D399' }}>
              🔎 Prossimo indizio
            </button>
          )}
          <div className="flex-1" />
          <button onClick={() => void post('/quiz/reveal')} disabled={busy}
            className="rounded-2xl px-8 py-4 text-base font-black text-black transition-all hover:scale-105"
            style={{ background:`linear-gradient(135deg,${QZ},#F97316)`, boxShadow:`0 0 30px ${QZ_GLOW}` }}>
            {busy ? '…' : '🎯 Rivela risposta'}
          </button>
        </div>
      </div>
    );
  }

  // ── reveal ─────────────────────────────────────────────────────────────────
  if (phase === 'reveal' && revealData && currentQ) {
    const correctIdx = revealData.correctAnswerIndex;
    const correctAns = currentQ.answers[correctIdx] ?? '';
    const correctCount = revealData.playerResults.filter(r => r.correct).length;
    return (
      <div className="flex flex-col gap-5 w-full max-w-4xl">
        {/* Correct answer highlight */}
        <div className="rounded-3xl p-7 text-center" style={{ background:'linear-gradient(135deg,rgba(34,197,94,0.18),rgba(34,197,94,0.06))', border:'2px solid rgba(34,197,94,0.55)' }}>
          <div className="text-xl font-bold text-white/50 mb-2">✅ Risposta corretta</div>
          <div className="text-display text-4xl font-black" style={{ color:'#4ade80' }}>{correctAns}</div>
          <div className="text-sm text-white/40 mt-2">{correctCount}/{revealData.playerResults.length} hanno risposto correttamente</div>
        </div>
        {/* Per-player results — nome + RISPOSTA scelta (per ridere degli sbagli) */}
        <div className="grid grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
          {revealData.playerResults.map(r => {
            const picked = r.answerIndex != null ? (currentQ.answers[r.answerIndex] ?? '—') : '— nessuna';
            return (
              <div key={r.playerId} className="flex items-center gap-2 rounded-xl px-3 py-2.5"
                style={{ background: r.correct ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.10)', border:`1px solid ${r.correct ? 'rgba(34,197,94,0.35)' : 'rgba(239,68,68,0.25)'}` }}>
                <span className="text-xl">{r.correct ? '✅' : '❌'}</span>
                <span className="text-lg font-black text-white flex-shrink-0">{r.nickname}</span>
                <span className="text-base font-bold flex-1 truncate text-right" style={{ color: r.correct ? '#4ade80' : '#f87171' }}>{picked}</span>
                {r.correct && <span className="text-base font-black" style={{ color:'#4ade80' }}>+{r.points}</span>}
              </div>
            );
          })}
        </div>
        {/* Scoreboard mini */}
        <div className="flex gap-2 flex-wrap justify-center">
          {[...players].sort((a,b) => b.score - a.score).slice(0,6).map((p,i) => (
            <div key={p.id} className="flex items-center gap-2 rounded-xl px-4 py-2.5" style={{ background:'rgba(255,255,255,0.07)', border:'1px solid rgba(255,255,255,0.12)' }}>
              <span className="text-lg font-black text-white/50">#{i+1}</span>
              <span className="text-lg font-bold text-white">{p.nickname}</span>
              <span className="text-2xl font-black" style={{ color: QZ }}>{p.score}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <button onClick={() => void post('/quiz/next')} disabled={busy}
            className="rounded-2xl px-8 py-4 text-base font-black text-black"
            style={{ background:`linear-gradient(135deg,${QZ},#F97316)`, boxShadow:`0 0 30px ${QZ_GLOW}` }}>
            {currentIndex + 1 >= questionCount ? '🏆 Finale →' : busy ? '…' : 'Prossima →'}
          </button>
        </div>
      </div>
    );
  }

  // ── ranking ────────────────────────────────────────────────────────────────
  if (phase === 'ranking' && rankingData) {
    return (
      <div className="flex flex-col items-center gap-6 w-full max-w-2xl">
        <div className="text-display text-4xl font-black" style={{ color: QZ }}>📊 Classifica</div>
        <div className="flex flex-col gap-3 w-full">
          {rankingData.slice(0,8).map((r,i) => (
            <motion.div key={r.playerId} initial={{ x:-30, opacity:0 }} animate={{ x:0, opacity:1 }} transition={{ delay:i*0.07 }}
              className="flex items-center gap-4 rounded-2xl px-5 py-3"
              style={{ background: i < 3 ? `${QZ}18` : 'rgba(255,255,255,0.07)', border:`1px solid ${i < 3 ? QZ+'44' : 'rgba(255,255,255,0.12)'}` }}>
              <div className="text-2xl font-black w-8 text-center" style={{ color: i === 0 ? '#FCD34D' : i === 1 ? '#CBD5E1' : i === 2 ? '#D97706' : 'rgba(255,255,255,0.4)' }}>
                {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i+1}`}
              </div>
              <div className="flex-1 text-2xl font-black text-white">{r.nickname}</div>
              {r.delta > 0 && <div className="text-lg font-black" style={{ color:'#4ade80' }}>+{r.delta}</div>}
              <div className="text-3xl font-black" style={{ color: QZ }}>{r.score}</div>
            </motion.div>
          ))}
        </div>
        <button onClick={() => void post('/quiz/next')} disabled={busy}
          className="rounded-2xl px-8 py-4 text-base font-black text-black mt-2"
          style={{ background:`linear-gradient(135deg,${QZ},#F97316)`, boxShadow:`0 0 30px ${QZ_GLOW}` }}>
          {busy ? '…' : 'Continua →'}
        </button>
      </div>
    );
  }

  // ── finale ─────────────────────────────────────────────────────────────────
  if (phase === 'finale') {
    const podium = (rankingData ?? [...players].sort((a,b) => b.score - a.score).map(p => ({ ...p, delta: 0 }))).slice(0, 3);
    return (
      <div className="flex flex-col items-center gap-8 w-full max-w-3xl text-center">
        <motion.div initial={{ scale:0, opacity:0 }} animate={{ scale:1, opacity:1 }} transition={{ type:'spring', stiffness:200 }}
          className="text-display text-5xl font-black" style={{ color: QZ, textShadow:`0 0 60px ${QZ_GLOW}` }}>
          🏆 QUIZZONE FINITO!
        </motion.div>
        <div className="text-xl text-white/60">Tema: {themeName} · {questionCount} domande</div>
        {/* Podium */}
        <div className="flex items-end gap-6">
          {[podium[1], podium[0], podium[2]].map((p, vi) => {
            if (!p) return <div key={vi} />;
            const rank = vi === 1 ? 0 : vi === 0 ? 1 : 2;
            const heights = ['h-32','h-24','h-20'];
            const medals = ['🥇','🥈','🥉'];
            const colors = ['#FCD34D','#CBD5E1','#D97706'];
            return (
              <motion.div key={p.playerId} initial={{ y:50, opacity:0 }} animate={{ y:0, opacity:1 }} transition={{ delay:rank*0.15+0.3 }}
                className="flex flex-col items-center gap-2">
                <div className="text-2xl">{medals[rank]}</div>
                <div className="text-base font-black text-white max-w-24 text-center truncate">{p.nickname}</div>
                <div className="text-xl font-black" style={{ color: colors[rank] }}>{p.score}</div>
                <div className={`${heights[rank]} w-20 rounded-t-2xl flex items-end justify-center pb-2 font-black text-lg`}
                  style={{ background:`${colors[rank]}22`, border:`2px solid ${colors[rank]}55`, color: colors[rank] }}>
                  #{rank+1}
                </div>
              </motion.div>
            );
          })}
        </div>
        {/* Full ranking */}
        {(rankingData ?? []).slice(3).map((r,i) => (
          <div key={r.playerId} className="flex items-center gap-3 w-full max-w-sm rounded-xl px-4 py-2"
            style={{ background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.1)' }}>
            <span className="text-sm text-white/40">#{i+4}</span>
            <span className="flex-1 text-sm font-bold text-white">{r.nickname}</span>
            <span className="font-black" style={{ color: QZ }}>{r.score}</span>
          </div>
        ))}
      </div>
    );
  }

  return <div className="text-white/40 text-xl">Caricamento Quizzone…</div>;
}


// ── BalloBoard — "tutti ballano ogni manche" (TV) ───────────────────────────
// Il video ufficiale resta VISIBILE a tutto schermo (BalloVideoBg, montato a monte)
// così si imitano i passi; qui sopra rendo l'overlay Guitar Hero (barre energia,
// timer, classifica). 3 manche = 3 video; punteggio cumulativo.
type BalloRankRow = { playerId: string; nickname: string; energy: number; points: number; isWinner: boolean };
function BalloBoard({ session, payload, players, balloCurrent, onEndBallo }: {
  session: HomeSession;
  payload: Record<string,unknown>;
  players: HomePlayer[];
  balloEnergies: Record<string, number>;
  balloCurrent: Record<string, number>;
  balloResult: unknown;
  balloVotes: Record<string, { total: number; count: number }>;
  onReset?: () => void;
  onStageNext?: () => Promise<void>;
  onEndBallo?: () => void;
  sensitivity?: number;
  onSensitivity?: (s: number) => void;
}) {
  const QZ = '#A78BFA';
  const balloPhase = String(payload.balloPhase ?? 'preparing');
  const manche = Number(payload.manche ?? 1);
  const totalManche = Number(payload.totalManche ?? 3);
  const currentVideo = (payload.currentVideo ?? null) as { title?: string; artist?: string } | null;
  const mancheResult = (payload.mancheResult ?? null) as { winnerId: string | null; ranking: BalloRankRow[] } | null;
  const danceEndsAt = payload.danceEndsAt as string | undefined;
  const sid = session.id;
  const [busy, setBusy] = useState(false);
  const post = async (path: string) => {
    if (!sid || busy) return;
    setBusy(true);
    try { await fetch(`/api/home/sessions/${sid}/ballo/${path}`, { method: 'POST', credentials: 'include' }); }
    finally { setBusy(false); }
  };

  const [danceSecs, setDanceSecs] = useState<number | null>(null);
  useEffect(() => {
    if (balloPhase !== 'dancing' || !danceEndsAt) { setDanceSecs(null); return; }
    const tick = () => setDanceSecs(Math.max(0, Math.ceil((new Date(danceEndsAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [balloPhase, danceEndsAt]);

  const songLabel = currentVideo ? `${currentVideo.title ?? 'Brano'}${currentVideo.artist ? ` · ${currentVideo.artist}` : ''}` : '';
  const leaderboard = [...players].sort((a, b) => b.score - a.score);
  const colorFor = (i: number) => ['#22d3ee','#f472b6','#a78bfa','#f5b642','#34d399','#fb7185','#60a5fa','#f87171'][i % 8];

  // ── preparing / no_videos ──
  if (balloPhase === 'preparing') {
    return (
      <div className="relative z-[5] flex flex-col items-center gap-5 py-16 text-center">
        <motion.div animate={{ scale: [1,1.15,1] }} transition={{ repeat: Infinity, duration: 1.4 }} className="text-7xl">💿</motion.div>
        <div className="text-display text-4xl font-black text-white">Preparo la pista da ballo…</div>
        <div className="text-white/50">Sto scegliendo 3 canzoni da ballare.</div>
      </div>
    );
  }
  if (balloPhase === 'no_videos') {
    return (
      <div className="relative z-[5] flex flex-col items-center gap-5 py-16 text-center">
        <div className="text-7xl">📵</div>
        <div className="text-display text-3xl font-black text-white">Video non disponibili</div>
        {onEndBallo && <button onClick={onEndBallo} className="rounded-2xl px-8 py-4 font-black text-black" style={{ background: QZ }}>Torna al tabellone</button>}
      </div>
    );
  }

  // ── get_ready: video già visibile dietro; card centrale + VIA ──
  if (balloPhase === 'get_ready') {
    return (
      <div className="relative z-[5] flex flex-col items-center gap-6 py-10 text-center">
        <div className="rounded-full px-6 py-2 text-lg font-black" style={{ background: `${QZ}22`, border: `1px solid ${QZ}66`, color: QZ }}>
          MANCHE {manche} / {totalManche}
        </div>
        <div className="text-display text-5xl font-black text-white" style={{ textShadow: `0 0 40px ${QZ}` }}>Preparatevi a ballare!</div>
        {songLabel && <div className="text-2xl font-black" style={{ color: '#22d3ee' }}>🎵 {songLabel}</div>}
        <div className="text-white/70 text-lg">Sul telefono premete <b className="text-white">📱 ATTIVA E BALLA</b>, poi guardate la TV e imitate i passi.</div>
        <motion.button whileTap={{ scale: 0.96 }} disabled={busy} onClick={() => void post('start-manche')}
          className="rounded-3xl px-16 py-8 text-4xl font-black text-black disabled:opacity-50"
          style={{ background: `linear-gradient(135deg,#4ade80,#22c55e)`, boxShadow: '0 0 50px rgba(74,222,128,0.6)' }}>
          ▶︎ VIA!
        </motion.button>
      </div>
    );
  }

  // ── dancing: overlay Guitar Hero sopra il video (barre in basso, video visibile) ──
  if (balloPhase === 'dancing') {
    const rows = players.map((p, i) => ({ id: p.id, nickname: p.nickname, color: colorFor(i), energy: Math.round(balloCurrent[p.id] ?? 0) }));
    const hot = rows.filter(r => r.energy > 72).length;
    return (
      <div className="relative z-[5] flex flex-col w-full" style={{ minHeight: '78vh' }}>
        <div className="flex items-center justify-between">
          <div className="rounded-full px-5 py-2 text-lg font-black" style={{ background: `${QZ}22`, border: `1px solid ${QZ}66`, color: QZ }}>MANCHE {manche}/{totalManche}</div>
          {songLabel && <div className="text-xl font-black" style={{ color: '#22d3ee', textShadow: '0 2px 12px rgba(0,0,0,0.8)' }}>🎵 {songLabel}</div>}
          <div className="flex items-center gap-3">
            {hot > 1 && <div className="text-xl font-black" style={{ color: '#f5b642' }}>COMBO ×{hot}</div>}
            {danceSecs !== null && (
              <div className="rounded-2xl px-5 py-2 text-3xl font-black tabular-nums" style={{ background: danceSecs <= 5 ? 'rgba(239,68,68,0.25)' : 'rgba(0,0,0,0.45)', color: danceSecs <= 5 ? '#fca5a5' : '#fff' }}>{danceSecs}s</div>
            )}
          </div>
        </div>

        <div className="flex-1" />

        {/* barre energia in basso — non coprono il centro (video visibile) */}
        <div className="flex items-end justify-center gap-3" style={{ height: 220 }}>
          {rows.map(r => (
            <div key={r.id} className="flex flex-col items-center gap-1" style={{ width: `min(84px, ${Math.max(6, 90 / Math.max(1, rows.length))}vw)` }}>
              <div style={{ height: 18, fontSize: 16, color: r.color, opacity: r.energy > 72 ? 1 : 0.15 }}>★</div>
              <div className="relative w-full rounded-xl overflow-hidden" style={{ height: 150, background: 'rgba(0,0,0,0.4)' }}>
                <div className="absolute bottom-0 left-0 w-full rounded-xl" style={{ height: `${r.energy}%`, background: r.color, boxShadow: r.energy > 72 ? `0 0 22px ${r.color}` : 'none', transition: 'height 0.18s ease, box-shadow 0.18s' }} />
              </div>
              <div className="text-sm font-black tabular-nums" style={{ color: r.color }}>{r.energy}</div>
              <div className="text-xs font-bold text-white/80 truncate max-w-full" style={{ textShadow: '0 1px 4px #000' }}>{r.nickname}</div>
            </div>
          ))}
        </div>
        <div className="text-center text-white/60 text-sm mt-2" style={{ textShadow: '0 1px 4px #000' }}>👀 Guardate la TV e imitate i passi — più vi muovete, più salite!</div>
      </div>
    );
  }

  // ── result: classifica manche + cumulativa ──
  if (balloPhase === 'result') {
    const ranking = mancheResult?.ranking ?? [];
    const last = manche >= totalManche;
    return (
      <div className="relative z-[5] flex flex-col items-center gap-5 py-6 w-full max-w-3xl" style={{ background: 'rgba(7,6,26,0.55)', borderRadius: 24, padding: 24 }}>
        <div className="text-display text-4xl font-black text-white">Manche {manche} — Risultato</div>
        {ranking[0] && (
          <div className="rounded-2xl px-8 py-4 text-center" style={{ background: 'rgba(245,182,66,0.16)', border: '1px solid rgba(245,182,66,0.5)' }}>
            <div className="text-sm font-black uppercase tracking-widest text-[#F5B642]">Migliore della manche</div>
            <div className="text-2xl font-black text-white">{ranking[0].nickname} · +{ranking[0].points} pt</div>
          </div>
        )}
        <div className="w-full">
          <div className="text-xs font-black uppercase tracking-widest text-white/40 mb-2">Classifica generale</div>
          <div className="flex flex-col gap-2">
            {leaderboard.slice(0, 8).map((p, i) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl px-4 py-2" style={{ background: i === 0 ? 'rgba(245,182,66,0.14)' : 'rgba(255,255,255,0.05)', border: `1px solid ${i === 0 ? 'rgba(245,182,66,0.4)' : 'rgba(255,255,255,0.08)'}` }}>
                <div className="text-lg font-black w-8" style={{ color: i === 0 ? '#F5B642' : 'rgba(255,255,255,0.4)' }}>{i + 1}</div>
                <div className="flex-1 font-black text-white">{p.nickname}</div>
                <div className="text-xl font-black tabular-nums" style={{ color: QZ }}>{p.score}</div>
              </div>
            ))}
          </div>
        </div>
        <motion.button whileTap={{ scale: 0.96 }} disabled={busy} onClick={() => void post('next-manche')}
          className="rounded-2xl px-10 py-5 text-2xl font-black text-black disabled:opacity-50"
          style={{ background: `linear-gradient(135deg,${QZ},#7C3AED)`, boxShadow: `0 0 30px ${QZ}66` }}>
          {last ? '🏁 CLASSIFICA FINALE' : '▶︎ PROSSIMA MANCHE'}
        </motion.button>
      </div>
    );
  }

  // ── finished: classifica finale ──
  if (balloPhase === 'finished') {
    return (
      <div className="relative z-[5] flex flex-col items-center gap-5 py-8 w-full max-w-3xl">
        <div className="text-7xl">🎉</div>
        <div className="text-display text-5xl font-black text-white" style={{ textShadow: `0 0 40px ${QZ}` }}>Classifica finale del Ballo</div>
        <div className="w-full flex flex-col gap-2">
          {leaderboard.slice(0, 10).map((p, i) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl px-5 py-3" style={{ background: i === 0 ? 'rgba(245,182,66,0.18)' : 'rgba(255,255,255,0.05)', border: `1px solid ${i === 0 ? 'rgba(245,182,66,0.5)' : 'rgba(255,255,255,0.08)'}` }}>
              <div className="text-2xl font-black w-10" style={{ color: i === 0 ? '#F5B642' : i === 1 ? '#cbd5e1' : i === 2 ? '#d8a06a' : 'rgba(255,255,255,0.4)' }}>{i === 0 ? '👑' : i + 1}</div>
              <div className="flex-1 text-xl font-black text-white">{p.nickname}</div>
              <div className="text-2xl font-black tabular-nums" style={{ color: QZ }}>{p.score}</div>
            </div>
          ))}
        </div>
        {onEndBallo && (
          <motion.button whileTap={{ scale: 0.96 }} onClick={onEndBallo}
            className="rounded-2xl px-10 py-5 text-2xl font-black text-black" style={{ background: '#F5B642', boxShadow: '0 0 30px rgba(245,182,66,0.6)' }}>
            Torna al tabellone
          </motion.button>
        )}
      </div>
    );
  }

  return <div className="relative z-[5] text-white/40 text-xl py-16 text-center">Caricamento Ballo…</div>;
}

// ── PercorsoBoard — Risate Missioni Improvvise 2.0 (host TV) ─────────────────

const PERCORSO_ACCENT = '#34D399';
const PERCORSO_PHASE_LABELS: Record<string, string> = {
  mission_intro: '📋 Presentazione',
  booking: '🙋 Prenotazioni aperte',
  public_choice: '🗳️ Scelta del Pubblico',
  active: '⚡ In Gioco!',
  voting: '⭐ Votazione',
  result: '🏆 Risultati',
};

function PercorsoBoard({ sessionId, payload, onReveal, players, onScore }: {
  sessionId: string;
  payload: Record<string,unknown>;
  onReveal: () => void;
  players: HomePlayer[];
  onScore: (pid: string, pts: number) => Promise<void>;
}) {
  const BASE = (import.meta.env.BASE_URL as string) ?? '/';
  const { on } = useEventSocket(null);
  const [rs, setRs] = useState<RisateState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const paused = !!(payload as Record<string, unknown>).paused; // pausa Regia/Presenter: non auto-avanzare
  // ── Mission countdown timer ────────────────────────────────────────────────
  const [missionTimeLeft, setMissionTimeLeft] = useState<number | null>(null);
  const autoAdvancedRef = useRef(false); // guard: advance called at most once per active phase

  useEffect(() => {
    fetch(`${BASE}api/home/sessions/${sessionId}/risate/state`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d && !d.error) setRs(d as RisateState); })
      .catch(() => {});
  }, [sessionId, BASE]);

  useEffect(() => {
    return on<{ state: RisateState }>('home:percorso_update', ({ state }) => {
      setRs(state);
      // Reset auto-advance guard when phase changes away from active
      if (state.phase !== 'active') autoAdvancedRef.current = false;
    });
  }, [on]);

  // ── Musica della SFILATA: loop durante la fase attiva della missione sfilata ──
  const sfilataAudioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const missionId = rs ? RISATE_MISSIONS[rs.missionIndex]?.id : null;
    const shouldPlay = !!rs && rs.phase === 'active' && missionId === 'sfilata' && !paused;
    if (shouldPlay) {
      let el = sfilataAudioRef.current;
      if (!el) {
        el = new Audio(`${BASE}audio/jonny-world/percorso-a-risate/round_loop.mp3`);
        el.loop = true; el.volume = 0.6;
        sfilataAudioRef.current = el;
      }
      el.play().catch(() => {/* autoplay bloccato finché non c'è un tocco */});
    } else if (sfilataAudioRef.current) {
      sfilataAudioRef.current.pause();
      sfilataAudioRef.current.currentTime = 0;
    }
  }, [rs, paused, BASE]);
  useEffect(() => () => { sfilataAudioRef.current?.pause(); sfilataAudioRef.current = null; }, []);

  // ── Voce guida della missione (Andrea Gentile v4, PRE-REGISTRATA in
  //    public/voci-giochi/risate/<id>.mp3): parte alla presentazione della missione,
  //    niente generazione a runtime. Ogni mini-gioco ha la sua spiegazione. ──
  useEffect(() => {
    if (!rs || rs.phase !== 'mission_intro' || paused) return;
    const m = RISATE_MISSIONS[rs.missionIndex ?? 0];
    if (!m) return;
    const a = new Audio(`${BASE}voci-giochi/risate/${m.id}.mp3`);
    a.play().catch(() => {/* autoplay bloccato finché non c'è un tocco */});
    return () => { try { a.pause(); } catch { /* ignore */ } };
  }, [rs?.phase, rs?.missionIndex, paused, BASE]);

  // ── Client-side mission countdown ─────────────────────────────────────────
  useEffect(() => {
    if (!rs || rs.phase !== 'active' || !rs.missionStartedAt) {
      setMissionTimeLeft(null);
      return;
    }
    const mission = RISATE_MISSIONS[rs.missionIndex ?? 0];
    const duration = mission?.duration ?? 60;

    const tick = () => {
      const elapsed = (Date.now() - new Date(rs.missionStartedAt!).getTime()) / 1000;
      return Math.max(0, Math.round(duration - elapsed));
    };

    setMissionTimeLeft(tick());
    const interval = setInterval(() => {
      const tl = tick();
      setMissionTimeLeft(tl);
      if (tl <= 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [rs?.phase, rs?.missionStartedAt, rs?.missionIndex]);

  // ── Auto-advance when mission timer expires ────────────────────────────────
  useEffect(() => {
    if (missionTimeLeft === 0 && rs?.phase === 'active' && !autoAdvancedRef.current && !busy && !paused) {
      autoAdvancedRef.current = true;
      void apiPost('advance');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionTimeLeft, rs?.phase, busy]);

  // ── Booking countdown (10s, server-authoritative from bookingStartedAt) ───
  const [bookingTimeLeft, setBookingTimeLeft] = useState<number | null>(null);
  const autoBookFiredRef = useRef(false);

  useEffect(() => {
    if (!rs || rs.phase !== 'booking' || !rs.bookingStartedAt) {
      setBookingTimeLeft(null);
      return;
    }
    autoBookFiredRef.current = false;
    const tick = () => Math.max(0, Math.round(10 - (Date.now() - new Date(rs.bookingStartedAt!).getTime()) / 1000));
    setBookingTimeLeft(tick());
    const iv = setInterval(() => { const tl = tick(); setBookingTimeLeft(tl); if (tl <= 0) clearInterval(iv); }, 1000);
    return () => clearInterval(iv);
  }, [rs?.phase, rs?.bookingStartedAt]);

  useEffect(() => {
    if (bookingTimeLeft === 0 && rs?.phase === 'booking' && !autoBookFiredRef.current && !busy && !paused) {
      autoBookFiredRef.current = true;
      void apiPost('auto-book');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingTimeLeft, rs?.phase, busy]);

  // ── Public choice countdown (10s) ─────────────────────────────────────────
  const [choiceTimeLeft, setChoiceTimeLeft] = useState<number | null>(null);
  const autoChoiceFiredRef = useRef(false);

  useEffect(() => {
    if (!rs || rs.phase !== 'public_choice' || !rs.publicChoiceStartedAt) {
      setChoiceTimeLeft(null);
      return;
    }
    autoChoiceFiredRef.current = false;
    const tick2 = () => Math.max(0, Math.round(10 - (Date.now() - new Date(rs.publicChoiceStartedAt!).getTime()) / 1000));
    setChoiceTimeLeft(tick2());
    const iv2 = setInterval(() => { const tl = tick2(); setChoiceTimeLeft(tl); if (tl <= 0) clearInterval(iv2); }, 1000);
    return () => clearInterval(iv2);
  }, [rs?.phase, rs?.publicChoiceStartedAt]);

  useEffect(() => {
    if (choiceTimeLeft === 0 && rs?.phase === 'public_choice' && !autoChoiceFiredRef.current && !busy && !paused) {
      autoChoiceFiredRef.current = true;
      void apiPost('auto-choice');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceTimeLeft, rs?.phase, busy]);

  // ── Part 3: Voting countdown (server-authoritative votingEndsAt) ───────────
  const [votingTimeLeft, setVotingTimeLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!rs || rs.phase !== 'voting' || !rs.votingEndsAt) { setVotingTimeLeft(null); return; }
    const tick = () => Math.max(0, Math.round((new Date(rs.votingEndsAt!).getTime() - Date.now()) / 1000));
    setVotingTimeLeft(tick());
    const iv = setInterval(() => { const tl = tick(); setVotingTimeLeft(tl); if (tl <= 0) clearInterval(iv); }, 1000);
    return () => clearInterval(iv);
  }, [rs?.phase, rs?.votingEndsAt]);

  // ── Part 2: Ripetilo overlay (flashes 2.5s each time count increments) ────
  const [showRipetiloOverlay, setShowRipetiloOverlay] = useState(false);
  const prevRepeatRef = useRef(0);
  useEffect(() => {
    if (!rs) return undefined;
    const count = rs.repeatRequestsUsed ?? 0;
    if (count > prevRepeatRef.current) {
      prevRepeatRef.current = count;
      setShowRipetiloOverlay(true);
      const t = setTimeout(() => setShowRipetiloOverlay(false), 2500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [rs?.repeatRequestsUsed]);

  const apiPost = async (path: string) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`${BASE}api/home/sessions/${sessionId}/risate/${path}`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      });
      const d = await r.json() as { state?: RisateState; error?: string };
      if (d.state) setRs(d.state); else if (d.error) setMsg(d.error);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };

  const initRisate = () => apiPost('init');
  const advance = () => apiPost('advance');

  if (!rs) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="flex flex-col items-center gap-6 text-center">
        <div className="text-6xl">🎭</div>
        <div className="text-display text-4xl font-black text-white">Serata Live</div>
        <div className="text-sm text-white/45">10 Missioni Improvvise • tutti sul telefono</div>
        {msg && <div className="text-xs text-red-400">{msg}</div>}
        <button onClick={() => void initRisate()} disabled={busy}
          className="rounded-2xl px-8 py-3 text-lg font-black text-black"
          style={{ background: `linear-gradient(135deg,${PERCORSO_ACCENT},#059669)`, boxShadow: `0 0 40px ${PERCORSO_ACCENT}66` }}>
          {busy ? '⏳ Inizializzazione…' : '🚀 Avvia Missioni!'}
        </button>
      </motion.div>
    );
  }

  const sortedTeams = [...rs.teams].sort((a, b) => b.score - a.score);
  const mission = RISATE_MISSIONS[rs.missionIndex ?? 0];

  if (rs.status === 'ended') {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="flex flex-col items-center gap-5 text-center w-full max-w-lg">
        <div className="text-display text-5xl font-black text-white">🏆 Fine Missioni!</div>
        <div className="flex flex-col gap-2 w-full">
          {sortedTeams.map((t, i) => (
            <div key={t.id} className="flex items-center gap-3 rounded-2xl px-4 py-3"
              style={{ background: `${t.color}18`, border: `1px solid ${t.color}45` }}>
              <span className="text-2xl">{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
              <span className="flex-1 text-left font-black text-white">{t.name}</span>
              <span className="text-display text-xl font-black tabular-nums" style={{ color: t.color }}>{t.score}pt</span>
            </div>
          ))}
        </div>
      </motion.div>
    );
  }

  const phaseLabel = PERCORSO_PHASE_LABELS[rs.phase] ?? rs.phase;
  const advanceLabel = (() => {
    switch (rs.phase) {
      case 'mission_intro': return '🙋 Apri Prenotazioni →';
      case 'booking': return `⚡ Inizia! (${rs.bookings.length}/${mission?.playerCount ?? '?'})`;
      case 'public_choice': {
        if (mission?.id === 'venditore') return `🚀 Conferma ${(rs.ambulanteProducts ?? []).length}/5 prodotti →`;
        if (mission?.id === 'oggetto') return `🎯 Conferma ${(rs.oggettoTargets ?? []).length}/3 bersagli →`;
        if (mission?.id === 'poliglotta') {
          if (rs.poliglottaStep === 'language' || !rs.poliglottaStep) return rs.publicChoice ? `🌍 Lingua: ${rs.publicChoice} → Frasi` : '🌍 Aspetta lingua…';
          if (rs.poliglottaStep === 'phrase_input') {
            const phrases = (rs.poliglottaSubmittedPhrases ?? []).length;
            return phrases >= 2 ? '🚀 Traduci e Vai! →' : `📝 Aspetta frasi (${phrases}/2)…`;
          }
          return '🚀 Avanza →';
        }
        return rs.publicChoice ? `🚀 Vai con: ${rs.publicChoice}` : '🚀 Avanza →';
      }
      case 'active': {
        if (mission?.id === 'poliglotta') {
          if (rs.poliglottaStep === 'reading') return `📖 Rivela frase ${(rs.poliglottaPhraseIndex ?? 0) + 1} →`;
          if (rs.poliglottaStep === 'reveal') {
            if ((rs.poliglottaPhraseIndex ?? 0) === 0) return '📖 Frase 2 →';
            return '⭐ Apri Votazione →';
          }
        }
        return mission?.phases.includes('voting') ? '⭐ Apri Votazione →' : '🏆 Risultati →';
      }
      case 'voting': return '🏆 Chiudi e Risultati →';
      case 'result': return rs.missionIndex < 9 ? `🎯 Missione ${rs.missionIndex + 2}/10 →` : '🏁 Fine Serata!';
      default: return '→ Avanza';
    }
  })();

  return (
    <div className="flex w-full max-w-6xl flex-col items-center gap-8 text-center">
      {/* Phase badge + progress — MAXI-schermo: leggibile da lontano */}
      <div className="flex items-center gap-5 flex-wrap justify-center">
        <div className="rounded-2xl px-7 py-3 text-xl font-black uppercase tracking-widest"
          style={{ background: `${PERCORSO_ACCENT}22`, border: `2px solid ${PERCORSO_ACCENT}55`, color: PERCORSO_ACCENT }}>
          {phaseLabel}
        </div>
        <div className="text-2xl font-black text-white/50">
          Missione {rs.missionIndex + 1}/10
        </div>
        {/* progress dots */}
        <div className="flex gap-1.5">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="rounded-full"
              style={{
                width: i === rs.missionIndex ? 28 : 10, height: 10,
                background: i < rs.missionIndex ? PERCORSO_ACCENT : i === rs.missionIndex ? PERCORSO_ACCENT : 'rgba(255,255,255,0.15)',
                transition: 'all 0.3s',
              }} />
          ))}
        </div>
      </div>

      {/* Presentazione (nessuna missione ancora): intro grande che riempie lo schermo */}
      {!mission && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-6 w-full">
          <div style={{ fontSize: 104, lineHeight: 1 }}>🎭</div>
          <div className="text-display font-black text-white" style={{ fontSize: 60, lineHeight: 1.02, textShadow: `0 0 40px ${PERCORSO_ACCENT}55` }}>
            Serata Live
          </div>
          <div className="text-white/70 max-w-4xl leading-snug" style={{ fontSize: 26 }}>
            10 missioni improvvise: mimo, sfide, scioglilingua, dichiarazioni assurde.
            Chi se la sente si <b style={{ color: PERCORSO_ACCENT }}>prenota dal telefono</b>, si esibisce, il pubblico vota.
          </div>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <span className="rounded-full px-6 py-3 font-black text-white/80" style={{ fontSize: 20, background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)' }}>🎯 10 missioni</span>
            <span className="rounded-full px-6 py-3 font-black" style={{ fontSize: 20, background: `${PERCORSO_ACCENT}1e`, border: `1px solid ${PERCORSO_ACCENT}44`, color: PERCORSO_ACCENT }}>💡 Più sei sfacciato, più punti fai!</span>
          </div>
          {players.length > 0 && (
            <div className="flex items-center justify-center gap-3 flex-wrap mt-2">
              {players.map(pl => (
                <div key={pl.id} className="flex items-center gap-2 rounded-2xl px-4 py-2" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)' }}>
                  <PlayerAvatar nickname={pl.nickname} avatarColor={pl.avatarColor} avatarUrl={pl.avatarUrl} size={40} />
                  <span className="font-black text-white" style={{ fontSize: 'clamp(16px,1.6vw,24px)' }}>{pl.nickname}</span>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* Mission card — titolo e spiegazione GRANDI, si usa lo spazio dello schermo */}
      {mission && (
        <motion.div key={rs.missionIndex} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          className="flex flex-col items-center gap-5 w-full">
          <div style={{ fontSize: 112, lineHeight: 1 }}>{mission.emoji}</div>
          <div className="text-display font-black text-white"
            style={{ fontSize: 58, lineHeight: 1.02, textShadow: `0 0 40px ${PERCORSO_ACCENT}55` }}>
            {mission.title}
          </div>
          <div className="text-white/70 leading-snug max-w-4xl" style={{ fontSize: 26 }}>{mission.subtitle}</div>
          {/* Info + trucco: giocatori, durata, e un suggerimento */}
          <div className="flex items-center justify-center gap-4 flex-wrap mt-1">
            <span className="rounded-full px-5 py-2 text-xl font-black text-white/80" style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)' }}>
              👥 {mission.playerCount} {mission.playerCount === 1 ? 'giocatore' : 'giocatori'}
            </span>
            <span className="rounded-full px-5 py-2 text-xl font-black text-white/80" style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)' }}>
              ⏱️ {mission.duration}s
            </span>
            {rs.phase === 'mission_intro' && (
              <span className="rounded-full px-5 py-2 text-xl font-black" style={{ background: `${PERCORSO_ACCENT}1e`, border: `1px solid ${PERCORSO_ACCENT}44`, color: PERCORSO_ACCENT }}>
                💡 Chi se la sente si prenota dal telefono!
              </span>
            )}
          </div>

          {/* public_choice options */}
          {rs.phase === 'public_choice' && rs.publicChoiceOptions.length > 0 && (() => {
            const isYogaChoice = mission?.id === 'yoga';
            if (isYogaChoice) {
              return (
                <div className="flex flex-wrap justify-center gap-4 mt-2">
                  {rs.publicChoiceOptions.map(opt => {
                    const pose = YOGA_POSES.find(p => opt.includes(p.name));
                    const isSelected = rs.publicChoice === opt;
                    return (
                      <div key={opt}
                        className="flex flex-col items-center gap-2 rounded-2xl px-5 py-4"
                        style={{
                          minWidth: 130,
                          background: isSelected
                            ? `linear-gradient(135deg,${PERCORSO_ACCENT},#059669)`
                            : 'rgba(255,255,255,0.07)',
                          border: isSelected ? `2px solid ${PERCORSO_ACCENT}` : '1px solid rgba(255,255,255,0.14)',
                          boxShadow: isSelected ? `0 0 28px ${PERCORSO_ACCENT}66` : 'none',
                        }}>
                        {pose?.imageUrl
                          ? <img src={pose.imageUrl} alt={pose.name} className="rounded-xl object-cover" style={{ width: '3.5rem', height: '3.5rem' }} />
                          : <span style={{ fontSize: '3.5rem', lineHeight: 1 }}>{pose?.emoji ?? '🧘'}</span>
                        }
                        <span className="font-black text-sm text-center leading-tight"
                          style={{ color: isSelected ? '#000' : 'rgba(255,255,255,0.8)' }}>
                          {pose?.name ?? opt}
                        </span>
                        {isSelected && <span className="text-base">✅</span>}
                      </div>
                    );
                  })}
                </div>
              );
            }
            return (
              <div className="flex flex-wrap justify-center gap-2 mt-1">
                {rs.publicChoiceOptions.map(opt => (
                  <div key={opt} className="rounded-xl px-5 py-2 text-sm font-bold"
                    style={rs.publicChoice === opt
                      ? { background: `linear-gradient(135deg,${PERCORSO_ACCENT},#059669)`, color: '#000', boxShadow: `0 0 20px ${PERCORSO_ACCENT}66` }
                      : { background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.7)' }}>
                    {opt}
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Part 4: public_choice — venditore ambulante multi-pick (up to 5 products) */}
          {rs.phase === 'public_choice' && mission?.id === 'venditore' && (
            <div className="flex flex-col items-center gap-2 w-full mt-1">
              <div className="text-xs font-black" style={{ color: PERCORSO_ACCENT }}>
                Selezionati: {(rs.ambulanteProducts ?? []).length}/5
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {rs.publicChoiceOptions.map(opt => {
                  const selected = (rs.ambulanteProducts ?? []).includes(opt);
                  return (
                    <div key={opt} className="rounded-xl px-4 py-2 text-sm font-bold transition-all"
                      style={selected
                        ? { background: `linear-gradient(135deg,${PERCORSO_ACCENT},#059669)`, color: '#000', boxShadow: `0 0 16px ${PERCORSO_ACCENT}55` }
                        : { background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.65)' }}>
                      {selected ? '✅ ' : ''}{opt}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Part 6: public_choice — oggetto 3-target selection */}
          {rs.phase === 'public_choice' && mission?.id === 'oggetto' && (
            <div className="flex flex-col items-center gap-2 w-full mt-1">
              <div className="text-xs font-black" style={{ color: '#34D399' }}>
                Bersagli: {(rs.oggettoTargets ?? []).length}/3
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {rs.publicChoiceOptions.map(opt => {
                  const selected = (rs.oggettoTargets ?? []).includes(opt);
                  return (
                    <div key={opt} className="rounded-xl px-4 py-2 text-sm font-bold transition-all"
                      style={selected
                        ? { background: 'rgba(52,211,153,0.25)', border: '2px solid rgba(52,211,153,0.6)', color: '#34D399' }
                        : { background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.65)' }}>
                      {selected ? '🎯 ' : ''}{opt}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Part 5: public_choice — poliglotta status (phrase_input or translating) */}
          {rs.phase === 'public_choice' && mission?.id === 'poliglotta' && (rs.poliglottaStep === 'phrase_input' || (rs.poliglottaStep as string) === 'translating') && (
            <div className="flex flex-col items-center gap-2 mt-1">
              <div className="rounded-xl px-5 py-2 text-sm font-black"
                style={{ background: 'rgba(96,165,250,0.15)', border: '1px solid rgba(96,165,250,0.40)', color: '#60A5FA' }}>
                🌍 {rs.publicChoice ?? rs.poliglottaLanguage ?? '—'}
              </div>
              <div className="text-xs text-white/45">
                Frasi ricevute: {(rs.poliglottaSubmittedPhrases ?? []).length}/2 — i giocatori le inseriscono sul telefono
              </div>
              {(rs.poliglottaStep as string) === 'translating' && (
                <div className="text-xs font-black animate-pulse" style={{ color: '#60A5FA' }}>🤖 Traduzione AI in corso…</div>
              )}
            </div>
          )}

          {/* public_choice: per-player assignments for sfilata */}
          {rs.phase === 'public_choice' && mission?.perPlayerChoice && mission.id !== 'venditore' && rs.perPlayerChoices.length > 0 && (
            <div className="flex flex-wrap justify-center gap-3 mt-1">
              {rs.bookings.map((b, i) => (
                <div key={b.playerId} className="flex flex-col items-center gap-1 rounded-xl px-5 py-3 text-sm font-black"
                  style={{ background: `${PERCORSO_ACCENT}14`, border: `1.5px solid ${PERCORSO_ACCENT}30`, minWidth: 130 }}>
                  <span className="text-xs uppercase tracking-widest" style={{ color: PERCORSO_ACCENT }}>{b.role}</span>
                  <span className="text-white font-black">{b.nickname}</span>
                  <span className="text-base">{rs.perPlayerChoices[i] ?? '…'}</span>
                </div>
              ))}
            </div>
          )}

          {/* public_choice countdown */}
          {rs.phase === 'public_choice' && choiceTimeLeft !== null && (
            <div className="flex items-center gap-2 text-xs font-black"
              style={{ color: choiceTimeLeft <= 3 ? '#f87171' : 'rgba(255,255,255,0.3)' }}>
              ⏱ {choiceTimeLeft > 0 ? `Auto-scelta in ${choiceTimeLeft}s` : 'Selezione automatica…'}
            </div>
          )}

          {/* Active: yoga pose display — big on TV */}
          {rs.phase === 'active' && mission?.id === 'yoga' && (() => {
            const yogaPose = rs.publicChoice
              ? YOGA_POSES.find(p => rs.publicChoice!.includes(p.name)) : null;
            return (
              <div className="flex flex-col items-center gap-3 rounded-3xl px-8 py-6 w-full max-w-2xl"
                style={{ background: 'rgba(52,211,153,0.10)', border: '2px solid rgba(52,211,153,0.4)' }}>
                {yogaPose ? (
                  <>
                    {yogaPose.imageUrl
                    ? <img src={yogaPose.imageUrl} alt={yogaPose.name}
                        className="rounded-2xl object-cover bg-white"
                        style={{ width: 'min(70vw, 420px)', height: 'min(50vh, 420px)' }}
                        onError={(e) => { const t = e.target as HTMLImageElement; t.style.display = 'none'; }} />
                    : <span style={{ fontSize: '9rem', lineHeight: 1 }}>{yogaPose.emoji}</span>
                  }
                    <div className="text-display text-5xl font-black" style={{ color: '#34D399' }}>
                      {yogaPose.name}
                    </div>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: '5rem', lineHeight: 1 }}>🧘</span>
                    <div className="text-base font-bold text-white/50">Posa non ancora scelta</div>
                  </>
                )}
                <div className="text-sm text-white/40">Mantenete la posa per 30 secondi!</div>
              </div>
            );
          })()}

          {/* Active: countdown timer */}
          {rs.phase === 'active' && missionTimeLeft !== null && (
            <div className="flex items-center gap-3 rounded-2xl px-6 py-3"
              style={{
                background: missionTimeLeft <= 5 ? 'rgba(239,68,68,0.18)' : 'rgba(52,211,153,0.10)',
                border: `2px solid ${missionTimeLeft <= 5 ? 'rgba(239,68,68,0.55)' : 'rgba(52,211,153,0.35)'}`,
              }}>
              <span style={{ color: missionTimeLeft <= 5 ? '#f87171' : PERCORSO_ACCENT, fontSize: '2.5rem', fontWeight: 900, fontFamily: 'var(--font-display, monospace)', lineHeight: 1 }}>
                {missionTimeLeft}s
              </span>
              {missionTimeLeft <= 5 && missionTimeLeft > 0 && (
                <span className="text-sm font-black animate-pulse" style={{ color: '#f87171' }}>⏱ Ultimi secondi!</span>
              )}
              {missionTimeLeft === 0 && (
                <span className="text-sm font-black" style={{ color: '#f87171' }}>⏰ Tempo scaduto!</span>
              )}
            </div>
          )}

          {/* Active: question for mission 1 */}
          {rs.phase === 'active' && mission.questions && (
            <div className="rounded-2xl px-6 py-3 text-base font-black text-white max-w-lg"
              style={{ background: 'rgba(245,182,66,0.12)', border: '2px solid rgba(245,182,66,0.35)' }}>
              ❓ {mission.questions[rs.questionIndex] ?? '— Fine domande —'}
              <div className="text-xs text-white/40 mt-1 font-normal">Errori: {rs.errorCount}/2</div>
            </div>
          )}

          {/* Part 2: Active — scioglilingua ripetilo counter */}
          {rs.phase === 'active' && mission?.id === 'scioglilingua' && (
            <div className="flex items-center justify-between rounded-xl px-5 py-2.5 w-full max-w-sm"
              style={{ background: 'rgba(167,139,250,0.10)', border: '1px solid rgba(167,139,250,0.30)' }}>
              <span className="text-sm font-black" style={{ color: '#a78bfa' }}>🔁 RIPETILO</span>
              <span className="text-sm font-black text-white/70">
                rimasti: {Math.max(0, 3 - (rs.repeatRequestsUsed ?? 0))}/3
              </span>
            </div>
          )}

          {/* Part 4: Active — venditore ambulante products list */}
          {rs.phase === 'active' && mission?.id === 'venditore' && (rs.ambulanteProducts ?? []).length > 0 && (
            <div className="flex flex-col items-center gap-2 rounded-2xl px-6 py-4 w-full max-w-md"
              style={{ background: 'rgba(245,182,66,0.10)', border: '2px solid rgba(245,182,66,0.35)' }}>
              <div className="text-xs font-black text-white/55 uppercase tracking-widest">🛒 Prodotti da vendere</div>
              <div className="flex flex-wrap justify-center gap-2">
                {rs.ambulanteProducts!.map((p, i) => (
                  <div key={i} className="rounded-xl px-4 py-2 text-base font-black text-white"
                    style={{ background: 'rgba(245,182,66,0.22)', border: '1.5px solid rgba(245,182,66,0.50)' }}>
                    {p}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Part 5: Active — poliglotta translated phrase (reading/reveal) */}
          {rs.phase === 'active' && mission?.id === 'poliglotta' && (rs.poliglottaStep === 'reading' || rs.poliglottaStep === 'reveal') && (
            <div className="flex flex-col items-center gap-3 rounded-2xl px-6 py-5 w-full max-w-lg"
              style={{ background: 'rgba(96,165,250,0.10)', border: '2px solid rgba(96,165,250,0.35)' }}>
              <div className="flex items-center gap-2 text-sm font-black" style={{ color: '#60A5FA' }}>
                <span>🌍 {rs.poliglottaLanguage ?? rs.publicChoice ?? '—'}</span>
                <span className="text-white/30">·</span>
                <span>Frase {(rs.poliglottaPhraseIndex ?? 0) + 1}/2</span>
              </div>
              <div className="text-2xl font-black text-white leading-relaxed text-center">
                {rs.poliglottaTranslations?.[(rs.poliglottaPhraseIndex ?? 0)] ?? '…'}
              </div>
              {!!rs.poliglottaPronunciations?.[(rs.poliglottaPhraseIndex ?? 0)] && (
                <div className="flex flex-col items-center gap-1 rounded-xl px-4 py-2 w-full"
                  style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.35)' }}>
                  <div className="text-[11px] font-black uppercase tracking-widest" style={{ color: '#34D399' }}>🗣️ Si legge così</div>
                  <div className="text-xl font-black text-center" style={{ color: '#86efac' }}>
                    {rs.poliglottaPronunciations[(rs.poliglottaPhraseIndex ?? 0)]}
                  </div>
                </div>
              )}
              {rs.poliglottaStep === 'reveal' && (
                <div className="text-sm text-white/45 text-center border-t border-white/10 pt-2 mt-1 w-full">
                  Originale: <span className="italic">{rs.poliglottaSubmittedPhrases?.[(rs.poliglottaPhraseIndex ?? 0)] ?? '—'}</span>
                </div>
              )}
            </div>
          )}

          {/* Part 6: Active — trova oggetto 3 targets display */}
          {rs.phase === 'active' && mission?.id === 'oggetto' && (rs.oggettoTargets ?? []).length > 0 && (
            <div className="flex flex-col items-center gap-2 rounded-2xl px-6 py-4 w-full max-w-md"
              style={{ background: 'rgba(52,211,153,0.08)', border: '2px solid rgba(52,211,153,0.30)' }}>
              <div className="text-xs font-black text-white/50 uppercase tracking-widest">🔍 Bersagli</div>
              <div className="flex flex-col gap-2 w-full">
                {rs.oggettoTargets!.map((target, i) => {
                  const found = rs.oggettoFound?.[i] ?? false;
                  const cnt = rs.oggettoValidationCounts?.[String(i)] ?? 0;
                  return (
                    <div key={i} className="flex items-center gap-3 rounded-xl px-4 py-2.5 transition-all"
                      style={{
                        background: found ? 'rgba(52,211,153,0.22)' : 'rgba(255,255,255,0.07)',
                        border: `1.5px solid ${found ? 'rgba(52,211,153,0.55)' : 'rgba(255,255,255,0.14)'}`,
                      }}>
                      <span className="text-xl">{found ? '✅' : '🔍'}</span>
                      <span className="flex-1 text-sm font-black text-white text-left">{target}</span>
                      {!found && cnt > 0 && (
                        <span className="text-xs text-white/40">{cnt}/2 voti</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bookings */}
          {(rs.bookings.length > 0 || rs.phase === 'booking') && (
            <div className="flex flex-wrap justify-center gap-2">
              {rs.bookings.map(b => (
                <div key={b.playerId} className="rounded-xl px-4 py-2 text-sm font-black"
                  style={{ background: `${PERCORSO_ACCENT}18`, border: `1px solid ${PERCORSO_ACCENT}35` }}>
                  <span style={{ color: PERCORSO_ACCENT }}>{b.role}</span>
                  <span className="text-white/60 mx-1">→</span>
                  <span className="text-white">{b.nickname}</span>
                </div>
              ))}
              {rs.phase === 'booking' && Array.from({ length: Math.max(0, (mission.playerCount) - rs.bookings.length) }, (_, i) => (
                <div key={`empty-${i}`} className="rounded-xl px-4 py-2 text-sm font-black animate-pulse"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px dashed rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.3)' }}>
                  {mission.roles[rs.bookings.length + i] ?? '?'} · libero
                </div>
              ))}
              {rs.phase === 'booking' && bookingTimeLeft !== null && rs.bookings.length < mission.playerCount && (
                <div className="w-full flex justify-center mt-1">
                  <div className="flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-black"
                    style={{ background: bookingTimeLeft <= 3 ? 'rgba(239,68,68,0.18)' : 'rgba(255,255,255,0.07)', color: bookingTimeLeft <= 3 ? '#f87171' : 'rgba(255,255,255,0.35)' }}>
                    ⏱ Auto-prenota in {bookingTimeLeft}s
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Part 3: Voting countdown timer */}
          {rs.phase === 'voting' && votingTimeLeft !== null && (
            <div className="flex items-center gap-3 rounded-xl px-5 py-2.5 w-full max-w-sm"
              style={{
                background: votingTimeLeft <= 3 ? 'rgba(239,68,68,0.18)' : 'rgba(245,182,66,0.12)',
                border: `2px solid ${votingTimeLeft <= 3 ? 'rgba(239,68,68,0.55)' : 'rgba(245,182,66,0.40)'}`,
              }}>
              <span className="text-display font-black tabular-nums"
                style={{ fontSize: '2rem', color: votingTimeLeft <= 3 ? '#f87171' : '#F5B642' }}>
                {votingTimeLeft}s
              </span>
              <span className="flex-1 text-sm font-black" style={{ color: votingTimeLeft <= 3 ? '#f87171' : '#F5B642' }}>
                {votingTimeLeft <= 3 ? '⏰ Ultimi secondi!' : '⭐ Vota adesso!'}
              </span>
            </div>
          )}

          {/* Voting: live stars */}
          {rs.phase === 'voting' && rs.bookings.map(b => {
            const vs = rs.votes[b.playerId] ?? [];
            const avg = vs.length > 0 ? vs.reduce((a, v) => a + v.score, 0) / vs.length : 0;
            return (
              <div key={b.playerId} className="flex items-center gap-3 rounded-xl px-5 py-2 w-full max-w-sm"
                style={{ background: 'rgba(245,182,66,0.08)', border: '1px solid rgba(245,182,66,0.25)' }}>
                <span className="font-black text-white">{b.nickname}</span>
                <span className="flex-1 text-yellow-400">{'⭐'.repeat(Math.round(avg)) || '—'}</span>
                <span className="text-xs text-white/40">({vs.length})</span>
              </div>
            );
          })}

          {/* Result */}
          {rs.phase === 'result' && rs.missionResult && (
            <>
              <div className="rounded-2xl px-6 py-4 text-base font-bold text-white text-center max-w-lg"
                style={{ background: `${PERCORSO_ACCENT}15`, border: `2px solid ${PERCORSO_ACCENT}40` }}>
                {rs.missionResult.text}
              </div>
              {rs.missionIndex < 9 && (() => {
                const nextM = RISATE_MISSIONS[rs.missionIndex + 1];
                return nextM ? (
                  <div className="flex items-center gap-3 rounded-xl px-5 py-3 text-sm font-bold mt-1"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <span className="text-white/35 text-xs uppercase tracking-widest">Prossima</span>
                    <span style={{ fontSize: '1.4rem' }}>{nextM.emoji}</span>
                    <span className="text-white/55">{nextM.title}</span>
                  </div>
                ) : null;
              })()}
            </>
          )}
        </motion.div>
      )}

      {/* Score pills */}
      {sortedTeams.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {sortedTeams.map(t => (
            <div key={t.id} className="rounded-xl px-3 py-1.5 text-sm font-black"
              style={{ background: `${t.color}18`, border: `1px solid ${t.color}35` }}>
              <span style={{ color: t.color }}>{t.name}</span>
              <span className="text-white/60 mx-1">·</span>
              <span className="text-white">{t.score}pt</span>
            </div>
          ))}
        </div>
      )}

      {msg && <div className="text-xs text-red-400">{msg}</div>}

      {/* Advance button — grande ma mai oltre lo schermo */}
      <button onClick={() => void advance()} disabled={busy}
        className="rounded-3xl px-10 py-5 font-black text-black transition-all text-center max-w-[92vw]"
        style={{ fontSize: 30, background: `linear-gradient(135deg,${PERCORSO_ACCENT},#059669)`, boxShadow: `0 0 44px ${PERCORSO_ACCENT}66`, opacity: busy ? 0.6 : 1 }}>
        {busy ? '⏳…' : advanceLabel}
      </button>

      {/* Part 2: Ripetilo TV overlay — flashes 2.5s */}
      {showRipetiloOverlay && (
        <motion.div
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          className="fixed inset-0 pointer-events-none flex items-center justify-center z-50">
          <div className="rounded-3xl px-14 py-10 text-center"
            style={{
              background: 'rgba(109,40,217,0.88)',
              border: '3px solid #a78bfa',
              boxShadow: '0 0 120px rgba(167,139,250,0.75)',
            }}>
            <div style={{ fontSize: '5rem', lineHeight: 1 }}>🔁</div>
            <div className="text-display font-black mt-2" style={{ fontSize: '3.5rem', color: '#a78bfa' }}>
              RIPETILO!
            </div>
            <div className="text-white/60 text-lg mt-2">
              rimasti: {Math.max(0, 3 - (rs.repeatRequestsUsed ?? 0))}/3
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

// ── Lockdown BoardGame v1 — types + content mirror (from @workspace/db) ───────
// Lo stato vive in home_sessions.gameConfig.lockdownState; qui ne rispecchiamo i
// campi usati dal frontend (stesso pattern di RisateState in @/data/risate-missions).

type LockdownPlayer = {
  id: string;
  nickname: string;
  avatarColor: string;
  characterId: string | null;
  lockEuro: number;
  eliminated: boolean;
  /** ANTI-ELIMINAZIONE: saldo a 0 → "in rosso", ma il giocatore continua a giocare e votare. */
  isBroke?: boolean;
  /** MERCATO: prezzo di vendita del personaggio; null/assente = non in vendita. */
  salePrice?: number | null;
};
type LockdownSubmission = {
  playerId: string;
  nickname?: string;
  text?: string;
  answerIndex?: number;
};
type LockdownChallenge = {
  prompt: string;
  options?: string[];
  imageUrl?: string;
  words?: string[];
  ingredient?: string;
  /** Il server le salva come MAPPA playerId→submission; teniamo anche l'array per retrocompatibilità. */
  submissions?: LockdownSubmission[] | Record<string, LockdownSubmission>;
  /** CUOCO / CANTANTE: scelta in sospeso + opzioni offerte. */
  awaitingIngredientFrom?: string;
  ingredientOptions?: string[];
  awaitingWordsFrom?: string;
  wordOptions?: string[];
  /** DOTTORE: giocatore sedato per questa prova. */
  sedatedPlayerId?: string;
  /** 10 SFUMATURE: posizione pegno (immagine + nome). */
  penitenza?: { label: string; image: string };
  [key: string]: unknown;
};
type LockdownState = {
  phase: string;
  status?: string;
  players: LockdownPlayer[];
  masterBalance: number;
  roomIndex: number;
  currentRoomId: string | null;
  currentChallenge: LockdownChallenge | null;
  dpcm: { text: string } | null;
  lastMulta: { id?: string; text: string; amount?: number } | null;
  mode: string;
  winnerId: string | null;
  spyRevealed: boolean;
  spyPlayerId: string | null;
  /** Voto del pubblico per la sfida a giudizio corrente: voterId → id del votato. */
  votes?: Record<string, string>;
  /** La spia ha già usato il suo sabotaggio segreto. */
  spyPowerUsed?: boolean;
  /** Vista imposta dal Master sulla TV: 'mappa' | 'classifica' | null (schermata normale). */
  tvView?: 'mappa' | 'classifica' | null;
  marketOpen?: boolean;
  endsAt?: string | null;
};

const LOCK_GOLD = '#F5B642';
const LOCK_PURPLE = '#A78BFA';

// Catalogo personaggi/stanze: mirror di lib/lockdown-content.ts con fallback
// graceful (l'IA a contenuti infiniti può aggiungere id non noti al frontend).
const LOCKDOWN_CHARACTERS: Record<string, { name: string; emoji: string; power: string }> = {
  cuoco:          { name: 'CUOCO',          emoji: '👨‍🍳', power: "In CUCINA sceglie l'ingrediente principale." },
  figlio_di_papa: { name: 'FIGLIO DI PAPÀ', emoji: '🤑',   power: 'Parte con 1000 Lock-Euro; +500 col selfie.' },
  attore:         { name: 'ATTORE',         emoji: '🎭',   power: 'In SALONE raddoppia il premio.' },
  cantante:       { name: 'CANTANTE',       emoji: '🎤',   power: 'In BALCONE sceglie 2 parole del mazzo.' },
  dottore:        { name: 'DOTTORE',        emoji: '🩺',   power: 'Può sedare un giocatore per una prova.' },
  master:         { name: 'MASTER',         emoji: '🎩',   power: 'Presidente di gioco.' },
  prostituta:     { name: 'PROSTITUTA',     emoji: '💋',   power: 'Superpotere segreto.' },
  politico:       { name: 'POLITICO',       emoji: '🗳️',   power: 'Superpotere segreto.' },
  influencer:     { name: 'INFLUENCER',     emoji: '📸',   power: 'Superpotere segreto.' },
  maestra:        { name: 'MAESTRA',        emoji: '👩‍🏫', power: 'Superpotere segreto.' },
  cinefilo:       { name: 'CINEFILO',       emoji: '🍿',   power: 'Superpotere segreto.' },
};
const lockdownChar = (id: string | null | undefined) =>
  (id ? LOCKDOWN_CHARACTERS[id] : undefined)
  ?? { name: id ? id.replace(/_/g, ' ').toUpperCase() : 'IN ATTESA', emoji: '🎭', power: '' };

// MERCATO (TV): ritratto pittorico per ruolo + articolo del nome. Asset dal pacchetto mercato
// (…-tv.png); per i ruoli senza arte dedicata si ripiega sul cast scontornato.
const LKT_MARKET_TV: Record<string, string> = {
  cuoco: 'cuoco-tv.png', politico: 'politico-tv.png', dottore: 'dottoressa-tv.png', attore: 'attore-tv.png', cantante: 'cantante.png',
};
const LKT_ART: Record<string, string> = {
  cuoco: 'IL', figlio_di_papa: 'IL', attore: "L'", cantante: 'LA', dottore: 'LA', prostituta: 'LA',
  politico: 'IL', influencer: "L'", maestra: 'LA', cinefilo: 'IL',
};

// subjective:true = sfida a GIUDIZIO (voto del pubblico); false = OGGETTIVA (auto-risolta dall'app).
const LOCKDOWN_ROOMS: Record<string, { name: string; emoji: string; subjective: boolean }> = {
  cucina:         { name: 'CUCINA',         emoji: '🍳', subjective: true },
  biblioteca:     { name: 'BIBLIOTECA',     emoji: '📚', subjective: false },
  salone:         { name: 'SALONE',         emoji: '🎬', subjective: true },
  balcone:        { name: 'BALCONE',        emoji: '🎤', subjective: true },
  cinema:         { name: 'CINEMA',         emoji: '🎞️', subjective: true },
  studio:         { name: 'STUDIO',         emoji: '🖼️', subjective: false },
  gabinetto:      { name: 'GABINETTO',      emoji: '🚽', subjective: true },
  palestra:       { name: 'PALESTRA',       emoji: '🏋️', subjective: true },
  ufficio:        { name: 'UFFICIO',        emoji: '💼', subjective: false },
  dieci_sfumature:{ name: '10 SFUMATURE',   emoji: '🔥', subjective: false },
};
const lockdownRoom = (id: string | null | undefined) =>
  (id ? LOCKDOWN_ROOMS[id] : undefined)
  ?? { name: id ? id.replace(/_/g, ' ').toUpperCase() : 'STANZA', emoji: '🚪', subjective: true };

// ── TV Lockdown: palco fisso 1920×1080 fedele al design book (07-tv/*) ─────────
const LKT_GOLD = '#E2BD77';
const LKT_INK = '#0B2528';
const LKT_INK2 = '#081B1D';
const LKT_CREAM = '#F5E9D3';
const LKT_MUTED = '#B8CBC5';
const LKT_ORDER = ['cucina', 'dieci_sfumature', 'biblioteca', 'palestra', 'studio', 'cinema', 'balcone', 'salone', 'gabinetto', 'ufficio'];
const LKT_PRIZE: Record<string, string> = {
  cucina: '40 L€ / ricetta', biblioteca: '200 L€', salone: '200 L€', balcone: '200 L€',
  cinema: '300 L€', studio: '300 L€', gabinetto: '200 L€', ufficio: '300 L€',
  dieci_sfumature: '200 L€', palestra: 'puntata libera',
};
// Occhiello della sfida per la stanza (fedele alle tavole telefono/TV).
const LKT_CH_KICKER: Record<string, string> = {
  cucina: 'CUCINA / ingrediente scelto dal Cuoco', biblioteca: 'BIBLIOTECA / quiz a coppie',
  salone: 'SALONE / mima e indovina', balcone: 'BALCONE / canta la parola', cinema: 'CINEMA / inventa la storia',
  studio: "STUDIO / cos'è l'oggetto", gabinetto: 'GABINETTO / solo bugie', palestra: 'PALESTRA / pari o dispari',
  ufficio: 'UFFICIO / squadra blu', dieci_sfumature: '10 SFUMATURE / 18+',
};
// Introduzione stanza (book 04): cucina fedele al book; le altre coerenti.
const LKT_ROOM_INTRO: Record<string, { tag: string; desc: string; rule: string; pill: string }> = {
  cucina: { tag: 'C’è qualcosa sul fuoco', desc: 'Un ingrediente.<br>Quante ricette sai inventare?', rule: 'Scrivi una ricetta per volta sul telefono.', pill: 'L’INGREDIENTE LO SCEGLIE IL CUOCO' },
  biblioteca: { tag: 'Silenzio in sala', desc: 'Una domanda.<br>Una sola risposta giusta.', rule: 'Rispondete in coppia dal telefono.', pill: 'QUIZ A COPPIE' },
  salone: { tag: 'Luci sul palco', desc: 'Un titolo da mimare.<br>Il resto deve indovinare.', rule: 'L’Attore mima, gli altri scrivono il titolo.', pill: 'SEI TU A MIMARE' },
  balcone: { tag: 'Una voce nella notte', desc: 'Una parola.<br>Diventa una canzone.', rule: 'Canta la parola estratta dal telefono.', pill: 'IL TUO TURNO' },
  cinema: { tag: 'Si gira', desc: 'Tre parole.<br>Una storia da inventare.', rule: 'Scrivi la tua storia dal telefono.', pill: 'INVENTA LA STORIA' },
  studio: { tag: 'Sotto esame', desc: 'Un oggetto sullo schermo.<br>Sai cos’è?', rule: 'L’immagine resta sulla TV, rispondi dal telefono.', pill: 'INDOVINA L’OGGETTO' },
  gabinetto: { tag: 'Niente è vero', desc: 'Una domanda.<br>Rispondi con una bugia.', rule: 'Scrivi la tua bugia dal telefono.', pill: 'SOLO BUGIE' },
  palestra: { tag: 'Tira il dado', desc: 'Pari o dispari?<br>Scommetti i tuoi Lock-Euro.', rule: 'Scegli l’esito e la puntata dal telefono.', pill: 'SCOMMETTI SUI DADI' },
  ufficio: { tag: 'La catena blu', desc: 'Una risposta.<br>Un solo telefono per la squadra.', rule: 'Solo il capitano invia per la squadra.', pill: 'SQUADRA BLU' },
  dieci_sfumature: { tag: 'Solo per adulti', desc: 'Quanto vi conoscete<br>davvero?', rule: 'La coppia sceglie una risposta dal telefono.', pill: '18+' },
};
// Verbo d'azione sulla TV durante la sfida (book 05) + sostantivo del contatore.
const LKT_CH_ACTION: Record<string, { eyebrow: string; title: string; noun: string }> = {
  cucina: { eyebrow: 'Ai fornelli', title: 'Scrivete le vostre ricette.', noun: 'RICETTE RICEVUTE' },
  biblioteca: { eyebrow: 'In coppia', title: 'Scegliete la risposta.', noun: 'RISPOSTE RICEVUTE' },
  salone: { eyebrow: 'In scena', title: 'Indovinate il titolo.', noun: 'TENTATIVI RICEVUTI' },
  balcone: { eyebrow: 'Sul balcone', title: 'Cantate la parola.', noun: 'ESIBIZIONI RICEVUTE' },
  cinema: { eyebrow: 'Ciak', title: 'Scrivete la storia.', noun: 'STORIE RICEVUTE' },
  studio: { eyebrow: 'Sotto esame', title: 'Indovinate l’oggetto.', noun: 'RISPOSTE RICEVUTE' },
  gabinetto: { eyebrow: 'A microfoni aperti', title: 'Scrivete una bugia.', noun: 'BUGIE RICEVUTE' },
  palestra: { eyebrow: 'Ai dadi', title: 'Fate la vostra puntata.', noun: 'PUNTATE RICEVUTE' },
  ufficio: { eyebrow: 'In squadra', title: 'Passate la risposta.', noun: 'RISPOSTE RICEVUTE' },
  dieci_sfumature: { eyebrow: 'In intimità', title: 'Scegliete la risposta.', noun: 'RISPOSTE RICEVUTE' },
};
const LKT_RESULT_NOUN: Record<string, string> = {
  cucina: 'ricette', biblioteca: 'risposte', salone: 'tentativi', balcone: 'esibizioni', cinema: 'storie',
  studio: 'risposte', gabinetto: 'bugie', palestra: 'puntate', ufficio: 'risposte', dieci_sfumature: 'risposte',
};
const LKT_CSS = `
.lkt-fit{position:fixed;inset:0;z-index:9000;overflow:hidden;background:${LKT_INK2};display:flex;align-items:center;justify-content:center;}
.lkt-stage{position:relative;width:1920px;height:1080px;flex:0 0 auto;overflow:hidden;background:${LKT_INK};color:${LKT_CREAM};isolation:isolate;
  font-family:Arial,Helvetica,sans-serif;padding:64px 72px;transform-origin:center center;}
.lkt-stage *{box-sizing:border-box;}
.lkt-scene{position:absolute;inset:0;z-index:-3;background:url(${'${B}'}lockdown/design/kitchen.png) center/cover;}
.lkt-scene.house{background:url(${'${B}'}lockdown/design/art-direction.png) center top/cover;}
.lkt-shade{position:absolute;inset:0;z-index:-2;background:linear-gradient(90deg,rgba(5,22,25,.92),rgba(5,22,25,.24) 70%),linear-gradient(0deg,#081F22,transparent 58%);}
.lkt-stage header{display:flex;justify-content:space-between;align-items:center;font-size:30px;letter-spacing:3px;text-transform:uppercase;}
.lkt-stage .brand{font-family:Georgia,'Times New Roman',serif;font-weight:bold;color:${LKT_GOLD};font-size:42px;letter-spacing:1px;}
.lkt-stage .pill{padding:18px 28px;border:2px solid ${LKT_GOLD}80;border-radius:50px;background:${LKT_INK}d9;letter-spacing:0;font-size:30px;}
.lkt-stage .kicker{color:${LKT_GOLD};letter-spacing:5px;font-size:30px;text-transform:uppercase;margin-bottom:24px;}
.lkt-stage h1{font-family:Georgia,serif;font-size:104px;line-height:1.04;margin:16px 0 32px;max-width:1300px;font-weight:bold;}
.lkt-stage h2{font-family:Georgia,serif;font-size:64px;margin:12px 0 24px;}
.lkt-stage p{font-size:40px;line-height:1.3;margin:18px 0;}
.lkt-stage .muted{color:${LKT_MUTED};}
.lkt-stage .hero{margin-top:100px;max-width:1080px;}
.lkt-stage .label{font-size:30px;color:${LKT_MUTED};}
.lkt-stage .gold{color:${LKT_GOLD};}
.lkt-stage .score{font-size:88px;font-weight:bold;font-variant-numeric:tabular-nums;font-family:Georgia,serif;}
.lkt-stage .panel{background:${LKT_INK}ed;border:2px solid ${LKT_GOLD}66;padding:36px;border-radius:24px;box-shadow:0 12px 50px #0004;}
.lkt-stage .row{display:flex;align-items:center;gap:24px;}
.lkt-stage .spread{justify-content:space-between;}
.lkt-stage .bottom{position:absolute;bottom:64px;left:72px;right:72px;}
.lkt-stage .rule{max-width:1000px;padding:28px 36px;border-left:6px solid ${LKT_GOLD};background:${LKT_INK}d9;font-size:40px;line-height:1.3;}
.lkt-stage .ornament{height:3px;background:${LKT_GOLD};width:130px;margin:36px 0;}
.lkt-stage .center{text-align:center;}
.lkt-stage .qr{width:340px;height:340px;background:#fff;padding:16px;border-radius:12px;}
.lkt-stage .joinpanel{position:absolute;right:72px;top:200px;width:470px;padding:40px;background:${LKT_CREAM};color:${LKT_INK};border-radius:24px;}
.lkt-stage .joinpanel p{font-size:34px;}
.lkt-stage .joinpanel .kicker{color:#244F4D;letter-spacing:1px;}
.lkt-stage .players{display:flex;gap:32px;flex-wrap:wrap;}
.lkt-stage .player{display:flex;align-items:center;gap:20px;font-size:34px;}
.lkt-stage .portrait{width:120px;height:120px;border-radius:50%;border:4px solid ${LKT_GOLD};background:${LKT_INK2};display:flex;align-items:center;justify-content:center;font-family:Georgia,serif;font-size:52px;color:${LKT_GOLD};flex-shrink:0;object-fit:cover;overflow:hidden;}
.lkt-stage .board{width:100%;margin-top:30px;}
.lkt-stage .entry{display:flex;align-items:center;gap:24px;padding:18px 28px;border-bottom:1px solid #54716D;font-size:38px;}
.lkt-stage .entry .value{margin-left:auto;color:${LKT_GOLD};font-size:48px;font-weight:bold;font-variant-numeric:tabular-nums;}
.lkt-stage .entry .portrait{width:84px;height:84px;font-size:36px;}
.lkt-stage .card{width:550px;height:700px;background:${LKT_CREAM};color:#163538;border:12px double #B68D47;border-radius:30px;padding:50px;text-align:center;}
.lkt-stage .card .kicker{color:#742D46;font-size:32px;}
.lkt-stage .card h2{font-size:70px;}
.lkt-stage .card p{font-size:40px;}
.lkt-stage .cardseal{font-family:Georgia,serif;font-size:110px;color:#B68D47;padding:32px;}
.lkt-stage .button{display:flex;align-items:center;justify-content:center;text-align:center;border-radius:20px;min-height:110px;padding:24px 36px;background:${LKT_GOLD};color:${LKT_INK};font-size:40px;font-weight:bold;border:2px solid ${LKT_GOLD};cursor:pointer;}
`;

// Timer TV auto-aggiornante "MM:SS" dal termine della sfida.
function LktTimer({ endsAt }: { endsAt?: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  const end = endsAt ? new Date(endsAt).getTime() : 0;
  const rem = end ? Math.max(0, Math.round((end - Date.now()) / 1000)) : null;
  const txt = rem == null ? '—' : `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
  return <div className="score">{txt}</div>;
}

// Avatar TV: foto del giocatore (ldAvatars) o cerchio oro con iniziale.
function LktPortrait({ url, name, cls }: { url?: string; name?: string; cls?: string }) {
  if (url) return <div className={`portrait ${cls ?? ''}`} style={{ backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />;
  return <div className={`portrait ${cls ?? ''}`}>{(name ?? '?').charAt(0).toUpperCase()}</div>;
}

// Palco fisso che scala a schermo intero mantenendo 1920×1080.
function LktStage({ scene, base, sceneUrl, pill, children }: { scene: 'house' | 'room' | 'none'; base: string; sceneUrl?: string; pill?: string; children: React.ReactNode }) {
  const css = LKT_CSS.replace(/\$\{B\}/g, base);
  // Palco fisso 1920×1080 scalato per riempire lo schermo. La scala va calcolata in JS
  // come NUMERO puro: `transform:scale(min(100vw/1920,100vh/1080))` in CSS è invalido
  // (scale() vuole un numero, non una lunghezza) e veniva ignorato → palco tagliato sulle TV.
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const recompute = () => setScale(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    recompute();
    window.addEventListener('resize', recompute);
    window.addEventListener('orientationchange', recompute);
    return () => { window.removeEventListener('resize', recompute); window.removeEventListener('orientationchange', recompute); };
  }, []);
  return (
    <div className="lkt-fit">
      <style>{css}</style>
      <div className="lkt-stage" style={{ transform: `scale(${scale})` }}>
        {scene !== 'none' && <div className={`lkt-scene ${scene === 'house' ? 'house' : ''}`} style={sceneUrl ? { backgroundImage: `url(${sceneUrl})` } : undefined} />}
        <div className="lkt-shade" />
        <header><span className="brand">LOCKDOWN</span><span className="pill">{pill ?? 'SERATA · LIVE'}</span></header>
        {children}
      </div>
    </div>
  );
}

// ── LockdownBoard — TV / MASTER console ───────────────────────────────────────

function LockdownBoard({ session, players }: { session: HomeSession; players: HomePlayer[] }) {
  const BASE = (import.meta.env.BASE_URL as string) ?? '/';
  const ldAvatars = ((session.gameConfig as Record<string, unknown> | undefined)?.playerAvatars ?? {}) as Record<string, string>;
  const { on } = useEventSocket(null);
  const [ls, setLs] = useState<LockdownState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Briefing stanza: mostra la spiegazione all'ingresso, finché il Master non preme VIA.
  const [briefedRoom, setBriefedRoom] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${BASE}api/home/sessions/${session.id}/lockdown/state`, { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { state?: LockdownState; error?: string } | null) => {
        if (d && !d.error) setLs((d.state ?? d) as LockdownState);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [session.id, BASE]);

  useEffect(() => {
    return on<{ state: LockdownState }>('home:lockdown_update', ({ state }) => setLs(state));
  }, [on]);

  // Musica d'ATMOSFERA per stanza: ogni stanza la sua traccia (round_loop_<id>).
  // Durante il briefing (room_intro, prima del VIA) tace: il video-spiegazione ha
  // già voce + musica sue. Dopo il VIA parte la traccia della stanza. Senza stanza
  // corrente resta il loop generico. AudioManager rispetta da sé il mute.
  useEffect(() => {
    const rid = ls?.currentRoomId;
    if (!rid) { void AudioManager.playLoop('lockdown', 'round_loop'); return; }
    if (ls?.phase === 'room_intro' && briefedRoom !== rid) { AudioManager.stopLoop(true); return; }
    void AudioManager.playLoop('lockdown', `round_loop_${rid}`);
  }, [ls?.currentRoomId, ls?.phase, briefedRoom]);

  const apiPost = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`${BASE}api/home/sessions/${session.id}/lockdown/${path}`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json() as { state?: LockdownState; error?: string };
      if (d.state) setLs(d.state); else if (d.error) setMsg(d.error);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };

  // ── Loading / start states ──────────────────────────────────────────────────
  if (!loaded) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 2, ease: 'linear' }}
          className="text-5xl">🔒</motion.div>
        <div className="text-2xl font-black text-white/60">Preparazione…</div>
      </div>
    );
  }

  // Stato non ancora creato → LOBBY (book 07-tv/01): QR + giocatori in casa + unica azione AVVIA.
  if (!ls || ls.status === 'idle') {
    const joinUrl = `${window.location.origin}/home/join?s=${session.joinCode}`;
    return (
      <LktStage scene="house" base={BASE}>
        <div className="hero">
          <div className="kicker">IDEAeventi presenta</div>
          <h1>Questa sera<br />nessuno esce.</h1>
          <p>Entra in casa. Scegli da che parte stare.</p>
        </div>
        <aside className="joinpanel">
          <div className="kicker">Il tuo posto è qui</div>
          <div className="qr"><QRCodeSVG value={joinUrl} size={308} bgColor="#ffffff" fgColor="#0B2528" level="M" /></div>
          <p>Inquadra per entrare</p>
          <b style={{ fontSize: 44 }}>CODICE · {session.joinCode}</b>
        </aside>
        <div className="bottom">
          <div className="label" style={{ marginBottom: 20 }}>{players.length} GIOCATORI IN CASA · IN ATTESA DEL MASTER</div>
          <div className="players">
            {players.slice(0, 8).map(p => (
              <div className="player" key={p.id}><LktPortrait url={ldAvatars[p.id]} name={p.nickname} /><b>{p.nickname}</b></div>
            ))}
          </div>
          <button className="button" style={{ marginTop: 28, maxWidth: 560 }} onClick={() => void apiPost('init')} disabled={busy}>
            {busy ? '⏳ Avvio…' : '🔒 Avvia Lockdown'}
          </button>
          {msg && <div style={{ color: '#fca5a5', fontSize: 28, marginTop: 12 }}>{msg}</div>}
        </div>
      </LktStage>
    );
  }

  // MERCATO DEI PERSONAGGI (pacchetto mercato) — listino pubblico, pilotato dal Master.
  // Ha priorità su qualunque fase: finché il Master lo tiene aperto, la TV mostra il listino.
  if (ls.marketOpen) {
    const lktMarketImg = (cid: string) => {
      const tv = LKT_MARKET_TV[cid];
      return tv ? `${BASE}lockdown/design/market/${tv}` : `${BASE}lockdown/design/cast/${cid}.png`;
    };
    const onSale = ls.players.filter(p => p.characterId !== 'master' && p.salePrice != null && (p.salePrice ?? 0) > 0).slice(0, 4);
    return (
      <LktStage scene="house" base={BASE}>
        <div style={{ marginTop: 18, textAlign: 'center', width: '100%' }}>
          <div className="kicker" style={{ justifyContent: 'center' }}>Mercato dei personaggi</div>
          <h1 style={{ textAlign: 'center', maxWidth: 'none' }}>Tutto ha un prezzo.</h1>
        </div>
        <div style={{ position: 'absolute', inset: '34% 96px 150px', display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, onSale.length)}, 1fr)`, gap: 24 }}>
          {onSale.length === 0
            ? <div style={{ gridColumn: '1 / -1', alignSelf: 'center', textAlign: 'center', fontSize: 44, color: LKT_MUTED }}>Mettete in vendita il vostro personaggio dal telefono.</div>
            : onSale.map(p => {
                const pcid = p.characterId ?? 'cuoco';
                const pc = lockdownChar(pcid);
                return (
                  <div key={p.id} style={{ position: 'relative', overflow: 'hidden', borderRadius: 20, border: `1.5px solid ${LKT_GOLD}`, background: 'linear-gradient(135deg,#173331b3,#031416d9)', boxShadow: '0 5px 16px #0005' }}>
                    <img src={lktMarketImg(pcid)} alt="" style={{ position: 'absolute', inset: '0 0 auto', width: '100%', height: '72%', objectFit: 'cover', objectPosition: 'center top', WebkitMaskImage: 'linear-gradient(#000 77%, transparent)', maskImage: 'linear-gradient(#000 77%, transparent)' }} />
                    <h2 style={{ position: 'absolute', inset: '62% 0 auto', margin: 0, textAlign: 'center', fontFamily: 'Georgia, serif', fontSize: 40, color: LKT_CREAM, whiteSpace: 'nowrap' }}>{`${LKT_ART[pcid] ?? ''} ${pc.name}`.trim()}</h2>
                    <div style={{ position: 'absolute', inset: '74% 0 auto', textAlign: 'center', color: LKT_GOLD, fontFamily: 'Georgia, serif', fontSize: 76, fontWeight: 700 }}>{p.salePrice} L€</div>
                  </div>
                );
              })}
        </div>
        <div className="bottom" style={{ textAlign: 'center' }}>
          <div className="label" style={{ fontStyle: 'italic', fontSize: 34 }}>Il Master decide quando si chiude</div>
        </div>
      </LktStage>
    );
  }

  // Ruoli assegnati (book 07-tv/02): il cast è segreto, la TV mostra solo il conteggio.
  if (ls.phase === 'setup' || ls.phase === 'roles') {
    const assigned = ls.players.filter(p => p.characterId).length;
    const total = ls.players.length;
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
      <LktStage scene="room" base={BASE}>
        <div className="hero">
          <div className="kicker">Il cast della serata</div>
          <h1>Ognuno ha<br />il suo talento.</h1>
          <p>Scopri il personaggio sul telefono.<br />Il tuo segreto resta con te.</p>
        </div>
        <div className="bottom panel row spread">
          <span className="score">{pad(assigned)} / {pad(total)}</span>
          <p>Personaggi assegnati</p>
          <span className="pill">{total > 0 ? 'PRONTI AL REVEAL' : 'IN ATTESA DEI GIOCATORI'}</span>
        </div>
      </LktStage>
    );
  }

  const room = lockdownRoom(ls.currentRoomId);
  const ch = ls.currentChallenge;
  // Concorrenti = tutti tranne il Master (il conduttore non è in classifica; la sua Cassa è a parte).
  const activePlayers = ls.players.filter(p => p.characterId !== 'master');

  // ── Fine serata (book 07-tv/10 vincono i giocatori · 11 vince il Master+Spia) ──
  if (ls.status === 'ended' || ls.phase === 'ended') {
    const winner = ls.players.find(p => p.id === ls.winnerId);
    const spy = ls.spyRevealed ? ls.players.find(p => p.id === ls.spyPlayerId) : null;
    const masterWon = winner?.characterId === 'master';
    if (masterWon) {
      return (
        <LktStage scene="room" base={BASE}>
          <div className="hero">
            <div className="kicker">Fine della serata</div>
            <h1>Il banco<br />ha un complice.</h1>
            <div className="score gold">MASTER + SPIA</div>
            <p>Cassa Master: {ls.masterBalance} L€<br />Soglia superata: più di 1500.</p>
          </div>
          <div className="bottom panel">
            <p>{spy ? `${spy.nickname} era la spia. ` : ''}Questa sera la casa vince.</p>
          </div>
        </LktStage>
      );
    }
    return (
      <LktStage scene="room" base={BASE}>
        <div className="hero">
          <div className="kicker">Fine della serata / vincono i giocatori</div>
          <h1>La casa<br />è vostra.</h1>
          <div className="score gold">{winner ? `${winner.nickname.toUpperCase()} · ${winner.lockEuro} L€` : 'NESSUN VINCITORE'}</div>
          <p>Prima nella classifica della serata.</p>
        </div>
        <div className="bottom panel row spread">
          <p>Grazie per aver giocato.</p>
          <span className="brand">IDEAeventi</span>
        </div>
      </LktStage>
    );
  }

  // ── Briefing all'ingresso stanza: spiegazione velocissima + 🔂 Riascolta + VIA ──
  // Presentazionale: VIA chiude lato client e rivela la console del Master (nessuna
  // azione server, così non si scavalca l'attesa dell'ingrediente del Cuoco ecc.).
  if (ls.phase === 'room_intro' && ls.currentRoomId && briefedRoom !== ls.currentRoomId) {
    return (
      <LockdownBriefing
        roomId={ls.currentRoomId}
        busy={busy}
        onStart={() => setBriefedRoom(ls.currentRoomId)}
      />
    );
  }

  // ── Display TV per fase (book 07-tv): colpo di scena / accusa / risultato / stanza / sfida ──
  const subjective = room.subjective;
  const roomIdx = ls.roomIndex ?? (ls.currentRoomId ? LKT_ORDER.indexOf(ls.currentRoomId) : 0);
  const roomScene = ls.currentRoomId === 'dieci_sfumature'
    ? `${BASE}lockdown/sfumature/scene_camera.jpg`
    : (ls.currentRoomId && ls.currentRoomId !== 'cucina'
      ? `${BASE}lockdown/scene-${ls.currentRoomId}.jpg` : undefined);
  const subCount = ch?.submissions ? Object.keys(ch.submissions as Record<string, unknown>).length : 0;
  const endsAt = (ls as { endsAt?: string }).endsAt;
  const pad2 = (n: number) => String(n).padStart(2, '0');

  // VISTA PILOTATA DAL MASTER (telefono) — mappa stanze (book 03) o classifica (book 09).
  if (ls.tvView === 'mappa') {
    return (
      <LktStage scene="house" base={BASE}>
        <div style={{ marginTop: 50 }}>
          <div className="kicker">Il percorso della serata</div>
          <h1>Una casa.<br />Dieci possibilità.</h1>
        </div>
        <div className="bottom panel row spread">
          <div>
            <div className="kicker">Stanza corrente · {pad2(roomIdx + 1)} / 10</div>
            <h2>{room.name}</h2>
          </div>
          <p>{LKT_PRIZE[ls.currentRoomId ?? ''] ?? '—'}</p>
          <span className="pill">SI ENTRA IN {room.name}</span>
        </div>
      </LktStage>
    );
  }
  if (ls.tvView === 'classifica') {
    const rank = activePlayers.slice().sort((a, b) => (b.lockEuro ?? 0) - (a.lockEuro ?? 0)).slice(0, 6);
    return (
      <LktStage scene="room" base={BASE} sceneUrl={roomScene}>
        <div style={{ marginTop: 40 }}>
          <div className="kicker">Chi tiene il banco?</div>
          <h1>LA CLASSIFICA</h1>
        </div>
        <div className="board panel" style={{ width: 1130 }}>
          {rank.map((p, i) => (
            <div className="entry" key={p.id}>
              <span>{pad2(i + 1)}</span>
              <LktPortrait url={ldAvatars[p.id]} name={p.nickname} />
              <b>{p.nickname}</b>
              <span className="value">{p.lockEuro ?? 0} L€</span>
            </div>
          ))}
        </div>
        <div className="panel" style={{ position: 'absolute', right: 80, top: 490, width: 530 }}>
          <div className="kicker">Cassa Master</div>
          <div className="score gold">{ls.masterBalance} L€</div>
          <p>Obiettivo: superare {(ls as { masterWinAt?: number }).masterWinAt ?? 1500}</p>
        </div>
      </LktStage>
    );
  }

  // COLPO DI SCENA (book 07) — ha priorità: la carta DPCM in evidenza.
  if (ls.dpcm) {
    return (
      <LktStage scene="room" base={BASE} sceneUrl={roomScene}>
        <div style={{ position: 'absolute', left: 72, top: 270, maxWidth: 560 }}>
          <div className="kicker">Annuncio della casa</div>
          <h1>COLPO<br />DI SCENA</h1>
          <p>Il Master legge la carta.</p>
        </div>
        <div className="card" style={{ position: 'absolute', right: 160, top: 155, margin: 0 }}>
          <div className="kicker">DPCM · Colpi di scena</div>
          <div className="cardseal">L</div>
          <h2>{ls.dpcm.text}</h2>
          <p>Il Master annuncia<br />il colpo di scena.</p>
        </div>
      </LktStage>
    );
  }

  // ACCUSA RISOLTA (book 08) — reveal della spia autorizzato dal Master.
  if (ls.spyRevealed) {
    const spy = ls.players.find(p => p.id === ls.spyPlayerId);
    return (
      <LktStage scene="room" base={BASE} sceneUrl={roomScene}>
        <div className="hero">
          <div className="kicker">Accusa risolta · reveal autorizzato</div>
          <h1>Il segreto<br />è venuto fuori.</h1>
          <div className="score gold">{spy ? `${spy.nickname.toUpperCase()} · LA SPIA` : 'LA SPIA'}</div>
          <p>Il Master comunica l’esito dell’accusa.</p>
        </div>
        <div className="bottom panel"><p>La fiducia costa cara.<br />La serata continua.</p></div>
      </LktStage>
    );
  }

  // RISULTATO (book 06) — la casa paga; nuovo saldo + cassa master.
  if (ls.phase === 'result') {
    const winner = activePlayers.slice().sort((a, b) => (b.lockEuro ?? 0) - (a.lockEuro ?? 0))[0];
    const flashText = (ls as { lastFlash?: { text?: string } }).lastFlash?.text;
    const delta = flashText && /^[+\-]/.test(flashText.trim()) ? flashText.trim() : null;
    const noun = LKT_RESULT_NOUN[ls.currentRoomId ?? ''] ?? 'prove';
    return (
      <LktStage scene="room" base={BASE} sceneUrl={roomScene}>
        <div className="hero">
          <div className="kicker">La casa paga</div>
          <h1>{winner ? `Brava, ${winner.nickname}.` : 'La casa paga.'}</h1>
          {delta && <div className="score gold">{delta}</div>}
          <p>{subCount > 0 ? `${subCount} ${noun} approvate dal Master.` : 'Il Master ha assegnato i premi.'}</p>
        </div>
        <div className="bottom panel row spread">
          <div><div className="label">NUOVO SALDO</div><div className="score">{winner?.lockEuro ?? 0} L€</div></div>
          <div><div className="label">CASSA MASTER</div><div className="score gold">{ls.masterBalance} L€</div></div>
          <p>La serata continua.</p>
        </div>
      </LktStage>
    );
  }

  // STANZA — INTRODUZIONE (book 04) — dopo il briefing, prima della sfida.
  if (ls.phase === 'room_intro') {
    const intro = LKT_ROOM_INTRO[ls.currentRoomId ?? ''] ?? {
      tag: 'La porta si apre', desc: 'Le istruzioni sono sul telefono.', rule: 'Rispondete dal telefono.', pill: 'SI ENTRA',
    };
    return (
      <LktStage scene="room" base={BASE} sceneUrl={roomScene}>
        <div className="hero">
          <div className="kicker">Stanza {pad2(roomIdx + 1)} / {intro.tag}</div>
          <h1>{room.name}</h1>
          <div className="ornament" />
          <p dangerouslySetInnerHTML={{ __html: intro.desc }} />
          <div className="rule">{intro.rule}</div>
        </div>
        <div className="bottom row spread">
          <div className="panel"><div className="label">PREMIO</div><div className="score gold">{LKT_PRIZE[ls.currentRoomId ?? ''] ?? '—'}</div></div>
          <span className="pill">{intro.pill}</span>
        </div>
      </LktStage>
    );
  }

  // SFIDA IN CORSO (book 05) — titolo prova + timer + conteggio risposte ricevute.
  let chTitle = ch?.ingredient ? String(ch.ingredient).toUpperCase()
    : (ch?.words && ch.words.length ? ch.words.map(String).join(' · ').toUpperCase()
    : (ch?.prompt ? String(ch.prompt) : room.name));
  // "Una schermata, no scroll": alcune stanze hanno come prompt la descrizione lunga
  // (es. cucina prima che il Cuoco scelga l'ingrediente): mai dumparla come titolone.
  if (chTitle.length > 54) chTitle = room.name;
  const action = LKT_CH_ACTION[ls.currentRoomId ?? ''] ?? { eyebrow: 'Si gioca', title: 'Rispondete dal telefono.', noun: 'RISPOSTE RICEVUTE' };
  return (
    <LktStage scene="room" base={BASE} sceneUrl={roomScene}>
      <div className="row spread" style={{ marginTop: 50 }}>
        <div style={{ minWidth: 0, flex: 1, paddingRight: 24 }}>
          <div className="kicker">{LKT_CH_KICKER[ls.currentRoomId ?? ''] ?? room.name}</div>
          <h1 style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{chTitle}</h1>
        </div>
        <div className="panel center"><div className="label">TEMPO RIMASTO</div><LktTimer endsAt={endsAt} /></div>
      </div>
      <div className="bottom panel row spread">
        <div>
          <div className="kicker">{action.eyebrow}</div>
          <h2>{action.title}</h2>
          <p className="muted">I telefoni comandano. La casa ascolta.</p>
        </div>
        {ls.currentRoomId === 'palestra' ? (() => {
          const rolls = (ch?.rolls ?? []) as { d1: number; d2: number; sum: number; parity: string }[];
          const last = rolls.length ? rolls[rolls.length - 1] : null;
          return (
            <div className="center">
              {last ? (
                <>
                  <div className="score gold" style={{ letterSpacing: 2 }}>🎲 {last.d1} · {last.d2}</div>
                  <div className="label">{last.sum} → {last.parity.toUpperCase()} · LANCIO {rolls.length}/3</div>
                </>
              ) : (
                <><div className="score gold">—</div><div className="label">IN ATTESA DEL LANCIO</div></>
              )}
            </div>
          );
        })() : ls.currentRoomId === 'dieci_sfumature' && ch?.penitenza ? (
          <div className="center" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <img src={`${BASE}${String(ch.penitenza.image).replace(/^\//, '')}`} alt={ch.penitenza.label}
              style={{ width: 150, height: 84, objectFit: 'cover', borderRadius: 10, boxShadow: 'inset 0 0 0 1px rgba(201,151,47,.5)' }} />
            <div><div className="label">Pegno · chi perde simula</div><div className="score gold" style={{ fontSize: 26 }}>{ch.penitenza.label}</div></div>
          </div>
        ) : (
          <div className="center"><div className="score gold">{subCount}</div><div className="label">{action.noun}</div></div>
        )}
      </div>
    </LktStage>
  );
}


// ── AudioPlayer (shared) ──────────────────────────────────────────────────────

function AudioPlayer({ src, label = 'Riproduci', color = '#60A5FA' }: { src: string | null; label?: string; color?: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => { return () => { audioRef.current?.pause(); }; }, []);

  useEffect(() => {
    if (audioRef.current) { audioRef.current.pause(); setPlaying(false); }
  }, [src]);

  if (!src) return (
    <div className="flex items-center gap-2 rounded-xl px-5 py-2.5"
      style={{background:'rgba(255,255,255,0.05)',border:'1px solid rgba(255,255,255,0.12)'}}>
      <span className="text-sm text-white/35">🔇 Nessun file audio — aggiorna URL in /admin/sara-musica</span>
    </div>
  );

  const toggle = async () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(src);
      audioRef.current.loop = true;
      audioRef.current.onended = () => setPlaying(false);
    }
    if (playing) { audioRef.current.pause(); setPlaying(false); }
    else {
      setLoading(true);
      try { await audioRef.current.play(); setPlaying(true); } catch { /* autoplay blocked */ }
      finally { setLoading(false); }
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <motion.button onClick={toggle} whileHover={{scale:1.05}} whileTap={{scale:0.95}}
        className="flex items-center gap-3 rounded-2xl px-8 py-4 text-lg font-black text-white"
        style={{background:`linear-gradient(135deg,${color}cc,${color}77)`,boxShadow:`0 0 40px ${color}66`}}>
        {loading ? <Loader2 className="h-6 w-6 animate-spin"/> : playing ? '⏸ Pausa' : `▶ ${label}`}
      </motion.button>
      {playing && (
        <div className="flex items-center gap-1.5">
          {[1,2,3,4,5].map(i => (
            <motion.div key={i} className="w-1.5 rounded-full"
              style={{background:color,height:24}}
              animate={{scaleY:[0.2,1,0.2]}}
              transition={{duration:0.7,repeat:Infinity,delay:i*0.11}}/>
          ))}
        </div>
      )}
    </div>
  );
}

// ── YouTube IFrame API ───────────────────────────────────────────────────────

declare global {
  interface Window {
    YT: { Player: new (el: string | HTMLElement, opts: Record<string,unknown>) => YTPlayerInst };
    onYouTubeIframeAPIReady?: () => void;
  }
}
type YTPlayerInst = { seekTo(s: number, a: boolean): void; playVideo(): void; pauseVideo(): void; destroy(): void; getPlayerState?(): number; unMute?(): void; mute?(): void; setVolume?(v: number): void };

let _ytLoading = false;
let _ytReady   = false;
const _ytCbs: Array<() => void> = [];

function loadYTApi(): Promise<void> {
  return new Promise(resolve => {
    if (_ytReady) { resolve(); return; }
    _ytCbs.push(resolve);
    if (!_ytLoading) {
      _ytLoading = true;
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(s);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        _ytReady = true;
        _log('[SARAMUSICA_YT]', { event: 'api_loaded' });
        _ytCbs.forEach(cb => cb());
        _ytCbs.length = 0;
      };
    }
  });
}

type YTClipStatus = 'idle' | 'loading' | 'playing' | 'done' | 'error';

const CLIP_BADGES: Record<string, { emoji: string; label: string }> = {
  chorus_guess:      { emoji: '🎵', label: 'INDOVINA DAL RITORNELLO' },
  missing_word:      { emoji: '🤐', label: 'PAROLA MANCANTE' },
  artist_guess:      { emoji: '🎤', label: 'CHI CANTA IL CLIP?' },
  stop_and_continue: { emoji: '✋', label: 'COME CONTINUA?' },
  duel_song:         { emoji: '⚔️', label: 'SFIDA CLIP' },
};

// ── Ballo: video YouTube di sottofondo (brano intero, con audio) ─────────────
// Parte dal ritornello (startSeconds, stima AI) e ci ri-salta ad ogni manche
// (roundKey cambia → seekTo) così ogni ballerino balla sulla parte più carica.
function BalloVideoBg({ videoId, startSeconds = 0, roundKey = '' }: { videoId: string; startSeconds?: number; roundKey?: string }) {
  const containerId = `ballo-bg-${videoId.slice(0, 8)}`;
  const playerRef = useRef<YTPlayerInst | null>(null);
  const startRef = useRef(startSeconds);
  const checkRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  useEffect(() => { startRef.current = startSeconds; }, [startSeconds]);

  // Prova a suonare CON audio; se dopo ~1.5s non sta suonando davvero (autoplay
  // con audio bloccato dal browser finché non c'è un tocco), mostra l'overlay.
  const tryPlay = useCallback((p: YTPlayerInst | null) => {
    if (!p) return;
    try {
      p.seekTo(startRef.current, true);
      p.unMute?.();
      p.setVolume?.(100);
      p.playVideo();
    } catch { setNeedsTap(true); return; }
    if (checkRef.current) clearTimeout(checkRef.current);
    checkRef.current = setTimeout(() => {
      const st = p.getPlayerState?.();
      // 1 = PLAYING. Qualsiasi altro stato → serve il tocco dell'utente.
      setNeedsTap(st !== 1);
    }, 1500);
  }, []);

  const start = useCallback(async () => {
    await loadYTApi();
    if (playerRef.current) { try { playerRef.current.destroy(); } catch { /**/ } playerRef.current = null; }
    playerRef.current = new window.YT.Player(containerId, {
      videoId,
      width: '100%', height: '100%',
      playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, enablejsapi: 1, loop: 1, playlist: videoId, start: Math.round(startRef.current) },
      events: {
        onReady: (evt: { target: YTPlayerInst }) => tryPlay(evt.target),
        onStateChange: (evt: { data: number }) => { if (evt.data === 1) setNeedsTap(false); },
        onError: () => { /* video non embeddabile → resta lo sfondo scuro */ },
      },
    });
  }, [videoId, containerId, tryPlay]);

  useEffect(() => {
    void start();
    return () => {
      if (checkRef.current) clearTimeout(checkRef.current);
      if (playerRef.current) { try { playerRef.current.destroy(); } catch { /**/ } playerRef.current = null; }
    };
  }, [start]);

  // Ogni nuova manche: ri-salta al ritornello (senza ricreare il player).
  useEffect(() => {
    if (!roundKey) return;
    tryPlay(playerRef.current);
  }, [roundKey, tryPlay]);

  // Dissolvi la musica di fondo (bed/loop) per tutta la durata del video ballo.
  // Se Johhy sta parlando, tace: il video ballo ha la sua musica.
  useEffect(() => {
    JonnyVoice.stop();
    AudioManager.duck();
    return () => AudioManager.unduck();
  }, []);

  return (
    <>
      <div className="fixed inset-0 z-[2]" style={{ background: '#000' }}>
        <div id={containerId} className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity: 0.9 }} />
        {/* velo scuro per far risaltare barre energia sopra */}
        <div className="pointer-events-none absolute inset-0" style={{ background: 'rgba(7,6,26,0.35)' }} />
      </div>
      {/* Overlay "tocca per l'audio" — fuori dal contenitore z-[2] così sta SOPRA
          il tabellone ed è cliccabile (il browser blocca l'audio senza un tocco). */}
      {needsTap && (
        <button
          onClick={() => tryPlay(playerRef.current)}
          className="fixed inset-0 z-[9990] flex flex-col items-center justify-center gap-5"
          style={{ background: 'rgba(7,6,26,0.85)' }}>
          <div className="text-8xl animate-pulse">🔊</div>
          <div className="rounded-3xl px-14 py-8 font-black text-4xl" style={{ background: '#F5B642', color: '#0a0820', boxShadow: '0 0 60px rgba(245,182,66,0.7)' }}>
            ▶︎ TOCCA PER FAR PARTIRE LA MUSICA
          </div>
          <div className="text-white/70 text-xl font-bold">Il browser blocca l'audio finché non tocchi lo schermo</div>
        </button>
      )}
    </>
  );
}

function YTClipPlayer({ clip, roundIndex, sessionId, autoStart }: {
  clip: { youtubeId: string; startSecond: number; durationSeconds: number; clipType: string };
  roundIndex: number;
  sessionId: string;
  autoStart?: boolean;
}) {
  const SM = '#60A5FA';
  const containerId = `yt-clip-${roundIndex}-${clip.youtubeId.slice(0, 8)}`;
  const playerRef = useRef<YTPlayerInst | null>(null);
  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef   = useRef<ReturnType<typeof setInterval> | null>(null);
  const [status,  setStatus]  = useState<YTClipStatus>('idle');
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (tickRef.current)  clearInterval(tickRef.current);
      if (playerRef.current) { try { playerRef.current.destroy(); } catch { /**/ } playerRef.current = null; }
    };
  }, [clip.youtubeId, roundIndex]);

  // Dissolvi la musica di fondo mentre la clip YouTube suona; torna a fine clip.
  // Johhy tace: la clip ha il suo audio.
  useEffect(() => {
    if (status !== 'playing') return;
    JonnyVoice.stop();
    AudioManager.duck();
    return () => AudioManager.unduck();
  }, [status]);

  // ── startClip: called from button click (satisfies browser gesture requirement) ──
  const startClip = async () => {
    if (status !== 'idle' && status !== 'error') return;
    setStatus('loading'); setElapsed(0);
    _log('[SARAMUSICA_YT]', { event: 'play_clicked', youtubeId: clip.youtubeId, startSecond: clip.startSecond, durationSeconds: clip.durationSeconds, clipType: clip.clipType, sessionId, roundIndex });
    try {
      // Pre-load resolves instantly if already done — keeps gesture context alive
      await loadYTApi();
      _log('[SARAMUSICA_YT]', { event: 'clip_loaded', youtubeId: clip.youtubeId });
      if (playerRef.current) { try { playerRef.current.destroy(); } catch { /**/ } playerRef.current = null; }
      // Use string container ID — more reliable across YT API versions
      playerRef.current = new window.YT.Player(containerId, {
        videoId: clip.youtubeId,
        width: '100%', height: '100%',
        playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, enablejsapi: 1, start: clip.startSecond },
        events: {
          onReady: (evt: { target: YTPlayerInst }) => {
            _log('[SARAMUSICA_YT]', { event: 'player_ready', youtubeId: clip.youtubeId });
            // seekTo + playVideo in same synchronous tick — no delay
            evt.target.seekTo(clip.startSecond, true);
            evt.target.unMute?.();
            evt.target.setVolume?.(100);
            _log('[SARAMUSICA_YT]', { event: 'seek_to', startSecond: clip.startSecond });
            evt.target.playVideo();
            setStatus('playing');
            _log('[SARAMUSICA_YT]', { event: 'play_started', youtubeId: clip.youtubeId });
            let e = 0;
            tickRef.current = setInterval(() => {
              e += 0.25;
              setElapsed(Math.min(e, clip.durationSeconds));
              if (e >= clip.durationSeconds && tickRef.current) clearInterval(tickRef.current);
            }, 250);
            timerRef.current = setTimeout(() => {
              evt.target.pauseVideo();
              setStatus('done');
              _log('[SARAMUSICA_YT]', { event: 'pause_at_duration', youtubeId: clip.youtubeId, durationSeconds: clip.durationSeconds });
            }, clip.durationSeconds * 1000);
            // Autoplay con audio bloccato dal browser? Dopo 1.2s non sta suonando:
            // torna a 'idle' così ricompare il pulsante manuale (un tap sblocca).
            setTimeout(() => {
              if (evt.target.getPlayerState?.() !== 1) {
                if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
                if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
                setElapsed(0);
                setStatus('idle');
                _log('[SARAMUSICA_YT]', { event: 'autoplay_blocked_reverted', youtubeId: clip.youtubeId });
              }
            }, 1200);
          },
          onError: (e: { data: number }) => {
            _log('[SARAMUSICA_YT]', { event: 'player_error', youtubeId: clip.youtubeId, errorCode: e.data });
            setStatus('error');
          },
        },
      });
    } catch (err) {
      _log('[SARAMUSICA_YT]', { event: 'player_error', youtubeId: clip.youtubeId, err: String(err) });
      setStatus('error');
    }
  };

  // Reveal: prova a far partire il ritornello da sola (l'audio è già sbloccato sulla TV).
  // Se il browser blocca l'autoplay, resta il pulsante per farlo partire a mano.
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startClip();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const badge = CLIP_BADGES[clip.clipType] ?? { emoji: '🎵', label: 'CLIP MUSICALE' };
  const pct   = clip.durationSeconds > 0 ? Math.min(elapsed / clip.durationSeconds, 1) : 0;

  if (status === 'error') return (
    <div className="rounded-2xl p-4 text-center" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)' }}>
      <div className="text-2xl mb-1">🎵</div>
      <div className="text-white/40 text-sm">Clip non disponibile — continua con il testo</div>
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="rounded-full px-3 py-1 text-xs font-black" style={{ background: `${SM}22`, border: `1px solid ${SM}44`, color: SM }}>
          {badge.emoji} {badge.label}
        </div>
        <div className="text-xs text-white/30">{clip.durationSeconds}s · YouTube</div>
        {status === 'done'    && <div className="text-xs font-bold text-green-400">✓ Completato</div>}
        {status === 'loading' && <div className="text-xs font-bold text-yellow-400 animate-pulse">⏩ Caricamento…</div>}
        {status === 'playing' && <div className="text-xs font-bold animate-pulse" style={{ color: SM }}>▶ In riproduzione</div>}
      </div>

      <div className="relative rounded-2xl overflow-hidden" style={{ paddingBottom: '38%', background: '#000' }}>
        <div id={containerId} className="absolute inset-0" />
        {status === 'idle' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"
            style={{ background: 'linear-gradient(135deg,#07061a,#0d0d20)' }}>
            <div className="text-4xl">🎵</div>
            <button onClick={() => void startClip()}
              className="flex items-center gap-2 rounded-2xl px-7 py-3 text-base font-black text-white transition-all hover:scale-105 active:scale-95"
              style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 40px ${SM}66` }}>
              ▶ AVVIA CLIP MUSICALE
            </button>
          </div>
        )}
        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center" style={{ background: '#07061a' }}>
            <motion.div animate={{ scale: [1,1.12,1], opacity:[0.5,1,0.5] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.2 }} className="text-5xl">🎵</motion.div>
          </div>
        )}
      </div>

      {(status === 'playing' || status === 'done') && (
        <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
          <div className="h-full rounded-full transition-all duration-[250ms] ease-linear"
            style={{ background: status === 'done' ? '#4ade80' : `linear-gradient(90deg,${SM},#3b82f6)`, width: `${pct*100}%` }}/>
        </div>
      )}
      {status === 'done' && (
        <button onClick={() => { setStatus('idle'); setElapsed(0); }}
          className="self-end rounded-xl px-3 py-1.5 text-xs font-black"
          style={{ background: `${SM}18`, border: `1px solid ${SM}40`, color: SM }}>
          🔁 Riascolta
        </button>
      )}
    </div>
  );
}

// ── SaraMusicaBoard ───────────────────────────────────────────────────────────

const SM_THEME_LIST = [
  { id: 'anni80',     label: 'Anni 80',    emoji: '🕺' },
  { id: 'anni90',     label: 'Anni 90',    emoji: '💿' },
  { id: 'anni2000',   label: 'Anni 2000',  emoji: '📀' },
  { id: 'sanremo',    label: 'Sanremo',    emoji: '🌹' },
  { id: 'sigle_tv',   label: 'Sigle TV',   emoji: '📺' },
  { id: 'disney',     label: 'Disney',     emoji: '🏰' },
  { id: 'rock',       label: 'Rock',       emoji: '🎸' },
  { id: 'dance',      label: 'Dance',      emoji: '🎶' },
  { id: 'trap_urban', label: 'Trap/Urban', emoji: '🎤' },
  { id: 'custom',     label: 'Misto',      emoji: '✨' },
];

type SMRound = {
  type: string; question: string; answers: string[]; correctAnswerIndex: number;
  year?: number; clues?: string[]; points: number; timeLimit: number; explanation?: string;
  youtubeClip?: { youtubeId: string; startSecond: number; durationSeconds: number; clipType: string };
  silhouetteUrl?: string;
  silhouetteObscure?: boolean;
};

const SM_TYPE_BADGES: Record<string, { emoji: string; label: string; color: string }> = {
  guess_song:             { emoji: '🎵', label: 'INDOVINA LA CANZONE',  color: '#60A5FA' },
  guess_artist:           { emoji: '🎤', label: "INDOVINA L'ARTISTA",   color: '#A78BFA' },
  complete_lyrics:        { emoji: '📝', label: 'COMPLETA IL TESTO',    color: '#34D399' },
  speed_music:            { emoji: '⚡', label: 'RISPOSTA VELOCE',      color: '#FBBF24' },
  song_vs_song:           { emoji: '⚔️', label: 'SFIDA MUSICALE',       color: '#F87171' },
  progressive_clue_music: { emoji: '🔍', label: 'INDIZI MUSICALI',      color: '#F59E0B' },
  final_tormentone:       { emoji: '🏆', label: 'TORMENTONE FINALE',    color: '#F97316' },
  silhouette_guess:       { emoji: '👤', label: 'CHI È QUESTA SAGOMA?',  color: '#C084FC' },
};
const SM_ANS_COLORS = ['#60A5FA', '#A78BFA', '#34D399', '#FBBF24'];

// ── Sfida di canto (duello a due + voto A/B) ─────────────────────────────────
type SaraDuel = {
  phase: 'booking' | 'song' | 'sing' | 'vote' | 'result';
  challengers: { id: string; nickname: string }[];
  prescelto: { id: string; nickname: string } | null;
  video: { videoId: string; title: string } | null;
  votes: Record<string, 'A' | 'B'>;
  votingEndsAt: string | null;
  winner: number | null;
};

function SaraDuelBoard({ duel, smPost, sessionId: _sessionId }: {
  duel: SaraDuel | null;
  smPost: (sub: string, body?: Record<string, unknown>) => Promise<void>;
  sessionId: string;
}) {
  const SM = '#60A5FA';
  const d = duel ?? { phase: 'booking' as const, challengers: [], prescelto: null, video: null, votes: {}, votingEndsAt: null, winner: null };
  const A = d.challengers[0]; const B = d.challengers[1];
  const votesA = Object.values(d.votes).filter(v => v === 'A').length;
  const votesB = Object.values(d.votes).filter(v => v === 'B').length;
  const [secs, setSecs] = useState<number | null>(null);
  const autoClosedRef = useRef(false);
  useEffect(() => {
    if (d.phase !== 'vote' || !d.votingEndsAt) { setSecs(null); return; }
    autoClosedRef.current = false;
    const end = new Date(d.votingEndsAt).getTime();
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSecs(left);
      // Rete di sicurezza: se il timeout server è andato perso (riavvio), chiudiamo noi.
      if (left <= 0 && !autoClosedRef.current) { autoClosedRef.current = true; void smPost('duel/close'); }
    };
    tick(); const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [d.phase, d.votingEndsAt, smPost]);

  const Fighter = ({ p, side, color }: { p?: { nickname: string }; side: string; color: string }) => (
    <div className="flex flex-1 flex-col items-center gap-3 rounded-3xl p-6"
      style={{ background: `${color}18`, border: `3px solid ${color}66` }}>
      <div className="text-2xl font-black" style={{ color }}>{side}</div>
      <div className="flex h-24 w-24 items-center justify-center rounded-full text-5xl font-black"
        style={{ background: `${color}33`, border: `3px solid ${color}` }}>{p?.nickname?.[0]?.toUpperCase() ?? '?'}</div>
      <div className="text-3xl font-black text-white">{p?.nickname ?? 'In attesa…'}</div>
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-6 w-full max-w-5xl">
      <div className="text-display text-5xl font-black" style={{ color: SM, textShadow: `0 0 40px ${SM}88` }}>🎤 SFIDA DI CANTO</div>

      {d.phase === 'booking' && (
        <>
          <div className="text-2xl font-bold text-white/70">Chi se la sente? Prenotatevi dal telefono! ({d.challengers.length}/2)</div>
          <div className="flex w-full gap-6">
            <Fighter p={A} side="SFIDANTE A" color="#60A5FA" />
            <Fighter p={B} side="SFIDANTE B" color="#F472B6" />
          </div>
          <button onClick={() => void smPost('next')} className="rounded-xl px-6 py-3 font-black text-white/70" style={{ background: 'rgba(255,255,255,0.08)' }}>
            Salta la sfida ▶️
          </button>
        </>
      )}

      {d.phase === 'song' && (
        <>
          <div className="flex w-full gap-6">
            <Fighter p={A} side="SFIDANTE A" color="#60A5FA" />
            <Fighter p={B} side="SFIDANTE B" color="#F472B6" />
          </div>
          <div className="rounded-2xl px-6 py-4 text-center text-2xl font-black" style={{ background: 'rgba(245,182,66,0.15)', color: '#F5B642' }}>
            🎲 {d.prescelto?.nickname ?? 'Gli sfidanti'} sta scegliendo la canzone…
          </div>
          <button onClick={() => void smPost('next')} className="rounded-xl px-6 py-3 font-black text-white/70" style={{ background: 'rgba(255,255,255,0.08)' }}>
            Salta la sfida ▶️
          </button>
        </>
      )}

      {(d.phase === 'sing' || d.phase === 'vote' || d.phase === 'result') && d.video && (
        <div className="w-full" style={{ height: '38vh', position: 'relative', borderRadius: 20, overflow: 'hidden', border: '2px solid rgba(96,165,250,0.4)' }}>
          <SaraDuelVideo videoId={d.video.videoId} />
        </div>
      )}

      {d.phase === 'sing' && (
        <>
          <div className="flex w-full gap-6">
            <Fighter p={A} side="SFIDANTE A" color="#60A5FA" />
            <Fighter p={B} side="SFIDANTE B" color="#F472B6" />
          </div>
          <button onClick={() => void smPost('duel/start-vote')}
            className="rounded-2xl px-10 py-5 text-2xl font-black text-black"
            style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 30px ${SM}88` }}>
            🗳️ APRI IL VOTO DEL PUBBLICO
          </button>
        </>
      )}

      {d.phase === 'vote' && (
        <>
          <div className="text-3xl font-black text-white">VOTA CHI HA CANTATO MEGLIO! {secs !== null && <span style={{ color: '#F5B642' }}>{secs}s</span>}</div>
          <div className="flex w-full gap-6">
            <div className="flex flex-1 flex-col items-center gap-2 rounded-3xl p-6" style={{ background: 'rgba(96,165,250,0.18)', border: '3px solid #60A5FA' }}>
              <div className="text-2xl font-black" style={{ color: '#60A5FA' }}>A · {A?.nickname}</div>
              <div className="text-7xl font-black text-white">{votesA}</div>
            </div>
            <div className="flex flex-1 flex-col items-center gap-2 rounded-3xl p-6" style={{ background: 'rgba(244,114,182,0.18)', border: '3px solid #F472B6' }}>
              <div className="text-2xl font-black" style={{ color: '#F472B6' }}>B · {B?.nickname}</div>
              <div className="text-7xl font-black text-white">{votesB}</div>
            </div>
          </div>
          <button onClick={() => void smPost('duel/close')} className="rounded-xl px-6 py-3 font-black text-white" style={{ background: 'rgba(255,255,255,0.12)' }}>Chiudi voto ora</button>
        </>
      )}

      {d.phase === 'result' && (
        <>
          <div className="text-6xl">🏆</div>
          <div className="text-display text-5xl font-black" style={{ color: '#F5B642' }}>
            Vince {d.winner === 0 ? A?.nickname : B?.nickname}!
          </div>
          <div className="text-2xl font-black text-green-400">+300 punti · {votesA} a {votesB}</div>
          <button onClick={() => void smPost('next')}
            className="mt-2 rounded-2xl px-10 py-5 text-2xl font-black text-black"
            style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 30px ${SM}88` }}>
            ▶️ CONTINUA IL PERCORSO
          </button>
        </>
      )}
    </div>
  );
}

// Video intero (con audio) per la sfida di canto — riusa il player YT.
function SaraDuelVideo({ videoId }: { videoId: string }) {
  const containerId = `duel-${videoId.slice(0, 8)}`;
  const playerRef = useRef<YTPlayerInst | null>(null);
  const checkRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [needsTap, setNeedsTap] = useState(false);

  const tryPlay = useCallback((p: YTPlayerInst | null) => {
    if (!p) return;
    try { p.unMute?.(); p.setVolume?.(100); p.playVideo(); } catch { setNeedsTap(true); return; }
    if (checkRef.current) clearTimeout(checkRef.current);
    checkRef.current = setTimeout(() => setNeedsTap(p.getPlayerState?.() !== 1), 1500);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadYTApi().then(() => {
      if (cancelled) return;
      playerRef.current = new window.YT.Player(containerId, {
        videoId, width: '100%', height: '100%',
        playerVars: { autoplay: 1, controls: 1, rel: 0, modestbranding: 1, playsinline: 1, enablejsapi: 1 },
        events: {
          onReady: (e: { target: YTPlayerInst }) => tryPlay(e.target),
          onStateChange: (e: { data: number }) => { if (e.data === 1) setNeedsTap(false); },
        },
      });
    });
    return () => {
      cancelled = true;
      if (checkRef.current) clearTimeout(checkRef.current);
      if (playerRef.current) { try { playerRef.current.destroy(); } catch { /**/ } playerRef.current = null; }
    };
  }, [videoId, containerId, tryPlay]);

  return (
    <div className="relative h-full w-full">
      <div id={containerId} className="h-full w-full" />
      {needsTap && (
        <button onClick={() => tryPlay(playerRef.current)}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3"
          style={{ background: 'rgba(7,6,26,0.85)' }}>
          <div className="text-6xl animate-pulse">🔊</div>
          <div className="rounded-2xl px-8 py-4 font-black text-2xl" style={{ background: '#F5B642', color: '#0a0820' }}>▶︎ TOCCA PER L'AUDIO</div>
        </button>
      )}
    </div>
  );
}

function SaraMusicaBoard({ payload, session, players }: {
  payload: Record<string,unknown>;
  session: HomeSession;
  players: HomePlayer[];
}) {
  const SM = '#60A5FA';
  const SM_GLOW = 'rgba(96,165,250,0.4)';

  const [smSelectedDiff, setSmSelectedDiff] = useState<"easy"|"medium"|"hard">("medium");

  // Tier gate: in demo solo temi preset dal banco (niente "Misto"/custom).
  const isDemo = String((session.gameConfig as Record<string, unknown> | undefined)?.tier ?? 'demo') !== 'full';

  const phase         = String(payload.phase ?? '');
  const themeName     = String(payload.themeName ?? '');
  const roundCount    = Number(payload.roundCount ?? 10);
  const currentIndex  = Number(payload.currentIndex ?? 0);
  const countdownVal  = payload.countdownValue as number | null;
  const rounds        = (payload.rounds ?? []) as SMRound[];
  const currentQ      = rounds[currentIndex] as SMRound | undefined;
  const revealData    = payload.revealData as { correctAnswerIndex: number; playerResults: { playerId: string; nickname: string; answerIndex: number | null; correct: boolean; points: number }[] } | null;
  const rankingData   = payload.rankingData as { playerId: string; nickname: string; score: number; delta: number }[] | null;
  const answeredCount = Number(payload.answeredCount ?? 0);
  const allAnswered   = Boolean(payload.allAnsweredForCurrent);
  const questionEndsAt = payload.questionEndsAt as string | undefined;
  const clueIndex      = Number(payload.currentClueIndex ?? 0);

  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!questionEndsAt || phase !== 'question') { setTimeLeft(null); return; }
    const tick = () => setTimeLeft(Math.max(0, Math.ceil((new Date(questionEndsAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [questionEndsAt, phase]);

  const [busy, setBusy] = useState(false);
  const smPost = async (sub: string, body?: Record<string,unknown>) => {
    setBusy(true);
    try { await fetch(`/api/home/sessions/${session.id}/saramusica/${sub}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body ?? {}) }); }
    finally { setBusy(false); }
  };

  // Pre-load YouTube IFrame API as soon as board mounts (before any clip round)
  useEffect(() => { void loadYTApi(); }, []);

  // ── setup_theme ──────────────────────────────────────────────────────────────
  const SM_THEME_COLORS: Record<string, string> = {
    anni80: '#EC4899', anni90: '#06B6D4', anni2000: '#8B5CF6',
    sanremo: '#F43F5E', sigle_tv: '#F97316', disney: '#FBBF24',
    rock: '#EF4444', dance: '#10B981', trap_urban: '#94A3B8',
    custom: '#F5B642',
  };

  if (phase === 'setup_theme') return (
    <div className="flex flex-col items-center gap-8 text-center w-full max-w-4xl mx-auto">
      <div className="flex flex-col items-center gap-2">
        <div className="text-display text-4xl font-black text-white">Scegli il Tema Musicale</div>
        <div className="text-white/50 text-sm">L'host sceglie, i giocatori si preparano</div>
      </div>
      <div className="grid grid-cols-5 gap-3 w-full">
        {SM_THEME_LIST.filter(t => !isDemo || t.id !== 'custom').map(t => {
          const c = SM_THEME_COLORS[t.id] ?? SM;
          const hasImg = !['disney','custom'].includes(t.id);
          return (
            <button key={t.id} onClick={() => void smPost('select-theme', { themeId: t.id })} disabled={busy}
              className="group relative overflow-hidden rounded-3xl transition-all duration-200 hover:scale-105 active:scale-95 disabled:opacity-40"
              style={{ aspectRatio: '4 / 3', border: `1.5px solid ${c}55`, boxShadow: `0 4px 32px ${c}22` }}>
              {/* fondo: foto reale del genere musicale, altrimenti gradiente colore-tema */}
              <div className="absolute inset-0" style={{ background: hasImg ? 'linear-gradient(135deg,#221826,#14121d)' : `linear-gradient(145deg,${c}44,${c}10,rgba(0,0,0,0.7))` }} />
              {hasImg && (
                <img src={`${import.meta.env.BASE_URL}quiz-temi/${t.id}.jpg`} alt=""
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
              )}
              <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.3) 50%, rgba(0,0,0,0.05) 100%)' }} />
              <div className="absolute left-3 right-3 bottom-2.5 text-left text-sm font-black text-white leading-tight"
                style={{ textShadow: '0 2px 10px rgba(0,0,0,0.65)' }}>{t.label}</div>
              <div className="absolute bottom-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg,transparent,${c}70,transparent)` }} />
            </button>
          );
        })}
      </div>
      <div className="text-white/30 text-xs">{players.length} giocatori connessi</div>
    </div>
  );

  // ── setup_count ──────────────────────────────────────────────────────────────
  if (phase === 'setup_count') {
    const SM_DIFFS: { id: "easy"|"medium"|"hard"; label: string; emoji: string; desc: string }[] = [
      { id:"easy",   label:"Facile",   emoji:"🟢", desc:"Canzoni famose · Più tempo" },
      { id:"medium", label:"Medio",    emoji:"🟡", desc:"Bilanciato" },
      { id:"hard",   label:"Difficile",emoji:"🔴", desc:"Nicchia · Meno tempo" },
    ];
    return (
      <div className="flex flex-col items-center gap-8 w-full max-w-2xl text-center">
        <div className="flex flex-col items-center gap-2">
          <div className="text-5xl">🎵</div>
          <div className="text-white/60">Tema: <span className="font-black" style={{color:SM}}>{themeName}</span></div>
          <div className="text-display text-4xl font-black text-white">Difficoltà e manche</div>
        </div>
        <div className="flex gap-3 w-full">
          {SM_DIFFS.map(d => (
            <button key={d.id} onClick={() => setSmSelectedDiff(d.id)}
              className="flex-1 flex flex-col items-center gap-1 rounded-2xl py-4 px-2 transition-all hover:scale-105 border-2"
              style={{
                background: smSelectedDiff === d.id ? `${SM}22` : 'rgba(255,255,255,0.04)',
                borderColor: smSelectedDiff === d.id ? SM : 'rgba(255,255,255,0.1)',
                boxShadow: smSelectedDiff === d.id ? `0 0 20px ${SM}44` : 'none',
              }}>
              <span className="text-2xl">{d.emoji}</span>
              <span className="font-black text-white text-sm">{d.label}</span>
              <span className="text-xs text-white/40">{d.desc}</span>
            </button>
          ))}
        </div>
        <div className="text-white/50 text-sm font-bold">Quante manche?</div>
        <div className="flex gap-5 justify-center">
          {[5, 10, 15, 20].map(n => (
            <button key={n} onClick={() => void smPost('select-count', { count: n, difficulty: smSelectedDiff })} disabled={busy}
              className="flex flex-col items-center gap-2 rounded-3xl px-10 py-7 text-5xl font-black text-white transition-all hover:scale-110 disabled:opacity-50"
              style={{ background: `linear-gradient(135deg,${SM}30,rgba(0,0,0,0.5))`, border: `2px solid ${SM}66`, boxShadow: `0 0 40px ${SM_GLOW}` }}>
              {n}
              <span className="text-sm opacity-60 font-bold">manche</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── generating ───────────────────────────────────────────────────────────────
  if (phase === 'generating') return (
    <div className="flex flex-col items-center gap-7 text-center">
      <motion.div animate={{ scale: [1,1.08,1], opacity: [0.7,1,0.7] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.8 }}
        className="text-8xl">🎵</motion.div>
      <div className="text-display text-3xl font-black text-white">Johhy sta preparando</div>
      <div className="text-display text-4xl font-black" style={{color:SM}}>la sfida musicale…</div>
      <div className="flex gap-2">
        {[0,1,2,3,4].map(i => (
          <motion.div key={i} className="h-3 w-3 rounded-full" style={{background:SM}}
            animate={{ y: [0,-12,0] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 0.8, delay: i * 0.15 }}/>
        ))}
      </div>
      <div className="text-white/40 text-sm">Tema: {themeName} · {roundCount} manche</div>
    </div>
  );

  // ── countdown ────────────────────────────────────────────────────────────────
  if (phase === 'countdown') return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="text-xl font-bold text-white/50">{roundCount} domande · {themeName}</div>
      <motion.div key={countdownVal} initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 280, damping: 18 }}
        className="text-display font-black" style={{ fontSize: '18rem', lineHeight: 1, color: SM, textShadow: `0 0 120px ${SM_GLOW}` }}>
        {countdownVal ?? ''}
      </motion.div>
      <div className="text-2xl font-bold text-white/60">🎵 Preparatevi!</div>
    </div>
  );

  // ── question ─────────────────────────────────────────────────────────────────
  if (phase === 'question' && currentQ?.type === 'singing_duel') {
    return <SaraDuelBoard duel={(payload.duel as SaraDuel) ?? null} smPost={smPost} sessionId={String(session.id ?? '')} />;
  }
  if (phase === 'question' && currentQ) {
    const badge      = SM_TYPE_BADGES[currentQ.type] ?? { emoji: '🎵', label: 'DOMANDA', color: SM };
    const tLimit     = currentQ.timeLimit > 0 ? currentQ.timeLimit : 20;
    const timerPct   = timeLeft !== null ? timeLeft / tLimit : 1;
    const timerColor = timerPct > 0.5 ? '#4ade80' : timerPct > 0.25 ? '#facc15' : '#ef4444';
    const isSvS      = currentQ.type === 'song_vs_song';
    const isProgr    = currentQ.type === 'progressive_clue_music';
    const isSpeed    = currentQ.type === 'speed_music';
    const isFinal    = currentQ.type === 'final_tormentone';
    const visClues   = (currentQ.clues ?? []).slice(0, clueIndex + 1);
    const cluePoints = [150, 100, 50];

    return (
      <div className="flex flex-col gap-4 w-full max-w-4xl">
        {/* Header row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black"
              style={{ background: `${badge.color}22`, border: `1px solid ${badge.color}55`, color: badge.color }}>
              {badge.emoji} {badge.label}
            </div>
            <div className="rounded-full px-3 py-1 text-sm font-bold text-white/50" style={{background:'rgba(255,255,255,0.08)'}}>
              {currentIndex + 1} / {roundCount}
            </div>
            {currentQ.year && (
              <div className="rounded-full px-3 py-1 text-xs font-bold" style={{background:`${SM}18`, color:SM, border:`1px solid ${SM}44`}}>
                {currentQ.year}
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            {allAnswered && <div className="rounded-full px-4 py-2 text-sm font-black text-white" style={{background:'rgba(34,197,94,0.2)',border:'1px solid rgba(34,197,94,0.5)'}}>✅ Tutti risposto!</div>}
            {!allAnswered && answeredCount > 0 && <div className="text-sm font-bold text-white/40">{answeredCount}/{players.length}</div>}
            {timeLeft !== null && (
              <div className={`text-3xl font-black ${isSpeed ? 'animate-pulse' : ''}`}
                style={{ color: timerColor, textShadow: `0 0 20px ${timerColor}88` }}>
                {timeLeft === 0 ? '⏰' : `${timeLeft}s`}
              </div>
            )}
          </div>
        </div>

        {/* Timer bar */}
        <div className="h-2 w-full rounded-full overflow-hidden" style={{background:'rgba(255,255,255,0.08)'}}>
          <div className="h-full rounded-full transition-all duration-[250ms] ease-linear"
            style={{ background: isSpeed ? `linear-gradient(90deg,${timerColor},#FBBF24)` : timerColor, width: `${timerPct * 100}%` }}/>
        </div>

        {/* YouTube Clip Player */}
        {currentQ.youtubeClip?.youtubeId && (
          <YTClipPlayer
            clip={currentQ.youtubeClip}
            roundIndex={currentIndex}
            sessionId={String(session.id ?? '')}
          />
        )}

        {/* Sagoma cantante (type silhouette_guess). Parte sfocata e si schiarisce col
            timer: prima rispondi (più è sfocata) più vale; nitida = 0 punti. */}
        {currentQ.silhouetteUrl && (() => {
          // timerPct: 1 all'inizio → 0 a fine. La sfocatura e i punti seguono la stessa curva.
          const p = currentQ.silhouetteObscure ? timerPct : 0;
          const silFilter = `blur(${(24 * p).toFixed(1)}px) brightness(${(0.72 + 0.28 * (1 - p)).toFixed(2)}) grayscale(${(0.55 * p).toFixed(2)}) contrast(1.05)`;
          const silPoints = Math.round((currentQ.points ?? 120) * timerPct);
          return (
            <div className="flex flex-col items-center gap-3">
              {currentQ.silhouetteObscure && (
                <div className="rounded-full px-5 py-1.5 text-lg font-black"
                  style={{ background: silPoints > 0 ? 'rgba(192,132,252,0.18)' : 'rgba(239,68,68,0.18)',
                           border: `1px solid ${silPoints > 0 ? 'rgba(192,132,252,0.5)' : 'rgba(239,68,68,0.5)'}`,
                           color: silPoints > 0 ? '#E9D5FF' : '#FCA5A5' }}>
                  {silPoints > 0 ? `⚡ VALE ${silPoints} pt` : 'ORA È NITIDA · 0 pt'}
                </div>
              )}
              <div className="rounded-3xl p-4" style={{ background: 'rgba(192,132,252,0.10)', border: '1px solid rgba(192,132,252,0.35)' }}>
                <img src={currentQ.silhouetteUrl} alt="Sagoma"
                  className="max-h-72 w-auto object-contain"
                  style={{ filter: currentQ.silhouetteObscure ? silFilter : undefined, transition: 'filter 0.25s linear' }} />
              </div>
            </div>
          );
        })()}

        {/* Question card */}
        <div className="rounded-3xl p-6"
          style={{ background: `linear-gradient(135deg,${badge.color}18,rgba(0,0,0,0.3))`, border: `1px solid ${badge.color}44` }}>
          {isProgr ? (
            <div className="flex flex-col gap-3">
              {visClues.map((clue, ci) => (
                <div key={ci} className="text-base font-bold"
                  style={{ color: ci < clueIndex ? 'rgba(255,255,255,0.4)' : 'white' }}>
                  {['🔍','🔎','💡'][ci]} Indizio {ci + 1} <span className="text-xs font-bold opacity-60">({cluePoints[ci]}pt)</span>: {clue}
                </div>
              ))}
              <div className="text-display text-xl font-black text-white/60 mt-2">{currentQ.question}</div>
            </div>
          ) : isFinal ? (
            <div className="flex flex-col items-center gap-3">
              <div className="text-5xl animate-pulse">🏆</div>
              <div className="text-display text-2xl font-black" style={{color:'#F97316',textShadow:'0 0 40px rgba(249,115,22,0.6)'}}>
                TORMENTONE FINALE!
              </div>
              <div className="text-display text-xl font-black text-white">{currentQ.question}</div>
              <div className="text-base font-black" style={{color:'#F97316'}}>200 PUNTI — DOPPIO!</div>
            </div>
          ) : (
            <div className="text-display text-5xl font-black text-white leading-snug">{currentQ.question}</div>
          )}
        </div>

        {/* Answers grid */}
        <div className={isSvS ? 'flex gap-4' : 'grid grid-cols-2 gap-3'}>
          {currentQ.answers.map((ans, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl px-4 py-4"
              style={{ background: `${SM_ANS_COLORS[i] ?? SM}18`, border: `2px solid ${SM_ANS_COLORS[i] ?? SM}44`, flex: isSvS ? '1' : undefined }}>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-black text-sm"
                style={{ background: SM_ANS_COLORS[i] ?? SM, color: '#000' }}>
                {isSvS ? (i === 0 ? 'A' : 'B') : ['A','B','C','D'][i]}
              </div>
              <div className="font-black text-sm text-white flex-1 text-left leading-tight">{ans}</div>
            </div>
          ))}
        </div>

        {/* Host controls */}
        <div className="flex items-center justify-between mt-1">
          {isProgr && clueIndex < 2 && (
            <button onClick={() => void smPost('next-clue')} disabled={busy}
              className="rounded-xl px-5 py-3 text-sm font-black"
              style={{ background: 'rgba(52,211,153,0.15)', border: '1px solid rgba(52,211,153,0.4)', color: '#34D399' }}>
              🔎 Prossimo indizio
            </button>
          )}
          <div className="flex-1"/>
          <button onClick={() => void smPost('reveal')} disabled={busy}
            className="rounded-2xl px-8 py-4 text-base font-black text-black transition-all hover:scale-105 disabled:opacity-50"
            style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 30px ${SM_GLOW}` }}>
            {busy ? '…' : '🎵 Rivela risposta'}
          </button>
        </div>
      </div>
    );
  }

  // ── reveal ───────────────────────────────────────────────────────────────────
  if (phase === 'reveal' && currentQ && revealData) {
    const badge      = SM_TYPE_BADGES[currentQ.type] ?? { emoji: '🎵', label: 'RISPOSTA', color: SM };
    const correctIdx = revealData.correctAnswerIndex;
    const winners    = revealData.playerResults.filter(r => r.correct);
    return (
      <div className="flex flex-col gap-4 w-full max-w-4xl">
        <div className="flex items-center justify-between">
          <div className="rounded-full px-4 py-2 text-sm font-black"
            style={{ background: `${badge.color}22`, border: `1px solid ${badge.color}55`, color: badge.color }}>
            {badge.emoji} {badge.label}
          </div>
          <div className="text-sm text-white/40">{currentIndex + 1} / {roundCount}</div>
        </div>

        <motion.div initial={{scale:0.85,opacity:0}} animate={{scale:1,opacity:1}} transition={{type:'spring'}}
          className="rounded-3xl p-6 text-center"
          style={{ background: 'linear-gradient(135deg,rgba(34,197,94,0.25),rgba(0,0,0,0.4))', border: '2px solid rgba(34,197,94,0.6)', boxShadow: '0 0 60px rgba(34,197,94,0.3)' }}>
          <div className="text-xs font-black uppercase tracking-widest mb-2 text-green-400">✅ RISPOSTA CORRETTA</div>
          <div className="text-display text-3xl font-black text-white">{currentQ.answers[correctIdx]}</div>
          {currentQ.explanation && <div className="text-white/50 text-sm mt-2 italic">{currentQ.explanation}</div>}
        </motion.div>

        {/* Sagoma svelata: la foto nitida del cantante misterioso */}
        {currentQ.silhouetteUrl && (
          <div className="flex justify-center">
            <img src={currentQ.silhouetteUrl} alt={currentQ.answers[correctIdx]}
              className="max-h-64 w-auto rounded-2xl object-contain"
              style={{ border: '2px solid rgba(52,211,153,0.5)' }} />
          </div>
        )}

        {/* 🎤 CANTA! — il ritornello parte da solo, tutti cantano ────────────── */}
        {currentQ.youtubeClip?.youtubeId && (
          <div className="rounded-3xl p-4" style={{ background: 'rgba(96,165,250,0.10)', border: '2px solid rgba(96,165,250,0.45)' }}>
            <div className="mb-2 text-center text-lg font-black" style={{ color: SM }}>🎤 CANTATE TUTTI INSIEME!</div>
            <YTClipPlayer
              key={`reveal-${currentIndex}`}
              clip={{ ...currentQ.youtubeClip, durationSeconds: Math.max(20, currentQ.youtubeClip.durationSeconds), clipType: 'chorus_guess' }}
              roundIndex={1000 + currentIndex}
              sessionId={String(session.id ?? '')}
              autoStart
            />
          </div>
        )}

        <div className={currentQ.type === 'song_vs_song' ? 'flex gap-4' : 'grid grid-cols-2 gap-3'}>
          {currentQ.answers.map((ans, i) => {
            const isCorrect = i === correctIdx;
            const whos = revealData.playerResults.filter(p => p.answerIndex === i);
            return (
              <div key={i} className="rounded-2xl px-4 py-3 flex items-center gap-3"
                style={{ background: isCorrect ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.1)', border: `2px solid ${isCorrect ? 'rgba(34,197,94,0.6)' : 'rgba(239,68,68,0.3)'}`, flex: currentQ.type === 'song_vs_song' ? '1' : undefined }}>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-black text-sm"
                  style={{ background: isCorrect ? '#22c55e' : 'rgba(239,68,68,0.4)', color: '#fff' }}>
                  {isCorrect ? '✓' : ['A','B','C','D'][i]}
                </div>
                <div className="flex-1">
                  <div className={`font-black text-sm ${isCorrect ? 'text-white' : 'text-white/50'}`}>{ans}</div>
                  {whos.length > 0 && <div className="text-xs text-white/40 mt-0.5">{whos.map(p => p.nickname).join(', ')}</div>}
                </div>
                {isCorrect && whos.length > 0 && <div className="text-green-400 font-black text-sm">+{whos[0]?.points}pt</div>}
              </div>
            );
          })}
        </div>

        {winners.length > 0 ? (
          <div className="flex gap-3 flex-wrap justify-center">
            {winners.map((w, i) => (
              <motion.div key={w.playerId} initial={{scale:0}} animate={{scale:1}} transition={{type:'spring',delay:i*0.07}}
                className="rounded-2xl px-5 py-3 text-center"
                style={{ background: 'rgba(34,197,94,0.2)', border: '1px solid rgba(34,197,94,0.5)' }}>
                <div className="text-white font-black">{w.nickname}</div>
                <div className="text-green-400 font-black">+{w.points}pt</div>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="text-center text-white/40 font-bold text-sm">Nessuno ha indovinato questa volta…</div>
        )}

        <div className="flex justify-end">
          <button onClick={() => void smPost('next')} disabled={busy}
            className="rounded-2xl px-8 py-4 text-base font-black text-black disabled:opacity-50"
            style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 30px ${SM_GLOW}` }}>
            {busy ? '…' : currentIndex + 1 >= roundCount ? '🏆 Finale' : '▶ Prossima domanda'}
          </button>
        </div>
      </div>
    );
  }

  // ── ranking ──────────────────────────────────────────────────────────────────
  if (phase === 'ranking' && rankingData) return (
    <div className="flex flex-col gap-5 w-full max-w-2xl">
      <div className="text-center">
        <div className="text-4xl">📊</div>
        <div className="text-display text-3xl font-black text-white mt-2">Classifica</div>
        <div className="text-white/50 text-sm">{themeName} · {currentIndex + 1} / {roundCount}</div>
      </div>
      <div className="flex flex-col gap-2">
        {rankingData.map((p, i) => (
          <motion.div key={p.playerId} initial={{x:-20,opacity:0}} animate={{x:0,opacity:1}} transition={{delay:i*0.07}}
            className="flex items-center gap-4 rounded-2xl px-5 py-4"
            style={{ background: i===0?'linear-gradient(135deg,rgba(234,179,8,0.2),rgba(0,0,0,0.4))':'rgba(255,255,255,0.06)', border: i===0?'2px solid rgba(234,179,8,0.5)':'1px solid rgba(255,255,255,0.1)' }}>
            <div className="text-2xl font-black w-8 text-center">{i===0?'🥇':i===1?'🥈':i===2?'🥉':`${i+1}`}</div>
            <div className="flex-1 font-black text-white">{p.nickname}</div>
            {p.delta > 0 && <div className="text-green-400 text-sm font-bold">+{p.delta}</div>}
            <div className="text-xl font-black" style={{color:i===0?'#EAB308':SM}}>{p.score}pt</div>
          </motion.div>
        ))}
      </div>
      <div className="flex justify-end">
        <button onClick={() => void smPost('next')} disabled={busy}
          className="rounded-2xl px-8 py-4 text-base font-black text-black disabled:opacity-50"
          style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 30px ${SM_GLOW}` }}>
          {busy ? '…' : '▶ Continua'}
        </button>
      </div>
    </div>
  );

  // ── finale ───────────────────────────────────────────────────────────────────
  if (phase === 'finale' && rankingData) {
    const top3 = [rankingData[1], rankingData[0], rankingData[2]];
    return (
      <div className="flex flex-col items-center gap-6 text-center w-full max-w-2xl">
        <motion.div initial={{scale:0,opacity:0}} animate={{scale:1,opacity:1}} transition={{type:'spring',delay:0.2}}>
          <div className="text-8xl">🎵🏆🎵</div>
        </motion.div>
        <div className="text-display text-4xl font-black text-white">Fine dello Spettacolo!</div>
        <div className="text-white/50">{themeName} · {roundCount} manche</div>
        <div className="flex gap-5 items-end justify-center">
          {top3.map((p, i) => p && (
            <motion.div key={p.playerId} initial={{y:40,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:0.2+i*0.1}}
              className="flex flex-col items-center gap-2">
              <div className="text-2xl">{i===1?'🥇':i===0?'🥈':'🥉'}</div>
              <div className="rounded-2xl px-5 py-3 text-center"
                style={{ background: i===1?'rgba(234,179,8,0.2)':'rgba(255,255,255,0.08)', border: `2px solid ${i===1?'rgba(234,179,8,0.6)':'rgba(255,255,255,0.2)'}`, minWidth:'100px' }}>
                <div className="font-black text-white text-sm">{p.nickname}</div>
                <div className="font-black mt-1" style={{color:i===1?'#EAB308':SM}}>{p.score}pt</div>
              </div>
            </motion.div>
          ))}
        </div>
        <div className="flex flex-col gap-2 w-full">
          {rankingData.slice(0, 8).map((p, i) => (
            <div key={p.playerId} className="flex items-center gap-3 rounded-xl px-4 py-2"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="text-white/40 text-sm w-5 text-center">{i+1}</div>
              <div className="flex-1 text-white font-bold text-sm">{p.nickname}</div>
              <div className="font-black text-sm" style={{color:SM}}>{p.score}pt</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Fallback
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="text-5xl">🎵</div>
      <div className="text-white/50">Sara'Musica in caricamento…</div>
    </div>
  );
}

// ── AdultOnlyBoard ────────────────────────────────────────────────────────────

const AO_BOARD_LEVELS = [
  { level: 1, label: 'Sociale',    emoji: '🥂', color: '#34D399', desc: 'Rompighiaccio per tutti' },
  { level: 2, label: 'Flirt',      emoji: '💋', color: '#FB7185', desc: 'Un po\' più audace' },
  { level: 3, label: 'Hot',        emoji: '🔥', color: '#EF4444', desc: 'Per i coraggiosi' },
  { level: 4, label: 'Pack Admin', emoji: '🔒', color: '#A855F7', desc: 'Contenuti personalizzati' },
  { level: 5, label: 'Esclusivo',  emoji: '🌙', color: '#818CF8', desc: 'Solo adulti intrepidi' },
] as const;

const AO_BOARD_POWERS: Record<string, { label: string; emoji: string }> = {
  reroll:        { label: 'Rigioca',     emoji: '🎲' },
  extra_time:    { label: '+30 sec',     emoji: '⏱️' },
  swap_player:   { label: 'Scambia',     emoji: '🔄' },
  validate:      { label: 'Auto-Valida', emoji: '✅' },
  double_points: { label: 'Doppio',      emoji: '2️⃣' },
  public_vote:   { label: 'Voto totale', emoji: '👥' },
};

function AdultOnlyBoard({ payload, session, players }: {
  payload: Record<string,unknown>;
  session: HomeSession;
  players: HomePlayer[];
}) {
  const phase             = String(payload.phase ?? 'consent');
  const level             = Number(payload.level ?? 1);
  const levelLabel        = String(payload.levelLabel ?? `Livello ${level}`);
  const roundNumber       = Number(payload.roundNumber ?? 0);
  const consentMap        = (payload.consentMap ?? {}) as Record<string, string>;
  const activePlayers     = (payload.activePlayers ?? []) as string[];
  const spectatorPlayers  = (payload.spectatorPlayers ?? []) as string[];
  const selectedNickname  = payload.selectedPlayerNickname as string | null;
  const selectedPlayerId  = (payload.selectedPlayerId ?? null) as string | null;
  const selectedPartnerNickname = payload.selectedPartnerNickname as string | null;
  const challenge         = payload.currentChallenge as { text: string; category: string; durationSeconds: number; allowPublicVote: boolean } | null;
  const challengeEndsAt   = payload.challengeEndsAt as string | null;
  type AoStarVote = { intensity: number; courage: number; show: number; performance: number };
  const votes             = (payload.votes ?? {}) as Record<string, AoStarVote>;
  const lastValidated     = payload.lastValidated as boolean | null;
  const lastPoints        = Number(payload.lastPoints ?? 0);
  const doublePoints      = Boolean(payload.doublePoints);
  const activePower       = payload.activePower as { nickname: string; power: string } | null;
  const spectatorPowers   = (payload.spectatorPowers ?? {}) as Record<string, string | null>;
  const escalationTarget  = payload.escalationTarget as number | null;
  const escalationVotes   = (payload.escalationVotes ?? {}) as Record<string, boolean>;
  const rankingData       = (payload.rankingData ?? []) as { playerId: string; nickname: string; score: number; delta: number }[];
  const emergencyStop     = Boolean(payload.emergencyStop);
  const spinDurationMs    = Number(payload.spinDurationMs ?? 4000);
  const spinStartedAt     = payload.spinStartedAt as string | null;

  // Musica adult DIVERSA per livello: più sale il livello, più la traccia è intensa.
  // File attesi: adult-only/round_loop_l1..l5.mp3 (se mancano → bed procedurale adult).
  useEffect(() => {
    const lvl = Math.min(5, Math.max(1, level));
    void AudioManager.playLoop('adult-only', `round_loop_l${lvl}`);
  }, [level]);
  const votingEndsAt      = payload.votingEndsAt as string | null;
  const chosenType        = payload.chosenType as string | null;
  const choiceDeadlineAt  = payload.choiceDeadlineAt as string | null;

  const levelObj  = AO_BOARD_LEVELS.find(l => l.level === level) ?? AO_BOARD_LEVELS[0]!;
  const AC        = levelObj.color;
  const AC_GLOW   = `${AC}44`;

  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!challengeEndsAt || phase !== 'challenge') { setTimeLeft(null); return; }
    const tick = () => setTimeLeft(Math.max(0, Math.ceil((new Date(challengeEndsAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [challengeEndsAt, phase]);

  const [votingTimeLeft, setVotingTimeLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!votingEndsAt || phase !== 'voting') { setVotingTimeLeft(null); return; }
    const tick = () => setVotingTimeLeft(Math.max(0, Math.ceil((new Date(votingEndsAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [votingEndsAt, phase]);

  const [choiceTimeLeft, setChoiceTimeLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!choiceDeadlineAt || phase !== 'choice') { setChoiceTimeLeft(null); return; }
    const tick = () => setChoiceTimeLeft(Math.max(0, Math.ceil((new Date(choiceDeadlineAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [choiceDeadlineAt, phase]);

  const autoCloseVoteCalledRef = useRef(false);
  useEffect(() => {
    if (phase !== 'voting') { autoCloseVoteCalledRef.current = false; return; }
    if (votingTimeLeft !== 0 || autoCloseVoteCalledRef.current) return;
    autoCloseVoteCalledRef.current = true;
    void fetch(`/api/home/sessions/${session.id}/adult/close-vote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  }, [votingTimeLeft, phase, session.id]);

  // Riserva della TV per la scelta verità/obbligo: se 2,5 s dopo lo zero siamo
  // ancora in "choice" (telefono sparito, timer del server perso con un riavvio),
  // la TV chiede l'auto-scelta. /adult/choose è idempotente fuori da "choice".
  const autoChoiceCalledRef = useRef(false);
  useEffect(() => {
    if (phase !== 'choice') { autoChoiceCalledRef.current = false; return; }
    if (choiceTimeLeft !== 0 || autoChoiceCalledRef.current) return;
    const t = setTimeout(() => {
      autoChoiceCalledRef.current = true;
      void fetch(`/api/home/sessions/${session.id}/adult/choose`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    }, 2500);
    return () => clearTimeout(t);
  }, [choiceTimeLeft, phase, session.id]);

  const [busy, setBusy] = useState(false);
  // ── MUST be declared here (top level), NOT inside any conditional branch ──────
  const [showEscalationMenu, setShowEscalationMenu] = useState(false);

  const aoPost = async (sub: string, body?: Record<string,unknown>) => {
    setBusy(true);
    try {
      _log('[ADULT_ONLY_PHASE] aoPost', sub, { phase, roundNumber, challengeId: String((challenge as Record<string,unknown> | null)?.text ?? '').slice(0, 30) });
      const r = await fetch(`/api/home/sessions/${session.id}/adult/${sub}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      if (!r.ok) {
        const err = await r.json().catch(() => ({})) as { code?: string; error?: string };
        if (err.code === 'NEED_ALL_18') alert('🔒 Livelli 4 e 5 bloccati: tutti i presenti devono confermare 18 anni dal telefono.');
      }
    }
    finally { setBusy(false); }
  };

  // Selfie/avatar: mappa in gameConfig (niente colonna DB).
  const playerAvatars = ((session.gameConfig as Record<string, unknown> | undefined)?.playerAvatars ?? {}) as Record<string, string>;
  // Stato 18+: L4/L5 aperti solo se TUTTI hanno confermato (basta un minorenne per bloccare).
  const adults18Map = (payload.adults18 ?? {}) as Record<string, boolean>;
  const count18 = players.filter(p => adults18Map[p.id]).length;
  const all18 = players.length > 0 && count18 === players.length;
  const changeLevel = (delta: number) => {
    const next = Math.min(5, Math.max(1, level + delta));
    if (next === level) return;
    if (next >= 4 && !all18) { alert('🔒 Per salire al livello 4/5 tutti i presenti devono confermare 18 anni dal telefono.'); return; }
    void aoPost('set-level', { level: next });
  };

  // Auto-complete when challenge timer reaches 0
  const autoCompleteCalledRef = useRef(false);
  useEffect(() => {
    if (phase !== 'challenge') { autoCompleteCalledRef.current = false; return; }
    if (timeLeft !== 0 || autoCompleteCalledRef.current) return;
    autoCompleteCalledRef.current = true;
    void fetch(`/api/home/sessions/${session.id}/adult/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  }, [timeLeft, phase, session.id]);

  // Bottle spin animation state + auto-reveal after spin
  const [bottleTargetAngle, setBottleTargetAngle] = useState(0);
  const spinRevealCalledRef = useRef(false);
  useEffect(() => {
    if (phase !== 'spinning') {
      spinRevealCalledRef.current = false;
      setBottleTargetAngle(0);
      return;
    }
    // Angolo finale calcolato dalla POSIZIONE REALE del giocatore scelto nel cerchio:
    // ogni giocatore i è disegnato a (i*360/N − 90) gradi (0 = alto, orario). Il puntatore
    // (SVG) a rotazione 0 guarda a DESTRA (0°), quindi rotate(landAngle) lo fa puntare esatto
    // sul giocatore. +1440 = 4 giri di effetto. (Non si usa più spinFinalAngle del server, che
    // non teneva conto né dell'offset −90 né dell'orientamento dell'emoji.)
    // Puntatore SVG: a rotazione 0 la punta (tappo) guarda a DESTRA (0°). I giocatori sono a
    // (i*360/N − 90). Quindi rotate(landAngle) fa puntare la bottiglia ESATTO sul giocatore,
    // indipendentemente dal device (niente emoji → niente differenze di font fra Mac e TV).
    const Nspin = Math.max(1, activePlayers.length);
    const selIdx = selectedPlayerId ? activePlayers.indexOf(selectedPlayerId) : -1;
    const landAngle = (selIdx >= 0 ? selIdx : 0) * 360 / Nspin - 90;
    const spinTarget = 1440 + (((landAngle % 360) + 360) % 360);
    const t1 = setTimeout(() => setBottleTargetAngle(spinTarget), 80);
    if (spinRevealCalledRef.current) return;
    const elapsed = spinStartedAt ? Date.now() - new Date(spinStartedAt).getTime() : spinDurationMs;
    const remaining = Math.max(600, spinDurationMs - elapsed + 900);
    const t2 = setTimeout(() => {
      if (spinRevealCalledRef.current) return;
      spinRevealCalledRef.current = true;
      void fetch(`/api/home/sessions/${session.id}/adult/reveal-spin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    }, remaining);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [phase, selectedPlayerId, activePlayers, spinStartedAt, spinDurationMs, session.id]);

  const LevelBadge = () => (
    <div className="rounded-full px-4 py-2 text-sm font-black"
      style={{ background: `${AC}22`, border: `1px solid ${AC}55`, color: AC }}>
      {levelObj.emoji} {levelLabel}
    </div>
  );

  const MiniRanking = ({ max = 5 }: { max?: number }) => (
    <div className="flex flex-col gap-1.5 w-full">
      {rankingData.slice(0, max).map((p, i) => {
        const pl = players.find(x => x.id === p.playerId);
        return (
        <div key={p.playerId} className="flex items-center gap-3 rounded-xl px-4 py-2"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="text-white/30 text-sm w-5 text-center">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</div>
          <PlayerAvatar nickname={p.nickname} avatarColor={pl?.avatarColor} avatarUrl={playerAvatars[p.playerId]} size={28} />
          <div className="flex-1 text-white font-bold text-sm">{p.nickname}</div>
          {p.delta > 0 && <div className="text-xs font-bold" style={{ color: AC }}>+{p.delta}</div>}
          <div className="font-black text-sm" style={{ color: AC }}>{p.score}pt</div>
        </div>
        );
      })}
    </div>
  );

  // ── consent ───────────────────────────────────────────────────────────────
  if (phase === 'consent') {
    // OPT-OUT come sul server: gioca chiunque non abbia scelto "Guardo" o "Esco".
    // Prima si contavano solo i "Partecipo!" espliciti e, se nessuno toccava,
    // il pulsante restava spento anche se il server avrebbe fatto girare.
    const consentedCount = players.filter(p => consentMap[p.id] !== 'watch' && consentMap[p.id] !== 'leave').length;
    return (
      <div className="flex flex-col items-center gap-6 text-center w-full max-w-4xl">
        <div className="flex flex-col items-center gap-2">
          <div className="text-7xl" style={{ filter: `drop-shadow(0 0 40px ${AC_GLOW})` }}>🍾</div>
          <div className="text-display text-4xl font-black text-white">Johhy After Dark</div>
          <div className="text-white/40 text-sm">{players.length} giocatori · {consentedCount} pronti a giocare</div>
        </div>

        {/* Level selector — L4/L5 bloccati finché TUTTI non confermano 18+ */}
        <div className="grid grid-cols-5 gap-3 w-full">
          {AO_BOARD_LEVELS.map(lv => {
            const locked = lv.level >= 4 && !all18;
            return (
              <button key={lv.level} disabled={busy}
                onClick={() => { if (locked) { alert('🔒 Livelli 4 e 5: servono TUTTI i presenti maggiorenni. Ognuno conferma 18 anni dal telefono.'); return; } void aoPost('set-level', { level: lv.level }); }}
                className="relative flex flex-col items-center gap-2 rounded-2xl p-4 transition-all hover:scale-105 disabled:opacity-50"
                style={{ background: lv.level === level ? `${lv.color}30` : `${lv.color}10`, border: `2px solid ${lv.level === level ? lv.color : lv.color + '30'}`, opacity: locked ? 0.55 : 1 }}>
                <div className="text-3xl">{locked ? '🔒' : lv.emoji}</div>
                <div className="text-xs font-black text-white">{lv.label}</div>
                <div className="text-xs text-white/30 leading-tight">{locked ? 'Solo 18+ (tutti)' : lv.desc}</div>
              </button>
            );
          })}
        </div>
        <div className="text-xs font-bold" style={{ color: all18 ? '#4ADE80' : '#FCA5A5' }}>
          {all18 ? '✅ Tutti maggiorenni: livelli 4 e 5 sbloccati' : `🔞 18+ confermati ${count18}/${players.length} — L4/L5 bloccati finché non confermano tutti`}
        </div>

        {/* Player consent grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 w-full">
          {players.map(pl => {
            const c = consentMap[pl.id];
            const cColor = c === 'participate' ? '#4ADE80' : c === 'watch' ? '#94A3B8' : c === 'leave' ? '#EF4444' : 'rgba(255,255,255,0.2)';
            const cLabel = c === 'participate' ? '🎮 Partecipa' : c === 'watch' ? '👀 Guarda' : c === 'leave' ? '🚪 Via' : '⏳ In attesa';
            return (
              <div key={pl.id} className="rounded-xl px-3 py-2 flex items-center gap-2"
                style={{ background: 'rgba(255,255,255,0.05)', border: `1px solid ${cColor}44` }}>
                <PlayerAvatar nickname={pl.nickname} avatarColor={pl.avatarColor} avatarUrl={playerAvatars[pl.id]} size={30} ring={`${cColor}88`} />
                <div className="font-bold text-sm text-white truncate">{pl.nickname}</div>
                {adults18Map[pl.id] && <span title="18+ confermato" className="text-xs">🔞</span>}
                <div className="text-xs ml-auto flex-shrink-0" style={{ color: cColor }}>{cLabel}</div>
              </div>
            );
          })}
        </div>

        <button onClick={() => void aoPost('spin')} disabled={busy || consentedCount === 0}
          className="rounded-2xl px-16 py-5 text-2xl font-black text-white transition-all hover:scale-105 active:scale-95 disabled:opacity-40"
          style={{ background: `linear-gradient(135deg,${AC},${AC}88)`, boxShadow: `0 0 60px ${AC_GLOW}` }}>
          {busy ? '…' : consentedCount === 0 ? 'Aspetta i giocatori…' : '🍾 Gira la Bottiglia!'}
        </button>
        <div className="text-white/20 text-xs">I giocatori scelgono dal loro telefono — poi clicca per girare</div>
      </div>
    );
  }

  // ── choice (selected player picks Obbligo or Verità) ─────────────────────
  if (phase === 'choice') {
    const isObbligo = chosenType === 'obbligo';
    const isVerita  = chosenType === 'verita';
    return (
      <div className="flex flex-col items-center gap-8 text-center w-full max-w-3xl">
        <div className="flex items-center justify-between w-full">
          <LevelBadge />
          <div className="text-white/40 text-sm">Round {roundNumber}</div>
        </div>
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}
          className="rounded-3xl px-10 py-8 w-full"
          style={{ background: `${AC}18`, border: `2px solid ${AC}55`, boxShadow: `0 0 60px ${AC}33` }}>
          <div className="text-xs font-black uppercase tracking-widest text-white/30 mb-2">🍾 LA BOTTIGLIA PUNTA SU</div>
          <div className="text-display text-5xl font-black mb-4" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
          <div className="text-xl font-bold text-white/60">STA SCEGLIENDO…</div>
        </motion.div>
        <div className="flex gap-8 items-center justify-center w-full">
          <div className={`flex flex-col items-center gap-2 transition-all ${isObbligo ? 'scale-110' : isVerita ? 'opacity-20' : 'opacity-50'}`}>
            <div className="text-7xl">🔥</div>
            <div className="text-2xl font-black text-white">OBBLIGO</div>
            {isObbligo && <div className="text-sm font-black text-red-400 animate-pulse">SCELTO!</div>}
          </div>
          <div className="flex flex-col items-center gap-2">
            {choiceTimeLeft !== null && (
              <motion.div key={choiceTimeLeft} animate={{ scale: [1.15, 1] }} transition={{ duration: 0.25 }}
                className="text-5xl font-black tabular-nums"
                style={{ color: choiceTimeLeft > 3 ? AC : '#ef4444', textShadow: `0 0 30px ${choiceTimeLeft > 3 ? AC : '#ef444488'}` }}>
                {choiceTimeLeft}s
              </motion.div>
            )}
            <div className="text-white/20 text-xs">o</div>
          </div>
          <div className={`flex flex-col items-center gap-2 transition-all ${isVerita ? 'scale-110' : isObbligo ? 'opacity-20' : 'opacity-50'}`}>
            <div className="text-7xl">👀</div>
            <div className="text-2xl font-black text-white">VERITÀ</div>
            {isVerita && <div className="text-sm font-black text-blue-400 animate-pulse">SCELTA!</div>}
          </div>
        </div>
        <div className="text-white/25 text-xs">Il giocatore sceglie dal suo telefono • auto-scelta tra {choiceTimeLeft ?? 8}s</div>
      </div>
    );
  }

  // ── spinning (bottle animation) ───────────────────────────────────────────
  if (phase === 'spinning') {
    const N      = Math.max(1, activePlayers.length);
    const R      = N <= 3 ? 160 : N <= 6 ? 178 : 192;
    const SZ     = 460;
    const CENTER = SZ / 2;
    return (
      <div className="flex flex-col items-center gap-5 w-full max-w-3xl">
        <div className="flex items-center justify-between w-full">
          <LevelBadge />
          <div className="text-white/40 text-sm">Round {roundNumber}</div>
        </div>
        <div className="text-white/60 text-sm font-bold animate-pulse tracking-widest uppercase">
          🍾 La bottiglia sta girando…
        </div>

        <div className="relative flex-shrink-0" style={{ width: SZ, height: SZ }}>
          <div className="absolute inset-0 rounded-full"
            style={{ background: `radial-gradient(circle at 50% 50%, ${AC}18 0%, transparent 68%)` }}/>
          <div className="absolute rounded-full" style={{ inset: 8, border: `1px solid ${AC}20`, borderRadius: '50%' }}/>

          {activePlayers.map((pid, i) => {
            const pl       = players.find(p => p.id === pid);
            const angleDeg = i * 360 / N - 90;
            const angleRad = angleDeg * Math.PI / 180;
            const x        = CENTER + Math.cos(angleRad) * R;
            const y        = CENTER + Math.sin(angleRad) * R;
            return (
              <div key={pid} className="absolute flex flex-col items-center gap-1"
                style={{ left: x, top: y, transform: 'translate(-50%, -50%)' }}>
                <div className="rounded-full flex items-center justify-center font-black text-sm"
                  style={{ width: 44, height: 44, background: `${AC}18`, border: `2px solid ${AC}40`, color: 'rgba(255,255,255,0.7)' }}>
                  {(pl?.nickname ?? '?').slice(0, 2).toUpperCase()}
                </div>
                <div className="text-xs font-bold max-w-[56px] truncate text-center" style={{ color: 'rgba(255,255,255,0.45)' }}>
                  {pl?.nickname ?? '?'}
                </div>
              </div>
            );
          })}

          {/* Bottiglia = puntatore SVG (vera bottiglia di champagne, punta/tappo a DESTRA a rotazione
              0). rotate(landAngle) la fa puntare ESATTO sul giocatore su QUALUNQUE dispositivo. */}
          <div className="absolute" style={{
            left: CENTER, top: CENTER,
            transform: `translate(-50%, -50%) rotate(${bottleTargetAngle}deg)`,
            transformOrigin: 'center center',
            transition: `transform ${(spinDurationMs / 1000).toFixed(1)}s cubic-bezier(0.17, 0.67, 0.12, 0.99)`,
            filter: `drop-shadow(0 0 48px ${AC}cc) drop-shadow(0 0 20px ${AC}88)`,
            userSelect: 'none',
          }}>
            <svg width={Math.round(R * 1.95)} height={Math.round(R * 1.95 * 80 / 240)} viewBox="0 0 240 80" style={{ display: 'block', overflow: 'visible' }}>
              <defs>
                <linearGradient id="bottleGlass" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#4a8a53" /><stop offset="0.5" stopColor="#245c2e" /><stop offset="1" stopColor="#123619" />
                </linearGradient>
                <linearGradient id="bottleFoil" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#b9842a" /><stop offset="0.5" stopColor="#ffe9a6" /><stop offset="1" stopColor="#b9842a" />
                </linearGradient>
                <clipPath id="bottleLabel"><rect x="24" y="26" width="84" height="28" rx="5" /></clipPath>
              </defs>
              {/* corpo (fondo a sinistra) → spalla */}
              <path d="M12 22 Q4 22 4 31 L4 49 Q4 58 12 58 L120 58 Q152 58 164 46 L164 34 Q152 22 120 22 Z" fill="url(#bottleGlass)" stroke="#0e2a16" strokeWidth="2" />
              {/* etichetta champagne ELEGANTE — niente logo da gioco di carte (prima
                  c'era il logo casinò/IDEA EVENTI, fuori contesto per l'Adult). */}
              <rect x="24" y="26" width="84" height="28" rx="5" fill="#0c0a08" />
              <rect x="31" y="37" width="70" height="2.2" rx="1.1" fill="url(#bottleFoil)" opacity="0.92" />
              <circle cx="66" cy="33" r="2.1" fill="url(#bottleFoil)" />
              <rect x="24" y="26" width="84" height="28" rx="5" fill="none" stroke="url(#bottleFoil)" strokeWidth="2.5" />
              {/* collo */}
              <path d="M164 32 L196 34 L196 46 L164 48 Z" fill="url(#bottleGlass)" stroke="#0e2a16" strokeWidth="2" />
              {/* foil oro + tappo (la PUNTA, a destra) */}
              <rect x="192" y="31" width="16" height="18" rx="3" fill="url(#bottleFoil)" stroke="#6a4a16" strokeWidth="1.5" />
              <rect x="206" y="29" width="22" height="22" rx="7" fill="#dcc08f" stroke="#8a5a2a" strokeWidth="2" />
              <ellipse cx="229" cy="40" rx="4" ry="9" fill="#c79a5e" />
              {/* riflesso */}
              <path d="M18 29 L150 27" stroke="#ffffff99" strokeWidth="4" strokeLinecap="round" />
            </svg>
          </div>

          <div className="absolute rounded-full"
            style={{ width: 12, height: 12, left: CENTER - 6, top: CENTER - 6, background: AC, boxShadow: `0 0 12px ${AC}` }}/>
        </div>

        <div className="text-white/20 text-xs">La sfida sarà rivelata a fine animazione</div>
      </div>
    );
  }

  // ── challenge ─────────────────────────────────────────────────────────────
  if (phase === 'challenge') {
    const dur = challenge?.durationSeconds ?? 60;
    const timerPct = timeLeft !== null ? timeLeft / dur : 1;
    const timerColor = timerPct > 0.5 ? '#4ade80' : timerPct > 0.25 ? '#facc15' : '#ef4444';
    return (
      <div className="flex flex-col gap-5 w-full max-w-3xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 flex-wrap">
            <LevelBadge />
            {doublePoints && (
              <div className="rounded-full px-3 py-1 text-xs font-black" style={{ background: 'rgba(251,191,36,0.2)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.4)' }}>
                2️⃣ Doppio punti!
              </div>
            )}
            {activePower && (
              <div className="rounded-full px-3 py-1 text-xs font-black animate-pulse" style={{ background: 'rgba(168,85,247,0.2)', color: '#A855F7', border: '1px solid rgba(168,85,247,0.4)' }}>
                ⚡ {activePower.nickname}: {AO_BOARD_POWERS[activePower.power]?.label ?? activePower.power}
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="text-sm text-white/40">Round {roundNumber}</div>
            {timeLeft !== null && (
              <div className="text-3xl font-black tabular-nums" style={{ color: timerColor, textShadow: `0 0 20px ${timerColor}88` }}>
                {timeLeft === 0 ? '⏰' : `${timeLeft}s`}
              </div>
            )}
          </div>
        </div>

        <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
          <div className="h-full rounded-full transition-all duration-[250ms] ease-linear" style={{ background: timerColor, width: `${timerPct * 100}%` }}/>
        </div>

        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}
          className="rounded-2xl px-6 py-4 flex items-center gap-4"
          style={{ background: `${AC}18`, border: `2px solid ${AC}55`, boxShadow: `0 0 40px ${AC}33` }}>
          <div className="text-4xl">🍾</div>
          <div>
            <div className="text-xs font-black uppercase tracking-widest text-white/40 mb-1">LA BOTTIGLIA PUNTA SU</div>
            <div className="text-display text-3xl font-black" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
            {selectedPartnerNickname && (
              <div className="text-lg font-black mt-1" style={{ color: '#FB7185' }}>💞 con {selectedPartnerNickname}</div>
            )}
          </div>
          <div className="ml-auto flex flex-col gap-1 text-right">
            {activePlayers.length > 0 && <div className="text-xs text-white/30">{activePlayers.length} attivi</div>}
            {spectatorPlayers.length > 0 && <div className="text-xs text-white/20">{spectatorPlayers.length} spettatori</div>}
          </div>
        </motion.div>

        {challenge && (
          <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}
            className="rounded-3xl p-7"
            style={{ background: `linear-gradient(135deg,${AC}1A,rgba(0,0,0,0.4))`, border: `1px solid ${AC}44` }}>
            <div className="text-xs font-black uppercase tracking-widest mb-3 text-white/40">🎯 {challenge.category || 'SFIDA'}</div>
            <div className="text-display text-2xl font-black text-white leading-snug">{challenge.text}</div>
            {challenge.allowPublicVote && (
              <div className="mt-3 text-xs text-white/30">📊 Voto pubblico abilitato</div>
            )}
          </motion.div>
        )}

        {/* Spectator powers overview */}
        {Object.entries(spectatorPowers).filter(([, p]) => p !== null).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {Object.entries(spectatorPowers).filter(([, p]) => p !== null).map(([pid, pw]) => {
              const pl = players.find(p => p.id === pid);
              const pwInfo = pw ? AO_BOARD_POWERS[pw] : null;
              return pl && pwInfo ? (
                <div key={pid} className="rounded-full px-3 py-1 text-xs font-bold"
                  style={{ background: 'rgba(251,191,36,0.15)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.3)' }}>
                  {pwInfo.emoji} {pl.nickname}
                </div>
              ) : null;
            })}
          </div>
        )}

        <div className="flex gap-4 justify-center">
          <button onClick={() => void aoPost('skip')} disabled={busy}
            className="rounded-2xl px-8 py-4 text-base font-black text-white/60 disabled:opacity-50"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)' }}>
            {busy ? '…' : '⏭ Salta'}
          </button>
          <button onClick={() => void aoPost('complete')} disabled={busy}
            className="flex-1 rounded-2xl px-8 py-4 text-xl font-black text-white disabled:opacity-50"
            style={{ background: `linear-gradient(135deg,${AC},${AC}88)`, boxShadow: `0 0 50px ${AC_GLOW}` }}>
            {busy ? '…' : '✅ Completata!'}
          </button>
        </div>
      </div>
    );
  }

  // ── voting ─────────────────────────────────────────────────────────────────
  if (phase === 'voting') {
    const starEntries = Object.values(votes);
    const total       = starEntries.length;
    const voters      = [...activePlayers, ...spectatorPlayers].filter(id => id !== payload.selectedPlayerId);
    const avgCat = (key: keyof typeof starEntries[0]) =>
      total > 0 ? (starEntries.reduce((s, v) => s + (v[key] ?? 0), 0) / total) : 0;
    const CATS: { key: keyof AoStarVote; emoji: string; label: string }[] = [
      { key: 'intensity',   emoji: '🔥', label: 'Intensità'  },
      { key: 'courage',     emoji: '😈', label: 'Coraggio'   },
      { key: 'show',        emoji: '😂', label: 'Spettacolo' },
      { key: 'performance', emoji: '👑', label: 'Performance' },
    ];
    const timerColor = (votingTimeLeft ?? 15) <= 5 ? '#ef4444' : (votingTimeLeft ?? 15) <= 8 ? '#facc15' : '#4ade80';
    return (
      <div className="flex flex-col gap-5 w-full max-w-2xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <LevelBadge />
          <div className="flex items-center gap-3">
            <div className="text-sm text-white/40">{total} / {voters.length} voti</div>
            {votingTimeLeft !== null && (
              <div className="text-3xl font-black tabular-nums" style={{ color: timerColor, textShadow: `0 0 20px ${timerColor}88` }}>
                {votingTimeLeft}s
              </div>
            )}
          </div>
        </div>

        {/* Timer bar */}
        <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
          <div className="h-full rounded-full transition-all duration-[250ms] ease-linear"
            style={{ background: timerColor, width: `${((votingTimeLeft ?? 0) / 15) * 100}%` }}/>
        </div>

        {/* Performer card */}
        <div className="rounded-3xl p-6 text-center" style={{ background: `${AC}18`, border: `2px solid ${AC}44` }}>
          <div className="text-xs font-black uppercase tracking-widest text-white/40 mb-2">VOTAZIONE PERFORMANCE</div>
          <div className="text-display text-4xl font-black" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
          <div className="text-white/40 text-sm mt-1">Valuta la performance dal tuo telefono</div>
        </div>

        {/* Category averages */}
        <div className="grid grid-cols-2 gap-3">
          {CATS.map(cat => {
            const avg = avgCat(cat.key);
            return (
              <div key={cat.key} className="rounded-2xl px-5 py-4"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-black text-white/70">{cat.emoji} {cat.label}</span>
                  <span className="text-sm font-black" style={{ color: AC }}>{total > 0 ? avg.toFixed(1) : '—'}</span>
                </div>
                <div className="flex gap-0.5">
                  {[1,2,3,4,5].map(s => (
                    <div key={s} className="h-1.5 flex-1 rounded-full"
                      style={{ background: s <= Math.round(avg) ? AC : 'rgba(255,255,255,0.12)' }}/>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Progress + close button */}
        <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
          <div className="h-full rounded-full transition-all duration-500"
            style={{ background: AC, width: voters.length > 0 ? `${(total / voters.length) * 100}%` : '0%' }}/>
        </div>
        <button onClick={() => void aoPost('close-vote')} disabled={busy}
          className="rounded-2xl px-10 py-4 text-lg font-black text-white disabled:opacity-50"
          style={{ background: `linear-gradient(135deg,${AC},${AC}88)`, boxShadow: `0 0 40px ${AC_GLOW}` }}>
          {busy ? '…' : '🔒 Chiudi Votazione'}
        </button>
      </div>
    );
  }

  // ── escalation ────────────────────────────────────────────────────────────
  if (phase === 'escalation') {
    const tgtObj = AO_BOARD_LEVELS.find(l => l.level === escalationTarget) ?? { label: `Livello ${escalationTarget}`, emoji: '🔼', color: '#A855F7' };
    const approvedCount = activePlayers.filter(pid => escalationVotes[pid] === true).length;
    const declinedCount = activePlayers.filter(pid => escalationVotes[pid] === false).length;
    const totalVoted = approvedCount + declinedCount;
    return (
      <div className="flex flex-col items-center gap-6 text-center w-full max-w-2xl">
        <div className="text-6xl">🔼</div>
        <div className="text-display text-3xl font-black text-white">Escalation!</div>
        <div className="rounded-2xl px-6 py-3 font-black text-lg" style={{ background: `${tgtObj.color}25`, border: `2px solid ${tgtObj.color}55`, color: tgtObj.color }}>
          {tgtObj.emoji} {tgtObj.label}
        </div>
        <div className="flex justify-center gap-12 w-full">
          <div className="flex flex-col items-center gap-1">
            <div className="text-4xl font-black text-green-400">{approvedCount}</div>
            <div className="text-xs text-white/30">👍 SÌ</div>
          </div>
          <div className="flex flex-col items-center gap-1">
            <div className="text-4xl font-black text-red-400">{declinedCount}</div>
            <div className="text-xs text-white/30">👎 NO</div>
          </div>
        </div>
        <div className="text-white/30 text-sm">{totalVoted} / {activePlayers.length} hanno votato</div>
        {/* Via d'uscita per l'host: chiude l'escalation coi voti attuali (D-2) */}
        <button onClick={() => void aoPost('force-escalation')}
          className="rounded-2xl px-8 py-3 font-black text-white"
          style={{ background: 'rgba(168,85,247,0.2)', border: '2px solid rgba(168,85,247,0.55)' }}>
          ⏭️ Chiudi votazione ora
        </button>
        <div className="text-white/25 text-xs">Si chiude comunque da sola dopo qualche secondo</div>
      </div>
    );
  }

  // ── result ────────────────────────────────────────────────────────────────
  if (phase === 'result') {
    return (
      <div className="flex flex-col gap-5 w-full max-w-2xl">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}
          className="rounded-3xl p-7 text-center"
          style={{ background: lastValidated ? `linear-gradient(135deg,${AC}25,rgba(0,0,0,0.4))` : 'rgba(255,255,255,0.05)', border: `2px solid ${lastValidated ? AC : 'rgba(255,255,255,0.12)'}`, boxShadow: lastValidated ? `0 0 60px ${AC}33` : 'none' }}>
          {lastValidated ? (
            <>
              <div className="text-5xl mb-3">🎉</div>
              <div className="text-xs font-black uppercase tracking-widest mb-1 text-white/40">SFIDA COMPLETATA</div>
              <div className="text-display text-2xl font-black text-white">{selectedNickname ?? '?'}</div>
              {lastPoints > 0 && <div className="text-xl font-black mt-2" style={{ color: AC }}>+{lastPoints} punti{doublePoints ? ' (doppio!)' : ''}!</div>}
            </>
          ) : (
            <>
              <div className="text-5xl mb-3">😅</div>
              <div className="text-xs font-black uppercase tracking-widest mb-1 text-white/40">SALTATA</div>
              <div className="text-display text-xl font-black text-white/60">Nessun punto assegnato</div>
            </>
          )}
        </motion.div>

        {rankingData.length > 0 && <MiniRanking />}

        <div className="flex gap-3 flex-wrap justify-end">
          <button onClick={() => void aoPost('emergency')} disabled={busy}
            className="rounded-xl px-4 py-3 text-xs font-black text-red-400/60 disabled:opacity-50"
            style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)' }}>
            🛑 Stop
          </button>
          {level < 5 && !showEscalationMenu && (
            <button onClick={() => setShowEscalationMenu(true)} disabled={busy}
              className="rounded-xl px-5 py-3 text-sm font-black disabled:opacity-50"
              style={{ background: 'rgba(168,85,247,0.15)', border: '1px solid rgba(168,85,247,0.4)', color: '#A855F7' }}>
              🔼 Scala livello
            </button>
          )}
          {showEscalationMenu && (
            <div className="flex gap-2 flex-wrap">
              {AO_BOARD_LEVELS.filter(l => l.level > level).map(lv => (
                <button key={lv.level} disabled={busy}
                  onClick={() => { void aoPost('propose-level', { targetLevel: lv.level }); setShowEscalationMenu(false); }}
                  className="rounded-xl px-4 py-2 text-xs font-black disabled:opacity-50"
                  style={{ background: `${lv.color}20`, border: `1px solid ${lv.color}50`, color: lv.color }}>
                  {lv.emoji} {lv.label}
                </button>
              ))}
              <button onClick={() => setShowEscalationMenu(false)} className="rounded-xl px-3 py-2 text-xs text-white/30"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>✕</button>
            </div>
          )}
          <button onClick={() => void aoPost('end')} disabled={busy}
            className="rounded-xl px-5 py-3 text-sm font-black text-white/40 disabled:opacity-50"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)' }}>
            Fine serata
          </button>
          {/* Frecce UPGRADE livello durante la partita (↑ sale, ↓ scende). L4/L5 solo se tutti 18+. */}
          <div className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${levelObj.color}55` }}>
            <button onClick={() => changeLevel(-1)} disabled={busy || level <= 1}
              className="w-9 h-9 rounded-full text-lg font-black text-white disabled:opacity-30"
              style={{ background: 'rgba(255,255,255,0.08)' }}>▼</button>
            <div className="flex flex-col items-center min-w-[76px]">
              <div className="text-xl leading-none">{levelObj.emoji}</div>
              <div className="text-[11px] font-black text-white">{levelObj.label}</div>
              <div className="text-[10px]" style={{ color: all18 ? '#4ADE80' : '#FCA5A5' }}>{all18 ? 'L4/L5 ok' : `18+ ${count18}/${players.length}`}</div>
            </div>
            <button onClick={() => changeLevel(1)} disabled={busy || level >= 5}
              className="w-9 h-9 rounded-full text-lg font-black text-white disabled:opacity-30"
              style={{ background: `${levelObj.color}44` }}>▲</button>
          </div>
          <button onClick={() => void aoPost('spin')} disabled={busy}
            className="rounded-2xl px-10 py-4 text-base font-black text-white disabled:opacity-50"
            style={{ background: `linear-gradient(135deg,${AC},${AC}88)`, boxShadow: `0 0 40px ${AC_GLOW}` }}>
            {busy ? '…' : '🍾 Prossima!'}
          </button>
        </div>
      </div>
    );
  }

  // ── ended ─────────────────────────────────────────────────────────────────
  if (phase === 'ended') {
    const top3 = [rankingData[1], rankingData[0], rankingData[2]];
    return (
      <div className="flex flex-col items-center gap-6 text-center w-full max-w-2xl">
        <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', delay: 0.2 }}>
          <div className="text-8xl">{emergencyStop ? '🛑' : '🍾🏆🍾'}</div>
        </motion.div>
        <div className="text-display text-4xl font-black text-white">{emergencyStop ? 'Gioco interrotto' : 'Fine After Dark!'}</div>
        <div className="text-white/40">{levelLabel} · Round {roundNumber}</div>
        {rankingData.length >= 2 && (
          <div className="flex gap-5 items-end justify-center">
            {top3.map((p, i) => p && (
              <motion.div key={p.playerId} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 + i * 0.1 }}
                className="flex flex-col items-center gap-2">
                <div className="text-2xl">{i === 1 ? '🥇' : i === 0 ? '🥈' : '🥉'}</div>
                <div className="rounded-2xl px-5 py-3 text-center"
                  style={{ background: i === 1 ? `${AC}25` : 'rgba(255,255,255,0.06)', border: `2px solid ${i === 1 ? AC : 'rgba(255,255,255,0.15)'}`, minWidth: '90px' }}>
                  <div className="font-black text-white text-sm">{p.nickname}</div>
                  <div className="font-black mt-1" style={{ color: i === 1 ? AC : 'rgba(255,255,255,0.5)' }}>{p.score}pt</div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
        <MiniRanking max={8} />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="text-5xl">🍾</div>
      <div className="text-white/50">Johhy After Dark…</div>
    </div>
  );
}

// ── WordBackSetupBoard (TV view: choose preset or Johhy AI generation) ───────────

const WB_COUNTS = [5, 10, 15, 20] as const;
const WB_COLOR = '#67E8F9';

function WordBackSetupBoard({ payload, sessionId }: {
  payload: Record<string, unknown>;
  sessionId: string;
}) {
  const phase       = String(payload.phase ?? 'setup_choice');
  const proposals   = (payload.proposals as Array<{ theme: string; nickname: string }>) ?? [];
  const builtinPacks= (payload.builtinPacks as Array<{ id: string; name: string; emoji: string }>) ?? [];
  const availableDb = (payload.availableDbThemes as Array<{ id: string; name: string }>) ?? [];
  const proposalEndsAt = String(payload.proposalEndsAt ?? '');
  const selectedJonnyTheme = String(payload.selectedJonnyTheme ?? '');

  const [busy, setBusy] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState<string>('');
  const [selectedThemeName, setSelectedThemeName] = useState<string>('');
  const [selectedDiff, setSelectedDiff] = useState<'easy'|'medium'|'hard'>('medium');
  const [selectedCount, setSelectedCount] = useState<number>(10);
  const [selectedJonnyInput, setSelectedJonnyInput] = useState<string>('');
  const [proposalCountdown, setProposalCountdown] = useState<number>(20);

  // Countdown timer for jonny_input phase
  useEffect(() => {
    if (phase !== 'setup_jonny_input' || !proposalEndsAt) return;
    const update = () => {
      const left = Math.max(0, Math.round((new Date(proposalEndsAt).getTime() - Date.now()) / 1000));
      setProposalCountdown(left);
    };
    update();
    const iv = setInterval(update, 500);
    return () => clearInterval(iv);
  }, [phase, proposalEndsAt]);

  const post = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await fetch(`/api/home/sessions/${sessionId}/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'include', body: JSON.stringify(body),
      });
    } finally { setBusy(false); }
  };

  const allThemes = [
    ...builtinPacks,
    ...availableDb.map(d => ({ id: d.id, name: d.name, emoji: '📦' })),
  ];

  // ── setup_choice ──────────────────────────────────────────────────────────────
  if (phase === 'setup_choice') return (
    <motion.div key="wb-choice" initial={{opacity:0,scale:0.92}} animate={{opacity:1,scale:1}}
      className="flex w-full max-w-xl flex-col items-center gap-8 text-center">
      <div>
        <div className="text-5xl font-black tracking-tight text-white mb-2">PAROLA ALLE SPALLE</div>
        <div className="text-xl text-white/60">Come vuoi giocare?</div>
      </div>
      <div className="flex flex-col gap-4 w-full">
        <motion.button whileHover={{scale:1.03}} whileTap={{scale:0.97}}
          onClick={() => post('wordback/select-mode', { mode: 'preset' })}
          disabled={busy}
          className="w-full rounded-2xl px-8 py-5 text-left flex items-center gap-4 font-bold text-lg transition-all disabled:opacity-50"
          style={{background:'rgba(255,255,255,0.05)',border:'1px solid rgba(255,255,255,0.16)'}}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-black text-white"
            style={{background:'rgba(255,255,255,0.1)',border:'1px solid rgba(255,255,255,0.22)'}}>A</span>
          <div>
            <div className="text-white text-xl font-black">Temi predefiniti</div>
            <div className="text-white/50 text-sm font-normal">Film, Sport, Disney e altri 6 temi pronti</div>
          </div>
        </motion.button>
        <motion.button whileHover={{scale:1.03}} whileTap={{scale:0.97}}
          onClick={() => post('wordback/select-mode', { mode: 'jonny' })}
          disabled={busy}
          className="w-full rounded-2xl px-8 py-5 text-left flex items-center gap-4 font-bold text-lg transition-all disabled:opacity-50"
          style={{background:'rgba(245,182,66,0.1)',border:'1px solid rgba(245,182,66,0.4)',boxShadow:'0 0 28px rgba(245,182,66,0.12)'}}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-black"
            style={{background:'rgba(245,182,66,0.2)',border:'1px solid rgba(245,182,66,0.5)',color:'#F5B642'}}>B</span>
          <div>
            <div className="text-xl font-black" style={{color:'#F5B642'}}>Genera con Johhy</div>
            <div className="text-white/50 text-sm font-normal">I giocatori propongono un tema, Johhy crea le parole</div>
          </div>
        </motion.button>
      </div>
    </motion.div>
  );

  // ── setup_preset ──────────────────────────────────────────────────────────────
  if (phase === 'setup_preset') return (
    <motion.div key="wb-preset" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}}
      className="flex w-full max-w-2xl flex-col items-center gap-6">
      <div className="text-3xl font-black text-white tracking-tight">Scegli un tema</div>
      <div className="grid grid-cols-3 gap-3 w-full">
        {allThemes.map(t => (
          <motion.button key={t.id} whileHover={{scale:1.04}} whileTap={{scale:0.96}}
            onClick={() => { setSelectedThemeId(t.id); setSelectedThemeName(t.name); }}
            className="rounded-xl px-3 py-4 flex flex-col items-center gap-1 text-sm font-bold transition-all"
            style={{
              background: selectedThemeId === t.id ? `rgba(103,232,249,0.25)` : 'rgba(255,255,255,0.06)',
              border: `2px solid ${selectedThemeId === t.id ? WB_COLOR : 'rgba(255,255,255,0.1)'}`,
              color: selectedThemeId === t.id ? WB_COLOR : 'rgba(255,255,255,0.75)',
            }}>
            <span className="text-2xl">{t.emoji}</span>
            <span>{t.name}</span>
          </motion.button>
        ))}
      </div>

      {selectedThemeId && (
        <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col items-center gap-4 w-full">
          <div className="text-white/60 text-sm">Numero di parole</div>
          <div className="flex gap-3">
            {WB_COUNTS.map(c => (
              <motion.button key={c} whileTap={{scale:0.92}}
                onClick={() => setSelectedCount(c)}
                className="w-16 h-16 rounded-xl font-black text-xl transition-all"
                style={{
                  background: selectedCount === c ? WB_COLOR : 'rgba(255,255,255,0.08)',
                  color: selectedCount === c ? '#0f172a' : 'white',
                }}>
                {c}
              </motion.button>
            ))}
          </div>
          <motion.button whileHover={{scale:1.03}} whileTap={{scale:0.97}}
            onClick={() => post('wordback/preset-start', { themeId: selectedThemeId, themeName: selectedThemeName, count: selectedCount })}
            disabled={busy}
            className="rounded-2xl px-10 py-3 font-black text-lg text-slate-900 transition-all disabled:opacity-50"
            style={{background: WB_COLOR}}>
            {busy ? 'Avvio…' : `Inizia con ${selectedThemeName} →`}
          </motion.button>
        </motion.div>
      )}
    </motion.div>
  );

  // ── setup_jonny_input ─────────────────────────────────────────────────────────
  if (phase === 'setup_jonny_input') return (
    <motion.div key="wb-jonny-input" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}}
      className="flex w-full max-w-xl flex-col items-center gap-6 text-center">
      <div>
        <div className="text-4xl font-black text-white tracking-tight mb-1">CHE TEMA VUOI?</div>
        <div className="text-white/60">I giocatori propongono un tema dal telefono</div>
      </div>

      {/* Countdown ring */}
      <div className="relative w-24 h-24 flex items-center justify-center">
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r="42" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8"/>
          <circle cx="48" cy="48" r="42" fill="none" stroke="#FACC15" strokeWidth="8"
            strokeDasharray={`${2 * Math.PI * 42}`}
            strokeDashoffset={`${2 * Math.PI * 42 * (1 - proposalCountdown / 20)}`}
            strokeLinecap="round" style={{transition:'stroke-dashoffset 0.5s linear'}}/>
        </svg>
        <span className="text-3xl font-black text-white">{proposalCountdown}</span>
      </div>

      {/* Proposals feed */}
      <div className="w-full flex flex-col gap-2 min-h-[120px]">
        <AnimatePresence>
          {proposals.length === 0 && (
            <div className="text-white/30 text-sm py-4">In attesa di proposte…</div>
          )}
          {proposals.map((p, i) => (
            <motion.div key={p.theme} initial={{opacity:0,x:-12}} animate={{opacity:1,x:0}}
              className="flex items-center gap-3 rounded-xl px-4 py-2"
              style={{background:'rgba(250,204,21,0.1)',border:'1px solid rgba(250,204,21,0.2)'}}>
              <span className="text-[#F5B642] font-black text-sm w-6">{i+1}</span>
              <span className="text-white font-bold">{p.theme}</span>
              <span className="text-white/40 text-xs ml-auto">— {p.nickname}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <motion.button whileTap={{scale:0.96}}
        onClick={() => post('wordback/jonny-advance', {})}
        disabled={busy}
        className="rounded-xl px-6 py-2 text-sm font-bold text-white/60 transition-all disabled:opacity-40"
        style={{background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.12)'}}>
        Chiudi proposte →
      </motion.button>
    </motion.div>
  );

  // ── setup_jonny_diff ──────────────────────────────────────────────────────────
  if (phase === 'setup_jonny_diff') {
    const themeOptions = proposals.length > 0
      ? proposals.map(p => p.theme)
      : ['Tema libero'];
    const jonnyTheme = selectedJonnyInput || (themeOptions[0] ?? '');

    return (
      <motion.div key="wb-jonny-diff" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}}
        className="flex w-full max-w-xl flex-col items-center gap-6">
        <div className="text-3xl font-black text-white tracking-tight text-center">Configura Johhy</div>

        {/* Proposals to pick or custom */}
        {proposals.length > 0 ? (
          <div className="w-full">
            <div className="text-white/50 text-xs mb-2 text-center">Scegli un tema proposto</div>
            <div className="flex flex-wrap gap-2 justify-center">
              {themeOptions.map(t => (
                <motion.button key={t} whileTap={{scale:0.92}}
                  onClick={() => setSelectedJonnyInput(t)}
                  className="rounded-xl px-4 py-2 text-sm font-bold transition-all"
                  style={{
                    background: jonnyTheme === t ? 'rgba(250,204,21,0.25)' : 'rgba(255,255,255,0.06)',
                    border: `2px solid ${jonnyTheme === t ? '#FACC15' : 'rgba(255,255,255,0.12)'}`,
                    color: jonnyTheme === t ? '#FACC15' : 'rgba(255,255,255,0.7)',
                  }}>
                  {t}
                </motion.button>
              ))}
            </div>
          </div>
        ) : (
          <div className="w-full">
            <div className="text-white/50 text-xs mb-1 text-center">Scrivi il tema</div>
            <input
              className="w-full rounded-xl px-4 py-3 text-white font-bold text-center outline-none"
              style={{background:'rgba(255,255,255,0.08)',border:'2px solid rgba(250,204,21,0.35)'}}
              placeholder="es. Cucina italiana, Anni 80, Sport estremi…"
              value={selectedJonnyInput}
              onChange={e => setSelectedJonnyInput(e.target.value)}
              maxLength={40}
            />
          </div>
        )}

        {/* Difficulty */}
        <div className="flex flex-col items-center gap-2 w-full">
          <div className="text-white/50 text-xs">Difficoltà</div>
          <div className="flex gap-3">
            {(['easy','medium','hard'] as const).map(d => {
              const labels = { easy: '😊 Facile', medium: '😐 Medio', hard: '🔥 Difficile' };
              const colors = { easy: '#34D399', medium: '#60A5FA', hard: '#F87171' };
              return (
                <motion.button key={d} whileTap={{scale:0.92}}
                  onClick={() => setSelectedDiff(d)}
                  className="rounded-xl px-5 py-2 text-sm font-bold transition-all"
                  style={{
                    background: selectedDiff === d ? `${colors[d]}22` : 'rgba(255,255,255,0.06)',
                    border: `2px solid ${selectedDiff === d ? colors[d] : 'rgba(255,255,255,0.12)'}`,
                    color: selectedDiff === d ? colors[d] : 'rgba(255,255,255,0.6)',
                  }}>
                  {labels[d]}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Count */}
        <div className="flex flex-col items-center gap-2">
          <div className="text-white/50 text-xs">Numero di parole</div>
          <div className="flex gap-3">
            {WB_COUNTS.map(c => (
              <motion.button key={c} whileTap={{scale:0.92}}
                onClick={() => setSelectedCount(c)}
                className="w-14 h-14 rounded-xl font-black text-lg transition-all"
                style={{
                  background: selectedCount === c ? '#FACC15' : 'rgba(255,255,255,0.08)',
                  color: selectedCount === c ? '#0f172a' : 'white',
                }}>
                {c}
              </motion.button>
            ))}
          </div>
        </div>

        <motion.button whileHover={{scale:1.03}} whileTap={{scale:0.97}}
          onClick={() => post('wordback/jonny-generate', {
            theme: jonnyTheme,
            difficulty: selectedDiff,
            count: selectedCount,
          })}
          disabled={busy || !jonnyTheme.trim()}
          className="rounded-2xl px-10 py-3 font-black text-lg text-slate-900 transition-all disabled:opacity-40"
          style={{background:'#FACC15'}}>
          {busy ? 'Avvio…' : '🤖 Genera con Johhy →'}
        </motion.button>
      </motion.div>
    );
  }

  // ── setup_jonny_generating ────────────────────────────────────────────────────
  return (
    <motion.div key="wb-generating" initial={{opacity:0}} animate={{opacity:1}}
      className="flex flex-col items-center gap-6 text-center">
      <motion.div
        animate={{scale:[1,1.08,1],rotate:[0,5,-5,0]}}
        transition={{duration:1.2,repeat:Infinity,ease:'easeInOut'}}
        className="text-7xl">🤖</motion.div>
      <div className="text-3xl font-black text-white">Johhy sta creando le parole proibite…</div>
      <div className="text-white/50">
        {selectedJonnyTheme
          ? <>Tema: <span className="text-[#F5B642] font-bold">{selectedJonnyTheme}</span></>
          : 'Generazione in corso…'}
      </div>
      <div className="flex gap-2">
        {[0,1,2].map(i => (
          <motion.div key={i} className="w-3 h-3 rounded-full bg-yellow-300"
            animate={{y:[0,-10,0]}} transition={{duration:0.8,delay:i*0.15,repeat:Infinity}}/>
        ))}
      </div>
    </motion.div>
  );
}

// ── WordBackBookingBoard (TV view during pair-rotation window) ─────────────────

function WordBackBookingBoard({ payload }: { payload: Record<string, unknown> }) {
  const bookingUntil = Number(payload.bookingOpenUntil ?? 0);
  const bookedRoles = (payload.bookedRoles as {
    guesser:   { id: string; nickname: string } | null;
    suggester: { id: string; nickname: string } | null;
  } | null) ?? { guesser: null, suggester: null };
  const bookingError = payload.bookingError as string | undefined;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const iid = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(iid);
  }, []);

  const secsLeft  = Math.max(0, Math.ceil((bookingUntil - now) / 1000));
  const pct       = Math.min(1, secsLeft / 10);

  return (
    <motion.div key="wordback-booking"
      initial={{scale:0.9,opacity:0}} animate={{scale:1,opacity:1}}
      className="flex w-full max-w-2xl flex-col items-center gap-7 text-center">
      <div className="text-6xl">🔄</div>
      <div className="text-display text-4xl font-black text-white">Cambio giocatori!</div>

      {bookingError ? (
        <div className="w-full rounded-2xl px-6 py-5"
          style={{background:'rgba(239,68,68,0.12)',border:'1.5px solid rgba(239,68,68,0.45)',color:'#f87171'}}>
          <div className="text-2xl mb-2">⚠️</div>
          <div className="text-base font-black">{bookingError}</div>
        </div>
      ) : (
        <>
          <div className="text-lg text-white/55">I giocatori si prenotano sul telefono</div>

          {/* Countdown ring */}
          <div className="relative flex h-28 w-28 items-center justify-center rounded-full"
            style={{
              background:`conic-gradient(rgba(167,139,250,0.9) ${pct * 100}%, rgba(255,255,255,0.1) 0)`,
              boxShadow:'0 0 50px rgba(167,139,250,0.35)',
            }}>
            <div className="flex items-center justify-center rounded-full bg-[#0f0f23]"
              style={{width:'5.5rem',height:'5.5rem'}}>
              <span className="text-3xl font-black text-white tabular-nums">{secsLeft}</span>
            </div>
          </div>

          {/* Role slots */}
          <div className="flex gap-4 w-full">
            <div className="flex-1 rounded-2xl px-5 py-6 text-center"
              style={bookedRoles.guesser
                ? {background:'rgba(167,139,250,0.25)',border:'2px solid rgba(167,139,250,0.7)',boxShadow:'0 0 30px rgba(167,139,250,0.3)'}
                : {background:'rgba(255,255,255,0.04)',border:'2px dashed rgba(167,139,250,0.3)'}}>
              <div className="text-xs font-black uppercase tracking-widest mb-3"
                style={{color:'rgba(167,139,250,0.8)'}}>🙈 INDOVINO</div>
              {bookedRoles.guesser
                ? <div className="text-2xl font-black text-white">{bookedRoles.guesser.nickname}</div>
                : <div className="text-sm text-white/30 italic">— in attesa —</div>
              }
            </div>
            <div className="flex-1 rounded-2xl px-5 py-6 text-center"
              style={bookedRoles.suggester
                ? {background:'rgba(34,211,238,0.25)',border:'2px solid rgba(34,211,238,0.7)',boxShadow:'0 0 30px rgba(34,211,238,0.3)'}
                : {background:'rgba(255,255,255,0.04)',border:'2px dashed rgba(34,211,238,0.3)'}}>
              <div className="text-xs font-black uppercase tracking-widest mb-3"
                style={{color:'rgba(34,211,238,0.8)'}}>💬 SUGGERITORE</div>
              {bookedRoles.suggester
                ? <div className="text-2xl font-black text-white">{bookedRoles.suggester.nickname}</div>
                : <div className="text-sm text-white/30 italic">— in attesa —</div>
              }
            </div>
          </div>

          {secsLeft <= 0 && (
            <div className="text-white/40 text-sm italic">Scelta casuale in corso…</div>
          )}
        </>
      )}
    </motion.div>
  );
}

// ── WordBackBoard ─────────────────────────────────────────────────────────────

function WordBackBoard({ payload, players, onScore, onReveal, tabooAlarm, sessionId, timeoutOverlay, wrongOverlay }: {
  payload: Record<string,unknown>;
  players: HomePlayer[];
  onScore: (pid: string, pts: number) => Promise<void>;
  onReveal: () => void;
  tabooAlarm: TabooAlarmEvent | null;
  sessionId: string;
  timeoutOverlay?: { reason: string; guesserNickname: string; word: string; bonusNicknames: string[]; bonusPoints: number } | null;
  wrongOverlay?: { guesserNickname: string; wrongAttempts: number; remainingAttempts: number } | null;
}) {
  const [awarded, setAwarded] = useState<string|null>(null);
  const [autoAwarded, setAutoAwarded] = useState(false);
  const pts = Number(payload.points ?? 150);
  const guesserId = String(payload.guesserId ?? '');
  const suggesterId = String(payload.suggesterId ?? '');
  const word = String(payload.word ?? '');
  const tabooWords = (payload.tabooWords as string[] | undefined) ?? [];
  const guesser = players.find(p => p.id === guesserId);
  const suggester = players.find(p => p.id === suggesterId);

  // Timer ref — prevents duplicate timers if home:wordback_correct fires more than once
  const overlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Listen for server-confirmed correct answer (server already awarded scores)
  const { on } = useHomeSocket(sessionId);
  const [correctData, setCorrectData] = useState<{ guesserNickname: string; word: string } | null>(null);
  useEffect(() => {
    const unsub = on<{ guesserId: string; guesserNickname?: string; word?: string; pts: number }>('home:wordback_correct', (d) => {
      if (autoAwarded || awarded) return;
      _log('[WordBackCorrect] correct received — TV overlay shown');
      setAutoAwarded(true);
      setCorrectData({ guesserNickname: d.guesserNickname ?? '', word: d.word ?? word });

      // Guard: cancel any previous timer (duplicate event protection)
      if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);

      // Auto-clear overlay after 2 s, then hand off to host (next-round button)
      overlayTimerRef.current = setTimeout(() => {
        _log('[WordBackCorrect] TV overlay cleared — returning to board');
        setAutoAwarded(false);
        setCorrectData(null);
        onReveal(); // stops the round timer, transitions host view
      }, 2000);
    });
    // Booking phase — delegate to dedicated component (hooks already called above)
    if (String(payload.mode ?? '') === 'home-wordback-booking') {
      unsub();
    }
    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAwarded, awarded, word]);

  // Cleanup overlay timer on unmount to avoid state-update-after-unmount warnings
  useEffect(() => () => { if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current); }, []);

  // ── Countdown visibile (prima invisibile a tutti): autoritativo da roundEndsAt ──
  const wbTimeLimit = Number(payload.timeLimit ?? 90);
  const [wbSecs, setWbSecs] = useState<number | null>(null);
  useEffect(() => {
    if (String(payload.mode ?? '') !== 'home-wordback') { setWbSecs(null); return; }
    const endIso = payload.roundEndsAt as string | undefined;
    const startIso = payload.roundStartedAt as string | undefined;
    const endMs = endIso ? new Date(endIso).getTime()
      : startIso ? new Date(startIso).getTime() + wbTimeLimit * 1000 : null;
    if (!endMs) { setWbSecs(null); return; }
    const tick = () => setWbSecs(Math.max(0, Math.ceil((endMs - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [payload.mode, payload.roundEndsAt, payload.roundStartedAt, wbTimeLimit]);

  // Booking phase dispatches to its own component (after all hooks are called)
  if (String(payload.mode ?? '') === 'home-wordback-booking') {
    return <WordBackBookingBoard payload={payload} />;
  }

  return (
    <motion.div key={String(payload.roundIndex)} initial={{scale:0.9,opacity:0}} animate={{scale:1,opacity:1}}
      className="flex w-full max-w-2xl flex-col items-center gap-6 text-center">

      {/* Taboo alarm overlay */}
      <AnimatePresence>
        {tabooAlarm && (
          <motion.div key={tabooAlarm.timestamp}
            initial={{opacity:0,scale:0.7}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:0.8}}
            transition={{type:'spring',stiffness:400,damping:25}}
            className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
            <div className="rounded-3xl px-14 py-10 text-center"
              style={{background:'rgba(239,68,68,0.95)',border:'3px solid rgba(255,120,120,0.9)',boxShadow:'0 0 100px rgba(239,68,68,0.9)',backdropFilter:'blur(12px)'}}>
              <div className="text-7xl mb-4">🚨</div>
              <div className="text-5xl font-black text-white tracking-tight">ALLARME TABOO!</div>
              <div className="text-2xl text-white/85 mt-3">premuto da <span className="font-black">{tabooAlarm.nickname}</span></div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Auto-correct success overlay */}
      <AnimatePresence>
        {autoAwarded && (
          <motion.div initial={{opacity:0,scale:0.7}} animate={{opacity:1,scale:1}} exit={{opacity:0}}
            className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
            <div className="rounded-3xl px-14 py-10 text-center"
              style={{background:'rgba(34,197,94,0.95)',border:'3px solid rgba(74,222,128,0.9)',boxShadow:'0 0 100px rgba(34,197,94,0.9)',backdropFilter:'blur(12px)'}}>
              <div className="text-7xl mb-4">✅</div>
              <div className="text-5xl font-black text-white tracking-tight">RISPOSTA CORRETTA!</div>
              {correctData?.guesserNickname && (
                <div className="text-2xl text-white/85 mt-3 font-bold">{correctData.guesserNickname} ha indovinato:</div>
              )}
              <div className="text-display text-4xl font-black mt-2" style={{color:'#4ade80',textShadow:'0 0 30px rgba(74,222,128,0.7)'}}>
                {(correctData?.word ?? word).toUpperCase()}
              </div>
              <div className="text-lg text-white/60 mt-2">+{pts} a entrambi i giocatori</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Wrong-answer TV overlay — flashes briefly (2.5 s, auto-dismissed in parent) */}
      <AnimatePresence>
        {wrongOverlay && (
          <motion.div initial={{opacity:0,scale:0.7}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:0.9}}
            transition={{type:'spring',stiffness:380,damping:28}}
            className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
            <div className="rounded-3xl px-14 py-10 text-center"
              style={{background:'rgba(239,68,68,0.95)',border:'3px solid rgba(255,100,100,0.9)',boxShadow:'0 0 100px rgba(239,68,68,0.9)',backdropFilter:'blur(12px)'}}>
              <div className="text-7xl mb-4">❌</div>
              <div className="text-5xl font-black text-white tracking-tight">RISPOSTA SBAGLIATA</div>
              <div className="text-2xl text-white/85 mt-3">-50 a <span className="font-black">{wrongOverlay.guesserNickname}</span></div>
              <div className="mt-4 text-xl font-bold"
                style={{color: wrongOverlay.remainingAttempts <= 1 ? 'rgba(251,146,60,1)' : 'rgba(255,255,255,0.7)'}}>
                Tentativi rimasti: {wrongOverlay.remainingAttempts}
                {wrongOverlay.remainingAttempts === 1 && ' — ULTIMO TENTATIVO!'}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Timeout / 3-wrong TV overlay — stays until next round */}
      <AnimatePresence>
        {timeoutOverlay && (
          <motion.div initial={{opacity:0,scale:0.7}} animate={{opacity:1,scale:1}} exit={{opacity:0}}
            className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
            <div className="rounded-3xl px-14 py-10 text-center"
              style={{background:'rgba(30,10,60,0.97)',border:'3px solid rgba(239,68,68,0.7)',boxShadow:'0 0 100px rgba(239,68,68,0.6)',backdropFilter:'blur(12px)'}}>
              <div className="text-7xl mb-4">⏰</div>
              <div className="text-5xl font-black tracking-tight" style={{color:'#f87171'}}>
                {timeoutOverlay.reason === 'too_many_wrong_answers' ? 'PAROLA PERSA' : 'TEMPO SCADUTO'}
              </div>
              {timeoutOverlay.reason === 'too_many_wrong_answers' && (
                <div className="text-2xl text-white/75 mt-3">Troppi errori di <span className="font-black text-white">{timeoutOverlay.guesserNickname}</span></div>
              )}
              {timeoutOverlay.bonusNicknames.length > 0 && (
                <div className="mt-5 rounded-2xl px-6 py-4"
                  style={{background:'rgba(34,197,94,0.15)',border:'1px solid rgba(34,197,94,0.4)'}}>
                  <div className="text-lg font-black" style={{color:'#4ade80'}}>+{timeoutOverlay.bonusPoints} agli altri giocatori</div>
                  <div className="text-base text-white/60 mt-1">{timeoutOverlay.bonusNicknames.join(', ')}</div>
                </div>
              )}
              <div className="text-xl text-white/40 mt-5">In attesa del prossimo round…</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top role cards */}
      {(guesser || suggester) && (
        <div className="flex gap-3 w-full">
          {guesser && (
            <div className="flex-1 rounded-2xl px-4 py-3"
              style={{background:'rgba(167,139,250,0.15)',border:'1.5px solid rgba(167,139,250,0.4)'}}>
              <div className="text-sm font-black uppercase tracking-widest mb-1" style={{color:'rgba(167,139,250,0.9)'}}>🙈 INDOVINATORE</div>
              <div className="font-black text-white text-2xl">{guesser.nickname}</div>
            </div>
          )}
          {suggester && (
            <div className="flex-1 rounded-2xl px-4 py-3"
              style={{background:'rgba(34,211,238,0.15)',border:'1.5px solid rgba(34,211,238,0.4)'}}>
              <div className="text-sm font-black uppercase tracking-widest mb-1" style={{color:'rgba(34,211,238,0.9)'}}>💬 SUGGERITORE</div>
              <div className="font-black text-white text-2xl">{suggester.nickname}</div>
            </div>
          )}
        </div>
      )}

      {/* Countdown grande e visibile (prima non lo vedeva nessuno) */}
      {wbSecs !== null && (
        <div className="flex flex-col items-center w-full">
          <div className="tabular-nums font-black leading-none"
            style={{ fontSize: 'clamp(56px, 9vw, 120px)',
              color: wbSecs > wbTimeLimit * 0.5 ? '#4ade80' : wbSecs > wbTimeLimit * 0.25 ? '#facc15' : '#ef4444',
              textShadow: '0 0 40px currentColor' }}>
            {wbSecs}<span className="text-3xl font-black text-white/50 ml-2">s</span>
          </div>
          <div className="h-2.5 w-full max-w-xl rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.1)' }}>
            <div style={{ height: '100%', width: `${Math.max(0, Math.min(100, (wbSecs / (wbTimeLimit || 1)) * 100))}%`,
              background: wbSecs > wbTimeLimit * 0.5 ? '#4ade80' : wbSecs > wbTimeLimit * 0.25 ? '#facc15' : '#ef4444',
              transition: 'width 0.25s linear' }} />
          </div>
        </div>
      )}

      {/* BIG SECRET WORD */}
      <motion.div
        initial={{scale:0.85,opacity:0}} animate={{scale:1,opacity:1}} transition={{delay:0.1,type:'spring',stiffness:260,damping:22}}
        className="w-full rounded-3xl px-8 py-8"
        style={{background:'linear-gradient(135deg,rgba(34,211,238,0.22),rgba(34,211,238,0.08))',border:'2px solid rgba(34,211,238,0.55)',boxShadow:'0 0 60px rgba(34,211,238,0.35)'}}>
        <div className="text-xs font-black uppercase tracking-widest mb-3" style={{color:'rgba(34,211,238,0.6)'}}>
          💬 PAROLA SEGRETA — {String(payload.category ?? '')}
        </div>
        <div className="text-display font-black tracking-wide" style={{fontSize:'clamp(2.5rem,8vw,5rem)',color:'#22D3EE',textShadow:'0 0 50px rgba(34,211,238,0.7)'}}>
          {word || '???'}
        </div>
      </motion.div>

      {/* Taboo words */}
      <div className="w-full rounded-2xl px-6 py-5"
        style={{background:'rgba(239,68,68,0.1)',border:'1.5px solid rgba(239,68,68,0.4)'}}>
        <div className="text-xs font-black uppercase tracking-widest mb-3" style={{color:'rgba(239,68,68,0.9)'}}>
          🚫 PAROLE VIETATE
        </div>
        {tabooWords.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            {tabooWords.map((w, i) => (
              <div key={i} className="text-2xl font-black text-white/90">{i+1}. {w}</div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-white/35 italic">Nessuna parola taboo caricata</div>
        )}
      </div>

      {/* Manual score buttons — host override */}
      <div className="w-full">
        <div className="text-xs font-black uppercase tracking-widest mb-3 text-center" style={{color:'rgba(255,255,255,0.3)'}}>
          Override manuale animatore
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {players.map(p => (
            <button key={p.id} disabled={!!awarded || autoAwarded}
              onClick={async () => {
                setAwarded(p.id);
                await onScore(p.id, p.score + pts);
                onReveal();
              }}
              className="rounded-2xl px-5 py-3 text-sm font-black text-black transition-all disabled:opacity-40"
              style={awarded===p.id
                ? {background:'linear-gradient(135deg,#22D3EE,#0891b2)',boxShadow:'0 0 30px rgba(34,211,238,0.6)'}
                : {background:`linear-gradient(135deg,${p.avatarColor},${p.avatarColor}cc)`}}>
              {p.nickname} {awarded===p.id && '✓'}
            </button>
          ))}
          <button disabled={!!awarded || autoAwarded} onClick={() => { onReveal(); }}
            className="rounded-2xl px-5 py-3 text-sm font-black transition-all"
            style={{background:'rgba(255,255,255,0.07)',border:'1px solid rgba(255,255,255,0.14)',color:'rgba(255,255,255,0.5)'}}>
            Nessuno
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ── KaraokeBoard ──────────────────────────────────────────────────────────────

function KaraokeBoard({ payload, onReveal, players, onScore }: {
  payload: Record<string,unknown>;
  onReveal: () => void;
  players: HomePlayer[];
  onScore: (pid: string, pts: number) => Promise<void>;
}) {
  const [awarded, setAwarded] = useState<string|null>(null);
  const pts = Number(payload.points ?? 150);
  return (
    <motion.div key={String(payload.roundIndex)} initial={{scale:0.9,opacity:0}} animate={{scale:1,opacity:1}}
      className="flex w-full max-w-2xl flex-col items-center gap-7 text-center">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl text-6xl"
        style={{background:'linear-gradient(135deg,rgba(251,146,60,0.35),rgba(251,146,60,0.15))',border:'2px solid rgba(251,146,60,0.55)',boxShadow:'0 0 60px rgba(251,146,60,0.4)'}}>
        🎤
      </div>
      <div className="text-display text-5xl font-black text-white">{String(payload.title??'Karaoke')}</div>
      <div className="text-2xl font-bold" style={{color:'#FB923C'}}>— {String(payload.artist??'')}</div>
      {!!payload.lyricSnippet && (
        <div className="max-w-xl rounded-3xl p-6"
          style={{background:'rgba(251,146,60,0.12)',border:'1px solid rgba(251,146,60,0.4)'}}>
          <div className="text-xs font-black uppercase tracking-widest mb-3" style={{color:'rgba(251,146,60,0.8)'}}>TESTO</div>
          <div className="text-lg text-white/80 italic leading-relaxed whitespace-pre-line">
            "{String(payload.lyricSnippet)}"
          </div>
        </div>
      )}
      <div className="text-base text-white/50">Chi ha cantato meglio? Assegna i punti ({pts}pt):</div>
      <div className="flex flex-wrap justify-center gap-3">
        {players.map(p => (
          <button key={p.id} disabled={!!awarded}
            onClick={async () => { setAwarded(p.id); await onScore(p.id, p.score + pts); onReveal(); }}
            className="rounded-2xl px-5 py-3 text-sm font-black transition-all disabled:opacity-50"
            style={awarded===p.id
              ? {background:'linear-gradient(135deg,#FB923C,#ea580c)',color:'#fff',boxShadow:'0 0 30px rgba(251,146,60,0.6)'}
              : {background:`linear-gradient(135deg,${p.avatarColor},${p.avatarColor}cc)`,color:'#000'}}>
            {p.nickname} {awarded===p.id && '✓'}
          </button>
        ))}
        <button disabled={!!awarded} onClick={() => onReveal()}
          className="rounded-2xl px-5 py-3 text-sm font-black transition-all"
          style={{background:'rgba(255,255,255,0.07)',border:'1px solid rgba(255,255,255,0.14)',color:'rgba(255,255,255,0.5)'}}>
          Nessuno
        </button>
      </div>
    </motion.div>
  );
}

// ── FreestyleBoard ────────────────────────────────────────────────────────────

function FreestyleBoard({ payload, onReveal, players, onScore }: {
  payload: Record<string,unknown>;
  onReveal: () => void;
  players: HomePlayer[];
  onScore: (pid: string, pts: number) => Promise<void>;
}) {
  const [awarded, setAwarded] = useState<string|null>(null);
  const micValidated = Array.isArray(payload.validatedPlayers) ? (payload.validatedPlayers as string[]) : [];
  const pts = Number(payload.points ?? 200);
  const trackIdx = Number(payload.roundIndex ?? 0) % FREESTYLE_TRACKS.length;
  const trackUrl = FREESTYLE_TRACKS[trackIdx] ?? FREESTYLE_TRACKS[0];
  // Countdown autoritativo (roundEndsAt) — prima sul TV c'era solo il timer header
  // non-autoritativo (poteva sfasare col telefono).
  const fsTimeLimit = Number(payload.timeLimit ?? 30);
  const [fsSecs, setFsSecs] = useState<number | null>(null);
  useEffect(() => {
    const endIso = payload.roundEndsAt as string | undefined;
    const startIso = payload.roundStartedAt as string | undefined;
    const endMs = endIso ? new Date(endIso).getTime()
      : startIso ? new Date(startIso).getTime() + fsTimeLimit * 1000 : null;
    if (!endMs || payload.paused) { setFsSecs(null); return; }
    const tick = () => setFsSecs(Math.max(0, Math.ceil((endMs - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [payload.roundEndsAt, payload.roundStartedAt, fsTimeLimit, payload.paused]);
  return (
    <motion.div key={String(payload.roundIndex)} initial={{scale:0.9,opacity:0}} animate={{scale:1,opacity:1}}
      className="flex w-full max-w-2xl flex-col items-center gap-7 text-center">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl text-6xl"
        style={{background:'linear-gradient(135deg,rgba(251,146,60,0.35),rgba(251,146,60,0.15))',border:'2px solid rgba(251,146,60,0.55)',boxShadow:'0 0 60px rgba(251,146,60,0.4)'}}>
        🎙️
      </div>
      <div className="text-xs font-black uppercase tracking-widest" style={{color:'rgba(251,146,60,0.8)'}}>FREESTYLE RAP</div>
      <div className="rounded-3xl px-10 py-6"
        style={{background:'linear-gradient(135deg,rgba(251,146,60,0.2),rgba(251,146,60,0.08))',border:'2px solid rgba(251,146,60,0.55)',boxShadow:'0 0 60px rgba(251,146,60,0.4)'}}>
        <div className="text-display text-7xl font-black" style={{color:'#FB923C',textShadow:'0 0 50px rgba(251,146,60,0.7)'}}>
          {String(payload.word??'Improvvisa!')}
        </div>
      </div>
      {fsSecs !== null ? (
        <div className="tabular-nums font-black leading-none"
          style={{ fontSize: 'clamp(48px, 8vw, 104px)',
            color: fsSecs > fsTimeLimit * 0.5 ? '#4ade80' : fsSecs > fsTimeLimit * 0.25 ? '#facc15' : '#ef4444',
            textShadow: '0 0 40px currentColor' }}>
          {fsSecs}<span className="text-3xl text-white/50 ml-2">s</span>
        </div>
      ) : (
        <div className="text-lg text-white/55">Improvvisa un freestyle su questa parola — {fsTimeLimit} secondi!</div>
      )}
      <AudioPlayer src={trackUrl} label="Avvia base musicale" color="#FB923C"/>
      {/* Chi ha ACCESO IL MICROFONO e rappato davvero (validazione volume/durata lato
          telefono, confermata dal server) → pallino 🎤 verde, così l'host vede chi ha
          performato prima di assegnare il "migliore". */}
      {micValidated.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-bold" style={{color:'#4ade80'}}>
          <span className="text-white/50">🎤 Hanno rappato al microfono:</span>
          {players.filter(p => micValidated.includes(p.id)).map(p => (
            <span key={p.id} className="rounded-full px-3 py-1" style={{background:'rgba(74,222,128,0.14)',border:'1px solid rgba(74,222,128,0.5)'}}>{p.nickname} ✓</span>
          ))}
        </div>
      )}
      <div className="text-base text-white/50">Chi ha rappato meglio? Assegna i punti ({pts}pt):</div>
      <div className="flex flex-wrap justify-center gap-3">
        {players.map(p => (
          <button key={p.id} disabled={!!awarded}
            onClick={async () => { setAwarded(p.id); await onScore(p.id, p.score + pts); onReveal(); }}
            className="rounded-2xl px-5 py-3 text-sm font-black transition-all disabled:opacity-50"
            style={awarded===p.id
              ? {background:'linear-gradient(135deg,#FB923C,#ea580c)',color:'#fff',boxShadow:'0 0 30px rgba(251,146,60,0.6)'}
              : micValidated.includes(p.id)
                ? {background:`linear-gradient(135deg,${p.avatarColor},${p.avatarColor}cc)`,color:'#000',boxShadow:'0 0 0 2px rgba(74,222,128,0.7)'}
                : {background:`linear-gradient(135deg,${p.avatarColor},${p.avatarColor}cc)`,color:'#000'}}>
            {micValidated.includes(p.id) && '🎤 '}{p.nickname} {awarded===p.id && '✓'}
          </button>
        ))}
        <button disabled={!!awarded} onClick={() => onReveal()}
          className="rounded-2xl px-5 py-3 text-sm font-black transition-all"
          style={{background:'rgba(255,255,255,0.07)',border:'1px solid rgba(255,255,255,0.14)',color:'rgba(255,255,255,0.5)'}}>
          Nessuno
        </button>
      </div>
    </motion.div>
  );
}

// ── CoppieBoard ───────────────────────────────────────────────────────────────

interface CoppieCard { id: string; text: string; imageUrl?: string; pairId: number; flipped: boolean; matched: boolean; }

const BASE_URL_COPPIE = (import.meta.env.BASE_URL as string | undefined) ?? '/';

function CoppieBoard({ payload, onNext, sessionId, players }: { payload: Record<string,unknown>; onNext?: () => void; sessionId?: string; players?: HomePlayer[] }) {
  const themePhase = String(payload.themePhase ?? 'playing');
  const cards = (payload.cards as CoppieCard[]) ?? [];
  const matched = Number(payload.matchedPairs ?? 0);
  const total = Number(payload.totalPairs ?? 0);
  const currentTurn = payload.currentTurn as string | null | undefined;
  const turnPlayer = currentTurn ? (players ?? []).find(p => p.id === currentTurn) : null;
  const proposedThemes = (payload.proposedThemes ?? []) as { id: string; text: string; proposedBy: string }[];
  const themeTimerEndsAt = payload.themeTimerEndsAt as string | null;
  const visibilityActiveUntil = Number(payload.visibilityActiveUntil ?? 0);
  const cols = 5;

  const [preview, setPreview] = useState(false);
  const [previewSecs, setPreviewSecs] = useState(0);
  const [themeTimerLeft, setThemeTimerLeft] = useState<number | null>(null);
  const [themeBusy, setThemeBusy] = useState(false);
  const previewTimer = useRef<ReturnType<typeof setInterval>|null>(null);

  // Theme countdown
  const themeAutoSelectedRef = useRef(false);
  useEffect(() => {
    if (themePhase !== 'suggestion' || !themeTimerEndsAt) { setThemeTimerLeft(null); return; }
    themeAutoSelectedRef.current = false; // nuova fase suggerimento → riabilita l'auto-select una volta sola
    const endsAt = new Date(themeTimerEndsAt).getTime();
    const tick = () => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setThemeTimerLeft(left);
      // Auto-select allo scadere UNA sola volta (evita lo spam di POST ad ogni tick;
      // esiste anche la rete server, questo è solo il fallback lato TV).
      if (left <= 0 && sessionId && !themeAutoSelectedRef.current && !payload.paused) {
        themeAutoSelectedRef.current = true;
        void fetch(`/api/home/sessions/${sessionId}/coppie/select-theme`, {
          method: 'POST', credentials: 'include', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({}),
        });
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [themePhase, themeTimerEndsAt, sessionId]);

  // Visibility countdown from server timestamp
  useEffect(() => {
    if (!visibilityActiveUntil || visibilityActiveUntil <= Date.now()) {
      if (preview) setPreview(false);
      return;
    }
    setPreview(true);
    const remaining = visibilityActiveUntil - Date.now();
    setPreviewSecs(Math.ceil(remaining / 1000));
    const id = setInterval(() => {
      const left = Math.max(0, Math.ceil((visibilityActiveUntil - Date.now()) / 1000));
      setPreviewSecs(left);
      if (left <= 0) { clearInterval(id); setPreview(false); }
    }, 500);
    return () => clearInterval(id);
  }, [visibilityActiveUntil]);

  const startPreview = () => {
    if (previewTimer.current) clearInterval(previewTimer.current);
    if (sessionId) {
      void fetch(`/api/home/sessions/${sessionId}/coppie-preview`, {
        method: 'POST', credentials: 'include',
      });
    }
  };

  const selectTheme = async (opts?: { text?: string; setId?: string }) => {
    if (!sessionId || themeBusy) return;
    setThemeBusy(true);
    try {
      const body = opts?.setId ? { setId: opts.setId } : { themeText: opts?.text };
      await fetch(`/api/home/sessions/${sessionId}/coppie/select-theme`, {
        method: 'POST', credentials: 'include', headers: {'Content-Type':'application/json'},
        body: JSON.stringify(body),
      });
    } finally { setThemeBusy(false); }
  };

  useEffect(() => () => { if (previewTimer.current) clearInterval(previewTimer.current); }, []);

  // ── Theme suggestion phase — Quizzone-style grid ───────────────────────────
  if (themePhase === 'suggestion') {
    const CP = '#F472B6';
    const CP_GLOW = 'rgba(244,114,182,0.55)';
    const availableSets = (payload.availableSets as { id: string; name: string; pairCount: number }[] | undefined) ?? [];
    const WORD_THEMES = [
      { id:'animali',    label:'Animali',    emoji:'🦁' },
      { id:'cibo',       label:'Cibo',       emoji:'🍕' },
      { id:'sport',      label:'Sport',      emoji:'⚽' },
      { id:'cinema',     label:'Cinema',     emoji:'🎬' },
      { id:'musica',     label:'Musica',     emoji:'🎵' },
      { id:'città',      label:'Città',      emoji:'🏙️' },
      { id:'natura',     label:'Natura',     emoji:'🌿' },
      { id:'colori',     label:'Colori',     emoji:'🎨' },
      { id:'animazioni', label:'Animazioni', emoji:'✨' },
    ];

    // Build the unified grid: DB sets first (as primary cards), then word themes to fill
    // Show up to 9 items total in the grid
    const setCards = availableSets.map(s => ({
      id: `set:${s.id}`, label: s.name, img: null as string | null,
      onClick: () => selectTheme({ setId: s.id }),
      isPrimary: true,
    }));
    const wordCards = WORD_THEMES.map(t => ({
      id: `word:${t.id}`, label: t.label, img: (t.id === 'città' ? 'citta' : t.id) as string | null,
      onClick: () => selectTheme({ text: t.id }),
      isPrimary: false,
    }));
    // Merge: DB sets shown first, word themes fill the rest of the grid
    const gridCards = [...setCards, ...wordCards].slice(0, 9);

    return (
      <div className="flex flex-col items-center gap-6 w-full max-w-4xl">
        {/* Header + countdown */}
        <div className="flex items-start justify-between w-full">
          <div>
            <div className="text-display text-3xl font-black text-white mb-1">Che tema vuoi per le</div>
            <div className="text-display text-5xl font-black" style={{ color: CP, textShadow: `0 0 40px ${CP_GLOW}` }}>
              COPPIE?
            </div>
          </div>
          {themeTimerLeft !== null && (
            <div className="flex flex-col items-center gap-1 min-w-[80px]">
              <div className="text-5xl font-black tabular-nums leading-none"
                style={{ color: themeTimerLeft <= 5 ? '#ef4444' : CP }}>
                {themeTimerLeft}
              </div>
              <div className="text-[10px] font-bold tracking-widest" style={{ color: CP + '99' }}>SECONDI</div>
              <div className="h-1.5 w-16 rounded-full overflow-hidden mt-1" style={{ background: 'rgba(255,255,255,0.08)' }}>
                <div className="h-full rounded-full transition-all duration-500"
                  style={{ background: CP, width: `${Math.min(100, ((themeTimerLeft ?? 25) / 25) * 100)}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Main theme grid — DB sets (primary) + word themes */}
        <div className="grid grid-cols-3 gap-4 w-full">
          {gridCards.map(card => (
            <button key={card.id} onClick={() => { void card.onClick(); }} disabled={themeBusy}
              className="group relative overflow-hidden rounded-3xl transition-all hover:scale-[1.03] disabled:opacity-50"
              style={{ aspectRatio: '4 / 3', border: `1px solid ${card.isPrimary ? 'rgba(244,114,182,0.6)' : 'rgba(255,255,255,0.1)'}` }}>
              {/* fondo base: foto reale (temi) o gradiente rosa (deck custom DB) */}
              <div className="absolute inset-0" style={{ background: card.img ? 'linear-gradient(135deg,#2a1b2a,#15121f)' : 'linear-gradient(135deg,#f472b6,#be185d)' }} />
              {card.img && (
                <img src={`${import.meta.env.BASE_URL}quiz-temi/${card.img}.jpg`} alt=""
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
              )}
              <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.28) 48%, rgba(0,0,0,0.05) 100%)' }} />
              <div className="absolute left-4 right-4 bottom-3 text-left text-lg font-black text-white leading-tight"
                style={{ textShadow: '0 2px 10px rgba(0,0,0,0.65)' }}>{card.label}</div>
              {card.isPrimary && (
                <span className="absolute top-3 right-3 text-[10px] font-black px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(0,0,0,0.55)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)' }}>DECK PRONTO</span>
              )}
            </button>
          ))}
        </div>

        {/* Player-proposed themes */}
        {proposedThemes.length > 0 && (
          <div className="flex flex-col gap-2 w-full">
            <div className="text-[11px] font-bold tracking-widest" style={{ color: 'rgba(255,255,255,0.35)' }}>
              PROPOSTE DEI GIOCATORI
            </div>
            <div className="flex flex-wrap gap-2">
              {proposedThemes.map(t => (
                <button key={t.id} onClick={() => void selectTheme({ text: t.text })} disabled={themeBusy}
                  className="rounded-xl px-4 py-2 text-sm font-black transition-all hover:scale-105 disabled:opacity-50"
                  style={{ background: 'rgba(244,114,182,0.18)', border: '2px solid rgba(244,114,182,0.5)', color: CP }}>
                  {t.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* GENERA button */}
        <button onClick={() => void selectTheme()} disabled={themeBusy}
          className="w-full rounded-2xl py-4 text-lg font-black transition-all hover:scale-[1.02] disabled:opacity-40"
          style={{
            background: `linear-gradient(135deg, rgba(244,114,182,0.25), rgba(244,114,182,0.1))`,
            border: `2px solid rgba(244,114,182,0.55)`,
            color: CP,
            boxShadow: `0 0 30px rgba(244,114,182,0.2)`,
          }}>
          {themeBusy ? 'Caricamento…' : 'GENERA — Tema Casuale'}
        </button>
      </div>
    );
  }

  // Loading guard: theme selected but cards not yet built (transient server state)
  if (cards.length === 0) return (
    <div className="flex flex-col items-center gap-7 text-center">
      <motion.div animate={{ scale: [1,1.08,1], opacity: [0.7,1,0.7] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.8 }}
        className="text-8xl">💞</motion.div>
      <div className="text-display text-3xl font-black text-white">Johhy sta creando</div>
      <div className="text-display text-4xl font-black" style={{ color: '#F472B6' }}>gli abbinamenti…</div>
      <div className="flex gap-2 mt-2">
        {[0,1,2,3,4].map(i => (
          <motion.div key={i} className="h-3 w-3 rounded-full" style={{ background: '#F472B6' }}
            animate={{ y: [0,-10,0] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 0.8, delay: i*0.15 }} />
        ))}
      </div>
    </div>
  );

  // Card width: 5 columns fixed
  // Carte QUADRATE e grandi: non tagliano teste/facce come le vecchie rettangolari.
  // Dimensione limitata sia per larghezza (5 colonne) sia per altezza (4 righe).
  const cardW = `clamp(130px, min(${Math.floor(88 / cols)}vw, 20vh), 250px)`;
  const cardH = cardW;

  return (
    <div className="flex w-full max-w-6xl flex-col items-center gap-4">
      <div className="flex items-center gap-4 flex-wrap justify-center">
        <div className="text-display text-3xl font-black" style={{color:'#F472B6'}}>
          {String(payload.selectedTheme ?? payload.category ?? 'Coppie')}
        </div>
        <div className="rounded-full px-5 py-1.5 text-base font-black"
          style={{background:'rgba(244,114,182,0.18)',color:'#F472B6',border:'1px solid rgba(244,114,182,0.45)'}}>
          {matched}/{total} coppie
        </div>
        {turnPlayer && (
          <motion.div key={turnPlayer.id} initial={{ scale: 0.9, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }}
            className="flex items-center gap-2 rounded-full px-5 py-1.5 text-base font-black"
            style={{ background: `${turnPlayer.avatarColor}22`, border: `2px solid ${turnPlayer.avatarColor}`, color: '#fff' }}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-black" style={{ background: turnPlayer.avatarColor, color: '#0a0015' }}>
              {turnPlayer.nickname[0]?.toUpperCase()}
            </span>
            Tocca a {turnPlayer.nickname}
          </motion.div>
        )}
        {!preview && matched < total && (
          <button onClick={startPreview}
            className="flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-black"
            style={{background:'rgba(244,114,182,0.12)',border:'1px solid rgba(244,114,182,0.4)',color:'#F472B6'}}>
            👁 Attiva visibilità 10 secondi
          </button>
        )}
        {preview && (
          <div className="rounded-full px-4 py-1.5 text-sm font-black"
            style={{background:'rgba(244,114,182,0.25)',border:'1px solid rgba(244,114,182,0.6)',color:'#F472B6'}}>
            👁 Visibili {previewSecs}s…
          </div>
        )}
      </div>
      <div className="grid gap-3" style={{
        gridTemplateColumns: `repeat(${cols}, ${cardW})`,
        justifyContent: 'center',
      }}>
        {cards.map(card => {
          const showFace = card.matched || card.flipped || preview;
          return (
            <div key={card.id}
              className="relative overflow-hidden rounded-2xl"
              style={{
                width: cardW, height: cardH,
                ...(card.matched
                  ? {background:'linear-gradient(135deg,#22c55e,#16a34a)',border:'3px solid #4ade80',boxShadow:'0 0 30px rgba(34,197,94,0.5)'}
                  : showFace
                  ? {background:'linear-gradient(135deg,#F472B6,#ec4899)',border:'3px solid #F472B6',boxShadow:'0 0 35px rgba(244,114,182,0.6)'}
                  : {background:'rgba(255,255,255,0.06)',border:'3px solid rgba(244,114,182,0.35)'}),
              }}>
              {showFace ? (
                card.imageUrl ? (
                  <>
                    <img src={card.imageUrl} alt={card.text}
                      className="absolute inset-0 h-full w-full object-cover"
                      style={{borderRadius:'inherit', objectPosition:'center 22%'}}/>
                    {/* text label overlay for image cards when matched */}
                    {card.matched && (
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center px-2 py-1"
                        style={{background:'rgba(0,0,0,0.55)',backdropFilter:'blur(2px)'}}>
                        <span className="text-center font-black text-white leading-tight"
                          style={{fontSize:'clamp(0.75rem,1.4vw,1.1rem)'}}>{card.text}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-3">
                    <span className="text-center font-black text-white leading-tight"
                      style={{fontSize:'clamp(1rem,2.2vw,1.8rem)'}}>{card.text}</span>
                  </div>
                )
              ) : (
                card.imageUrl
                  ? <img src={card.imageUrl} alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                      style={{borderRadius:'inherit',filter:'blur(14px)',opacity:0.1}}/>
                  : null
              )}
              {!showFace && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span style={{fontSize:'clamp(2rem,4vw,3.5rem)',opacity:0.3,color:'#F472B6'}}>?</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {matched >= total && total > 0 && (
        <motion.button initial={{scale:0}} animate={{scale:1}} transition={{type:'spring'}}
          onClick={onNext}
          className="flex items-center gap-3 rounded-2xl px-10 py-5 text-xl font-black text-black"
          style={{background:'linear-gradient(135deg,#F5B642,#FF8C00)',boxShadow:'0 0 50px #F5B64255'}}>
          <Trophy className="h-6 w-6"/> Tutte le coppie! Avanti
        </motion.button>
      )}
    </div>
  );
}

// ── KaraokeLiveBoard (v3 — TV / proiettore) ────────────────────────────────

const KK = '#FB923C';
const KK2 = '#ea580c';
// Identità "palco elettrico" (schermate SENZA video: coda, voto, premi).
const K_MAG = '#FF2EA6';   // neon magenta
const K_CYAN = '#27E7FF';  // neon ciano
const K_GOLD = '#F5C877';  // spot oro
const K_PALCO_BG = `${(import.meta.env.BASE_URL as string) ?? '/'}karaoke/palco-bg.png`.replace(/([^:])\/\//g, '$1/');
const apiFetch = (path: string, body?: unknown) =>
  fetch(`${(import.meta.env.BASE_URL as string) ?? '/'}api${path}`.replace(/\/\//g,'/'),
    { method: body !== undefined ? 'POST' : 'GET', credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined });

function KaraokeLiveBoard({ sessionId, state, players }: {
  sessionId: string;
  state: KaraokeHomeState;
  players: HomePlayer[];
}) {
  const { on } = useEventSocket(null);
  // Karaoke ha i suoi video/basi: dissolvi la musica di fondo per tutta la fase
  // e ferma la voce di Johhy (non deve sovrapporsi al karaoke).
  useEffect(() => { JonnyVoice.stop(); AudioManager.duck(); return () => AudioManager.unduck(); }, []);
  const [liveState, setLiveState] = useState<KaraokeHomeState>(state);
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const emojiCtr = useRef(0);
  const [remaining, setRemaining] = useState(0);
  const [votingCountdown, setVotingCountdown] = useState(30);
  const votingTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Dedication intro
  const [dedicationIntro, setDedicationIntro] = useState(false);
  const lastDedicationItemId = useRef<string | null>(null);
  // Awards carousel
  const [awardsPhase, setAwardsPhase] = useState(false);
  const [awardsIdx, setAwardsIdx] = useState(0);
  // ── Backstage preload engine ──────────────────────────────────────────────
  const slotARef = useRef<HTMLIFrameElement>(null);
  const slotBRef = useRef<HTMLIFrameElement>(null);
  const [slotAVideoId, setSlotAVideoId] = useState<string | null>(null);
  const [slotBVideoId, setSlotBVideoId] = useState<string | null>(null);
  const [liveSlot, setLiveSlot] = useState<'A' | 'B'>('A');
  const [backstageStatus, setBackstageStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [backstageReadyVideoId, setBackstageReadyVideoId] = useState<string | null>(null);
  // YouTube player error tracking
  const [videoError, setVideoError] = useState<{ videoId: string; title: string; errorCode: number } | null>(null);
  // Ricarica manuale del video live (per errori YouTube che non fanno scattare l'overlay).
  const [reloadNonce, setReloadNonce] = useState(0);
  const boostLiveVolume = useCallback(() => {
    const ref = liveSlotRef.current === 'A' ? slotARef : slotBRef;
    const cmd = (f: string, a: unknown = '') => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: f, args: a }), '*');
    const go = () => { cmd('unMute'); cmd('setVolume', [100]); cmd('playVideo'); };
    setTimeout(go, 800); setTimeout(go, 1600);
  }, []);
  const retryLiveVideo = useCallback(() => {
    setVideoError(null);
    setReloadNonce(n => n + 1); // rimonta gli iframe → ricarica il brano
    boostLiveVolume();
  }, [boostLiveVolume]);
  // Refs for stable closures (avoid stale state in listeners)
  const liveStateRef = useRef<KaraokeHomeState>(state);
  const liveSlotRef = useRef<'A' | 'B'>('A');
  const slotAVideoIdRef = useRef<string | null>(null);
  const slotBVideoIdRef = useRef<string | null>(null);
  const backstageStatusRef = useRef<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const prevCurrentItemIdRef = useRef<string | null>(null);

  // Sync incoming state from parent or socket
  useEffect(() => { setLiveState(state); }, [state]);
  useEffect(() => {
    const u1 = on<{ state: KaraokeHomeState }>('home:karaoke_state', ({ state: s }) => { setLiveState(s); liveStateRef.current = s; });
    const u2 = on<{ emoji: string }>('home:karaoke_reaction', ({ emoji }) => {
      const id = emojiCtr.current++;
      setFloatingEmojis(prev => [...prev.slice(-12), { id, emoji, x: Math.random() * 80 + 10 }]);
      setTimeout(() => setFloatingEmojis(prev => prev.filter(e => e.id !== id)), 3000);
    });
    return () => { u1(); u2(); };
  }, [on]);

  // Session timer
  useEffect(() => {
    const tick = () => setRemaining(remainingSessionSeconds(liveState));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [liveState.sessionEndAt]);

  // Dedication intro: show 4s card when a new song starts with a dedication
  useEffect(() => {
    const item = liveState.queue.find(q => q.id === liveState.currentQueueItemId);
    if (liveState.karaokePhase === 'playing' && item?.dedicationTargetNickname && item.id !== lastDedicationItemId.current) {
      lastDedicationItemId.current = item.id;
      setDedicationIntro(true);
      const t = setTimeout(() => setDedicationIntro(false), 4000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [liveState.currentQueueItemId, liveState.karaokePhase, liveState.queue]);

  // Awards carousel: auto-advance every 2.5s
  useEffect(() => {
    if (!awardsPhase) return;
    const awards = computeAwards(liveState.results);
    if (awardsIdx >= awards.length) return;
    const t = setTimeout(() => setAwardsIdx(i => i + 1), 2500);
    return () => clearTimeout(t);
  }, [awardsPhase, awardsIdx, liveState.results]);

  // Voting countdown (30s)
  useEffect(() => {
    if (liveState.karaokePhase === 'voting') {
      setVotingCountdown(30);
      votingTimer.current = setInterval(() => setVotingCountdown(p => Math.max(0, p - 1)), 1000);
    } else {
      if (votingTimer.current) clearInterval(votingTimer.current);
    }
    return () => { if (votingTimer.current) clearInterval(votingTimer.current); };
  }, [liveState.karaokePhase]);


  // ── Keep refs in sync with state ─────────────────────────────────────────
  useEffect(() => { liveSlotRef.current = liveSlot; }, [liveSlot]);
  useEffect(() => { slotAVideoIdRef.current = slotAVideoId; }, [slotAVideoId]);
  useEffect(() => { slotBVideoIdRef.current = slotBVideoId; }, [slotBVideoId]);
  useEffect(() => { backstageStatusRef.current = backstageStatus; }, [backstageStatus]);

  // ── YouTube postMessage listener — detect backstage readiness + errors ────
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data as string) as { event?: string; info?: unknown };
        const isSlotA = e.source === slotARef.current?.contentWindow;
        const isSlotB = e.source === slotBRef.current?.contentWindow;
        const isLive = (isSlotA && liveSlotRef.current === 'A') || (isSlotB && liveSlotRef.current === 'B');

        // ── Error detection ──────────────────────────────────────────────────
        if (data.event === 'onError' && isLive) {
          const errorCode = typeof data.info === 'number' ? data.info : -1;
          const liveVid = liveSlotRef.current === 'A' ? slotAVideoIdRef.current : slotBVideoIdRef.current;
          const queue = liveStateRef.current?.queue ?? [];
          const item = queue.find(q => q.videoId === liveVid);
          _log(`[KARAOKE_PLAYER_ERROR] videoId=${liveVid ?? '?'} title="${item?.title ?? '?'}" errorCode=${errorCode} embedUrl=https://www.youtube-nocookie.com/embed/${liveVid ?? '?'}`);
          setVideoError({ videoId: liveVid ?? '', title: item?.title ?? '', errorCode });
          return;
        }

        if (data.event !== 'onStateChange') return;
        const ytState = typeof data.info === 'number' ? data.info : -99;
        const isBackstage = (isSlotA && liveSlotRef.current === 'B') || (isSlotB && liveSlotRef.current === 'A');
        if (!isBackstage) return;
        const vid = liveSlotRef.current === 'B' ? slotAVideoIdRef.current : slotBVideoIdRef.current;
        if (ytState === 1 || ytState === 5) {
          if (backstageStatusRef.current !== 'ready') {
            _log(`[KARAOKE_BACKSTAGE] ready | videoId=${vid ?? '?'}`);
            setBackstageStatus('ready');
            backstageStatusRef.current = 'ready';
            setBackstageReadyVideoId(vid);
            if (vid) void apiFetch(`/home/sessions/${sessionId}/karaoke/backstage-status`, { nextVideoId: vid, status: 'ready' });
          }
        } else if (ytState === 3) {
          _log(`[KARAOKE_BACKSTAGE] buffering | videoId=${vid ?? '?'}`);
          if (backstageStatusRef.current === 'idle') {
            setBackstageStatus('loading');
            backstageStatusRef.current = 'loading';
          }
        }
      } catch { /* ignore non-JSON */ }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // ── Slot manager — swap or load when current song changes ─────────────────
  useEffect(() => {
    if (liveState.karaokePhase !== 'playing' || !liveState.currentQueueItemId) return;
    setVideoError(null); // clear any previous error when song changes
    const queue = liveState.queue ?? [];
    const currentItem = queue.find(q => q.id === liveState.currentQueueItemId);
    if (!currentItem) return;
    if (prevCurrentItemIdRef.current === currentItem.id) return;
    prevCurrentItemIdRef.current = currentItem.id;

    const vid = currentItem.videoId;
    const waitingQ = queue.filter(q => q.status === 'queued')
      .sort((a, b) => (a.estimatedStartAt ?? '').localeCompare(b.estimatedStartAt ?? ''));
    const nextVid = waitingQ[0]?.videoId ?? null;
    const curLive = liveSlotRef.current;
    const backstageVid = curLive === 'A' ? slotBVideoIdRef.current : slotAVideoIdRef.current;
    const liveIframeRef  = curLive === 'A' ? slotARef : slotBRef;
    const bkstIframeRef  = curLive === 'A' ? slotBRef : slotARef;

    const ytCmd = (ref: React.RefObject<HTMLIFrameElement | null>, func: string, args: unknown = '') =>
      ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    // Alza il volume al massimo e togli il mute (YouTube ricorda l'ultimo volume basso).
    // Ripetuto perché l'iframe può non essere pronto al primo comando.
    const ytFullVolume = (ref: React.RefObject<HTMLIFrameElement | null>) => {
      const boost = () => { ytCmd(ref, 'unMute'); ytCmd(ref, 'setVolume', [100]); };
      boost(); setTimeout(boost, 300); setTimeout(boost, 1000);
    };

    if (backstageVid === vid && backstageStatusRef.current === 'ready') {
      // ── INSTANT SWAP ────────────────────────────────────────────────────
      _log(`[KARAOKE_BACKSTAGE] live swap | in=${vid}`);
      ytFullVolume(bkstIframeRef);
      ytCmd(liveIframeRef, 'mute');
      const newLive = curLive === 'A' ? 'B' : 'A';
      setLiveSlot(newLive);
      liveSlotRef.current = newLive;
      setBackstageStatus('idle');
      backstageStatusRef.current = 'idle';
      setBackstageReadyVideoId(null);
      // Reload old live slot (new backstage) with next video
      if (nextVid) {
        if (curLive === 'A') { setSlotAVideoId(nextVid); slotAVideoIdRef.current = nextVid; }
        else                  { setSlotBVideoId(nextVid); slotBVideoIdRef.current = nextVid; }
        setBackstageStatus('loading');
        backstageStatusRef.current = 'loading';
        _log(`[KARAOKE_BACKSTAGE] preload start | videoId=${nextVid}`);
        void apiFetch(`/home/sessions/${sessionId}/karaoke/backstage-status`, { nextVideoId: nextVid, status: 'loading' });
      }
    } else {
      // ── NORMAL LOAD (fallback — no ready preload) ─────────────────────
      _log(`[KARAOKE_BACKSTAGE] preload missed — loading normally | videoId=${vid}`);
      if (curLive === 'A') { setSlotAVideoId(vid); slotAVideoIdRef.current = vid; }
      else                  { setSlotBVideoId(vid); slotBVideoIdRef.current = vid; }
      // Unmute + volume al massimo dopo un breve init
      setTimeout(() => ytFullVolume(liveIframeRef), 900);
      // Preload next in backstage
      if (nextVid) {
        if (curLive === 'A') { setSlotBVideoId(nextVid); slotBVideoIdRef.current = nextVid; }
        else                  { setSlotAVideoId(nextVid); slotAVideoIdRef.current = nextVid; }
        setBackstageStatus('loading');
        backstageStatusRef.current = 'loading';
        _log(`[KARAOKE_BACKSTAGE] preload start | videoId=${nextVid}`);
        void apiFetch(`/home/sessions/${sessionId}/karaoke/backstage-status`, { nextVideoId: nextVid, status: 'loading' });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState.karaokePhase, liveState.currentQueueItemId]);

  const post = useCallback(async (path: string, body?: unknown) => {
    await apiFetch(`/home/sessions/${sessionId}${path}`, body ?? {});
  }, [sessionId]);

  // A zero la votazione si chiude da sola (prima restava in "voting" finché
  // l'host non premeva il pulsante; il server dopo 30s rifiuta già i voti).
  // Si chiude solo dopo aver visto il conto alla rovescia partire (>0) in QUESTA
  // votazione: appena entrati in "voting" il valore può essere ancora lo 0 della precedente.
  const votoChiusoRef = useRef(false);
  const contoPartitoRef = useRef(false);
  useEffect(() => {
    if (liveState.karaokePhase !== 'voting') { votoChiusoRef.current = false; contoPartitoRef.current = false; return; }
    if (votingCountdown > 0) { contoPartitoRef.current = true; return; }
    if (contoPartitoRef.current && !votoChiusoRef.current) {
      votoChiusoRef.current = true;
      void post('/karaoke/end-voting');
    }
  }, [votingCountdown, liveState.karaokePhase, post]);

  const s = liveState;
  const queue = s.queue ?? [];
  const currentItem = queue.find(q => q.id === s.currentQueueItemId);
  const waitingQueue = queue.filter(q => q.status === 'queued').sort((a, b) =>
    (a.estimatedStartAt ?? '').localeCompare(b.estimatedStartAt ?? ''));
  const sortedResults = [...(s.results ?? [])].sort((a, b) => b.score - a.score);

  // ── Mode select ──────────────────────────────────────────────────────────
  if (s.subMode === 'mode_select') {
    return (
      <div className="flex flex-col items-center justify-center gap-8 text-center h-full">
        <div className="text-6xl">🎤</div>
        <div className="text-display text-5xl font-black text-white">Scegli la modalità</div>
        <div className="flex flex-col gap-4 w-full max-w-sm">
          {([
            ['karaoke-live', '🎤 Karaoke Live', 'Coda aperta per tutta la serata'],
            ['freestyle', '🎙️ Freestyle Battle', 'Rap battle con parole casuali'],
            ['mixed', '🎭 Mixed Mode', 'Karaoke + Freestyle libero'],
          ] as const).map(([mode, label, sub]) => (
            <button key={mode} onClick={() => void post('/karaoke/set-mode', { mode })}
              className="rounded-2xl px-8 py-5 text-left font-black transition-all hover:scale-[1.02]"
              style={{ background: `linear-gradient(135deg,${KK}22,${KK}10)`, border: `2px solid ${KK}55`, color: '#fff' }}>
              <div className="text-xl">{label}</div>
              <div className="text-sm mt-1" style={{ color: `${KK}cc` }}>{sub}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── Duration select ──────────────────────────────────────────────────────
  if ((s.subMode === 'karaoke-live' || s.subMode === 'mixed') && s.karaokePhase === 'duration_select') {
    return (
      <div className="flex flex-col items-center justify-center gap-8 text-center h-full">
        <div className="text-6xl">⏱️</div>
        <div className="text-display text-4xl font-black text-white">Durata della serata karaoke</div>
        <div className="grid grid-cols-3 gap-3 w-full max-w-lg">
          {DURATION_OPTIONS.map(m => (
            <button key={m} onClick={() => void post('/karaoke/set-duration', { minutes: m })}
              className="rounded-2xl py-5 font-black text-2xl transition-all hover:scale-105"
              style={{ background: `linear-gradient(135deg,${KK}30,${KK}15)`, border: `2px solid ${KK}55`, color: '#fff' }}>
              {m < 60 ? `${m}min` : `${m/60}h`}
            </button>
          ))}
        </div>
        {s.subMode === 'mixed' && s.freestylePhase === 'idle' && (
          <button onClick={() => void post('/karaoke/mixed/freestyle')}
            className="mt-2 text-sm rounded-xl px-5 py-2 font-bold"
            style={{ background: `${KK}15`, border: `1px solid ${KK}40`, color: `${KK}cc` }}>
            → Vai direttamente a Freestyle Battle
          </button>
        )}
      </div>
    );
  }

  // ── Freestyle mode ───────────────────────────────────────────────────────
  if (s.subMode === 'freestyle' || (s.freestylePhase !== 'idle' && s.subMode === 'mixed')) {
    return <FreestyleBattleBoard sessionId={sessionId} state={s} post={post} />;
  }

  // ── Modo MISTO: dalla coda karaoke si passa al freestyle (e poi si torna qui) ──
  const freestyleInCoda = (s.freestyleBookings ?? []).filter(b => b.status === 'waiting').length;
  const barraMista = s.subMode === 'mixed' && s.freestylePhase === 'idle' ? (
    <button onClick={() => void post('/karaoke/mixed/freestyle')}
      className="fixed bottom-4 right-4 z-40 rounded-2xl px-5 py-3 font-black text-black"
      style={{ background: 'linear-gradient(135deg,#f59e0b,#d97706)', boxShadow: '0 0 24px #f59e0b55' }}>
      🎙️ Freestyle{freestyleInCoda > 0 ? ` · ${freestyleInCoda} in coda` : ''}
    </button>
  ) : null;

  // ── Queue open ───────────────────────────────────────────────────────────
  if (s.karaokePhase === 'queue_open') {
    const nextSinger = waitingQueue[0];
    return (
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '16 / 9', background: `#0E0618 url(${K_PALCO_BG}) center/cover no-repeat`, fontFamily: "'Outfit',system-ui,sans-serif" }}>
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(14,6,24,0.55) 0%, rgba(14,6,24,0.80) 100%)' }} />
        {barraMista}
        <div className="relative z-10 flex flex-col h-full gap-4 p-7">
          <div className="flex items-center justify-between shrink-0">
            <div>
              <div className="text-xs font-black uppercase tracking-[0.2em]" style={{ color: K_CYAN }}>🎤 Karaoke Live</div>
              <div className="text-display text-4xl font-black text-white mt-1" style={{ textShadow: `0 0 30px ${K_MAG}66` }}>Coda aperta</div>
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-2xl px-5 py-3 text-center" style={{ background: 'rgba(6,10,22,0.55)', border: `1px solid ${K_CYAN}55`, backdropFilter: 'blur(6px)' }}>
                <div className="text-[11px] text-white/45 mb-1 tracking-widest">TEMPO</div>
                <div className="text-display text-2xl font-black tabular-nums" style={{ color: K_CYAN }}>{formatCountdown(remaining)}</div>
              </div>
              <div className="rounded-2xl px-5 py-3 text-center" style={{ background: 'rgba(6,10,22,0.55)', border: `1px solid ${K_MAG}55`, backdropFilter: 'blur(6px)' }}>
                <div className="text-[11px] text-white/45 mb-1 tracking-widest">IN CODA</div>
                <div className="text-display text-2xl font-black" style={{ color: K_MAG }}>{waitingQueue.length}</div>
              </div>
            </div>
          </div>

          {nextSinger ? (
            <div className="rounded-3xl p-5" style={{ background: `linear-gradient(135deg, rgba(255,46,166,0.18), rgba(39,231,255,0.08))`, border: `2px solid ${K_MAG}`, boxShadow: `0 0 40px ${K_MAG}33` }}>
              <div className="text-xs font-black uppercase tracking-[0.18em] mb-2" style={{ color: `${K_MAG}dd` }}>★ Prossimo sul palco</div>
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-full flex items-center justify-center text-2xl font-black text-black"
                  style={{ background: nextSinger.avatarColor, boxShadow: `0 0 24px ${nextSinger.avatarColor}` }}>
                  {nextSinger.nickname[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-display text-2xl font-black text-white truncate">{nextSinger.nickname}</div>
                  <div className="text-sm text-white/60 truncate">🎤 {nextSinger.title}</div>
                </div>
                <button onClick={() => void post('/karaoke/start-next')}
                  className="ml-auto flex items-center gap-2 rounded-2xl px-7 py-3.5 font-black text-black"
                  style={{ background: `linear-gradient(135deg,${K_MAG},${K_CYAN})`, boxShadow: `0 0 30px ${K_MAG}66` }}>
                  <Play className="h-5 w-5"/> Inizia
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl p-8 text-center" style={{ background: 'rgba(6,10,22,0.5)', border: `1px solid ${K_CYAN}33` }}>
              <div className="text-5xl mb-3">📱</div>
              <div className="text-xl font-bold text-white/70">Dai telefoni, cercate e prenotate il vostro brano!</div>
            </div>
          )}

          {waitingQueue.length > 0 && (
            <div className="flex-1 overflow-hidden rounded-2xl" style={{ background: 'rgba(6,10,22,0.45)', border: '1px solid rgba(255,255,255,0.1)' }}>
              <div className="p-3 border-b border-white/10">
                <div className="text-xs font-black uppercase tracking-[0.18em] text-white/45">Coda · {waitingQueue.length}</div>
              </div>
              <div className="overflow-y-auto max-h-44 divide-y divide-white/5">
                {waitingQueue.map((item, i) => (
                  <div key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="text-xs w-5" style={{ color: i === 0 ? K_MAG : 'rgba(255,255,255,0.25)' }}>{i + 1}</span>
                    <div className="h-8 w-8 rounded-full flex items-center justify-center text-sm font-black text-black"
                      style={{ background: item.avatarColor }}>{item.nickname[0]?.toUpperCase()}</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white truncate">{item.nickname}</div>
                      <div className="text-xs text-white/45 truncate">{item.title}</div>
                    </div>
                    {item.estimatedStartAt && (
                      <div className="text-xs text-white/35 shrink-0">
                        ~{new Date(item.estimatedStartAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {sortedResults.length > 0 && (
            <div className="shrink-0">
              <div className="text-xs font-black uppercase tracking-[0.18em] text-white/40 mb-2">🏆 Classifica live</div>
              <div className="flex gap-2 flex-wrap">
                {sortedResults.slice(0, 5).map((r, i) => (
                  <div key={r.queueItemId} className="rounded-xl px-3 py-2 flex items-center gap-2"
                    style={{ background: 'rgba(6,10,22,0.5)', border: `1px solid ${i === 0 ? K_MAG : K_CYAN}44` }}>
                    <span className="text-xs text-white/35">{i + 1}.</span>
                    <span className="text-sm font-bold text-white">{r.nickname}</span>
                    <span className="text-sm font-black tabular-nums" style={{ color: i === 0 ? K_MAG : K_CYAN }}>{r.score}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Playing ──────────────────────────────────────────────────────────────
  if (s.karaokePhase === 'playing' && currentItem) {
    // Dedication intro overlay
    if (dedicationIntro && currentItem.dedicationTargetNickname) {
      return (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center justify-center h-full gap-6 text-center"
          style={{ background: 'radial-gradient(ellipse at center, rgba(245,182,66,0.18) 0%, transparent 70%)' }}>
          <div className="text-7xl">🎤</div>
          <div className="text-display text-4xl font-black text-white leading-tight">
            {currentItem.nickname}
          </div>
          <div className="text-xl text-white/60">dedica questo brano a</div>
          <div className="text-display text-5xl font-black" style={{ color: KK }}>
            {currentItem.dedicationTargetNickname} ❤️
          </div>
        </motion.div>
      );
    }

    // Dual-slot URLs: both start muted (unmute via postMessage after mount/swap)
    const slotAUrl = slotAVideoId
      ? `https://www.youtube-nocookie.com/embed/${slotAVideoId}?autoplay=1&mute=1&enablejsapi=1&rel=0&modestbranding=1&playsinline=1`
      : null;
    const slotBUrl = slotBVideoId
      ? `https://www.youtube-nocookie.com/embed/${slotBVideoId}?autoplay=1&mute=1&enablejsapi=1&rel=0&modestbranding=1&playsinline=1`
      : null;
    const nextInQueue = waitingQueue[0];
    const nextIsReady = backstageStatus === 'ready' && nextInQueue?.videoId === backstageReadyVideoId;

    // ── CANTO: video YouTube a TUTTO SCHERMO (per leggere il testo), cornice blu,
    //    like che volano + punteggi in sovrimpressione. TV display-only, controlli discreti. ──
    const KBLU = '#2BA7FF';
    return (
      <div className="relative w-full overflow-hidden" style={{ background: '#05070F', aspectRatio: '16 / 9' }}>
        {/* ── Video a tutto schermo (dual-slot) ── */}
        <div className="absolute inset-0">
          {/* Slot A */}
          {slotAUrl && (
            <iframe
              key={`slot-a-${slotAVideoId}-${reloadNonce}`}
              ref={slotARef}
              src={slotAUrl}
              className="absolute inset-0 w-full h-full"
              style={liveSlot === 'A'
                ? { visibility: 'visible' }
                : { position: 'absolute', left: '-99999px', width: '1px', height: '1px', opacity: 0 }}
              allow="autoplay; encrypted-media"
              allowFullScreen
              title="karaoke-live-a"
            />
          )}
          {/* Slot B — on PS4, skip backstage iframe; only render when it's the live slot */}
          {slotBUrl && (!IS_PS4 || liveSlot === 'B') && (
            <iframe
              key={`slot-b-${slotBVideoId}-${reloadNonce}`}
              ref={slotBRef}
              src={slotBUrl}
              className="absolute inset-0 w-full h-full"
              style={liveSlot === 'B'
                ? { visibility: 'visible' }
                : { position: 'absolute', left: '-99999px', width: '1px', height: '1px', opacity: 0 }}
              allow="autoplay; encrypted-media"
              allowFullScreen
              title="karaoke-live-b"
            />
          )}
        </div>

        {/* ── Cornice blu (identità karaoke, non copre il video) ── */}
        <div className="pointer-events-none absolute inset-0 z-20" style={{
          border: `4px solid ${KBLU}`, borderRadius: 14,
          boxShadow: `inset 0 0 70px rgba(43,167,255,0.28), 0 0 34px rgba(43,167,255,0.35)`,
        }} />

        {/* ── Alto-sx: cantante + brano (chip translucido) ── */}
        <div className="absolute top-4 left-5 z-30 flex items-center gap-3 rounded-2xl px-4 py-2.5"
          style={{ background: 'rgba(6,10,22,0.56)', border: `1px solid ${KBLU}66`, backdropFilter: 'blur(6px)' }}>
          <div className="h-11 w-11 rounded-full flex items-center justify-center text-lg font-black text-black shrink-0"
            style={{ background: currentItem.avatarColor }}>{currentItem.nickname[0]?.toUpperCase()}</div>
          <div className="min-w-0">
            <div className="text-display text-xl font-black text-white leading-tight truncate max-w-[42vw]">{currentItem.nickname}</div>
            <div className="text-xs text-white/55 truncate max-w-[42vw]">🎤 {currentItem.title}</div>
            {currentItem.dedicationTargetNickname && (
              <div className="text-[11px] mt-0.5" style={{ color: KBLU }}>❤️ dedicato a {currentItem.dedicationTargetNickname}</div>
            )}
          </div>
        </div>

        {/* ── Alto-dx: controlli host discreti ── */}
        <div className="absolute top-4 right-5 z-30 flex gap-2">
          <button onClick={retryLiveVideo}
            className="rounded-xl px-3 py-2 text-xs font-black"
            style={{ background: 'rgba(74,222,128,0.18)', border: '1px solid rgba(74,222,128,0.5)', color: '#4ade80', backdropFilter: 'blur(6px)' }}>
            🔄
          </button>
          <button onClick={() => void post('/karaoke/open-voting')}
            className="rounded-xl px-4 py-2 text-xs font-black"
            style={{ background: `${KBLU}30`, border: `1px solid ${KBLU}`, color: '#fff', backdropFilter: 'blur(6px)' }}>
            ⭐ Apri Voto
          </button>
          <button onClick={() => void post('/karaoke/end-session')}
            className="rounded-xl px-3 py-2 text-xs font-black text-white/55"
            style={{ background: 'rgba(8,10,20,0.5)', border: '1px solid rgba(255,255,255,0.15)', backdropFilter: 'blur(6px)' }}>
            Fine
          </button>
        </div>

        {/* ── Basso-sx: tempo + prossimo in coda ── */}
        <div className="absolute bottom-4 left-5 z-30 flex items-center gap-3 rounded-2xl px-4 py-2"
          style={{ background: 'rgba(6,10,22,0.56)', border: `1px solid ${KBLU}44`, backdropFilter: 'blur(6px)' }}>
          <span className="text-display text-lg font-black tabular-nums" style={{ color: KBLU }}>{formatCountdown(remaining)}</span>
          {waitingQueue[0] && (
            <>
              <span className="text-white/25 text-xs">·</span>
              <span className="text-xs text-white/55 font-bold">Prossimo:</span>
              <span className="h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-black text-black"
                style={{ background: waitingQueue[0].avatarColor }}>{waitingQueue[0].nickname[0]?.toUpperCase()}</span>
              <span className="text-xs font-bold text-white/80 truncate max-w-[16vw]">{waitingQueue[0].nickname}</span>
              <span className="text-[10px]">{nextIsReady ? '🟢' : '⏳'}</span>
              {waitingQueue.length > 1 && <span className="text-[10px] text-white/35">+{waitingQueue.length - 1}</span>}
            </>
          )}
        </div>

        {/* ── Basso-dx: punteggi che appaiono (classifica compatta) ── */}
        {sortedResults.length > 0 && (
          <div className="absolute bottom-4 right-5 z-30 rounded-2xl px-4 py-2.5 min-w-[180px]"
            style={{ background: 'rgba(6,10,22,0.56)', border: `1px solid ${KBLU}44`, backdropFilter: 'blur(6px)' }}>
            <div className="text-[10px] uppercase tracking-widest text-white/40 mb-1.5">🏆 Classifica</div>
            <AnimatePresence initial={false}>
              {sortedResults.slice(0, 4).map((r, i) => (
                <motion.div key={r.queueItemId} layout
                  initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}
                  className="flex items-center gap-2 py-0.5">
                  <span className="text-xs text-white/25 w-3">{i + 1}</span>
                  <span className="flex-1 text-xs font-bold text-white/75 truncate">{r.nickname}</span>
                  <span className="text-sm font-black tabular-nums" style={{ color: KBLU }}>{r.score}</span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* ── Like che volano ── */}
        {!IS_PS4 && (
          <div className="particle-layer absolute inset-0 pointer-events-none overflow-hidden z-20">
            <AnimatePresence>
              {floatingEmojis.map(e => (
                <motion.div key={e.id}
                  initial={{ y: '100%', opacity: 1, scale: 0.8 }}
                  animate={{ y: '-120%', opacity: 0, scale: 1.2 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 2.5, ease: 'easeOut' }}
                  className="absolute bottom-0 text-5xl"
                  style={{ left: `${e.x}%` }}>
                  {e.emoji}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* ── YouTube error fallback overlay ── */}
        {videoError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 text-center z-40"
            style={{ background: 'rgba(5,7,15,0.92)', border: '2px solid rgba(239,68,68,0.45)' }}>
            <div className="text-4xl">⚠️</div>
            <div className="text-lg font-black text-white leading-snug px-6">
              Questo video non può essere<br/>riprodotto nell'app
            </div>
            {videoError.title && (
              <div className="text-sm text-white/45 px-6">"{videoError.title}"</div>
            )}
            <div className="flex gap-3 flex-wrap justify-center px-4">
              <button onClick={retryLiveVideo}
                className="rounded-xl px-5 py-3 text-sm font-black text-black"
                style={{ background: '#4ade80', boxShadow: '0 0 20px rgba(74,222,128,0.5)' }}>
                🔄 Riprova
              </button>
              <button onClick={() => void post('/karaoke/open-voting')}
                className="rounded-xl px-5 py-3 text-sm font-black"
                style={{ background: `${KBLU}20`, border: `1px solid ${KBLU}50`, color: KBLU }}>
                ⭐ Salta e vota
              </button>
              <a href={`https://www.youtube.com/watch?v=${videoError.videoId}`}
                target="_blank" rel="noopener noreferrer"
                className="rounded-xl px-5 py-3 text-sm font-black text-white"
                style={{ background: '#FF0000', border: '1px solid rgba(255,0,0,0.5)' }}>
                ▶ Apri su YouTube
              </a>
              <button onClick={() => setVideoError(null)}
                className="rounded-xl px-5 py-3 text-sm font-black text-white/40"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
                ✕ Chiudi avviso
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Voting ───────────────────────────────────────────────────────────────
  if (s.karaokePhase === 'voting' && currentItem) {
    const KK = K_MAG, KK2 = K_CYAN; // palco elettrico
    const voteCount = Object.keys(s.currentVotes ?? {}).length;
    return (
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '16 / 9', background: `#0E0618 url(${K_PALCO_BG}) center/cover no-repeat` }}>
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(14,6,24,0.55), rgba(14,6,24,0.8))' }} />
        <div className="relative z-10 flex flex-col items-center justify-center h-full gap-6 text-center px-8">
        <div className="text-display text-5xl font-black text-white" style={{ textShadow: `0 0 34px ${K_MAG}66` }}>⭐ Vota adesso!</div>
        <div className="text-xl font-bold text-white/60">{currentItem.nickname} — {currentItem.title}</div>
        <div className="grid grid-cols-2 gap-4 w-full max-w-lg">
          {(['Intonazione', 'Presenza', 'Emozione', 'Originalità'] as const).map(cat => (
            <div key={cat} className="rounded-2xl p-5" style={{ background: `${KK}15`, border: `1px solid ${KK}35` }}>
              <div className="text-sm font-black uppercase tracking-widest mb-2" style={{ color: KK }}>{cat}</div>
              <div className="flex gap-1 justify-center">
                {[1,2,3,4,5].map(n => <Star key={n} className="h-7 w-7" fill={`${KK}55`} style={{ color: KK }} />)}
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-6">
          <div className="rounded-2xl px-6 py-3" style={{ background: `${KK}15`, border: `1px solid ${KK}35` }}>
            <div className="text-xs text-white/40 mb-1">Voti ricevuti</div>
            <div className="text-display text-3xl font-black" style={{ color: KK }}>{voteCount} / {players.length}</div>
          </div>
          <div className="rounded-2xl px-6 py-3" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)' }}>
            <div className="text-xs text-white/40 mb-1">Tempo voto</div>
            <div className={`text-display text-3xl font-black tabular-nums ${votingCountdown <= 5 ? 'text-red-400 animate-pulse' : 'text-white'}`}>{votingCountdown}s</div>
          </div>
        </div>
        <button onClick={() => void post('/karaoke/end-voting')}
          className="rounded-2xl px-8 py-4 font-black text-black"
          style={{ background: `linear-gradient(135deg,${KK},${KK2})`, boxShadow: `0 0 30px ${KK}55` }}>
          Chiudi votazione →
        </button>
        </div>
      </div>
    );
  }

  // ── Transition ───────────────────────────────────────────────────────────
  if (s.karaokePhase === 'transition') {
    const KK = K_MAG, KK2 = K_CYAN; // palco elettrico
    const lastResult = s.results[s.results.length - 1];
    const nextSinger = waitingQueue[0];
    return (
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '16 / 9', background: `#0E0618 url(${K_PALCO_BG}) center/cover no-repeat` }}>
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(14,6,24,0.55), rgba(14,6,24,0.8))' }} />
        <div className="relative z-10 flex flex-col items-center justify-center h-full gap-6 text-center px-8">
        {barraMista}
        {lastResult && (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            className="rounded-3xl p-6 w-full max-w-md"
            style={{ background: `${KK}15`, border: `2px solid ${KK}55` }}>
            <div className="text-xs font-black uppercase tracking-widest mb-2" style={{ color: `${KK}aa` }}>Risultato</div>
            <div className="text-display text-4xl font-black text-white">{lastResult.nickname}</div>
            <div className="text-display text-6xl font-black mt-2" style={{ color: KK }}>{lastResult.score} pt</div>
            <div className="flex justify-center gap-4 mt-3 text-sm text-white/50">
              <span>❤️ {lastResult.positiveReactions}</span>
              <span>💀 {lastResult.negativeReactions}</span>
            </div>
          </motion.div>
        )}
        <KaraokeRankingMini results={s.results} />
        {nextSinger ? (
          <div className="flex items-center gap-5">
            <div className="text-lg font-bold text-white/60">Prossimo cantante:</div>
            <div className="h-12 w-12 rounded-full flex items-center justify-center text-xl font-black text-black"
              style={{ background: nextSinger.avatarColor }}>{nextSinger.nickname[0]?.toUpperCase()}</div>
            <div className="text-display text-2xl font-black text-white">{nextSinger.nickname}</div>
            <button onClick={() => void post('/karaoke/start-next')}
              className="rounded-2xl px-6 py-3 font-black text-black ml-4"
              style={{ background: `linear-gradient(135deg,${KK},${KK2})`, boxShadow: `0 0 30px ${KK}55` }}>
              <Play className="h-5 w-5 inline mr-2"/>Inizia
            </button>
          </div>
        ) : (
          <button onClick={() => void post('/karaoke/end-session')}
            className="rounded-2xl px-8 py-4 font-black text-black"
            style={{ background: `linear-gradient(135deg,${KK},${KK2})`, boxShadow: `0 0 30px ${KK}55` }}>
            🏆 Finale Karaoke
          </button>
        )}
        </div>
      </div>
    );
  }

  // ── Finale — Awards carousel then final podium ────────────────────────────
  if (s.karaokePhase === 'finale') {
    const KK = K_MAG, KK2 = K_CYAN; // palco elettrico
    const awards = computeAwards(s.results);
    const winner = sortedResults[0];

    // Awards carousel phase
    if (awardsPhase && awards.length > 0) {
      if (awardsIdx < awards.length) {
        const award = awards[awardsIdx];
        return (
          <div className="relative w-full overflow-hidden" style={{ aspectRatio: '16 / 9', background: `#0E0618 url(${K_PALCO_BG}) center/cover no-repeat` }}>
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(14,6,24,0.5), rgba(14,6,24,0.78))' }} />
          <motion.div key={award.id}
            initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
            className="relative z-10 flex flex-col items-center justify-center h-full gap-6 text-center px-8">
            <div className="text-[5rem] leading-none">{award.emoji}</div>
            <div>
              <div className="text-xs font-black uppercase tracking-[0.25em] mb-3" style={{ color: `${KK}99` }}>
                🏆 PREMIAZIONI FINALI  {awardsIdx + 1} / {awards.length}
              </div>
              <div className="text-display text-3xl font-black mb-1" style={{ color: KK }}>{award.title}</div>
              <div className="text-display text-5xl font-black text-white mt-2">{award.nickname}</div>
              <div className="text-2xl font-black mt-3 text-white/50">{award.valueLabel}</div>
            </div>
            {/* Progress dots */}
            <div className="flex gap-2">
              {awards.map((_, i) => (
                <div key={i} className={`h-2 w-2 rounded-full transition-all ${i === awardsIdx ? 'scale-125' : 'opacity-30'}`}
                  style={{ background: i === awardsIdx ? KK : 'white' }} />
              ))}
            </div>
            <button onClick={() => setAwardsIdx(i => i + 1)}
              className="rounded-2xl px-6 py-2 text-sm font-black text-white/50 border border-white/10">
              Avanti →
            </button>
          </motion.div>
          </div>
        );
      }
      // All awards shown → fall through to final podium
    }

    // Final podium
    return (
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: '16 / 9', background: `#0E0618 url(${K_PALCO_BG}) center/cover no-repeat` }}>
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(14,6,24,0.5), rgba(14,6,24,0.78))' }} />
        <div className="relative z-10 flex flex-col items-center justify-center h-full gap-5 text-center px-8">
        <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}>
          <div className="text-8xl mb-2">🏆</div>
          <div className="text-display text-5xl font-black text-white" style={{ textShadow: `0 0 40px ${K_MAG}66` }}>Karaoke Finale!</div>
        </motion.div>
        {winner && (
          <div className="rounded-3xl p-6" style={{ background: `${KK}20`, border: `2px solid ${KK}` }}>
            <div className="text-sm text-white/50 mb-1">Vincitore della serata</div>
            <div className="text-display text-4xl font-black text-white">{winner.nickname}</div>
            <div className="text-display text-6xl font-black mt-1" style={{ color: KK }}>{winner.score} pt</div>
            <div className="text-sm text-white/40 mt-1">{winner.title}</div>
          </div>
        )}
        <KaraokeRankingMini results={s.results} />
        <div className="flex gap-3">
          {!awardsPhase && awards.length > 0 && (
            <button onClick={() => { setAwardsPhase(true); setAwardsIdx(0); }}
              className="rounded-2xl px-6 py-3 font-black text-black"
              style={{ background: `linear-gradient(135deg,${KK},${KK2})`, boxShadow: `0 0 30px ${KK}55` }}>
              🏆 Premiazioni speciali
            </button>
          )}
          {winner && (
            <button onClick={() => {
              const url = `https://www.youtube-nocookie.com/embed/${winner.videoId}?autoplay=1&modestbranding=1&rel=0`;
              window.open(url, '_blank');
            }}
              className="rounded-2xl px-6 py-3 font-black text-white/80 border"
              style={{ borderColor: `${KK}55`, background: `${KK}15` }}>
              ▶ Ricanta il vincitore
            </button>
          )}
        </div>
        </div>
      </div>
    );
  }

  return null;
}

// QR d'ingresso UNICO per TUTTI i giochi: badge piccolo e coerente, montato accanto
// al tasto "Attiva audio" (basso a destra), zona sempre pulita e costante. Niente più
// QR sparsi in posizioni/dimensioni diverse. Su telefono è un filo più piccolo.
function HomeJoinBadge({ joinCode, compact }: { joinCode: string; compact: boolean }) {
  const joinUrl = `${window.location.origin}/home/join?s=${joinCode}`;
  const qr = compact ? 46 : 60;
  return (
    <div style={{
      display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8,
      background: 'rgba(6,2,19,0.72)', border: '1px solid rgba(245,182,66,0.35)',
      borderRadius: 16, padding: '5px 11px 5px 5px', backdropFilter: 'blur(10px)',
      boxShadow: '0 4px 24px rgba(0,0,0,0.4)', pointerEvents: 'none',
    }}>
      <div style={{ background: '#fff', borderRadius: 9, padding: 4, lineHeight: 0 }}>
        <QRCodeSVG value={joinUrl} size={qr} bgColor="#ffffff" fgColor="#07061a" level="M" />
      </div>
      <div style={{ textAlign: 'left' }}>
        <div style={{ color: '#F5B642', fontSize: 9, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', lineHeight: 1.2 }}>
          Inquadra per giocare
        </div>
        <div style={{ color: '#fff', fontSize: compact ? 12 : 15, fontWeight: 900, letterSpacing: '0.12em', fontFamily: 'monospace' }}>
          {joinCode}
        </div>
      </div>
    </div>
  );
}

function KaraokeRankingMini({ results }: { results: KaraokePerformanceResult[] }) {
  const sorted = [...results].sort((a, b) => b.score - a.score).slice(0, 5);
  if (sorted.length === 0) return null;
  return (
    <div className="w-full max-w-sm">
      <div className="text-xs font-black uppercase tracking-widest text-white/30 mb-2 text-center">Classifica provvisoria</div>
      <div className="space-y-2">
        {sorted.map((r, i) => (
          <div key={r.queueItemId} className="flex items-center gap-3 rounded-xl px-4 py-2"
            style={{ background: i === 0 ? `${KK}20` : 'rgba(255,255,255,0.05)', border: `1px solid ${i === 0 ? KK+'44' : 'rgba(255,255,255,0.1)'}` }}>
            <span className="text-sm text-white/30 w-4">{i + 1}</span>
            <span className="flex-1 text-sm font-bold text-white">{r.nickname}</span>
            <span className="text-sm font-black tabular-nums" style={{ color: KK }}>{r.score}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── FreestyleBattleBoard (TV) ──────────────────────────────────────────────

function FreestyleBattleBoard({ sessionId, state: s, post }: {
  sessionId: string;
  state: KaraokeHomeState;
  post: (path: string, body?: unknown) => Promise<void>;
}) {
  const FR = '#F59E0B';
  const { on } = useEventSocket(null);
  const [liveState, setLiveState] = useState<KaraokeHomeState>(s);
  const [secsLeft, setSecsLeft] = useState<number>(60);
  const endFiredRef = useRef(false);

  useEffect(() => { setLiveState(s); }, [s]);
  useEffect(() => {
    const u = on<{ state: KaraokeHomeState }>('home:karaoke_state', ({ state: ns }) => setLiveState(ns));
    return u;
  }, [on]);

  const ls = liveState;
  const battle = ls.currentBattle;
  const waitingBookings = ls.freestyleBookings.filter(b => b.status === 'waiting');
  const currentBeat = battle ? ls.beats.find(b => b.id === battle.beatId) : null;

  // Riproduce la base beat durante la battle. Se c'è un file (audioUrl impostato in
  // admin) usa quello; altrimenti sintetizza il beat lato client così PARTE SEMPRE.
  const beatAudioRef = useRef<HTMLAudioElement | null>(null);
  const beatSynthRef = useRef<FreestyleBeat | null>(null);
  const beatUrl = currentBeat?.audioUrl ?? '';
  const battling = ls.freestylePhase === 'battling';
  const beatBpm = currentBeat?.bpm ?? 90;
  useEffect(() => {
    const el = beatAudioRef.current;
    const hasUrl = !!beatUrl;
    // File audio disponibile → elemento <audio>
    if (el) {
      if (battling && hasUrl) {
        if (el.src !== beatUrl) el.src = beatUrl;
        el.loop = true; el.volume = 0.8;
        el.play().catch(() => { /* autoplay bloccato: parte al primo gesto */ });
      } else {
        el.pause();
      }
    }
    // Nessun file → beat sintetizzato (Web Audio)
    if (battling && !hasUrl) {
      if (!beatSynthRef.current) beatSynthRef.current = new FreestyleBeat();
      beatSynthRef.current.start(beatBpm);
    } else {
      beatSynthRef.current?.stop();
    }
  }, [battling, beatUrl, beatBpm]);
  useEffect(() => () => { beatAudioRef.current?.pause(); beatSynthRef.current?.stop(); }, []);

  // Durante il rap il BEAT è la musica: dissolvi il loop di fondo (altrimenti si
  // sommano) e ferma la voce di Johhy.
  useEffect(() => {
    if (!battling) return;
    JonnyVoice.stop();
    AudioManager.duck();
    return () => AudioManager.unduck();
  }, [battling]);

  // Bip del TABOO: uno spettatore lo segnala dal telefono → beep aspro sulla TV.
  const [tabooFlash, setTabooFlash] = useState(false);
  useEffect(() => {
    const u = on<{ sessionId: string }>('home:freestyle_taboo', () => {
      playTabooBeep();
      setTabooFlash(true);
      setTimeout(() => setTabooFlash(false), 1200);
    });
    return u;
  }, [on]);

  // Countdown timer — auto-fires end-battle when time runs out
  useEffect(() => {
    const endsAt = battle?.battleEndsAt;
    endFiredRef.current = false;
    if (!endsAt || (battle.battleLocked ?? false)) { setSecsLeft(0); return; }
    const tick = () => {
      const s = Math.max(0, Math.round((new Date(endsAt).getTime() - Date.now()) / 1000));
      setSecsLeft(s);
      if (s === 0 && !endFiredRef.current) {
        endFiredRef.current = true;
        void post('/freestyle/end-battle');
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [battle?.battleEndsAt, battle?.battleLocked, post]);

  // Modo MISTO: dal freestyle si torna alla coda karaoke (le prenotazioni restano).
  const tornaAlKaraoke = ls.subMode === 'mixed' ? (
    <button onClick={() => void post('/karaoke/mixed/karaoke')}
      className="rounded-2xl px-6 py-3 font-black text-white"
      style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.25)' }}>
      🎤 Torna al karaoke
    </button>
  ) : null;

  // Booking phase
  if (ls.freestylePhase === 'idle' || ls.freestylePhase === 'booking') {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-7 text-center">
        <div className="text-6xl">🎙️</div>
        <div className="text-display text-5xl font-black text-white">Freestyle Battle</div>
        <div className="text-xl text-white/60">Chi vuole rappare? Prenotatevi dal telefono!</div>
        {waitingBookings.length > 0 && (
          <div className="flex flex-wrap gap-3 justify-center">
            {waitingBookings.map(b => (
              <div key={b.id} className="rounded-2xl px-5 py-3 flex items-center gap-3"
                style={{ background: `${b.avatarColor}22`, border: `2px solid ${b.avatarColor}66` }}>
                <div className="h-8 w-8 rounded-full flex items-center justify-center text-sm font-black text-black"
                  style={{ background: b.avatarColor }}>{b.nickname[0]?.toUpperCase()}</div>
                <span className="font-black text-white">{b.nickname}</span>
              </div>
            ))}
          </div>
        )}
        {waitingBookings.length > 0 && (
          <div className="flex gap-3 flex-wrap justify-center">
            {ls.beats.slice(0, 4).map(beat => (
              <button key={beat.id} onClick={() => void post('/freestyle/start-battle', { beatId: beat.id })}
                className="rounded-xl px-4 py-2 text-sm font-black"
                style={{ background: `${FR}20`, border: `1px solid ${FR}55`, color: FR }}>
                🎵 {beat.title}
              </button>
            ))}
            <button onClick={() => void post('/freestyle/start-battle')}
              className="rounded-2xl px-6 py-3 font-black text-black"
              style={{ background: `linear-gradient(135deg,${FR},#d97706)`, boxShadow: `0 0 30px ${FR}55` }}>
              <Play className="h-5 w-5 inline mr-2"/>Random beat
            </button>
          </div>
        )}
        {tornaAlKaraoke}
      </div>
    );
  }

  // Battling — full word grid shown simultaneously
  if (ls.freestylePhase === 'battling' && battle) {
    const confirmedCount = battle.words.filter(w => w.validated).length;
    const liveScore = confirmedCount * 20;
    const timerExpired = (battle.battleLocked ?? false) || secsLeft === 0;
    const timerColor = secsLeft <= 10 && !timerExpired ? '#ef4444' : FR;

    return (
      <div className="flex flex-col h-full gap-4 p-6">
        {/* Base beat: file audio se presente, altrimenti beat sintetizzato (Web Audio) */}
        <audio ref={beatAudioRef} hidden />
        {/* Flash TABOO — beep aspro + lampeggio rosso a schermo intero */}
        {tabooFlash && (
          <div className="fixed inset-0 z-[9995] flex items-center justify-center pointer-events-none"
            style={{ background: 'rgba(239,68,68,0.35)' }}>
            <div className="text-8xl font-black text-white animate-pulse" style={{ textShadow: '0 0 40px #ef4444' }}>🚫 TABOO!</div>
          </div>
        )}
        {/* Header */}
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-full flex items-center justify-center text-xl font-black text-black"
              style={{ background: battle.avatarColor }}>{battle.nickname[0]?.toUpperCase()}</div>
            <div>
              <div className="text-xs font-black uppercase tracking-widest" style={{ color: FR }}>🎙️ Sul palco</div>
              <div className="text-display text-2xl font-black text-white">{battle.nickname}</div>
            </div>
            {currentBeat && (
              <div className="ml-3 px-3 py-1 rounded-lg text-xs font-bold"
                style={{ background: `${FR}15`, color: `${FR}cc` }}>
                {currentBeat.title} · {currentBeat.bpm} BPM
              </div>
            )}
          </div>
          {/* Countdown timer */}
          {battle.battleEndsAt && (
            <motion.div
              animate={secsLeft <= 10 && !timerExpired && !IS_LOW_POWER ? { scale: [1, 1.06, 1] } : {}}
              transition={{ repeat: Infinity, duration: 0.8 }}
              className="rounded-2xl px-5 py-3 text-center min-w-[80px]"
              style={{
                background: timerExpired ? '#ef444420' : `${timerColor}20`,
                border: `2px solid ${timerExpired ? '#ef444488' : timerColor + '88'}`,
              }}>
              <div className="text-xs font-black uppercase tracking-widest"
                style={{ color: timerExpired ? '#ef4444' : timerColor }}>
                {timerExpired ? 'TEMPO!' : 'Tempo'}
              </div>
              <div className="text-display text-3xl font-black tabular-nums"
                style={{ color: timerExpired ? '#ef4444' : timerColor }}>
                {timerExpired ? '0' : secsLeft}s
              </div>
            </motion.div>
          )}
        </div>

        {/* Word grid — 4 × 4 */}
        <div className="flex-1 grid grid-cols-4 gap-3 content-center">
          {battle.words.map(w => {
            const tapCount = w.validatedBy.length;
            return (
              <motion.div key={w.id}
                initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 300 }}
                className="rounded-2xl px-2 py-3 text-center flex flex-col items-center justify-center gap-1"
                style={{
                  background: w.validated ? '#22c55e18' : tapCount > 0 ? `${FR}18` : 'rgba(255,255,255,0.04)',
                  border: `2px solid ${w.validated ? '#22c55e' : tapCount > 0 ? `${FR}77` : 'rgba(255,255,255,0.08)'}`,
                  boxShadow: w.validated ? '0 0 18px #22c55e40' : undefined,
                }}>
                <div className="font-black text-sm tracking-wide leading-tight"
                  style={{ color: w.validated ? '#4ade80' : tapCount > 0 ? FR : 'rgba(255,255,255,0.45)' }}>
                  {w.word}
                </div>
                {w.validated && <div className="text-green-400 text-xs">✅</div>}
                {!w.validated && tapCount > 0 && (
                  <div className="text-xs" style={{ color: `${FR}99` }}>👆 {tapCount}</div>
                )}
              </motion.div>
            );
          })}
        </div>

        {/* Score bar + end button */}
        <div className="shrink-0 flex items-center gap-4 rounded-2xl px-5 py-3"
          style={{ background: `${FR}12`, border: `1px solid ${FR}30` }}>
          <div className="flex items-center gap-2">
            <span className="text-xs text-white/40 uppercase tracking-widest">Parole</span>
            <span className="text-xl font-black text-white tabular-nums">{confirmedCount}</span>
            <span className="text-xs text-white/30">/ {battle.words.length}</span>
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-2">
            <span className="text-xs text-white/40 uppercase tracking-widest">Punti</span>
            <span className="text-2xl font-black tabular-nums" style={{ color: FR }}>{liveScore}</span>
            <span className="text-xs text-white/30">pt</span>
          </div>
          <button onClick={() => void post('/freestyle/end-battle')}
            className="rounded-xl px-4 py-2 font-black text-sm"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.6)' }}>
            Fine battle ▪
          </button>
        </div>
      </div>
    );
  }

  // Battle result
  if (ls.freestylePhase === 'battle_result') {
    const lastResult = ls.freestyleResults[ls.freestyleResults.length - 1];
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 text-center">
        <div className="text-display text-4xl font-black text-white">🏁 Risultato Battle</div>
        {lastResult && (
          <div className="rounded-3xl p-6 w-full max-w-xs" style={{ background: `${FR}15`, border: `2px solid ${FR}55` }}>
            <div className="text-display text-3xl font-black text-white">{lastResult.nickname}</div>
            <div className="text-display text-5xl font-black mt-2" style={{ color: FR }}>{lastResult.score} pt</div>
            <div className="text-sm text-white/40 mt-1">{lastResult.wordsValidated} parole confermate</div>
          </div>
        )}
        <div className="space-y-2 w-full max-w-xs">
          {[...ls.freestyleResults].sort((a, b) => b.score - a.score).map((r, i) => (
            <div key={r.playerId} className="flex items-center gap-3 rounded-xl px-4 py-2"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
              <span className="text-xs text-white/30 w-4">{i + 1}</span>
              <span className="flex-1 text-sm font-bold text-white">{r.nickname}</span>
              <span className="font-black tabular-nums" style={{ color: FR }}>{r.score}</span>
            </div>
          ))}
        </div>
        <div className="flex gap-3">
          {/* Riapre le prenotazioni (freestylePhase → booking). Prima chiamava
              /freestyle/book senza giocatore: 400, e il pulsante non faceva nulla. */}
          <button onClick={() => void post('/freestyle/riapri')}
            className="rounded-2xl px-6 py-3 font-black"
            style={{ background: `${FR}20`, border: `1px solid ${FR}55`, color: FR }}>
            Ancora battle!
          </button>
          {tornaAlKaraoke}
        </div>
      </div>
    );
  }

  return null;
}
