/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * HomeJoin — Pagina telefono per Modalità HOME
 *
 * URL: /home/join?s=CODE
 *
 * Flusso: code → nickname → lobby → playing (controller per ogni gioco) → ended
 */

import { ricordaPlayerHome, gettonePlayerHome } from '@/lib/gettoni';
import LockdownMasterConsole from '@/components/LockdownMasterConsole';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SensorBridge } from '../lib/SensorBridge';
import { useLocation } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2, Check, ChevronRight, Star, Music,
  Laugh, Zap, ShieldAlert, MessageSquare, Mic, Timer,
  Mail, Bell, BellOff, X, Send, ArrowLeft, Camera,
} from 'lucide-react';
import { useEventSocket, getSocket } from '@/hooks/useEventSocket';
import { RISATE_MISSIONS, YOGA_POSES, REACTION_EMOJIS, type RisateState } from '@/data/risate-missions';
import {
  type KaraokeHomeState, type YTSearchResult, type VotingBallot,
  ALL_REACTIONS,
  formatCountdown, remainingSessionSeconds, getPlayerQueueItem,
  canQueueAnyMore, waitEstimateLabel, computeAwards,
} from '@/data/karaoke-home';
import { GameFlowPhone } from '@/components/GameFlowPhone';
import { PlayerAvatar, fileToAvatarDataUrl } from '@/components/PlayerAvatar';
import PressToTalkAnswer, { type AnswerResult } from '@/components/PressToTalkAnswer';
import { IS_LOW_POWER } from '@/hooks/useLowPower';
import { ScreenFit } from '@/components/ScreenFit';
import { useRiposo } from '@/hooks/useRiposo';

// Gate verbose logs in production
const _log: typeof console.log = import.meta.env.DEV ? console.log.bind(console) : () => {};

// ── Types ─────────────────────────────────────────────────────────────────────

interface HomeSession {
  id: string;
  joinCode: string;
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

// ── Constants ─────────────────────────────────────────────────────────────────

const AVATAR_COLORS = ['#F5B642','#FF69B4','#60A5FA','#A78BFA','#34D399','#F87171','#F472B6','#FB923C','#22D3EE','#4ADE80'];

const GAME_INFO: Record<string, { name: string; emoji: string; color: string; icon: React.ReactNode }> = {
  'percorso-a-risate':  { name:'Serata Live',   emoji:'😂', color:'#34D399', icon:<Laugh className="h-5 w-5"/> },
  'gioco-coppie':       { name:'Gioco delle Coppie',  emoji:'💞', color:'#F472B6', icon:<Zap className="h-5 w-5"/> },
  'quizzone':           { name:'Quizzone',             emoji:'⭐', color:'#F5B642', icon:<Star className="h-5 w-5"/> },
  'saramusica':         { name:'SaraMusica',           emoji:'🎵', color:'#60A5FA', icon:<Music className="h-5 w-5"/> },
  'adult-only':         { name:'Adult Only',           emoji:'🔞', color:'#F87171', icon:<ShieldAlert className="h-5 w-5"/> },
  'sfida-ballo':        { name:'Sfida di Ballo',       emoji:'💃', color:'#A78BFA', icon:<span>💃</span> },
  'parola-alle-spalle': { name:'Parola alle Spalle',   emoji:'💬', color:'#22D3EE', icon:<MessageSquare className="h-5 w-5"/> },
  'karaoke-battle':     { name:'Karaoke Battle',       emoji:'🎤', color:'#FB923C', icon:<Mic className="h-5 w-5"/> },
};

// ── localStorage ─────────────────────────────────────────────────────────────

const STORAGE_KEY = 'ideagame:home:player';
function saveJoin(sessionId: string, joinCode: string, playerId: string, nick: string) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessionId, joinCode, playerId, nickname: nick })); } catch { /* ignore */ }
}
function clearJoin() { try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ } }
function getSavedJoin(): { sessionId: string; joinCode: string; playerId: string; nickname: string } | null {
  try { const r = localStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) as { sessionId: string; joinCode: string; playerId: string; nickname: string } : null; } catch { return null; }
}

// ── Error Boundary ────────────────────────────────────────────────────────────

interface EBState { hasError: boolean; error?: Error }
class HomeJoinErrorBoundary extends React.Component<{ children: React.ReactNode; onResync: () => void }, EBState> {
  constructor(props: { children: React.ReactNode; onResync: () => void }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(error: Error): EBState { return { hasError: true, error }; }
  componentDidCatch(err: Error) { console.error('[HomeSync] render error caught by boundary', err); }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen gap-6 px-6 text-center"
          style={{ background: '#0A0A0F' }}>
          <div className="text-5xl">⚠️</div>
          <div className="text-xl font-black text-white">Errore di visualizzazione</div>
          <div className="text-sm text-white/40">Lo schermo ha avuto un problema. Prova a riallinearti.</div>
          <button
            onClick={() => { this.setState({ hasError: false }); this.props.onResync(); }}
            className="rounded-2xl px-8 py-4 text-lg font-black text-white"
            style={{ background: 'linear-gradient(135deg,#F5B642,#FF69B4)' }}>
            🔄 Riallinea
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

const BUILD_STAMP_JOIN = `bfb3131 · ${new Date().toISOString().slice(0,16).replace('T',' ')} · HomeJoin`;

function HomeJoinInner() {
  useEffect(() => {
    _log('[BuildCheck] HomeJoin BUILD=' + BUILD_STAMP_JOIN);
  }, []);
  const [, navigate] = useLocation();
  const urlParams = new URLSearchParams(window.location.search);
  const urlCode = urlParams.get('s')?.toUpperCase().trim() ?? null;

  const [phase, _setPhase] = useState<'code' | 'nickname' | 'lobby' | 'playing' | 'ended'>(urlCode ? 'nickname' : 'code');
  const [code, setCode] = useState(urlCode ?? '');
  const [nickname, setNickname] = useState('');
  const [selfie, setSelfie] = useState<string | null>(null); // dataURL del selfie scelto al login
  const [session, setSession] = useState<HomeSession | null>(null);
  const [player, _setPlayer] = useState<HomePlayer | null>(null);
  const [players, setPlayers] = useState<HomePlayer[]>([]);
  // Riposo (lib/riposo-inattivita.ts): telefono fermo al codice/nome, o serata chiusa.
  // In lobby il giocatore sta aspettando l'inizio: resta sveglio. In partita riposa
  // solo se la serata è ferma da 12 ore (mai chiusa).
  useRiposo(
    phase === 'code' || phase === 'nickname' || phase === 'ended' || session?.status === 'ended',
    session?.status === 'playing' ? (session as { updatedAt?: string }).updatedAt : null,
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [addTimeFlash, setAddTimeFlash] = useState<{ id: number; seconds: number } | null>(null);
  const [answered, setAnswered] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [wordbackSolved, setWordbackSolved] = useState(false);
  const [wordbackTimedOut, setWordbackTimedOut] = useState(false);
  const [adminSensitivity, setAdminSensitivity] = useState(3.0);
  const [coppiePreviewUntil, setCoppiePreviewUntil] = useState<number | null>(null);
  const [resyncLoading, setResyncLoading] = useState(false);
  const [reconnectedMsg, setReconnectedMsg] = useState(false);
  const [preflightMsg, setPreflightMsg] = useState<string | null>(null);
  const [preflightActive, setPreflightActive] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Messaggi Segreti ──────────────────────────────────────────────────────
  interface ChatMsg {
    id: string; sessionId: string;
    senderPlayerId: string; senderNickname: string;
    receiverPlayerId: string | null; receiverNickname: string | null;
    text: string; isAnonymous: boolean; destination: 'private' | 'tv';
    createdAt: number; readAt: number | null;
    reactions: Array<{ playerId: string; emoji: string; createdAt: number }>;
  }
  const [chatInbox, setChatInbox] = useState<ChatMsg[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatTab, setChatTab] = useState<'inbox' | 'nuovo'>('inbox');
  const [chatDndEnabled, setChatDndEnabled] = useState(false);
  const [chatPopup, setChatPopup] = useState<ChatMsg | null>(null);
  const chatPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Composer state
  const [compStep, setCompStep] = useState<1|2|3|4>(1);
  const [compReceiver, setCompReceiver] = useState<{ id: string; nickname: string } | null>(null);
  const [compAnon, setCompAnon] = useState(false);
  const [compDest, setCompDest] = useState<'private'|'tv'>('private');
  const [compText, setCompText] = useState('');
  const [compSending, setCompSending] = useState(false);
  const [compSent, setCompSent] = useState(false);
  const [compError, setCompError] = useState('');
  // Reaction state
  const [reactingTo, setReactingTo] = useState<ChatMsg | null>(null);
  const [replyText, setReplyText] = useState('');

  const chatUnread = chatInbox.filter(m => !m.readAt).length;
  const EMOJI_REACTIONS = ['❤️','🔥','😂','😳','👀','🙈'];
  // Keep DND ref in sync so socket listeners (which close over [on]) always see current value
  const chatDndRef = useRef(false);
  useEffect(() => { chatDndRef.current = chatDndEnabled; }, [chatDndEnabled]);
  const phaseRef = useRef<'code' | 'nickname' | 'lobby' | 'playing' | 'ended'>('code');
  const playerRef = useRef<HomePlayer | null>(null);
  const prevGameSlugRef = useRef<string | null>(null);
  const prevCurrentRoundRef = useRef<number>(-1);
  // Tracks the last known roundPayload.mode so home:state can detect flow→game transitions
  // even when slug/round haven't changed (flow uses same slot: gameSlug=sfida-ballo, round=0).
  const currentModeRef = useRef<string>('');
  // ── Sync state tracking ────────────────────────────────────────────────────
  const lastSeenVersionRef = useRef<number>(0);
  const lastStateAtRef = useRef<number>(Date.now());

  const { on, emit, connected: socketConnected } = useEventSocket(null);

  // Keep refs in sync with state so socket handlers always see current values
  const setPhase = useCallback((p: 'code' | 'nickname' | 'lobby' | 'playing' | 'ended') => {
    phaseRef.current = p;
    _setPhase(p);
  }, []);
  const setPlayer = useCallback((fn: HomePlayer | null | ((prev: HomePlayer | null) => HomePlayer | null)) => {
    if (typeof fn === 'function') {
      _setPlayer(prev => {
        const next = fn(prev);
        playerRef.current = next;
        return next;
      });
    } else {
      playerRef.current = fn;
      _setPlayer(fn);
    }
  }, []);

  // Restore saved session on mount
  useEffect(() => {
    const saved = getSavedJoin();

    if (urlCode) {
      // If we have a saved join for this exact code, restore directly — skip nickname prompt
      if (saved && saved.joinCode === urlCode) {
        fetch(`/api/home/sessions/${saved.sessionId}`)
          .then(r => r.ok ? r.json() : null)
          .then((d: { session: HomeSession; players: HomePlayer[] } | null) => {
            if (!d || d.session.status === 'ended') { clearJoin(); lookupSession(urlCode); return; }
            const p = d.players.find(pl => pl.id === saved.playerId);
            if (!p) { clearJoin(); lookupSession(urlCode); return; }
            setSession(d.session);
            setPlayers(d.players);
            setPlayer(p);
            setNickname(saved.nickname);
            if (d.session.status === 'playing') {
              setPhase('playing');
              setAnswered(null);
              setRevealed(false);
              startRoundTimer(d.session.roundPayload ?? {});
            } else {
              setPhase('lobby');
            }
          })
          .catch(() => { clearJoin(); lookupSession(urlCode); });
        return;
      }
      // No matching saved join — ask for nickname as before
      lookupSession(urlCode);
      return;
    }

    // No urlCode in URL — try restoring from any saved join
    if (!saved) return;
    fetch(`/api/home/sessions/${saved.sessionId}`)
      .then(r => r.ok ? r.json() : null)
      .then((d: { session: HomeSession; players: HomePlayer[] } | null) => {
        if (!d || d.session.status === 'ended') { clearJoin(); return; }
        const p = d.players.find(pl => pl.id === saved.playerId);
        if (!p) { clearJoin(); return; }
        setSession(d.session);
        setPlayers(d.players);
        setPlayer(p);
        setNickname(saved.nickname);
        if (d.session.status === 'playing') {
          setPhase('playing');
          setAnswered(null);
          setRevealed(false);
          startRoundTimer(d.session.roundPayload ?? {});
        } else {
          setPhase('lobby');
        }
      })
      .catch(() => clearJoin());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Join home socket room — re-join on socket reconnect to survive ping-timeout cycles
  useEffect(() => {
    if (!session?.id) return;
    const sid = session.id;
    emit('join:home', sid);
    const socket = getSocket();
    const onReconnect = () => {
      _log('[HomeFlow] phone socket reconnected — re-joining home room', sid);
      emit('join:home', sid);
      // P1: Re-register player so server marks them isConnected=true again.
      // Without this, isConnected stays false after reconnect → quiz effectiveCount drops,
      // booking purge removes them, and host sees phantom disconnected players.
      if (playerRef.current?.id) {
        emit('home:player_register', { sessionId: sid, playerId: playerRef.current.id, playerToken: gettonePlayerHome(sid) });
        _log('[PlayerIdentity] re-registered after reconnect', { sid, playerId: playerRef.current.id });
      }
    };
    socket.on('connect', onReconnect);
    return () => {
      socket.off('connect', onReconnect);
      emit('leave:home', sid);
    };
  }, [session?.id, emit]);

  // Register phone for home-flow booking/disconnect tracking
  useEffect(() => {
    if (!session?.id || !player?.id) return;
    emit('home:player_register', { sessionId: session.id, playerId: player.id, playerToken: gettonePlayerHome(session.id) });
  }, [session?.id, player?.id, emit]);

  // ── forceResync ────────────────────────────────────────────────────────────
  // Canonical resync: fetches fresh server state, replaces all local state,
  // re-registers socket, aligns timers from server timestamps.
  const forceResync = useCallback(async (reason: string) => {
    const sid = session?.id;
    const pid = player?.id;
    if (!sid || !pid || resyncLoading) return;
    _log('[HomeSync] forceResync start');
    _log('[HomeSync] reason:', reason);
    setResyncLoading(true);
    try {
      const resp = await fetch(`/api/home/sessions/${sid}`);
      if (!resp.ok) { _log('[HomeSync] fetch failed', resp.status); return; }
      const data = await resp.json() as { session: HomeSession; players: HomePlayer[]; stateVersion?: number };
      const fetchedVersion = data.stateVersion ?? 0;
      _log('[HomeSync] fetched version:', fetchedVersion);
      _log('[HomeSync] local version:', lastSeenVersionRef.current);

      // Replace session + players entirely
      setSession(data.session);
      setPlayers(data.players);
      const me = data.players.find(p => p.id === pid);
      if (me) setPlayer(me);

      // Riconcilia la FASE dallo stato scaricato: un resync (ritorno in primo piano,
      // riconnessione socket) mentre il telefono è ancora in lobby deve farlo entrare
      // nel gioco se la TV l'ha già avviato — altrimenti resta appeso su "la TV sta
      // scegliendo…" finché non si ricarica a mano.
      if (data.session.status === 'playing' && phaseRef.current === 'lobby') {
        setPhase('playing');
      } else if (data.session.status === 'ended' && phaseRef.current !== 'ended') {
        setPhase('ended');
      }

      // Update version tracking
      if (fetchedVersion > 0) {
        lastSeenVersionRef.current = fetchedVersion;
      }
      lastStateAtRef.current = Date.now();

      // Reset transient UI state
      setAnswered(null);
      setRevealed(false);
      setWordbackSolved(false);
      setCoppiePreviewUntil(null);

      // Re-align timer from server timestamps (not from full duration)
      if (data.session.status === 'playing') {
        const rMode = String(data.session.roundPayload?.mode ?? '');
        if (rMode !== 'home-percorso') {
          startRoundTimer(data.session.roundPayload ?? {});
          _log('[HomeSync] timer aligned from server timestamps, mode=', rMode);
        }
      }

      // Re-join socket room + re-register player
      emit('join:home', sid);
      emit('home:player_register', { sessionId: sid, playerId: pid, playerToken: gettonePlayerHome(sid) });
      _log('[HomeSync] socket rejoined');
      _log('[HomeSync] state replaced');

      setReconnectedMsg(true);
      setTimeout(() => setReconnectedMsg(false), 3000);
    } catch (err) {
      _log('[HomeSync] error', err);
    } finally {
      setResyncLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, player?.id, resyncLoading, emit, setPlayer]);

  // Auto-resync on socket reconnect (handles Chrome tab suspension / network blip)
  useEffect(() => {
    const socket = getSocket();
    const onConnect = () => {
      if (phaseRef.current === 'playing' || phaseRef.current === 'lobby') {
        _log('[HomeSync] socket reconnected while', phaseRef.current, '— auto-resyncing');
        setTimeout(() => { void forceResync('socket-reconnect'); }, 800);
      }
    };
    socket.on('connect', onConnect);
    return () => { socket.off('connect', onConnect); };
  }, [forceResync]);

  // ── Heartbeat watchdog ─────────────────────────────────────────────────────
  // Every 3s while playing: if no state update for >8s → forceResync.
  useEffect(() => {
    const interval = setInterval(() => {
      if (phaseRef.current !== 'playing') return;
      const staleSince = Date.now() - lastStateAtRef.current;
      if (staleSince > 8000) {
        _log('[HomeSync] heartbeat: no update for', staleSince, 'ms — forcing resync');
        void forceResync('heartbeat-stale');
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [forceResync]);

  // ── Visibility / focus / online listeners ─────────────────────────────────
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (phaseRef.current === 'playing' || phaseRef.current === 'lobby')) {
        _log('[HomeSync] tab became visible — resyncing');
        void forceResync('visibilitychange');
      }
    };
    const onFocus = () => {
      if (phaseRef.current === 'playing' || phaseRef.current === 'lobby') {
        _log('[HomeSync] window focused — resyncing');
        void forceResync('window-focus');
      }
    };
    const onOnline = () => {
      _log('[HomeSync] network back online — resyncing');
      void forceResync('online');
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [forceResync]);

  // Polling fallback in lobby
  useEffect(() => {
    if (phase !== 'lobby' || !session?.id) return;
    const sid = session.id;
    const interval = setInterval(() => {
      fetch(`/api/home/sessions/${sid}`)
        .then(r => r.ok ? r.json() : null)
        .then((data: { session: HomeSession; players: HomePlayer[] } | null) => {
          if (!data) return;
          setPlayers(data.players);
          if (data.session.status === 'playing') {
            setSession(data.session);
            setPhase('playing');
            setAnswered(null);
            setRevealed(false);
            startRoundTimer(data.session.roundPayload ?? {});
          } else if (data.session.status === 'ended') {
            setSession(data.session);
            setPhase('ended');
            clearJoin();
          } else {
            setSession(data.session);
          }
        })
        .catch(() => {});
    }, 2000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, session?.id]);

  // Polling fallback in playing phase — recovers from missed socket events.
  // PRIMARY FIX: stateVersion comparison catches ANY server-side change within the same round
  // (e.g. Sara'Musica question→reveal, Adult challenge→voting, Quizzone phase changes).
  // Legacy slug/round/flowPhase checks are kept as secondary safety net.
  const flowPhaseRef = useRef<string>('');
  flowPhaseRef.current = String(session?.roundPayload?.gameFlowPhase ?? '');
  const knownFlowModeRef = useRef<string>('');
  knownFlowModeRef.current = String(session?.roundPayload?.mode ?? '');

  useEffect(() => {
    if (phase !== 'playing' || !session?.id) return;
    const sid = session.id;
    const knownSlug = session.gameSlug;
    const knownRound = session.currentRound;
    const interval = setInterval(() => {
      fetch(`/api/home/sessions/${sid}`)
        .then(r => r.ok ? r.json() : null)
        .then((data: { session: HomeSession; players: HomePlayer[]; stateVersion?: number } | null) => {
          if (!data) return;

          const polledVersion = data.stateVersion ?? 0;
          const slugChanged = data.session.gameSlug !== knownSlug;
          const roundChanged = data.session.currentRound !== knownRound;
          const notPlaying = data.session.status !== 'playing';
          const polledMode = String(data.session.roundPayload?.mode ?? '');
          const polledFlowPhase = String(data.session.roundPayload?.gameFlowPhase ?? '');
          const isFlow = polledMode === 'home-flow' || knownFlowModeRef.current === 'home-flow';
          const flowPhaseChanged = isFlow && polledFlowPhase !== flowPhaseRef.current;
          // Version-driven: any server state change (even same round, same slug) triggers replace.
          // Uso `!==` e non `>`: il contatore versione è in-memory e si azzera a ogni riavvio del
          // server (redeploy Replit). Con `>` un telefono che aveva già una versione alta non
          // rileverebbe mai il reset (server torna a 1) e resterebbe senza rete di recupero. Ogni
          // differenza — server avanti (evento perso) o indietro (reset) — deve far riallineare.
          const versionStale = polledVersion > 0 && polledVersion !== lastSeenVersionRef.current;

          if (versionStale) {
            _log('[HomeSync] polling caught stale state version', lastSeenVersionRef.current, '→', polledVersion);
            lastSeenVersionRef.current = polledVersion;
            lastStateAtRef.current = Date.now();
          }

          // Always update players
          setPlayers(data.players);
          const cur = playerRef.current;
          if (cur) { const me = data.players.find(p => p.id === cur.id); if (me) setPlayer(me); }

          if (versionStale || slugChanged || roundChanged || notPlaying || flowPhaseChanged) {
            if (flowPhaseChanged) {
              _log('[HomeFlow] phone polling: gameFlowPhase', flowPhaseRef.current, '→', polledFlowPhase);
            }
            setSession(data.session);
            if (data.session.status === 'lobby') {
              setPhase('lobby');
            } else if (data.session.status === 'ended') {
              setPhase('ended');
              clearJoin();
            } else if (data.session.status === 'playing') {
              if (slugChanged || roundChanged) {
                prevGameSlugRef.current = data.session.gameSlug;
                prevCurrentRoundRef.current = data.session.currentRound;
                setAnswered(null);
                setRevealed(false);
                startRoundTimer(data.session.roundPayload ?? {});
              } else if (versionStale) {
                // Same round but state changed (phase change inside game) — reset transient UI
                setAnswered(null);
                setRevealed(false);
                startRoundTimer(data.session.roundPayload ?? {});
              }
            }
          }
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, session?.id, session?.gameSlug, session?.currentRound]);

  // Socket listeners — registered once per `on` instance.
  // Use phaseRef/playerRef (not state) to avoid re-registration on every phase change,
  // which would cause missed events during the cleanup/setup window.
  useEffect(() => {
    const u1 = on<{ session: HomeSession; players: HomePlayer[]; stateVersion?: number }>('home:state', (d) => {
      // Track version + timestamp for heartbeat watchdog and polling comparison.
      // Adotto sempre la versione del server per lo stato che sto applicando adesso: con `>` il
      // ref resterebbe bloccato in alto dopo un riavvio del server (contatore azzerato) e il
      // polling non rileverebbe mai più il reset.
      if (d.stateVersion !== undefined) {
        lastSeenVersionRef.current = d.stateVersion;
      }
      lastStateAtRef.current = Date.now();
      const newMode  = String(d.session.roundPayload?.mode ?? '');
      const prevMode = currentModeRef.current;
      const cur = playerRef.current;
      if (cur) { const me = d.players.find(p => p.id === cur.id); if (me) setPlayer(me); }
      setSession(d.session);
      setPlayers(d.players);
      if (d.session.status === 'playing') {
        if (phaseRef.current === 'lobby') {
          setPhase('playing');
          setAnswered(null);
          setRevealed(false);
          currentModeRef.current = newMode;
          if (newMode !== 'home-flow') startRoundTimer(d.session.roundPayload ?? {});
        } else if (phaseRef.current === 'playing') {
          // ── Fallback: flow→real-game mode transition detected in home:state ──
          // Fires when home:round was missed but home:state arrived with the real game payload.
          // currentModeRef is updated by the home:round handler first (normal path),
          // so this branch only acts when home:round truly never arrived.
          if (prevMode === 'home-flow' && newMode !== 'home-flow' && newMode !== '') {
            _log('[BalloFlow] home:state: flow→game transition (fallback)', prevMode, '→', newMode);
            setAnswered(null);
            setRevealed(false);
            currentModeRef.current = newMode;
            startRoundTimer(d.session.roundPayload ?? {});
          } else if (
            d.session.gameSlug !== prevGameSlugRef.current ||
            d.session.currentRound !== prevCurrentRoundRef.current
          ) {
            // Game changed OR round advanced — missed home:game_started / home:round event
            setAnswered(null);
            setRevealed(false);
            currentModeRef.current = newMode;
            startRoundTimer(d.session.roundPayload ?? {});
          } else {
            // Same game/round — just keep mode ref in sync
            currentModeRef.current = newMode;
          }
        }
        prevGameSlugRef.current = d.session.gameSlug;
        prevCurrentRoundRef.current = d.session.currentRound;
      }
      if (d.session.status === 'ended') setPhase('ended');
    });

    const u2 = on<{ session: HomeSession; players: HomePlayer[] }>('home:board', (d) => {
      setSession(d.session);
      setPlayers(d.players);
      setPhase('lobby');
    });

    const u3 = on<{ session: HomeSession; players: HomePlayer[]; payload: Record<string,unknown> }>('home:game_started', (d) => {
      prevGameSlugRef.current = d.session.gameSlug;
      setSession(d.session);
      setPlayers(d.players);
      setPhase('playing');
      setAnswered(null);
      setRevealed(false);
      // Flow pilot: no round timer during theme_select/booking/confirm/countdown
      if (String(d.session.roundPayload?.mode ?? '') !== 'home-flow') {
        startRoundTimer(d.payload ?? {});
      }
    });

    const u4 = on<{ round: number; payload: Record<string,unknown> }>('home:round', (d) => {
      const roundMode = String(d.payload?.mode ?? '');
      const prevMode  = currentModeRef.current;
      currentModeRef.current = roundMode;
      prevCurrentRoundRef.current = d.round;
      _log('[BalloFlow] home:round → mode:', roundMode, '| prevMode:', prevMode, '| round:', d.round);
      setSession(prev => prev ? { ...prev, currentRound: d.round, roundPayload: d.payload } : prev);
      setAnswered(null);
      setRevealed(false);
      setWordbackSolved(false);
      setWordbackTimedOut(false);
      _log('[WordBackTimer] next round reset — wordbackSolved + wordbackTimedOut cleared');
      startRoundTimer(d.payload ?? {});
    });

    const u5 = on<{ session: HomeSession; players: HomePlayer[]; gameSlug: string }>('home:game_ended', (d) => {
      setSession(d.session);
      setPlayers(d.players);
      const cur = playerRef.current;
      if (cur) { const me = d.players.find(p => p.id === cur.id); if (me) setPlayer(me); }
      setPhase('lobby');
    });

    const u6 = on<{ session: HomeSession; players: HomePlayer[] }>('home:champion', (d) => {
      setSession(d.session);
      setPlayers(d.players);
      const cur = playerRef.current;
      if (cur) { const me = d.players.find(p => p.id === cur.id); if (me) setPlayer(me); }
      setPhase('ended');
      clearJoin();
    });

    const u7 = on<{ payload: Record<string,unknown>; players: HomePlayer[] }>('home:card_flip', (d) => {
      setSession(prev => prev ? { ...prev, roundPayload: d.payload } : prev);
      if (d.players) {
        setPlayers(d.players);
        const cur = playerRef.current;
        if (cur) { const me = d.players.find(p => p.id === cur.id); if (me) setPlayer(me); }
      }
    });

    // Ballo auto-scoring result — optimistically update this player's score;
    // the full round advance arrives moments later via home:round or home:game_ended
    const u8 = on<{ winnerId: string; winnerNickname: string; points: number }>('home:ballo_result', (d) => {
      const cur = playerRef.current;
      if (cur && cur.id === d.winnerId) {
        setPlayer(prev => prev ? { ...prev, score: prev.score + d.points } : prev);
      }
    });

    const u9 = on<{ sessionId: string; round: number; correctIndex: number }>('home:quiz_all_answered', (d) => {
      _log('[QuizTrace:phone] received home:quiz_all_answered', d);
      // All players answered — reveal answer on phone even if this player hasn't answered yet
      if (timerRef.current) clearInterval(timerRef.current);
      setRevealed(true);
      _log('[QuizTrace:phone] showing result');
    });

    // Admin sensitivity broadcast — TV host can adjust ballo sensitivity mid-session
    const u10 = on<{ sensitivity: number }>('home:ballo_sensitivity', (d) => {
      if (typeof d.sensitivity === 'number') setAdminSensitivity(d.sensitivity);
    });

    // TV host clicked "Attiva visibilità 10 secondi" — show all coppie cards on phone
    const u11 = on<{ sessionId: string; until: number }>('home:coppie_visibility_preview', (d) => {
      if (typeof d.until === 'number') {
        setCoppiePreviewUntil(d.until);
        // Auto-clear after the window expires
        setTimeout(() => setCoppiePreviewUntil(null), d.until - Date.now() + 200);
      }
    });

    const u12 = on<{ guesserId: string; guesserNickname?: string; word?: string; pts: number }>('home:wordback_correct', () => {
      _log('[WordBackTimer] correct received on phone — stopping timer');
      if (timerRef.current) clearInterval(timerRef.current);
      setWordbackSolved(true);
      _log('[WordBackTimer] timer stopped');
    });

    const u13Phone = on<{ reason: string; guesserId: string; suggesterId: string; word: string; bonusPlayerIds: string[]; bonusPoints: number }>('home:wordback_timeout', () => {
      _log('[WordBackTimer] timeout received on phone — locking round');
      if (timerRef.current) clearInterval(timerRef.current);
      setWordbackTimedOut(true);
    });

    // ── Messaggi Segreti socket listeners ────────────────────────────────────
    const uChat1 = on<{ message: unknown }>('home:chat_receive', (d) => {
      const msg = d.message as ChatMsg;
      if (!msg?.id) return;
      setChatInbox(prev => {
        if (prev.some(m => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      // Suppress popup during active performing modes (use ref to avoid stale closure)
      const mode = currentModeRef.current;
      const isPerforming = ['home-karaoke', 'home-ballo', 'home-wordback', 'home-percorso', 'home-adult', 'home-saramusica'].includes(mode);
      if (!chatDndRef.current && !isPerforming) {
        setChatPopup(msg);
        if (chatPopupTimerRef.current) clearTimeout(chatPopupTimerRef.current);
        chatPopupTimerRef.current = setTimeout(() => setChatPopup(null), 7000);
      }
    });

    const uChat2 = on<{ inbox?: unknown[]; updatedMessage?: unknown }>('home:chat_inbox_update', (d) => {
      if (d.inbox) {
        setChatInbox(d.inbox as ChatMsg[]);
      } else if (d.updatedMessage) {
        const updated = d.updatedMessage as ChatMsg;
        setChatInbox(prev => prev.map(m => m.id === updated.id ? updated : m));
      }
    });

    const uChat3 = on<{ playerId: string; dnd: boolean }>('home:chat_dnd_updated', (d) => {
      if (d.playerId === playerRef.current?.id) setChatDndEnabled(d.dnd);
    });

    // Regia/Presenter ha aggiunto tempo → flash "+Ns" verde (il timer si riallinea da home:state)
    const uAddTime = on<{ seconds: number }>('home:add_time', (d) => {
      setAddTimeFlash({ id: Date.now(), seconds: Number(d.seconds ?? 15) });
    });

    return () => { u1?.(); u2?.(); u3?.(); u4?.(); u5?.(); u6?.(); u7?.(); u8?.(); u9?.(); u10?.(); u11?.(); u12?.(); u13Phone?.(); uChat1?.(); uChat2?.(); uChat3?.(); uAddTime?.(); };
  // Only re-register when the socket `on` function changes (new connection)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  useEffect(() => {
    if (!addTimeFlash) return;
    const t = setTimeout(() => setAddTimeFlash(null), 1500);
    return () => clearTimeout(t);
  }, [addTimeFlash]);

  const startTimer = useCallback((seconds: number) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setTimeLeft(seconds);
    let t = seconds;
    timerRef.current = setInterval(() => {
      t -= 1;
      setTimeLeft(t);
      if (t <= 0) { clearInterval(timerRef.current!); setRevealed(true); }
    }, 1000);
  }, []);

  useEffect(() => () => { if (timerRef.current) clearInterval(timerRef.current); }, []);

  // Server-authoritative timer: prefers roundEndsAt when present, falls back to roundStartedAt+timeLimit.
  // Prevents timer reset on phone reload — phones join mid-round with the correct countdown.
  const startRoundTimer = useCallback((payload: Record<string, unknown>) => {
    // WordBack manages its own per-round timer on TV — phone has no countdown
    const mode = String(payload.mode ?? '');
    if (mode === 'home-wordback' || mode === 'home-wordback-booking' || mode === 'home-wordback-setup') {
      if (timerRef.current) clearInterval(timerRef.current);
      setTimeLeft(null);
      return;
    }
    // Priority 1: explicit roundEndsAt (server-stamped absolute deadline)
    const endsAt = payload.roundEndsAt as string | null;
    if (endsAt) {
      const remaining = Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000));
      if (remaining <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        setTimeLeft(0); setRevealed(true);
      } else {
        startTimer(remaining);
      }
      return;
    }
    // Priority 2: derive from roundStartedAt + timeLimit
    const tl = Number(payload.timeLimit ?? 30);
    const rsa = payload.roundStartedAt as string | null;
    const remaining = rsa
      ? Math.max(0, Math.ceil(tl - (Date.now() - new Date(rsa).getTime()) / 1000))
      : tl;
    if (remaining <= 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      setTimeLeft(0);
      setRevealed(true);
    } else {
      startTimer(remaining);
    }
  }, [startTimer]);

  // ── API ───────────────────────────────────────────────────────────────────────

  const lookupSession = async (c: string) => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/home/sessions/by-code/${c}`);
      if (!r.ok) { setError(r.status === 404 ? 'Codice non trovato' : 'Sessione non disponibile'); return; }
      const data = await r.json() as { session: HomeSession; players: HomePlayer[] };
      setSession(data.session);
      setPlayers(data.players);
      setPhase('nickname');
    } catch { setError('Errore di rete — riprova'); }
    finally { setLoading(false); }
  };

  const joinSession = async () => {
    if (!session || !nickname.trim()) return;
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/join`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ nickname: nickname.trim() }),
      });
      if (!r.ok) { const err = await r.json() as { error: string }; setError(err.error ?? 'Errore'); return; }
      const p: HomePlayer & { playerToken?: string } = await r.json();
      if (p.playerToken) ricordaPlayerHome(session.id, p.playerToken);
      setPlayer(p);
      saveJoin(session.id, session.joinCode, p.id, nickname.trim());
      // Carica il selfie (se scelto) → avatar in cerchio in tutti i giochi.
      if (selfie) {
        try {
          const ar = await fetch(`/api/home/sessions/${session.id}/players/${p.id}/avatar`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataUrl: selfie }),
          });
          if (ar.ok) { const { url } = await ar.json() as { url: string }; setPlayer(prev => prev ? { ...prev, avatarUrl: url } : prev); }
        } catch { /* il selfie è opzionale: si continua comunque */ }
      }
      // iOS Shake to Undo mitigation: clear nickname immediately so the input
      // value (and its undo stack) is gone before phase transition unmounts it.
      setNickname('');
      (document.activeElement as HTMLElement)?.blur?.();
      window.getSelection()?.removeAllRanges();
      document.body.style.userSelect = 'none';
      document.body.style.setProperty('-webkit-user-select', 'none');
      document.body.style.touchAction = 'manipulation';

      // Fetch updated state
      try {
        const sr = await fetch(`/api/home/sessions/${session.id}`);
        if (sr.ok) {
          const sd = await sr.json() as { session: HomeSession; players: HomePlayer[] };
          setPlayers(sd.players);
          setSession(sd.session);
        }
      } catch { /* ignore */ }

      if (session.status === 'playing') {
        setPhase('playing');
        setAnswered(null); setRevealed(false);
        startRoundTimer(session.roundPayload ?? {});
      } else {
        setPhase('lobby');
      }
    } catch { setError('Errore di rete — riprova'); }
    finally { setLoading(false); }
  };

  /**
   * handleEnterRoom — wraps joinSession with a global device preflight.
   *
   * All permission requests (motion, orientation, microphone) are initiated
   * SYNCHRONOUSLY before the first await so iOS honours the gesture call stack.
   * join and preflight run in parallel; preflight is capped at 2 s.
   * Room entry is NEVER blocked by denied/unsupported permissions.
   */
  const handleEnterRoom = async () => {
    // ── VERY FIRST LINE — proof of execution ────────────────────────────────
    _log('[DevicePreflight] HANDLE ENTER CALLED');

    if (!session || !nickname.trim() || loading) return;

    // Debug badge — visible for 3 s regardless of phase transition
    setPreflightActive(true);
    setTimeout(() => setPreflightActive(false), 3000);

    setPreflightMsg('Preparazione dispositivo…');

    // ── 1. Fire ALL permission requests synchronously ───────────────────────
    // Must happen before any `await` — iOS links requestPermission() to the
    // gesture call stack; an await breaks that link.
    _log('[DevicePreflight] audio — unlocking AudioContext');
    let audioUnlocked = false;
    try {
      const ac = new AudioContext();
      audioUnlocked = true;
      void ac.suspend().then(() => ac.close());
    } catch { /* ignore — iOS 14 quirk */ }

    const dme = typeof DeviceMotionEvent !== 'undefined'
      ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> })
      : null;
    const doe = typeof DeviceOrientationEvent !== 'undefined'
      ? (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      : null;

    let motionPermP: Promise<string>;
    if (dme && typeof dme.requestPermission === 'function') {
      let p: Promise<string>;
      try { p = dme.requestPermission(); } catch { p = Promise.resolve('denied'); }
      motionPermP = p;
      _log('[DevicePreflight] motion — requestPermission kicked');
    } else {
      motionPermP = Promise.resolve(typeof DeviceMotionEvent !== 'undefined' ? 'granted' : 'unsupported');
      _log('[DevicePreflight] motion — no requestPermission API, auto-resolved');
    }

    let orientPermP: Promise<string>;
    if (doe && typeof doe.requestPermission === 'function') {
      let p: Promise<string>;
      try { p = doe.requestPermission(); } catch { p = Promise.resolve('denied'); }
      orientPermP = p;
      _log('[DevicePreflight] orientation — requestPermission kicked');
    } else {
      orientPermP = Promise.resolve(typeof DeviceOrientationEvent !== 'undefined' ? 'granted' : 'unsupported');
      _log('[DevicePreflight] orientation — no requestPermission API, auto-resolved');
    }

    let micPermP: Promise<string>;
    if (navigator.mediaDevices?.getUserMedia) {
      micPermP = navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then(stream => { stream.getTracks().forEach(t => t.stop()); return 'granted'; })
        .catch(() => 'denied');
      _log('[DevicePreflight] microphone — getUserMedia kicked');
    } else {
      micPermP = Promise.resolve('unsupported');
      _log('[DevicePreflight] microphone — getUserMedia unavailable');
    }

    // ── 2. SpeechRecognition detection (sync, no permission needed) ─────────
    const speechRecognitionSupported = !!(
      (window as unknown as Record<string, unknown>).SpeechRecognition ??
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );
    _log('[DevicePreflight] speechRecognition', { speechRecognitionSupported });

    // ── 3. Join + preflight run in parallel — join is never blocked ─────────
    void joinSession();

    const preflightCap = new Promise<void>(res => setTimeout(res, 2000));
    await Promise.race([
      Promise.allSettled([motionPermP, orientPermP, micPermP]),
      preflightCap,
    ]);

    // ── 4. Collect results (take whatever resolved within the cap) ──────────
    const settled = await Promise.allSettled([motionPermP, orientPermP, micPermP]);
    const motionPerm = settled[0].status === 'fulfilled' ? settled[0].value : 'unknown';
    const orientPerm = settled[1].status === 'fulfilled' ? settled[1].value : 'unknown';
    const micPerm    = settled[2].status === 'fulfilled' ? settled[2].value : 'unknown';

    _log('[DevicePreflight] motion', motionPerm);
    _log('[DevicePreflight] orientation', orientPerm);
    _log('[DevicePreflight] microphone', micPerm);

    const caps = {
      audioUnlocked,
      motionPermission: motionPerm,
      orientationPermission: orientPerm,
      microphonePermission: micPerm,
      speechRecognitionSupported,
      timestamp: Date.now(),
    };
    _log('[DevicePreflight] result', caps);
    try { sessionStorage.setItem('ideagame:device-capabilities', JSON.stringify(caps)); } catch { /* ignore */ }

    // Mirror mic grant to the wordback-specific key so PressToTalkAnswer skips
    // its own getUserMedia bridge when player later books as INDOVINO.
    if (micPerm === 'granted') {
      try { sessionStorage.setItem('ideagame:wordback-mic-ready', 'true'); } catch { /* ignore */ }
    }

    // Mirror motion grant to localStorage so GameFlowPhone sensorPerm picks it up.
    if (motionPerm === 'granted') {
      try { localStorage.setItem('ideagame:motion-permission', 'granted'); } catch { /* ignore */ }
    }

    const allOk = micPerm === 'granted' && motionPerm !== 'denied' && orientPerm !== 'denied';
    setPreflightMsg(allOk ? 'Pronto' : 'Alcune funzioni useranno modalità alternativa');
    setTimeout(() => setPreflightMsg(null), 1500);
  };

  const addScore = async (points: number) => {
    if (!session || !player) return;
    const newScore = player.score + points;
    const r = await fetch(`/api/home/sessions/${session.id}/score`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ playerId: player.id, points: newScore }),
    }).catch(() => null);
    if (!r || r.status === 409) {
      setError('Tempo scaduto!');
      return;
    }
    setPlayer(prev => prev ? {...prev, score: newScore} : prev);
  };

  const flipCard = async (cardId: string) => {
    if (!session || !player) return;
    await fetch(`/api/home/sessions/${session.id}/flip`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ cardId, playerId: player.id }),
    });
  };

  // ── Chat helpers ──────────────────────────────────────────────────────────
  const resetComposer = useCallback(() => {
    setCompStep(1); setCompReceiver(null); setCompAnon(false);
    setCompDest('private'); setCompText(''); setCompSent(false); setCompError('');
  }, []);

  const sendChatMessage = useCallback(async () => {
    if (!session || !player || !compText.trim() || compSending) return;
    if (compDest === 'private' && !compReceiver) return;
    setCompSending(true); setCompError('');
    emit('home:chat_send', {
      sessionId: session.id,
      senderPlayerId: player.id,
      senderNickname: player.nickname,
      receiverPlayerId: compReceiver?.id ?? null,
      receiverNickname: compReceiver?.nickname ?? null,
      text: compText.trim(),
      isAnonymous: compAnon,
      destination: compDest,
    });
    setCompSent(true); setCompText('');
    setTimeout(() => { setCompSent(false); resetComposer(); }, 2000);
    setCompSending(false);
  }, [session, player, compText, compSending, compDest, compReceiver, compAnon, emit, resetComposer]);

  const toggleDnd = useCallback(() => {
    if (!session || !player) return;
    const next = !chatDndEnabled;
    setChatDndEnabled(next);
    emit('home:chat_toggle_dnd', { sessionId: session.id, playerId: player.id, dnd: next });
  }, [session, player, chatDndEnabled, emit]);

  const sendReaction = useCallback((msg: ChatMsg, emoji: string, textReply?: string) => {
    if (!session || !player) return;
    emit('home:chat_reaction', { sessionId: session.id, messageId: msg.id, playerId: player.id, emoji, textReply });
    setReactingTo(null); setReplyText('');
  }, [session, player, emit]);

  const markRead = useCallback((msg: ChatMsg) => {
    if (!session || !player || msg.readAt) return;
    emit('home:chat_mark_read', { sessionId: session.id, playerId: player.id, messageId: msg.id });
  }, [session, player, emit]);

  const openInbox = useCallback(() => {
    setChatOpen(true); setChatTab('inbox');
    if (session && player) emit('home:chat_get_inbox', { sessionId: session.id, playerId: player.id });
  }, [session, player, emit]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="hj-phone-lock relative flex min-h-dvh w-full flex-col overflow-hidden"
      style={{background:'#07061a'}}>

      <style>{`
        @keyframes hjAurora { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
        @keyframes hjPulse { 0%,100%{box-shadow:0 0 20px var(--ac,#F5B642)} 50%{box-shadow:0 0 40px var(--ac,#F5B642)} }
        @keyframes hjFloat { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-6px)} }
        @keyframes hjAddTime { 0%{opacity:0;transform:translateX(-50%) translateY(10px) scale(0.8)} 20%{opacity:1;transform:translateX(-50%) translateY(0) scale(1.1)} 100%{opacity:0;transform:translateX(-50%) translateY(-60px) scale(1)} }
        .hj-ring{animation:hjPulse 2.5s ease infinite}
        .hj-float{animation:hjFloat 3s ease-in-out infinite}
      `}</style>

      {/* +Ns verde (Regia/Presenter ha aggiunto tempo) */}
      {addTimeFlash && (
        <div key={addTimeFlash.id} className="pointer-events-none fixed left-1/2 top-24 z-[9997]"
          style={{ transform: 'translateX(-50%)', animation: 'hjAddTime 1.5s ease-out forwards' }}>
          <div style={{ fontSize: '3.5rem', fontWeight: 900, color: '#34D399', textShadow: '0 0 24px rgba(52,211,153,0.7)' }}>
            +{addTimeFlash.seconds}s
          </div>
        </div>
      )}


      {/* ── Messaggi Segreti: floating ✉️ button (nascosto in Lockdown: schermate a tutto schermo come il book) ── */}
      {player && !(phase === 'playing' && String(session?.roundPayload?.mode) === 'home-lockdown') && (
        <button onClick={openInbox}
          className="fixed z-[9990] flex h-11 w-11 items-center justify-center rounded-full"
          style={(session?.gameSlug === 'karaoke-battle' || String(session?.roundPayload?.mode) === 'home-karaoke')
            ? {top:76,right:12,background:'linear-gradient(135deg,#FF2EA6,#27E7FF)',boxShadow:'0 0 20px rgba(255,46,166,0.55)',border:'1px solid rgba(39,231,255,0.6)'}
            : {top:76,right:12,background:'linear-gradient(135deg,#7c3aed,#4f1d96)',boxShadow:'0 0 20px rgba(124,58,237,0.5)',border:'1px solid rgba(168,85,247,0.6)'}}>
          <Mail className="h-5 w-5 text-white"/>
          {chatUnread > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-black text-white">
              {chatUnread > 9 ? '9+' : chatUnread}
            </span>
          )}
        </button>
      )}

      {/* ── Cambia partita: via d'uscita dal riaggancio automatico ──
          Chi apre /home/join e viene riagganciato a una serata ancora attiva ma
          SBAGLIATA deve poter tornare al codice, sia in attesa (lobby) sia nelle
          schermate d'attesa "playing" (es. "l'animatore sta scegliendo…"). A gioco
          attivo chiede conferma, per non uscire per sbaglio. Nascosto nelle
          schermate fullscreen di Lockdown (come l'inbox, seguono il book). */}
      {player && !(phase === 'playing' && String(session?.roundPayload?.mode) === 'home-lockdown') && (
        <button onClick={() => {
            if (phase === 'playing' && !window.confirm('Uscire da questa partita e inserire un altro codice?')) return;
            clearJoin();
            window.location.replace('/home/join');
          }}
          className="fixed z-[9990] left-3 top-[76px] flex h-9 items-center gap-1 rounded-full px-3 text-[12px] font-bold"
          style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.25)', color: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(4px)' }}>
          ⎋ Cambia partita
        </button>
      )}

      {/* ── Messaggi Segreti: incoming popup ── */}
      {chatPopup && (
        <div className="fixed bottom-24 inset-x-3 z-[9991] rounded-2xl p-4 shadow-2xl safe-bottom"
          style={{background:'rgba(20,10,50,0.96)',border:'1px solid rgba(168,85,247,0.5)',backdropFilter:'blur(16px)'}}>
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg"
              style={{background:'rgba(168,85,247,0.2)',border:'1px solid rgba(168,85,247,0.4)'}}>✉️</div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-black uppercase tracking-widest mb-0.5" style={{color:'#A855F7'}}>
                {chatPopup.isAnonymous ? 'Qualcuno in sala…' : chatPopup.senderNickname}
              </div>
              <div className="text-sm text-white/90 line-clamp-2">{chatPopup.text}</div>
            </div>
            <button onClick={() => setChatPopup(null)} className="shrink-0 text-white/30">
              <X className="h-4 w-4"/>
            </button>
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={() => { setChatPopup(null); openInbox(); }}
              className="flex-1 rounded-xl py-2 text-sm font-black"
              style={{background:'rgba(168,85,247,0.25)',border:'1px solid rgba(168,85,247,0.5)',color:'#c084fc'}}>
              Apri
            </button>
            <button onClick={() => { markRead(chatPopup); setReactingTo(chatPopup); setChatPopup(null); setChatOpen(true); setChatTab('inbox'); }}
              className="flex-1 rounded-xl py-2 text-sm font-black"
              style={{background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.15)',color:'rgba(255,255,255,0.6)'}}>
              Reagisci
            </button>
          </div>
        </div>
      )}

      {/* ── ROOT-LEVEL PREFLIGHT OVERLAYS ─────────────────────────────────────
           Fixed position — survive AnimatePresence phase transitions.
           preflightMsg: status text shown after join tapped.
           preflightActive: red debug badge for 3 s (proof of execution).
           Mostrato SOLO con ?debug=1: in produzione il giocatore non deve vederlo. ── */}
      {preflightActive && new URLSearchParams(window.location.search).has('debug') && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] pointer-events-none">
          <div className="rounded-xl px-4 py-2 text-sm font-black tracking-wide"
            style={{background:'#dc2626',color:'#fff',boxShadow:'0 0 20px rgba(220,38,38,0.7)'}}>
            PREFLIGHT ACTIVE
          </div>
        </div>
      )}
      {preflightMsg && (
        <div className="fixed left-1/2 -translate-x-1/2 z-[9998] pointer-events-none" style={{ bottom: 'max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 1rem))' }}>
          <div className="flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-black"
            style={{
              background: preflightMsg === 'Pronto'
                ? 'rgba(34,197,94,0.92)'
                : 'rgba(251,146,60,0.92)',
              color: '#0a0015',
              boxShadow: '0 4px 30px rgba(0,0,0,0.5)',
              backdropFilter: 'blur(8px)',
            }}>
            {preflightMsg === 'Pronto'
              ? <Check className="h-4 w-4 flex-shrink-0" />
              : <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" />}
            {preflightMsg}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">

        {/* ── CODE ── */}
        {phase === 'code' && (
          <motion.div key="code" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0,y:-20}}
            className="relative flex min-h-dvh w-full flex-col">

            {/* Hero image — top 55% */}
            <div className="relative w-full overflow-hidden" style={{height:'55vh',minHeight:260}}>
              <img src="/jonny-world-promo.jpg" alt="Johhy's World"
                className="absolute inset-0 h-full w-full object-cover object-top"
                style={{objectPosition:'center 15%'}}/>
              {/* Bottom fade into form panel */}
              <div className="absolute inset-x-0 bottom-0 h-28"
                style={{background:'linear-gradient(to bottom,transparent,#07061a)'}}/>
              {/* Top fade */}
              <div className="absolute inset-x-0 top-0 h-12"
                style={{background:'linear-gradient(to top,transparent,rgba(7,6,26,0.5))'}}/>
              {/* Logo reale (mai rigenerato) sopra la scena */}
              <div className="absolute inset-x-0 top-0 z-[2] flex justify-center px-6 pt-4">
                <img src="/jonny-world-logo-nobg.png" alt="Johhy's World" draggable={false}
                  className="w-auto object-contain" style={{height:118,filter:'drop-shadow(0 6px 20px rgba(0,0,0,0.7))'}}/>
              </div>
            </div>

            {/* Form panel — bottom 45% */}
            <div className="flex flex-1 flex-col items-center gap-5 px-5 pb-8 pt-2">
              <div className="text-center">
                <div className="text-display text-3xl font-black text-white">Entra nel Gioco</div>
                <div className="mt-1 text-sm" style={{color:'rgba(245,182,66,0.7)'}}>Inserisci il codice che vedi sullo schermo</div>
              </div>

              <input type="text" value={code} onChange={e => setCode(e.target.value.toUpperCase().trim())}
                onKeyDown={e => e.key==='Enter' && code.length>=4 && lookupSession(code)}
                placeholder="CODICE" maxLength={6}
                className="w-full max-w-sm rounded-2xl px-6 py-5 text-center text-3xl font-black uppercase tracking-[0.5em] focus:outline-none"
                style={{background:'rgba(255,255,255,0.07)',border:'2px solid rgba(245,182,66,0.55)',color:'#F5B642',caretColor:'#F5B642'}}/>

              {error && (
                <div className="w-full max-w-sm rounded-2xl px-4 py-3 text-sm font-bold"
                  style={{background:'rgba(239,68,68,0.18)',border:'1px solid rgba(239,68,68,0.4)',color:'#f87171'}}>
                  {error}
                </div>
              )}

              <button onClick={() => lookupSession(code)} disabled={loading||code.length<4}
                className="flex w-full max-w-sm items-center justify-center gap-3 rounded-2xl py-5 text-xl font-black text-black disabled:opacity-40"
                style={{background:'linear-gradient(135deg,#F5B642,#FF8C00)',boxShadow:'0 0 50px rgba(245,182,66,0.45)'}}>
                {loading ? <Loader2 className="h-6 w-6 animate-spin"/> : <ChevronRight className="h-6 w-6"/>} Avanti
              </button>

            </div>
          </motion.div>
        )}

        {/* ── NICKNAME ── */}
        {/* ── ENTRA IN CASA — skin Lockdown fedele al book (01-join), a tutto schermo ── */}
        {phase === 'nickname' && session && session.gameSlug === 'lockdown' && (
          <motion.div key="nickname-lockdown" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="lkp">
            <style>{LKD_CSS}</style>
            <div className="scene" style={{ backgroundImage:`url(${LK_DESIGN}kitchen.png)` }} />
            <div className="scrim" />
            <div className="body">
              <div className="hdr"><span className="brandtxt">LOCKDOWN</span><span className="pill">{session.joinCode}</span></div>
              <div className="hero">
                <div className="kick">La serata comincia qui</div>
                <div className="h1">{'Il tuo posto\nè pronto.'}</div>
                <div className="lead" style={{ whiteSpace:'pre-line' }}>{'Un nome, una faccia.\nAl resto pensa la casa.'}</div>
              </div>

              {/* Pannello unico del book: nome + selfie + "Scegli una foto" in una sola card. */}
              <input id="lkd-selfie" type="file" accept="image/*" capture="user" style={{ display:'none' }}
                onChange={async e => { const f = e.target.files?.[0]; if (f) { try { setSelfie(await fileToAvatarDataUrl(f)); } catch { /* ignore */ } } if (e.currentTarget) e.currentTarget.value=''; }} />
              <div className="panel">
                <div className="kick">Come ti chiami?</div>
                <input className="fld" type="text" value={nickname}
                  onChange={e => setNickname(e.target.value.slice(0,20))}
                  onKeyDown={e => e.key==='Enter' && nickname.trim() && void handleEnterRoom()}
                  placeholder="Il tuo nome" autoFocus
                  autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} />
                <label htmlFor="lkd-selfie" style={{ display:'flex', alignItems:'center', gap:14, cursor:'pointer', marginTop:2 }}>
                  <PlayerAvatar nickname={nickname||'?'} avatarColor={LOCK_GOLD} avatarUrl={selfie} size={52} ring="rgba(226,189,119,0.85)" />
                  <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                    <span style={{ font:'700 17px/1.1 "Baskerville Lockdown",serif', color:LOCK_CREAM }}>{selfie ? 'Selfie aggiunto' : 'Aggiungi un selfie'}</span>
                    <span style={{ font:'400 13px/1.2 "Baskerville Lockdown",serif', color:'rgba(184,203,197,.7)' }}>Facoltativo · puoi usare il ritratto</span>
                  </div>
                </label>
                <label htmlFor="lkd-selfie" className="btn btn-ghost" style={{ cursor:'pointer' }}>Scegli una foto</label>
              </div>

              {error && (
                <div style={{ width:'100%', borderRadius:14, padding:'12px 14px', font:'700 14px/1.3 "Baskerville Lockdown",serif', background:'rgba(239,68,68,0.16)', boxShadow:'inset 0 0 0 1.5px rgba(239,68,68,0.4)', color:'#fca5a5' }}>{error}</div>
              )}

              <div className="bbar">
                <button className="btn btn-gold" onClick={() => void handleEnterRoom()} disabled={loading||!nickname.trim()} style={{ opacity: (loading||!nickname.trim())?0.45:1 }}>
                  {loading ? <Loader2 className="h-5 w-5 animate-spin"/> : null} Entra in casa
                </button>
                <div className="villa-foot">
                  <div className="conn"><span className="dot"/>Partita {session.joinCode} · con il tuo Master</div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {phase === 'nickname' && session && session.gameSlug !== 'lockdown' && (
          <motion.div key="nickname" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0,y:-20}}
            className="relative flex min-h-dvh w-full flex-col">

            {/* Hero image — compact top */}
            <div className="relative w-full overflow-hidden" style={{height:'45vh',minHeight:220}}>
              <img src="/jonny-world-promo.jpg" alt="Johhy's World"
                className="absolute inset-0 h-full w-full object-cover"
                style={{objectPosition:'center 10%'}}/>
              <div className="absolute inset-x-0 bottom-0 h-24"
                style={{background:'linear-gradient(to bottom,transparent,#07061a)'}}/>
              <div className="absolute inset-x-0 top-0 h-10"
                style={{background:'linear-gradient(to top,transparent,rgba(7,6,26,0.4))'}}/>
              {/* Logo reale (mai rigenerato) sopra la scena */}
              <div className="absolute inset-x-0 top-0 z-[2] flex justify-center px-6 pt-3">
                <img src="/jonny-world-logo-nobg.png" alt="Johhy's World" draggable={false}
                  className="w-auto object-contain" style={{height:104,filter:'drop-shadow(0 6px 18px rgba(0,0,0,0.7))'}}/>
              </div>
              {/* Code badge overlay */}
              <div className="absolute bottom-8 left-0 right-0 flex justify-center">
                <div className="flex items-center gap-2 rounded-full px-5 py-2"
                  style={{background:'rgba(7,6,26,0.75)',border:'1px solid rgba(245,182,66,0.5)',backdropFilter:'blur(8px)'}}>
                  <span className="text-xs font-black uppercase tracking-widest" style={{color:'rgba(245,182,66,0.7)'}}>Codice</span>
                  <span className="text-base font-black tracking-widest" style={{color:'#F5B642'}}>{session.joinCode}</span>
                  <span className="text-xs" style={{color:'rgba(255,255,255,0.35)'}}>· {players.length} dentro</span>
                </div>
              </div>
            </div>

            {/* Form panel */}
            <div className="flex flex-1 flex-col items-center gap-5 px-5 pb-8 pt-3">
              <div className="text-center">
                <div className="text-display text-3xl font-black text-white">Come ti chiami?</div>
                <div className="mt-1 text-sm" style={{color:'rgba(168,85,247,0.8)'}}>Scegli il tuo nome da guerriero 🔥</div>
              </div>

              <input type="text" value={nickname} onChange={e => setNickname(e.target.value.slice(0,20))}
                onKeyDown={e => e.key==='Enter' && nickname.trim() && void handleEnterRoom()}
                placeholder="Il tuo nome..." autoFocus
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                className="w-full max-w-sm rounded-2xl px-6 py-5 text-center text-xl font-black focus:outline-none"
                style={{background:'rgba(255,255,255,0.07)',border:'2px solid rgba(168,85,247,0.55)',color:'#fff',caretColor:'#A855F7'}}/>

              {/* Selfie facoltativo — diventa il tuo avatar in cerchio in ogni gioco */}
              <label className="flex cursor-pointer flex-col items-center gap-2">
                <div style={{ position:'relative' }}>
                  <PlayerAvatar nickname={nickname||'?'} avatarColor="#A855F7" avatarUrl={selfie} size={92} ring="rgba(168,85,247,0.7)" />
                  <div style={{ position:'absolute', right:-2, bottom:-2, width:30, height:30, borderRadius:'50%', background:'#A855F7', display:'flex', alignItems:'center', justifyContent:'center', border:'2px solid #07061a' }}>
                    <Camera className="h-4 w-4 text-white"/>
                  </div>
                </div>
                <span className="text-xs font-bold" style={{ color:'rgba(255,255,255,0.5)' }}>{selfie ? 'Tocca per cambiare selfie' : 'Aggiungi un selfie (facoltativo)'}</span>
                <input type="file" accept="image/*" capture="user" className="hidden"
                  onChange={async e => { const f = e.target.files?.[0]; if (f) { try { setSelfie(await fileToAvatarDataUrl(f)); } catch { /* ignore */ } } if (e.currentTarget) e.currentTarget.value=''; }} />
              </label>

              {error && (
                <div className="w-full max-w-sm rounded-2xl px-4 py-3 text-sm font-bold"
                  style={{background:'rgba(239,68,68,0.18)',border:'1px solid rgba(239,68,68,0.4)',color:'#f87171'}}>
                  {error}
                </div>
              )}

              <button onClick={() => void handleEnterRoom()} disabled={loading||!nickname.trim()}
                className="flex w-full max-w-sm items-center justify-center gap-3 rounded-2xl py-5 text-xl font-black text-black disabled:opacity-40"
                style={{background:'linear-gradient(135deg,#A855F7,#7c3aed)',boxShadow:'0 0 50px rgba(168,85,247,0.5)'}}>
                {loading ? <Loader2 className="h-6 w-6 animate-spin"/> : <Check className="h-6 w-6"/>} Entra!
              </button>

              {/* preflightMsg is now shown at root level — survives phase transition */}
            </div>
          </motion.div>
        )}

        {/* ── LOBBY (attesa gioco) ── */}
        {phase === 'lobby' && player && session && (
          <motion.div key="lobby" initial={{opacity:0,scale:0.92}} animate={{opacity:1,scale:1}} exit={{opacity:0}}
            className="relative z-10 flex w-full max-w-sm flex-col items-center gap-6 text-center">

            {/* Avatar */}
            <div className="hj-ring flex h-24 w-24 items-center justify-center rounded-3xl text-2xl font-black text-black"
              style={{background:`linear-gradient(135deg,${player.avatarColor},${player.avatarColor}aa)`}}>
              {player.nickname.slice(0,2).toUpperCase()}
            </div>

            <div>
              <div className="text-display text-3xl font-black text-white">{player.nickname}</div>
              <div className="mt-1 text-lg font-black" style={{color:(session.gameSlug && GAME_INFO[session.gameSlug]?.color) || '#F5B642'}}>Sei dentro! 🎉</div>
            </div>

            {/* Score */}
            <div className="rounded-2xl px-6 py-3"
              style={{background:'rgba(245,182,66,0.15)',border:'1px solid rgba(245,182,66,0.4)'}}>
              <div className="text-xs font-black uppercase tracking-widest text-white/50">Punteggio</div>
              <div className="text-3xl font-black" style={{color:'#F5B642'}}>{player.score} pt</div>
            </div>

            {/* Scoreboard mini */}
            {players.length > 1 && (
              <div className="w-full rounded-3xl p-4"
                style={{background:'rgba(255,255,255,0.04)',border:'1px solid rgba(168,85,247,0.3)'}}>
                <div className="mb-2 text-xs font-black uppercase tracking-widest text-white/40">Classifica</div>
                <div className="flex flex-col gap-1.5">
                  {[...players].sort((a,b)=>b.score-a.score).slice(0,5).map((p,i)=>(
                    <div key={p.id} className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm"
                      style={p.id===player.id
                        ? {background:`${player.avatarColor}22`,border:`1px solid ${player.avatarColor}55`}
                        : {background:'rgba(255,255,255,0.04)'}}>
                      <span className="w-5 text-xs">{i===0?'🥇':i===1?'🥈':i===2?'🥉':`#${i+1}`}</span>
                      <span className={`flex-1 truncate text-left font-bold ${p.id===player.id?'text-white':'text-white/60'}`}>{p.nickname}</span>
                      <span className="text-xs font-black" style={{color:'#F5B642'}}>{p.score}pt</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(() => {
              // Attesa A TEMA del gioco: se la TV ha già scelto (lancio singolo) mostro
              // emoji/nome/colore di QUEL gioco; altrimenti il generico "sta scegliendo".
              const gi = session.gameSlug ? GAME_INFO[session.gameSlug] : null;
              const acc = gi?.color ?? '#A855F7';
              return (
                <div className="flex w-full flex-col items-center gap-3 rounded-3xl p-5"
                  style={{background:`${acc}14`,border:`1px solid ${acc}55`}}>
                  <div className="flex items-center gap-3">
                    {gi ? <span className="text-2xl">{gi.emoji}</span>
                        : <Loader2 className="h-6 w-6 animate-spin" style={{color:acc}}/>}
                    <div className="font-bold text-white/85">
                      {gi ? <>Sta per iniziare <span style={{color:acc}}>{gi.name}</span></>
                          : 'La TV sta scegliendo il gioco…'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-white/40">
                    <Loader2 className="h-4 w-4 animate-spin" style={{color:acc}}/>
                    {players.length} giocator{players.length!==1?'i':'e'} connessi
                  </div>
                </div>
              );
            })()}

            <img src="/jonny-master-nobg.png" alt="" className="h-20 w-auto object-contain opacity-80"
              style={{filter:'drop-shadow(0 0 30px rgba(245,182,66,0.35))'}}/>
          </motion.div>
        )}

        {/* ── PLAYING ── */}
        {/* LOCKDOWN — a tutto schermo come il design book: niente fascia Jonny, niente punti. */}
        {phase === 'playing' && player && session && String(session.roundPayload?.mode) === 'home-lockdown' && (
          <motion.div key="playing-lockdown" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 w-full" style={{ minHeight: '100dvh' }}>
            <LockdownController payload={session.roundPayload} player={player} session={session} />
          </motion.div>
        )}

        {phase === 'playing' && player && session && String(session.roundPayload?.mode) !== 'home-lockdown' && (
          <motion.div key="playing" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            className="relative z-10 mx-auto flex h-dvh w-full max-w-sm flex-col gap-2 px-3 pt-3"
            style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>

            {/* Intestazione (timer/round/punti/debug) — altezza fissa in cima */}
            <div className="flex shrink-0 flex-col gap-2">
            {/* Header */}
            <div className="flex items-center justify-between rounded-2xl px-4 py-3"
              style={{background:'rgba(0,0,0,0.5)',backdropFilter:'blur(14px)',border:'1px solid rgba(255,255,255,0.08)'}}>
              <div className="flex items-center gap-2">
                {session.gameSlug && GAME_INFO[session.gameSlug] && (
                  <span style={{color:GAME_INFO[session.gameSlug].color}}>
                    {GAME_INFO[session.gameSlug].icon}
                  </span>
                )}
                <div>
                  <div className="text-xs text-white/35">
                    {GAME_INFO[session.gameSlug??'']?.name ?? session.gameSlug} — Round {session.currentRound+1}/{session.totalRounds}
                  </div>
                  <div className="text-sm font-black text-white">{player.nickname}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="rounded-xl px-4 py-2 text-center transition-all"
                  style={timeLeft!==null&&timeLeft<=5
                    ? {background:'rgba(239,68,68,0.22)',border:'2px solid rgba(239,68,68,0.65)'}
                    : {background:'rgba(255,255,255,0.08)',border:'1px solid rgba(255,255,255,0.14)'}}>
                  <div className="text-2xl font-black tabular-nums"
                    style={{color:timeLeft!==null&&timeLeft<=5?'#F87171':'#fff'}}>
                    {timeLeft ?? '—'}
                  </div>
                </div>
                {/* 🔄 Riaggancia — emergency resync button */}
                <button
                  onClick={() => { void forceResync('manual-button'); }}
                  disabled={resyncLoading}
                  title="Riaggancia — risincronizza con il server"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 10,
                    padding: '6px 8px',
                    fontSize: 16,
                    color: resyncLoading ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.45)',
                    cursor: resyncLoading ? 'not-allowed' : 'pointer',
                    lineHeight: 1,
                  }}>
                  {resyncLoading ? '⏳' : '🔄'}
                </button>
                {reconnectedMsg && (
                  <div className="rounded-full px-3 py-1 text-xs font-black"
                    style={{background:'rgba(34,197,94,0.2)',border:'1px solid rgba(34,197,94,0.5)',color:'#4ade80'}}>
                    ✅ Riconnesso
                  </div>
                )}
              </div>
            </div>

            {/* Score */}
            <div className="flex justify-center">
              <div className="rounded-full px-5 py-1.5 text-base font-black"
                style={{background:'rgba(245,182,66,0.18)',border:'1px solid rgba(245,182,66,0.45)',color:'#F5B642'}}>
                {player.score} punti
              </div>
            </div>

            {/* ── Emergency debug panel (?debug=1 only) ─────────────────── */}
            {new URLSearchParams(window.location.search).has('debug') && (() => {
              const p = session.roundPayload;
              const mode = String(p.mode ?? '—');
              const gfp  = String((p as Record<string,unknown>).gameFlowPhase ?? '—');
              const motPerm = (() => {
                try { return localStorage.getItem('ideagame:motion-permission') ?? 'null'; }
                catch { return 'err'; }
              })();
              const browserBlocked = (() => {
                const ua2 = (typeof navigator !== 'undefined' ? navigator.userAgent : '') || '';
                const isIOS2 = /iPad|iPhone|iPod/.test(ua2) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
                const blocked2 = ['CriOS','FxiOS','Instagram','FBAN','FBAV'].some(t => ua2.includes(t));
                const safari2 = ua2.includes('Safari') && !ua2.includes('CriOS') && !ua2.includes('FxiOS');
                return isIOS2 && blocked2 && !safari2;
              })();
              const rows: [string, string, boolean|undefined][] = [
                ['phase',           phase,           phase === 'playing'],
                ['mode',            mode,            undefined],
                ['gameFlowPhase',   gfp,             undefined],
                ['motionPerm(ls)',  motPerm,         motPerm === 'granted'],
                ['browserBlocked', String(browserBlocked), !browserBlocked],
                ['socket',         socketConnected ? '✅ connected' : '❌ disconnected', socketConnected],
                ['gameSlug',       session.gameSlug ?? '—', undefined],
                ['round',          String(session.currentRound), undefined],
              ];
              return (
                <div style={{
                  background: 'rgba(0,0,0,0.92)', border: '1px solid rgba(250,204,21,0.5)',
                  borderRadius: 12, padding: '8px 12px', fontSize: 10, fontFamily: 'monospace',
                  color: '#facc15', display: 'flex', flexDirection: 'column', gap: 3,
                }}>
                  <div style={{ fontWeight: 900, fontSize: 11, marginBottom: 2 }}>🔬 DEBUG PANEL</div>
                  {rows.map(([label, val, ok]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ opacity: 0.55 }}>{label}</span>
                      <span style={{ color: ok === false ? '#f87171' : ok === true ? '#4ade80' : '#facc15' }}>{val}</span>
                    </div>
                  ))}
                </div>
              );
            })()}

            </div>{/* fine intestazione fissa */}

            {/* Corpo-gioco — scalato per entrare SEMPRE in una schermata (mai pulsanti tagliati) */}
            <ScreenFit style={{ flex: 1, minHeight: 0 }} pad={2}>
            <div style={{ width: 'min(calc(100vw - 24px), 24rem)' }}>
            <PhoneController
              session={session}
              player={player}
              players={players}
              revealed={revealed}
              answered={answered}
              timeLeft={timeLeft}
              onAnswer={(idx) => {
                setAnswered(idx);
                if (timerRef.current) clearInterval(timerRef.current);
                setRevealed(true);
                const p = session.roundPayload;
                if (String(p.mode)==='home-quiz' && idx===Number(p.correctIndex)) {
                  void addScore(Number(p.points ?? 200));
                }
                // Report answer to server so it can detect when all players answered
                if (String(p.mode) === 'home-quiz' && player) {
                  _log('[QuizTrace:phone] answer submitted', { playerId: player.id, round: session.currentRound, answer: idx });
                  void fetch(`/api/home/sessions/${session.id}/answer`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ playerId: player.id, answerIndex: idx, round: session.currentRound }),
                  }).then(r => r.json()).then(d => _log('[QuizTrace:phone] answer POST response', d)).catch(err => _log('[QuizTrace:phone] answer POST failed', err));
                }
              }}
              onFlip={flipCard}
              onScore={addScore}
              emit={emit}
              adminSensitivity={adminSensitivity}
              coppiePreviewUntil={coppiePreviewUntil}
              wordbackSolved={wordbackSolved}
              wordbackTimedOut={wordbackTimedOut}
            />
            </div>
            </ScreenFit>
          </motion.div>
        )}

        {/* ── ENDED (champion) ── */}
        {phase === 'ended' && player && (
          <motion.div key="ended" initial={{opacity:0,scale:0.9}} animate={{opacity:1,scale:1}}
            className="relative z-10 flex w-full max-w-sm flex-col items-center gap-6 text-center">
            <img src="/jonny-world-hero.png" alt="" className="h-32 w-auto object-contain"
              style={{filter:'drop-shadow(0 0 50px rgba(245,182,66,0.5))'}}/>
            <div>
              <div className="text-display text-5xl font-black text-white">🏆 Fine!</div>
              <div className="mt-2 text-2xl font-black" style={{color:'#F5B642'}}>{player.score} punti totali!</div>
            </div>
            <div className="flex w-full flex-col gap-2">
              {[...players].sort((a,b)=>b.score-a.score).map((p,i)=>{
                const MEDALS=['🥇','🥈','🥉'];
                const isSelf = p.id===player.id;
                return (
                  <div key={p.id} className="flex items-center gap-3 rounded-2xl px-4 py-3"
                    style={isSelf
                      ? {background:'linear-gradient(135deg,rgba(245,182,66,0.25),rgba(245,182,66,0.1))',border:'2px solid rgba(245,182,66,0.5)'}
                      : {background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.1)'}}>
                    <div className="text-2xl w-8 text-center">{MEDALS[i]??`#${i+1}`}</div>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black"
                      style={{background:AVATAR_COLORS[i%AVATAR_COLORS.length],color:'#000'}}>
                      {p.nickname.slice(0,2).toUpperCase()}
                    </div>
                    <div className="flex-1 text-left">
                      <div className={`text-sm font-black ${isSelf?'text-yellow-400':'text-white'}`}>{p.nickname}</div>
                    </div>
                    <div className={`text-lg font-black ${isSelf?'text-yellow-400':'text-white/60'}`}>{p.score}pt</div>
                  </div>
                );
              })}
            </div>
            {/* Safe exit — tucked away, not a primary CTA */}
            <button onClick={() => { clearJoin(); navigate('/'); }}
              className="text-[10px] opacity-20 hover:opacity-40 transition-opacity"
              style={{color:'rgba(255,255,255,0.5)'}}>
              esci dalla sessione
            </button>
          </motion.div>
        )}

      </AnimatePresence>

      {/* ── Messaggi Segreti: full-screen modal ── */}
      {chatOpen && player && session && (
        <div className="fixed inset-0 z-[99990] flex flex-col" style={{background:'rgba(7,6,26,0.97)',backdropFilter:'blur(10px)'}}>
          {/* Header */}
          <div className="flex items-center justify-between border-b px-4 pb-3 pt-10" style={{borderColor:'rgba(124,58,237,0.3)'}}>
            <button onClick={() => { setChatOpen(false); setReactingTo(null); resetComposer(); }}>
              <X className="h-6 w-6 text-white/60"/>
            </button>
            <div className="text-lg font-black text-white">💌 Messaggi Segreti</div>
            <button onClick={toggleDnd}
              className="flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
              style={{background:chatDndEnabled?'rgba(239,68,68,0.2)':'rgba(255,255,255,0.08)',border:chatDndEnabled?'1px solid rgba(239,68,68,0.5)':'1px solid rgba(255,255,255,0.15)',color:chatDndEnabled?'#f87171':'rgba(255,255,255,0.5)'}}>
              {chatDndEnabled ? <BellOff className="h-3 w-3"/> : <Bell className="h-3 w-3"/>} DND
            </button>
          </div>
          {/* Tabs */}
          <div className="flex border-b" style={{borderColor:'rgba(124,58,237,0.2)'}}>
            {(['inbox','nuovo'] as const).map(t => (
              <button key={t} onClick={() => { setChatTab(t); if (t==='nuovo') resetComposer(); }}
                className="flex-1 py-3 text-sm font-black uppercase tracking-widest"
                style={{color:chatTab===t?'#A855F7':'rgba(255,255,255,0.35)',borderBottom:chatTab===t?'2px solid #A855F7':'2px solid transparent'}}>
                {t==='inbox'?`📬 Inbox${chatInbox.length>0?` (${chatInbox.length})`:''}` : '✏️ Nuovo'}
              </button>
            ))}
          </div>
          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4">
            {chatTab==='inbox' ? (
              chatInbox.length===0 ? (
                <div className="flex flex-col items-center gap-3 py-16 text-center">
                  <div className="text-4xl">📭</div>
                  <div className="text-white/40 text-sm">Nessun messaggio ricevuto</div>
                  {chatDndEnabled && <div className="text-xs text-red-400/70">🔕 Non disturbare attivo</div>}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {chatInbox.slice().reverse().map(msg => (
                    <div key={msg.id} className="rounded-2xl p-4" onClick={() => markRead(msg)}
                      style={{background:msg.readAt?'rgba(255,255,255,0.04)':'rgba(168,85,247,0.12)',border:msg.readAt?'1px solid rgba(255,255,255,0.08)':'1px solid rgba(168,85,247,0.4)'}}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="text-xs font-black" style={{color:msg.readAt?'rgba(255,255,255,0.5)':'#A855F7'}}>
                          {msg.isAnonymous ? '🎭 Qualcuno in sala…' : `💬 ${msg.senderNickname}`}
                        </div>
                        <div className="text-[10px] text-white/25">
                          {new Date(msg.createdAt).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}
                        </div>
                      </div>
                      <div className="text-sm text-white/90 mb-2">{msg.text}</div>
                      {msg.reactions.length>0 && (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {msg.reactions.map((r,i) => (
                            <span key={i} className="rounded-full px-2 py-0.5 text-xs" style={{background:'rgba(255,255,255,0.1)'}}>{r.emoji}</span>
                          ))}
                        </div>
                      )}
                      {reactingTo?.id===msg.id ? (
                        <div className="mt-2">
                          <div className="flex flex-wrap gap-2 mb-2">
                            {EMOJI_REACTIONS.map(em => (
                              <button key={em} onClick={() => sendReaction(msg, em)}
                                className="text-xl rounded-full w-9 h-9 flex items-center justify-center"
                                style={{background:'rgba(255,255,255,0.1)'}}>
                                {em}
                              </button>
                            ))}
                          </div>
                          {!msg.isAnonymous && (
                            <div className="flex gap-2">
                              <input value={replyText} onChange={e => setReplyText(e.target.value.slice(0,160))}
                                placeholder="Rispondi… (max 160)" maxLength={160}
                                className="flex-1 rounded-xl px-3 py-2 text-sm text-white focus:outline-none"
                                style={{background:'rgba(255,255,255,0.08)',border:'1px solid rgba(168,85,247,0.4)',fontSize:16}}/>
                              <button onClick={() => replyText.trim() && sendReaction(msg,'💬',replyText)}
                                className="rounded-xl px-4 py-2 text-sm font-black"
                                style={{background:'rgba(168,85,247,0.3)',color:'#c084fc'}}>
                                <Send className="h-4 w-4"/>
                              </button>
                            </div>
                          )}
                          <button onClick={() => { setReactingTo(null); setReplyText(''); }}
                            className="mt-1 text-xs text-white/30">annulla</button>
                        </div>
                      ) : (
                        <button onClick={() => { setReactingTo(msg); setReplyText(''); }}
                          className="text-xs font-black rounded-full px-3 py-1"
                          style={{background:'rgba(255,255,255,0.07)',color:'rgba(255,255,255,0.4)'}}>
                          Reagisci
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : (
              /* ── Composer ── */
              compSent ? (
                <div className="flex flex-col items-center gap-4 py-16 text-center">
                  <div className="text-5xl">✅</div>
                  <div className="text-xl font-black text-white">Messaggio inviato</div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {/* Step 1: Recipient */}
                  {compStep===1 && (
                    <>
                      <div className="text-sm font-black uppercase tracking-widest text-white/50">Scegli il destinatario</div>
                      <button onClick={() => { setCompReceiver(null); setCompDest('tv'); setCompStep(3); }}
                        className="flex items-center gap-3 rounded-2xl p-4 text-left"
                        style={{background:'rgba(245,182,66,0.1)',border:'1px solid rgba(245,182,66,0.3)'}}>
                        <div className="text-2xl">📺</div>
                        <div>
                          <div className="font-black text-white">TV / Sala</div>
                          <div className="text-xs text-white/40">Mostrato sullo schermo durante le pause</div>
                        </div>
                      </button>
                      {players.filter(p => p.id!==player.id).map(p => (
                        <button key={p.id} onClick={() => { setCompReceiver({id:p.id,nickname:p.nickname}); setCompDest('private'); setCompStep(2); }}
                          className="flex items-center gap-3 rounded-2xl p-4 text-left"
                          style={{background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.1)'}}>
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-black text-sm"
                            style={{background:p.avatarColor,color:'#000'}}>
                            {p.nickname.slice(0,2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-black text-white">{p.nickname}</div>
                            <div className="text-xs" style={{color:p.isConnected?'#34D399':'#f87171'}}>
                              {p.isConnected?'● online':'○ offline'}
                            </div>
                          </div>
                        </button>
                      ))}
                    </>
                  )}
                  {/* Step 2: Firma (private) */}
                  {compStep===2 && (
                    <>
                      <button onClick={() => setCompStep(1)} className="flex items-center gap-1 text-xs text-white/40">
                        <ArrowLeft className="h-3 w-3"/> indietro
                      </button>
                      <div className="text-sm font-black uppercase tracking-widest text-white/50">Come vuoi firmare?</div>
                      {[{label:'Firmato',sub:'Il tuo nome è visibile',anon:false},{label:'Anonimo',sub:'Nessuno sa chi sei',anon:true}].map(opt => (
                        <button key={opt.label} onClick={() => { setCompAnon(opt.anon); setCompStep(4); }}
                          className="flex items-center gap-4 rounded-2xl p-4 text-left"
                          style={{background:'rgba(255,255,255,0.05)',border:'1px solid rgba(255,255,255,0.1)'}}>
                          <div className="text-2xl">{opt.anon?'🎭':'👤'}</div>
                          <div>
                            <div className="font-black text-white">{opt.label}</div>
                            <div className="text-xs text-white/40">{opt.sub}</div>
                          </div>
                        </button>
                      ))}
                    </>
                  )}
                  {/* Step 3: Firma (TV) */}
                  {compStep===3 && (
                    <>
                      <button onClick={() => setCompStep(1)} className="flex items-center gap-1 text-xs text-white/40">
                        <ArrowLeft className="h-3 w-3"/> indietro
                      </button>
                      <div className="text-sm font-black uppercase tracking-widest text-white/50">Come vuoi firmare?</div>
                      {[{label:'Firmato',anon:false},{label:'Anonimo',anon:true}].map(opt => (
                        <button key={opt.label} onClick={() => { setCompAnon(opt.anon); setCompStep(4); }}
                          className="flex items-center gap-4 rounded-2xl p-4 text-left"
                          style={{background:'rgba(255,255,255,0.05)',border:'1px solid rgba(255,255,255,0.1)'}}>
                          <div className="text-2xl">{opt.anon?'🎭':'👤'}</div>
                          <div className="font-black text-white">{opt.label}</div>
                        </button>
                      ))}
                    </>
                  )}
                  {/* Step 4: Testo */}
                  {compStep===4 && (
                    <>
                      <button onClick={() => setCompStep(compDest==='tv'?3:2)} className="flex items-center gap-1 text-xs text-white/40">
                        <ArrowLeft className="h-3 w-3"/> indietro
                      </button>
                      <div className="text-sm font-black uppercase tracking-widest text-white/50">
                        {compDest==='tv'?'📺 Messaggio per la sala':`💬 A: ${compReceiver?.nickname??''}`}
                        <span className="ml-2 text-xs normal-case text-white/25">{compAnon?'(anonimo)':`(da: ${player.nickname})`}</span>
                      </div>
                      <textarea value={compText} onChange={e => setCompText(e.target.value.slice(0,160))}
                        placeholder="Scrivi il tuo messaggio…" maxLength={160} rows={4}
                        className="w-full rounded-2xl px-4 py-3 text-sm text-white resize-none focus:outline-none"
                        style={{background:'rgba(255,255,255,0.07)',border:'1px solid rgba(168,85,247,0.4)'}}/>
                      <div className="text-right text-xs text-white/30">{compText.length}/160</div>
                      {compError && <div className="rounded-xl px-4 py-2 text-sm text-red-400" style={{background:'rgba(239,68,68,0.1)'}}>{compError}</div>}
                      <button onClick={() => void sendChatMessage()} disabled={!compText.trim()||compSending}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base font-black text-black disabled:opacity-40"
                        style={{background:'linear-gradient(135deg,#A855F7,#7c3aed)',boxShadow:'0 0 30px rgba(168,85,247,0.4)'}}>
                        {compSending?<Loader2 className="h-5 w-5 animate-spin"/>:<Send className="h-5 w-5"/>} INVIA
                      </button>
                    </>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}

    </div>
  );
}

// ── PhoneController ────────────────────────────────────────────────────────────

function PhoneController({
  session, player, players, revealed, answered, timeLeft,
  onAnswer, onFlip, onScore, emit, adminSensitivity, coppiePreviewUntil, wordbackSolved, wordbackTimedOut,
}: {
  session: HomeSession;
  player: HomePlayer;
  players: HomePlayer[];
  revealed: boolean;
  answered: number | null;
  timeLeft: number | null;
  onAnswer: (idx: number) => void;
  onFlip: (cardId: string) => void;
  onScore: (pts: number) => Promise<void>;
  emit: (event: string, data: unknown) => void;
  adminSensitivity?: number;
  coppiePreviewUntil?: number | null;
  wordbackSolved?: boolean;
  wordbackTimedOut?: boolean;
}) {
  const p = session.roundPayload;
  const mode = String(p.mode ?? 'home-quiz');
  const paused = !!(p as Record<string, unknown>).paused;

  const view = (() => {
    if (mode === 'home-flow')       return <GameFlowPhone session={session} player={player} emit={emit}/>;
    if (mode === 'home-quiz')       return <QuizController payload={p} revealed={revealed} answered={answered} onAnswer={onAnswer}/>;
    if (mode === 'home-quizzone')   return <QuizzoneController payload={p} session={session} player={player}/>;
    if (mode === 'home-coppie')     return <CoppieController payload={p} onFlip={onFlip} player={player} previewUntil={coppiePreviewUntil ?? null} sessionId={session.id}/>;
    if (mode === 'home-percorso')   return <PercorsoHomeController sessionId={session.id} player={player} payload={p} timeLeft={timeLeft}/>;
    if (mode === 'home-lockdown')   return <LockdownController payload={p} player={player} session={session} />;
    if (mode === 'home-saramusica') return <SaraMusicaController payload={p} player={player} session={session}/>;
    if (mode === 'home-adult')      return <AdultController payload={p} player={player} session={session} players={players}/>;
    if (mode === 'home-ballo')      return <BalloController payload={p} timeLeft={timeLeft} sessionId={session.id} emit={emit} playerId={player.id} nickname={player.nickname} avatarColor={player.avatarColor} round={session.currentRound} adminSensitivity={adminSensitivity ?? 1.0}/>;
    if (mode === 'home-wordback-setup') return <WordBackSetupController payload={p} player={player} session={session}/>;
    if (mode === 'home-wordback' || mode === 'home-wordback-booking')   return <WordBackController payload={p} timeLeft={timeLeft} player={player} sessionId={session.id} emit={emit} wordbackSolved={wordbackSolved ?? false} wordbackTimedOut={wordbackTimedOut ?? false}/>;
    if (mode === 'home-karaoke')    return <KaraokeController payload={p} sessionId={session.id}/>;
    if (mode === 'home-freestyle')  return <FreestyleController payload={p} timeLeft={timeLeft} sessionId={session.id} playerId={player.id}/>;
    // New Karaoke Live / Freestyle Battle v3 — detected from gameConfig
    const ks = session.gameConfig?.karaokeHomeState as KaraokeHomeState | undefined;
    if (session.gameSlug === 'karaoke-battle' && ks?.version === 3) {
      return <KaraokeLiveController sessionId={session.id} playerId={player.id} nickname={player.nickname} avatarColor={player.avatarColor} initialState={ks} />;
    }
    return <div className="text-center text-white/40 py-8">In attesa del gioco…</div>;
  })();

  return (
    <>
      {view}
      {/* Pausa (Regia/Presenter): blocca ogni input sul telefono finché non si riprende. */}
      {paused && (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-3"
          style={{ background: 'rgba(7,6,26,0.9)', backdropFilter: 'blur(6px)' }}>
          <div className="text-7xl animate-pulse">⏸️</div>
          <div className="text-3xl font-black" style={{ color: '#F5B642' }}>IN PAUSA</div>
          <div className="text-white/60 text-sm font-bold">Lo show riprende tra un attimo…</div>
        </div>
      )}
    </>
  );
}

// ── WordBackSetupController ────────────────────────────────────────────────────
// Phone shown during home-wordback-setup phases

function WordBackSetupController({ payload, player, session }: {
  payload: Record<string, unknown>;
  player: HomePlayer;
  session: HomeSession;
}) {
  const phase = String(payload.phase ?? 'setup_choice');
  const WB_COL = '#67E8F9';
  const [theme, setTheme] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [busy, setBusy] = useState(false);

  const propose = async () => {
    const trimmed = theme.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await fetch(`/api/home/sessions/${session.id}/wordback/jonny-propose`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ theme: trimmed, playerId: player.id, nickname: player.nickname }),
      });
      setSubmitted(trimmed);
      setTheme('');
    } finally { setBusy(false); }
  };

  if (phase === 'setup_jonny_input') return (
    <div className="flex flex-col items-center gap-6 py-6 px-4 text-center w-full max-w-sm mx-auto">
      <div className="text-5xl">🤖</div>
      <div className="text-xl font-black text-yellow-300">Proponi un tema!</div>
      <div className="text-white/50 text-sm">L'animatore sceglierà tra i temi proposti</div>

      {submitted ? (
        <div className="w-full rounded-2xl px-5 py-4 text-center"
          style={{background:'rgba(250,204,21,0.12)',border:'2px solid rgba(250,204,21,0.4)'}}>
          <div className="text-yellow-300 font-black text-lg">✓ Proposta inviata!</div>
          <div className="text-white/60 text-sm mt-1">"{submitted}"</div>
          <button onClick={() => setSubmitted('')}
            className="mt-3 text-xs text-white/40 underline">Cambia proposta</button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 w-full">
          <input
            className="w-full rounded-xl px-4 py-3 text-white font-bold text-center outline-none text-lg"
            style={{background:'rgba(255,255,255,0.08)',border:`2px solid ${WB_COL}44`}}
            placeholder="es. Cucina, Anni 80, Animali…"
            value={theme}
            onChange={e => setTheme(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void propose(); }}
            maxLength={40}
            autoComplete="off"
          />
          <button onClick={() => void propose()}
            disabled={!theme.trim() || busy}
            className="w-full rounded-xl py-3 font-black text-slate-900 text-lg transition-all disabled:opacity-40"
            style={{background:WB_COL}}>
            {busy ? 'Invio…' : 'Proponi 💬'}
          </button>
        </div>
      )}
    </div>
  );

  // All other setup phases: waiting screen
  const msgs: Record<string, string> = {
    setup_choice:            "L'animatore sta scegliendo la modalità…",
    setup_preset:            "L'animatore sta scegliendo il tema…",
    setup_jonny_diff:        "L'animatore sta configurando Johhy…",
    setup_jonny_generating:  "Johhy sta creando le parole… 🤖",
  };
  const msg = msgs[phase] ?? "Preparazione in corso…";

  return (
    <div className="flex flex-col items-center gap-5 py-10 px-4 text-center">
      <motion.div animate={{scale:[1,1.05,1]}} transition={{duration:1.5,repeat:Infinity}} className="text-5xl">💬</motion.div>
      <div className="text-lg font-bold text-white/70">{msg}</div>
      <div className="text-white/30 text-sm">Parola alle Spalle</div>
    </div>
  );
}

// ── QuizzoneThemeSuggestor ─────────────────────────────────────────────────────
// Phone component shown during setup_theme phase — player can suggest a theme

function QuizzoneThemeSuggestor({ session, player }: {
  session: HomeSession;
  player: HomePlayer;
}) {
  const QZ = '#F5B642';
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [busy, setBusy] = useState(false);

  // Tier gate: in demo i temi personalizzati sono disattivati (solo banco preset).
  const isDemo = String((session.gameConfig as Record<string, unknown> | undefined)?.tier ?? 'demo') !== 'full';

  const suggest = async () => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await fetch(`/api/home/sessions/${session.id}/quiz/suggest-theme`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, nickname: player.nickname, text: trimmed }),
      });
      setSubmitted(trimmed);
      setText('');
    } catch { /* best effort */ }
    finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-5 py-4 text-center">
      <motion.div animate={{ scale: [1,1.08,1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 2 }}
        className="text-5xl">⭐</motion.div>
      <div>
        <div className="text-display text-xl font-black text-white">Che tema per il Quizzone?</div>
        <div className="text-sm mt-1" style={{ color: QZ }}>
          {isDemo ? 'L\'host sceglie il tema sulla TV' : 'Proponi il tuo tema preferito!'}
        </div>
      </div>

      {isDemo ? (
        <div className="rounded-2xl px-5 py-4"
          style={{ background: 'rgba(168,85,247,0.12)', border: '1px solid rgba(168,85,247,0.35)' }}>
          <div className="text-2xl mb-1">🔒</div>
          <div className="text-sm font-bold text-white/70">Temi personalizzati solo in Full</div>
        </div>
      ) : submitted ? (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          className="rounded-2xl px-5 py-4"
          style={{ background: `${QZ}18`, border: `2px solid ${QZ}55` }}>
          <div className="text-2xl mb-1">✅</div>
          <div className="font-black text-white">Proposto: "{submitted}"</div>
          <button onClick={() => setSubmitted('')} className="text-xs mt-2 underline" style={{ color: QZ }}>
            Cambia proposta
          </button>
        </motion.div>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && void suggest()}
            placeholder="es. Anni 80, Film Disney, Rock…"
            maxLength={50}
            className="w-full rounded-2xl px-4 py-3 text-base font-bold text-white placeholder-white/30 outline-none"
            style={{ background: 'rgba(255,255,255,0.08)', border: `2px solid ${QZ}44` }}
          />
          <button
            onClick={() => void suggest()}
            disabled={!text.trim() || busy}
            className="w-full rounded-2xl py-4 text-base font-black text-black transition-all active:scale-95 disabled:opacity-40"
            style={{ background: `linear-gradient(135deg,${QZ},#F97316)` }}>
            {busy ? '⏳ Invio…' : '💡 Proponi tema'}
          </button>
        </div>
      )}

      <div className="text-xs text-white/30">L'host sceglierà il tema sulla TV</div>
    </div>
  );
}

// ── QuizController ─────────────────────────────────────────────────────────────

function QuizController({ payload, revealed, answered, onAnswer }: {
  payload: Record<string,unknown>;
  revealed: boolean;
  answered: number | null;
  onAnswer: (idx: number) => void;
}) {
  const answers = (payload.answers as string[]) ?? [];
  const correct = Number(payload.correctIndex ?? 0);
  const LETTERS = ['A','B','C','D'];
  const COLORS = ['#3B82F6','#EC4899','#EAB308','#10B981'];

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl p-4 text-center"
        style={{background:'rgba(168,85,247,0.12)',border:'1px solid rgba(168,85,247,0.35)'}}>
        <div className="text-sm font-black leading-snug text-white">{String(payload.question??'')}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {answers.map((ans,i)=>{
          const isCorrect = i===correct;
          const isAnswered = answered===i;
          let bg: string;
          if (revealed) {
            bg = isCorrect ? 'linear-gradient(135deg,#22c55e,#16a34a)' : 'rgba(255,255,255,0.04)';
          } else if (isAnswered) {
            bg = `linear-gradient(135deg,${COLORS[i]},${COLORS[i]}cc)`;
          } else {
            bg = `${COLORS[i]}22`;
          }
          return (
            <button key={i} onClick={() => !revealed && answered===null && onAnswer(i)}
              disabled={revealed || answered!==null}
              className="flex items-center gap-2 rounded-xl p-3 text-left text-sm font-black transition-all disabled:opacity-70"
              style={{background:bg,border:`1px solid ${COLORS[i]}55`,color:'#fff'}}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black"
                style={{background:'rgba(0,0,0,0.3)'}}>
                {LETTERS[i]}
              </span>
              <span className="text-xs leading-tight">{ans}</span>
              {revealed && isCorrect && <Check className="ml-auto h-4 w-4 shrink-0"/>}
            </button>
          );
        })}
      </div>
      {revealed && (
        <div className="rounded-xl p-3 text-center text-xs font-bold"
          style={answered===correct
            ? {background:'rgba(34,197,94,0.18)',color:'#4ade80',border:'1px solid rgba(34,197,94,0.35)'}
            : {background:'rgba(239,68,68,0.18)',color:'#f87171',border:'1px solid rgba(239,68,68,0.35)'}}>
          {answered===correct ? '✅ Risposta corretta!' : `❌ La risposta era: ${answers[correct]}`}
        </div>
      )}
    </div>
  );
}

// ── QuizzoneController — phone for live Quizzone ─────────────────────────────

interface QzcQuestion { type: string; question: string; answers: string[]; correctAnswerIndex: number; imageA?: string; imageB?: string; clues?: string[]; timeLimit: number; }
interface QzcRevealResult { playerId: string; answerIndex: number | null; correct: boolean; points: number; }
interface QzcRevealData { correctAnswerIndex: number; playerResults: QzcRevealResult[]; }

function QuizzoneController({ payload, session, player }: {
  payload: Record<string,unknown>;
  session: HomeSession;
  player: HomePlayer;
}) {
  const [answeredIdx, setAnsweredIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const phase = String(payload.phase ?? 'setup_theme');
  const currentIndex = Number(payload.currentIndex ?? -1);
  const questions = (payload.questions as QzcQuestion[]) ?? [];
  const currentQ = currentIndex >= 0 && currentIndex < questions.length ? questions[currentIndex] : null;
  const revealData = payload.revealData as QzcRevealData | null;
  const countdownValue = payload.countdownValue as number | null;
  const currentClueIndex = Number(payload.currentClueIndex ?? 0);
  const myResult = revealData?.playerResults.find(r => r.playerId === player.id) ?? null;
  const questionCount = Number(payload.questionCount ?? 10);
  const themeName = String(payload.themeName ?? '');

  // Reset answer when question changes
  useEffect(() => { setAnsweredIdx(null); setTimedOut(false); }, [currentIndex]);

  // Server-authoritative countdown — guard: only re-run when index or phase changes
  useEffect(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (phase !== 'question' || !currentQ) { setTimeLeft(null); return; }
    const endsAt = payload.questionEndsAt
      ? new Date(String(payload.questionEndsAt)).getTime()
      : null;
    if (!endsAt) { setTimeLeft(null); return; }
    // Guard: if already expired, show timeout immediately, do not start timer
    const initialRemaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    if (initialRemaining <= 0) { setTimeLeft(0); setTimedOut(true); return; }
    setTimedOut(false);
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
        setTimedOut(true);
      }
    };
    tick();
    timerRef.current = setInterval(tick, 250);
    return () => { if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; } };
  // questionEndsAt nelle deps: il "+15s/+30s" estende il deadline → il countdown si aggiorna anche sul telefono.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, currentIndex, payload.questionEndsAt]);

  const submitAnswer = async (idx: number) => {
    if (busy || answeredIdx !== null || phase !== 'question' || timedOut) return;
    setAnsweredIdx(idx);
    setBusy(true);
    try {
      await fetch(`/api/home/sessions/${session.id}/quiz/answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, answerIndex: idx }),
      });
    } finally { setBusy(false); }
  };

  const LETTERS = ['A','B','C','D'];
  const ANS_COLORS = ['#3B82F6','#EC4899','#EAB308','#10B981'];
  const TF_COLORS = ['#22c55e', '#ef4444'];

  // ── setup_theme: player can suggest a theme ────────────────────────────────
  if (phase === 'setup_theme') return <QuizzoneThemeSuggestor session={session} player={player}/>;

  // Waiting phases
  if (['setup_count','generating'].includes(phase)) return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <motion.div animate={{ scale:[1,1.05,1], opacity:[0.6,1,0.6] }} transition={{ repeat:Infinity, duration:2 }}
        className="text-6xl">⭐</motion.div>
      <div className="text-display text-xl font-black text-white">Il host sta configurando</div>
      <div className="text-base font-bold" style={{ color:'#F5B642' }}>il Quizzone…</div>
    </div>
  );

  // Countdown
  if (phase === 'countdown') return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <div className="text-base font-bold text-white/50">{themeName} · {questionCount} domande</div>
      <motion.div key={countdownValue} initial={{ scale:0.3, opacity:0 }} animate={{ scale:1, opacity:1 }}
        transition={{ type:'spring', stiffness:300, damping:15 }}
        className="text-display font-black" style={{ fontSize:'10rem', lineHeight:1, color:'#F5B642', textShadow:'0 0 60px rgba(245,182,66,0.6)' }}>
        {countdownValue ?? ''}
      </motion.div>
      <div className="text-xl font-black text-white/70">Preparati!</div>
    </div>
  );

  // Reveal phase — show personal result
  if (phase === 'reveal' && revealData && currentQ) {
    const correctAns = currentQ.answers[revealData.correctAnswerIndex] ?? '';
    return (
      <div className="flex flex-col gap-4 py-6 text-center">
        {myResult ? (
          <motion.div initial={{ scale:0.8, opacity:0 }} animate={{ scale:1, opacity:1 }}
            className="rounded-3xl p-8 flex flex-col items-center gap-3"
            style={{ background: myResult.correct ? 'linear-gradient(135deg,rgba(34,197,94,0.2),rgba(34,197,94,0.08))' : 'linear-gradient(135deg,rgba(239,68,68,0.2),rgba(239,68,68,0.08))', border:`2px solid ${myResult.correct ? 'rgba(34,197,94,0.5)' : 'rgba(239,68,68,0.5)'}` }}>
            <div className="text-5xl">{myResult.correct ? '✅' : '❌'}</div>
            <div className="text-display text-2xl font-black text-white">
              {myResult.correct ? 'Risposta corretta!' : 'Risposta sbagliata'}
            </div>
            {myResult.correct && (
              <div className="text-4xl font-black" style={{ color:'#4ade80' }}>+{myResult.points} pt</div>
            )}
            {!myResult.correct && (
              <div className="text-sm text-white/60">Era: <span className="font-bold text-white">{correctAns}</span></div>
            )}
          </motion.div>
        ) : (
          <div className="text-white/50 text-base">Aspetta la prossima domanda…</div>
        )}
        <div className="text-sm text-white/40">Punteggio: <span className="font-black text-white">{player.score} pt</span></div>
      </div>
    );
  }

  // Ranking & finale — show score
  if (phase === 'ranking' || phase === 'finale') return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <div className="text-2xl">{phase === 'finale' ? '🏆' : '📊'}</div>
      <div className="text-display text-xl font-black text-white">
        {phase === 'finale' ? 'Fine Quizzone!' : 'Classifica'}
      </div>
      <div className="rounded-2xl px-8 py-5 text-center" style={{ background:'rgba(245,182,66,0.12)', border:'1px solid rgba(245,182,66,0.35)' }}>
        <div className="text-sm text-white/50 mb-1">Il tuo punteggio</div>
        <div className="text-display text-5xl font-black" style={{ color:'#F5B642' }}>{player.score}</div>
        <div className="text-sm text-white/40">punti</div>
      </div>
      <div className="text-sm text-white/40">Aspetta che il host continui…</div>
    </div>
  );

  // Question phase
  if (phase === 'question' && currentQ) {
    const type = currentQ.type;
    const clues = currentQ.clues ?? [];
    const visibleClue = type === 'progressive_clue' ? clues[currentClueIndex] : null;

    // Header
    const timerColor = timeLeft !== null
      ? (timeLeft > (currentQ.timeLimit * 0.5) ? '#4ade80' : timeLeft > (currentQ.timeLimit * 0.25) ? '#facc15' : '#ef4444')
      : '#4ade80';

    const headerEl = (
      <div className="flex flex-col gap-2">
        {/* Timer bar — server authoritative */}
        {timeLeft !== null && (
          <div className="flex items-center gap-2">
            <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background:'rgba(255,255,255,0.08)' }}>
              <div className="h-full rounded-full transition-all duration-300"
                style={{ background: timerColor, width:`${Math.max(0, (timeLeft / Math.max(currentQ.timeLimit, 1)) * 100)}%` }} />
            </div>
            <div className="text-base font-black tabular-nums w-10 text-right" style={{ color: timerColor }}>
              {timedOut ? '⏰' : `${timeLeft}s`}
            </div>
          </div>
        )}
        {type === 'final_bomb' && (
          <div className="rounded-xl px-3 py-2 text-center text-xs font-black" style={{ background:'rgba(239,68,68,0.2)', border:'1px solid rgba(239,68,68,0.5)', color:'#ef4444' }}>
            💣 DOMANDA FINALE — VALE DOPPIO!
          </div>
        )}
        {type === 'speed_round' && (
          <motion.div animate={{ scale:[1,1.02,1] }} transition={{ repeat:Infinity, duration:0.6 }}
            className="rounded-xl px-3 py-2 text-center text-xs font-black" style={{ background:'rgba(249,115,22,0.2)', border:'1px solid rgba(249,115,22,0.5)', color:'#F97316' }}>
            ⚡ SPEED ROUND — Rispondi veloce!
          </motion.div>
        )}
        <div className="rounded-2xl px-4 py-3 text-center text-xs font-bold text-white" style={{ background:'rgba(255,255,255,0.07)', border:'1px solid rgba(255,255,255,0.12)' }}>
          {type === 'progressive_clue' && visibleClue ? (
            <span>🔍 Indizio: <strong>{visibleClue}</strong></span>
          ) : type === 'image_vs_image' ? (
            <span>🖼️ Scegli la risposta corretta</span>
          ) : (
            currentQ.question
          )}
        </div>
      </div>
    );

    // Timed out — show overlay, no answers
    if (timedOut && answeredIdx === null) {
      return (
        <div className="flex flex-col gap-4">
          {headerEl}
          <div className="flex flex-col items-center gap-3 rounded-3xl py-10 px-6 text-center"
            style={{ background:'rgba(239,68,68,0.10)', border:'1px solid rgba(239,68,68,0.35)' }}>
            <div className="text-5xl">⏰</div>
            <div className="text-display text-lg font-black text-white">Tempo scaduto!</div>
            <div className="text-xs text-white/40">Aspetta la risposta corretta…</div>
          </div>
        </div>
      );
    }

    // Already answered — lock screen
    if (answeredIdx !== null) {
      return (
        <div className="flex flex-col gap-4">
          {headerEl}
          <div className="flex flex-col items-center gap-3 rounded-3xl py-10 px-6 text-center" style={{ background:'rgba(245,182,66,0.10)', border:'1px solid rgba(245,182,66,0.35)' }}>
            <div className="text-4xl">✅</div>
            <div className="text-display text-lg font-black text-white">Risposta inviata</div>
            <div className="rounded-xl px-4 py-2 text-xs font-bold text-white/70" style={{ background:'rgba(255,255,255,0.08)' }}>
              Hai scelto: <strong className="text-white">{currentQ.answers[answeredIdx]}</strong>
            </div>
            <div className="text-xs text-white/40 mt-1">Aspetta che il host riveli…</div>
          </div>
        </div>
      );
    }

    // Image vs image — show images + two big buttons
    if (type === 'image_vs_image') {
      return (
        <div className="flex flex-col gap-3">
          {headerEl}
          <div className="flex gap-3">
            {[0,1].map(i => (
              <button key={i} onClick={() => void submitAnswer(i)}
                className="flex flex-col flex-1 items-center gap-2 rounded-2xl p-3 transition-all active:scale-95"
                style={{ background:`${ANS_COLORS[i]}22`, border:`2px solid ${ANS_COLORS[i]}55` }}>
                {(i === 0 ? currentQ.imageA : currentQ.imageB) && (
                  <img src={i === 0 ? currentQ.imageA : currentQ.imageB} alt="" className="h-28 w-full rounded-xl object-cover" />
                )}
                <div className="text-xs font-black text-white">{currentQ.answers[i]}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // True/false — 2 big vertical buttons
    if (type === 'true_false') {
      return (
        <div className="flex flex-col gap-3">
          {headerEl}
          <div className="flex flex-col gap-3">
            {currentQ.answers.map((ans, i) => (
              <button key={i} onClick={() => void submitAnswer(i)}
                className="rounded-2xl py-7 text-xl font-black text-white transition-all active:scale-95"
                style={{ background:`${TF_COLORS[i] ?? ANS_COLORS[i]}22`, border:`2px solid ${TF_COLORS[i] ?? ANS_COLORS[i]}55` }}>
                {ans}
              </button>
            ))}
          </div>
        </div>
      );
    }

    // Default (multiple_choice, speed_round, progressive_clue, order_choice, final_bomb) — 2×2 grid
    return (
      <div className="flex flex-col gap-3">
        {headerEl}
        <div className="grid grid-cols-2 gap-2">
          {currentQ.answers.map((ans, i) => (
            <button key={i} onClick={() => void submitAnswer(i)}
              className="flex items-start gap-2 rounded-xl p-3 text-left text-xs font-black text-white transition-all active:scale-95"
              style={{ background:`${ANS_COLORS[i] ?? '#A78BFA'}22`, border:`2px solid ${ANS_COLORS[i] ?? '#A78BFA'}55` }}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black" style={{ background: ANS_COLORS[i] ?? '#A78BFA', color:'#000' }}>
                {LETTERS[i]}
              </span>
              <span className="leading-tight pt-0.5">{ans}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return <div className="text-white/40 text-center py-8">Caricamento…</div>;
}

// ── CoppieController ──────────────────────────────────────────────────────────

interface CoppieCard { id: string; text: string; imageUrl?: string; pairId: number; flipped: boolean; matched: boolean; }

function CoppieController({ payload, onFlip, player, previewUntil, sessionId }: {
  payload: Record<string,unknown>;
  onFlip: (cardId: string) => void;
  player: HomePlayer;
  previewUntil: number | null;
  sessionId: string;
}) {
  const themePhase = String(payload.themePhase ?? 'playing');
  const cards = (payload.cards as CoppieCard[]) ?? [];
  const matched = Number(payload.matchedPairs ?? 0);
  const total = Number(payload.totalPairs ?? 0);
  // Turno vero dal server: è il mio turno solo se currentTurn === il mio id.
  // (Se il server non ha ancora un turno — es. vecchie sessioni — fallback permissivo.)
  const currentTurn = payload.currentTurn as string | null | undefined;
  const isMyTurn = currentTurn == null ? true : currentTurn === player.id;
  const cols = Math.min(Math.ceil(Math.sqrt(cards.length)), 4) || 4;
  const proposedThemes = (payload.proposedThemes ?? []) as { id: string; text: string; proposedBy: string }[];
  const themeTimerEndsAt = payload.themeTimerEndsAt as string | null;
  const visibilityUsed = (payload.visibilityUsed ?? {}) as Record<string, boolean>;
  const hasUsedVisibility = visibilityUsed[player.id] ?? false;

  const [now, setNow] = useState(() => Date.now());
  const [themeInput, setThemeInput] = useState('');
  const [proposeBusy, setProposeBusy] = useState(false);
  const [visibilityBusy, setVisibilityBusy] = useState(false);
  const [themeTimerLeft, setThemeTimerLeft] = useState<number | null>(null);

  const previewActive = previewUntil !== null && now < previewUntil;
  const previewSecsLeft = previewUntil !== null ? Math.max(0, Math.ceil((previewUntil - now) / 1000)) : 0;

  useEffect(() => {
    if (!previewActive) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [previewActive]);

  useEffect(() => {
    if (themePhase !== 'suggestion' || !themeTimerEndsAt) { setThemeTimerLeft(null); return; }
    const endsAt = new Date(themeTimerEndsAt).getTime();
    const tick = () => setThemeTimerLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [themePhase, themeTimerEndsAt]);

  const [proposedOk, setProposedOk] = useState(false);
  const proposeTheme = async () => {
    if (!themeInput.trim() || proposeBusy) return;
    setProposeBusy(true);
    try {
      await fetch(`/api/home/sessions/${sessionId}/coppie/propose-theme`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ playerId: player.id, theme: themeInput.trim() }),
      });
      setThemeInput('');
      setProposedOk(true);
      setTimeout(() => setProposedOk(false), 2500);
    } finally { setProposeBusy(false); }
  };

  const requestVisibility = async () => {
    if (hasUsedVisibility || visibilityBusy) return;
    setVisibilityBusy(true);
    try {
      await fetch(`/api/home/sessions/${sessionId}/coppie/request-visibility`, {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ playerId: player.id }),
      });
    } finally { setVisibilityBusy(false); }
  };

  // ── Theme suggestion phase ────────────────────────────────────────────────
  if (themePhase === 'suggestion') {
    return (
      <div className="flex flex-col gap-4">
        <div className="text-center">
          <div className="text-xl font-black mb-1" style={{color:'#F472B6'}}>💞 Proponi il Tema!</div>
          {themeTimerLeft !== null && (
            <div className="text-xs text-white/45">{themeTimerLeft}s rimasti per proporre</div>
          )}
        </div>
        <div className="flex gap-2">
          <input type="text" value={themeInput} onChange={e => setThemeInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && void proposeTheme()}
            placeholder="Es: Animali, Cibo, Film…" maxLength={40}
            className="flex-1 rounded-xl px-4 py-3 text-white text-base"
            style={{background:'rgba(255,255,255,0.08)',border:'1px solid rgba(244,114,182,0.5)',outline:'none'}}/>
          <button onClick={() => void proposeTheme()} disabled={proposeBusy || !themeInput.trim()}
            className="rounded-xl px-4 py-3 font-black text-sm disabled:opacity-40"
            style={{background:'rgba(244,114,182,0.25)',border:'1px solid rgba(244,114,182,0.6)',color:'#F472B6'}}>
            Proponi
          </button>
        </div>
        {proposedOk && (
          <div className="rounded-xl px-4 py-2 text-center text-sm font-black"
            style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.4)', color: '#4ade80' }}>
            ✓ Proposta inviata!
          </div>
        )}
        {proposedThemes.length > 0 && (
          <div className="rounded-xl p-3" style={{background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.08)'}}>
            <div className="text-xs text-white/40 mb-2 font-bold uppercase tracking-widest">Temi proposti</div>
            <div className="flex flex-wrap gap-2">
              {proposedThemes.map(t => (
                <div key={t.id} className="rounded-full px-3 py-1 text-xs font-black"
                  style={{background:'rgba(244,114,182,0.15)',border:'1px solid rgba(244,114,182,0.4)',color:'#F472B6'}}>
                  {t.text}
                </div>
              ))}
            </div>
          </div>
        )}
        {proposedThemes.length === 0 && (
          <div className="text-center text-xs text-white/30 py-2">
            Scrivi un tema per la gara delle coppie e premi Proponi!
          </div>
        )}
      </div>
    );
  }

  // ── Playing phase ─────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between rounded-xl px-4 py-2"
        style={{background:'rgba(244,114,182,0.12)',border:'1px solid rgba(244,114,182,0.35)'}}>
        <span className="text-sm font-black" style={{color:'#F472B6'}}>💞 Coppie: {matched}/{total}</span>
        {previewActive
          ? <span className="text-xs font-black" style={{color:'#F472B6'}}>👁 Carte visibili: {previewSecsLeft}s</span>
          : <span className="text-xs text-white/50">{isMyTurn ? '🟢 Il tuo turno!' : '⏳ Aspetta...'}</span>
        }
      </div>
      {/* Visibility button — each player gets one use */}
      {!hasUsedVisibility && !previewActive && matched < total && (
        <button onClick={() => void requestVisibility()} disabled={visibilityBusy}
          className="flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black disabled:opacity-40"
          style={{background:'rgba(244,114,182,0.12)',border:'1px solid rgba(244,114,182,0.4)',color:'#F472B6'}}>
          👁 Attiva Visibilità +10s
        </button>
      )}
      {hasUsedVisibility && !previewActive && (
        <div className="text-center text-xs text-white/30 py-1">Visibilità già usata</div>
      )}
      <div className="grid gap-2" style={{gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`}}>
        {cards.map(card => {
          const showFace = card.matched || previewActive;
          return (
            <button key={card.id}
              onClick={() => !previewActive && isMyTurn && !card.matched && !card.flipped && onFlip(card.id)}
              disabled={previewActive || !isMyTurn || card.matched || card.flipped}
              className="flex min-h-14 items-center justify-center rounded-xl text-xs font-black transition-all disabled:opacity-60"
              style={card.matched
                ? {background:'rgba(34,197,94,0.25)',border:'1px solid rgba(34,197,94,0.55)',color:'#4ade80'}
                : showFace
                ? {background:'linear-gradient(135deg,rgba(244,114,182,0.4),rgba(244,114,182,0.2))',border:'2px solid #F472B6',color:'#fff'}
                : {background:'rgba(255,255,255,0.05)',border:'1px solid rgba(244,114,182,0.3)',color:'rgba(255,255,255,0.5)'}}>
              {showFace ? (
                card.imageUrl
                  ? <img src={card.imageUrl} alt={card.text} className="h-10 w-10 rounded-lg object-cover"/>
                  : <span className="px-1 text-center leading-tight">{card.text}</span>
              ) : '?'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── PoliglottaPhraseInput — phrase text entry for poliglotta step B ──────────
function PoliglottaPhraseInput({ mySlot, rs, post, busy, msg, player }: {
  mySlot: number;
  rs: RisateState;
  post: (path: string, body?: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  msg: string;
  player: HomePlayer;
}) {
  const [phrase, setPhrase] = useState('');
  return (
    <div className="flex flex-col items-center gap-4 py-4 w-full text-center">
      <div className="text-4xl">🌍</div>
      <div className="text-base font-black text-white">
        Scrivi una frase in <span style={{ color: '#60A5FA' }}>{rs.publicChoice ?? rs.poliglottaLanguage}</span>
      </div>
      <div className="text-xs text-white/45">
        Slot {mySlot + 1}/2 · Il motore AI la tradurrà per te
      </div>
      <textarea
        value={phrase}
        onChange={e => setPhrase(e.target.value)}
        placeholder="Es: Voglio una pizza al tartufo con mozzarella di bufala…"
        maxLength={140}
        rows={3}
        className="w-full rounded-2xl px-4 py-3 text-sm text-white resize-none outline-none"
        style={{ background: 'rgba(96,165,250,0.10)', border: '1.5px solid rgba(96,165,250,0.40)' }}
      />
      <div className="text-xs text-white/30">{phrase.length}/140</div>
      <motion.button whileTap={{ scale: 0.95 }}
        disabled={busy || phrase.trim().length < 3}
        onClick={() => void post('poliglotta-phrase', { slot: mySlot, phrase: phrase.trim(), playerId: player.id })}
        className="w-full rounded-2xl px-6 py-4 text-base font-black text-white"
        style={{
          background: phrase.trim().length >= 3
            ? 'linear-gradient(135deg,#60A5FA,#3b82f6)'
            : 'rgba(255,255,255,0.06)',
          border: phrase.trim().length >= 3 ? 'none' : '1px solid rgba(255,255,255,0.12)',
          opacity: busy ? 0.7 : 1,
        }}>
        {busy ? '⏳ Invio…' : '📤 Invia Frase'}
      </motion.button>
      {msg && <div className="text-xs text-red-400">{msg}</div>}
    </div>
  );
}

// ── PercorsoHomeController — Risate Missioni Improvvise 2.0 (player phone) ────

// ── PercorsoVotePanel — separated to allow local votedFor state ────────────────
function PercorsoVotePanel({ rs, player, post, msg, isBooked }: {
  rs: RisateState;
  player: HomePlayer;
  post: (path: string, body?: Record<string, unknown>) => Promise<void>;
  msg: string;
  isBooked: boolean;
}) {
  const [votedFor, setVotedFor] = useState<Record<string, number>>({});
  // Part 3 — voting countdown (server-authoritative votingEndsAt)
  const [votingTL, setVotingTL] = useState<number | null>(null);
  useEffect(() => {
    if (!rs.votingEndsAt) { setVotingTL(null); return; }
    const tick = () => Math.max(0, Math.round((new Date(rs.votingEndsAt!).getTime() - Date.now()) / 1000));
    setVotingTL(tick());
    const iv = setInterval(() => { const t = tick(); setVotingTL(t); if (t <= 0) clearInterval(iv); }, 1000);
    return () => clearInterval(iv);
  }, [rs.votingEndsAt]);

  if (isBooked) {
    return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <div className="text-5xl">⭐</div>
        <div className="text-xl font-black text-white">Votazione in corso!</div>
        <div className="text-sm text-white/45 px-4">Sei in gara — il pubblico ti valuta!</div>
      </div>
    );
  }
  if (rs.bookings.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <div className="text-5xl">⭐</div>
        <div className="text-xl font-black text-white">Votazione in corso</div>
        <div className="text-sm text-white/45">Aspetta i risultati…</div>
      </div>
    );
  }
  const allVoted = rs.bookings.every(b => votedFor[b.playerId] != null);
  return (
    <div className="flex flex-col items-center gap-4 py-4 text-center">
      <div className="text-5xl">⭐</div>
      <div className="text-xl font-black text-white">Dai il tuo voto!</div>
      {/* Part 3: voting countdown */}
      {votingTL !== null && (
        <div className="rounded-xl px-5 py-2 text-sm font-black"
          style={{
            background: votingTL <= 3 ? 'rgba(239,68,68,0.18)' : 'rgba(245,182,66,0.12)',
            border: `1px solid ${votingTL <= 3 ? 'rgba(239,68,68,0.55)' : 'rgba(245,182,66,0.40)'}`,
            color: votingTL <= 3 ? '#f87171' : '#F5B642',
          }}>
          {votingTL <= 3 ? `⏰ ${votingTL}s rimasti!` : `⏱ ${votingTL}s`}
        </div>
      )}
      {allVoted ? (
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          className="rounded-2xl px-6 py-4 text-center w-full"
          style={{ background: 'rgba(52,211,153,0.15)', border: '2px solid rgba(52,211,153,0.5)' }}>
          <div className="text-2xl mb-1">✅</div>
          <div className="text-base font-black" style={{ color: '#34D399' }}>Voto inviato!</div>
          <div className="text-xs text-white/45 mt-1">Attendi i risultati…</div>
        </motion.div>
      ) : (
        <div className="flex flex-col gap-3 w-full">
          {rs.bookings.map(b => {
            const localVote = votedFor[b.playerId] ?? 0;
            const serverVote = (rs.votes[b.playerId] ?? []).find(v => v.voterId === player.id)?.score ?? 0;
            const displayVote = localVote || serverVote;
            const hasVoted = displayVote > 0;
            return (
              <div key={b.playerId} className="rounded-2xl p-4 space-y-3"
                style={{
                  background: hasVoted ? 'rgba(245,182,66,0.12)' : 'rgba(255,255,255,0.05)',
                  border: hasVoted ? '2px solid rgba(245,182,66,0.45)' : '1px solid rgba(255,255,255,0.12)',
                }}>
                <div className="flex items-center justify-between">
                  <div className="text-base font-black text-white">{b.nickname}</div>
                  {hasVoted && <div className="text-xs font-black" style={{ color: '#F5B642' }}>{displayVote}/5 ⭐</div>}
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map(s => (
                    <motion.button key={s} whileTap={{ scale: 0.85 }}
                      onClick={() => {
                        setVotedFor(prev => ({ ...prev, [b.playerId]: s }));
                        void post('vote', { playerId: b.playerId, score: s, voterId: player.id });
                      }}
                      className="flex items-center justify-center rounded-2xl text-3xl"
                      style={{
                        height: 56,
                        background: displayVote >= s
                          ? 'rgba(245,182,66,0.30)' : 'rgba(255,255,255,0.06)',
                        border: displayVote >= s
                          ? '2px solid rgba(245,182,66,0.75)' : '1px solid rgba(255,255,255,0.14)',
                        color: displayVote >= s ? '#F5B642' : 'rgba(255,255,255,0.30)',
                      }}>
                      ⭐
                    </motion.button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {msg && <div className="text-xs text-red-400">{msg}</div>}
    </div>
  );
}

function PercorsoHomeController({ sessionId, player, payload, timeLeft }: {
  sessionId: string;
  player: HomePlayer;
  payload: Record<string, unknown>;
  timeLeft: number | null;
}) {
  const BASE = (import.meta.env.BASE_URL as string) ?? '/';
  const { on } = useEventSocket(null);
  const [rs, setRs] = useState<RisateState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [phoneBookingTL, setPhoneBookingTL] = useState<number | null>(null);

  // Stato risate: fetch iniziale + polling di recupero ogni 2.5s. Il backend emette
  // solo home:percorso_update (in gameConfig, senza version bump) quindi il polling
  // generale non lo recupera: senza questo, un evento socket perso bloccava il
  // telefono su una fase vecchia (es. saltava la votazione).
  useEffect(() => {
    let alive = true;
    const pull = () => fetch(`${BASE}api/home/sessions/${sessionId}/risate/state`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (alive && d && !d.error) setRs(d as RisateState); })
      .catch(() => {});
    pull();
    const iv = setInterval(pull, 2500);
    return () => { alive = false; clearInterval(iv); };
  }, [sessionId, BASE]);

  // Booking countdown aligned to server bookingStartedAt (Fix 8)
  useEffect(() => {
    if (!rs || rs.phase !== 'booking' || !rs.bookingStartedAt) { setPhoneBookingTL(null); return; }
    const tick = () => Math.max(0, Math.round(10 - (Date.now() - new Date(rs.bookingStartedAt!).getTime()) / 1000));
    setPhoneBookingTL(tick());
    const iv = setInterval(() => { const t = tick(); setPhoneBookingTL(t); if (t <= 0) clearInterval(iv); }, 1000);
    return () => clearInterval(iv);
  }, [rs?.phase, rs?.bookingStartedAt]);

  useEffect(() => {
    return on<{ state: RisateState }>('home:percorso_update', ({ state }) => setRs(state));
  }, [on]);

  const post = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`${BASE}api/home/sessions/${sessionId}/risate/${path}`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await r.json() as { state?: RisateState; error?: string };
      if (d.state) setRs(d.state); else if (d.error) setMsg(d.error);
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };

  // Not initialized yet
  if (!rs) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 2, ease: 'linear' }}
          className="text-4xl">⏳</motion.div>
        <div className="text-sm text-white/50">In attesa dell'animatore…</div>
      </div>
    );
  }

  const myBooking = rs.bookings.find(b => b.playerId === player.id);
  const mission = RISATE_MISSIONS[rs.missionIndex ?? 0];
  const isBooked = !!myBooking;

  if (rs.status === 'ended') {
    const me = rs.teams.find(t => t.id === player.id);
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <div className="text-5xl">🏆</div>
        <div className="text-xl font-black text-white">Missioni completate!</div>
        <div className="text-display text-4xl font-black" style={{ color: '#F5B642' }}>
          {me?.score ?? 0}pt
        </div>
      </div>
    );
  }

  // ── mission_intro ────────────────────────────────────────────────────────
  if (rs.phase === 'mission_intro') {
    return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <div className="text-6xl">{mission?.emoji ?? '🎭'}</div>
        <div className="text-xl font-black text-white">{mission?.title ?? 'Prossima Missione'}</div>
        <div className="text-sm text-white/55 leading-relaxed px-3">{mission?.subtitle}</div>
        <div className="rounded-xl px-4 py-2 text-xs font-bold"
          style={{ background: 'rgba(52,211,153,0.10)', border: '1px solid rgba(52,211,153,0.3)', color: '#34D399' }}>
          {mission?.playerCount ?? '?'} giocator{(mission?.playerCount ?? 0) === 1 ? 'e' : 'i'} •  {mission?.roles.join(' & ')}
        </div>
        <div className="text-xs text-white/30">Missione {rs.missionIndex + 1}/10 — l'animatore presenta…</div>
      </div>
    );
  }

  // ── booking ────────────────────────────────────────────────────────────────
  if (rs.phase === 'booking') {
    const slotsUsed = rs.bookings.length;
    const slotsTotal = mission?.playerCount ?? 0;
    return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <div className="text-5xl">{mission?.emoji ?? '🎭'}</div>
        <div className="text-lg font-black text-white">{mission?.title}</div>
        <div className="text-sm text-white/50">{slotsUsed}/{slotsTotal} prenotati</div>
        <div className="flex flex-wrap justify-center gap-2">
          {rs.bookings.map(b => (
            <div key={b.playerId} className="rounded-xl px-4 py-1.5 text-xs font-bold"
              style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.35)', color: '#34D399' }}>
              {b.role}: {b.nickname}
            </div>
          ))}
        </div>
        {!isBooked && slotsUsed < slotsTotal ? (
          <motion.button onClick={() => void post('book', { playerId: player.id, nickname: player.nickname, teamId: player.id })}
            disabled={busy} whileTap={{ scale: 0.93 }}
            className="rounded-2xl px-8 py-4 text-xl font-black text-black w-full"
            style={{ background: 'linear-gradient(135deg,#34D399,#059669)', boxShadow: '0 0 40px rgba(52,211,153,0.5)' }}>
            {busy ? '⏳…' : '🙋 PRENOTA!'}
          </motion.button>
        ) : isBooked ? (
          <div className="rounded-xl px-5 py-3 text-base font-black w-full text-center"
            style={{ background: 'rgba(52,211,153,0.18)', border: '2px solid rgba(52,211,153,0.55)', color: '#34D399' }}>
            ✅ Sei: {myBooking.role}
          </div>
        ) : (
          <div className="text-sm text-white/40 py-2">Posti esauriti — osserva!</div>
        )}
        {/* Server-aligned booking countdown (Fix 8) */}
        {!isBooked && slotsUsed < slotsTotal && phoneBookingTL !== null && (
          <div className="text-xs font-black"
            style={{ color: phoneBookingTL <= 3 ? '#f87171' : 'rgba(255,255,255,0.3)' }}>
            ⏱ Auto-prenota in {phoneBookingTL}s
          </div>
        )}
        {msg && <div className="text-xs text-red-400">{msg}</div>}
      </div>
    );
  }

  // ── public_choice ─────────────────────────────────────────────────────────
  if (rs.phase === 'public_choice') {
    // Booked performers can't vote — they're the ones performing
    if (isBooked) {
      return (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="text-5xl">{mission?.emoji ?? '🎭'}</div>
          <div className="text-base font-black text-white">{mission?.title}</div>
          <div className="rounded-xl px-4 py-3 text-sm font-bold w-full"
            style={{ background: 'rgba(52,211,153,0.14)', border: '2px solid rgba(52,211,153,0.4)', color: '#34D399' }}>
            ✅ Sei in scena: {myBooking!.role}
          </div>
          <div className="text-sm text-white/40">Il pubblico sta scegliendo…</div>
        </div>
      );
    }

    const isYoga = mission?.id === 'yoga';
    const isPerPlayer = mission?.perPlayerChoice ?? false;

    // Part 4: Venditore ambulante — multi-select up to 5 products
    if (mission?.id === 'venditore') {
      const selected = rs.ambulanteProducts ?? [];
      return (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="text-4xl">{mission.emoji}</div>
          <div className="text-base font-black text-white">{mission.choiceLabel}</div>
          <div className="text-xs font-black" style={{ color: '#34D399' }}>
            Selezionati: {selected.length}/5
          </div>
          <div className="grid grid-cols-2 gap-2 w-full">
            {(rs.publicChoiceOptions.length > 0 ? rs.publicChoiceOptions : (mission.choiceOptions ?? [])).map(opt => {
              const isOn = selected.includes(opt);
              const atMax = selected.length >= 5;
              return (
                <motion.button key={opt} whileTap={{ scale: 0.95 }}
                  onClick={() => void post('ambulante-toggle', { product: opt })}
                  disabled={busy || (atMax && !isOn)}
                  className="rounded-2xl px-3 py-3 text-sm font-black text-center"
                  style={isOn
                    ? { background: 'linear-gradient(135deg,#34D399,#059669)', color: '#000', boxShadow: '0 0 16px rgba(52,211,153,0.45)' }
                    : { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', color: atMax ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.8)', opacity: atMax && !isOn ? 0.4 : 1 }}>
                  {isOn ? '✅ ' : ''}{opt}
                </motion.button>
              );
            })}
          </div>
          {msg && <div className="text-xs text-red-400">{msg}</div>}
        </div>
      );
    }

    // Part 5: Poliglotta — phrase_input step (giocatori inseriscono frasi)
    if (mission?.id === 'poliglotta' && (rs.poliglottaStep === 'phrase_input' || rs.poliglottaStep === 'translating')) {
      const mySlot = rs.bookings.findIndex(b => b.playerId === player.id);
      const alreadySubmitted = (rs.poliglottaSubmittedPhrases ?? []).length > mySlot && mySlot >= 0;
      if (mySlot < 0) {
        return (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="text-4xl">🌍</div>
            <div className="text-sm font-black text-white/55">Lingua scelta: {rs.publicChoice ?? rs.poliglottaLanguage}</div>
            <div className="text-xs text-white/35">
              {rs.poliglottaStep === 'translating'
                ? '🤖 Traduzione AI in corso…'
                : `I giocatori inseriscono le frasi… (${(rs.poliglottaSubmittedPhrases ?? []).length}/2)`}
            </div>
          </div>
        );
      }
      if (alreadySubmitted || rs.poliglottaStep === 'translating') {
        return (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="text-4xl">✅</div>
            <div className="text-sm font-black" style={{ color: '#60A5FA' }}>Frase inviata!</div>
            <div className="text-xs text-white/35">
              {rs.poliglottaStep === 'translating' ? '🤖 Traduzione AI in corso…' : 'Attendi l\'altra frase…'}
            </div>
          </div>
        );
      }
      return <PoliglottaPhraseInput mySlot={mySlot} rs={rs} post={post} busy={busy} msg={msg} player={player} />;
    }

    // Part 6: Oggetto — multi-target selection (3 bersagli)
    if (mission?.id === 'oggetto') {
      const selected = rs.oggettoTargets ?? [];
      return (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="text-4xl">{mission.emoji}</div>
          <div className="text-base font-black text-white">{mission.choiceLabel}</div>
          <div className="text-xs font-black" style={{ color: '#34D399' }}>
            Bersagli: {selected.length}/3
          </div>
          <div className="flex flex-col gap-2 w-full">
            {(rs.publicChoiceOptions.length > 0 ? rs.publicChoiceOptions : (mission.choiceOptions ?? [])).map(opt => {
              const isOn = selected.includes(opt);
              const atMax = selected.length >= 3;
              return (
                <motion.button key={opt} whileTap={{ scale: 0.95 }}
                  onClick={() => void post('oggetto-target-toggle', { target: opt })}
                  disabled={busy || (atMax && !isOn)}
                  className="w-full rounded-2xl px-5 py-3 text-base font-black"
                  style={isOn
                    ? { background: 'rgba(52,211,153,0.25)', border: '2px solid rgba(52,211,153,0.6)', color: '#34D399' }
                    : { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', color: atMax ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.85)', opacity: atMax && !isOn ? 0.4 : 1 }}>
                  {isOn ? '🎯 ' : ''}{opt}
                </motion.button>
              );
            })}
          </div>
          {msg && <div className="text-xs text-red-400">{msg}</div>}
        </div>
      );
    }

    // Per-player choice missions (sfilata): public reassigns slots
    if (isPerPlayer) {
      return (
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <div className="text-4xl">{mission?.emoji ?? '🗳️'}</div>
          <div className="text-base font-black text-white">{mission?.choiceLabel ?? 'Scegli!'}</div>
          <div className="text-xs text-white/40">Tocca un'opzione per cambiarla</div>
          {rs.bookings.map((b, slotIdx) => (
            <div key={b.playerId} className="w-full">
              <div className="text-xs font-bold mb-1.5" style={{ color: '#34D399' }}>
                {b.role}: {b.nickname}
              </div>
              <div className="flex flex-wrap gap-2 justify-center">
                {rs.publicChoiceOptions.map(opt => (
                  <motion.button key={opt} whileTap={{ scale: 0.95 }}
                    onClick={() => void post('per-player-choice', { choice: opt, slot: slotIdx })}
                    disabled={busy}
                    className="rounded-xl px-3 py-2 text-sm font-black"
                    style={rs.perPlayerChoices[slotIdx] === opt
                      ? { background: 'linear-gradient(135deg,#34D399,#059669)', color: '#000', boxShadow: '0 0 16px rgba(52,211,153,0.45)' }
                      : { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.8)' }}>
                    {opt}
                  </motion.button>
                ))}
              </div>
            </div>
          ))}
          {msg && <div className="text-xs text-red-400">{msg}</div>}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <div className="text-4xl">{mission?.emoji ?? '🗳️'}</div>
        <div className="text-base font-black text-white">{mission?.choiceLabel ?? 'Scegli!'}</div>
        {isYoga ? (
          <div className="grid grid-cols-1 gap-2.5 w-full">
            {rs.publicChoiceOptions.map(opt => {
              const pose = YOGA_POSES.find(p => opt.includes(p.name));
              const isSelected = rs.publicChoice === opt;
              return (
                <motion.button key={opt} whileTap={{ scale: 0.97 }}
                  onClick={() => void post('choice', { choice: opt })} disabled={busy}
                  className="w-full rounded-2xl px-4 py-3 flex items-center gap-3 text-left"
                  style={isSelected
                    ? { background: 'linear-gradient(135deg,#34D399,#059669)', color: '#000', boxShadow: '0 0 24px rgba(52,211,153,0.55)' }
                    : { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.85)' }}>
                  {pose?.imageUrl
                    ? <img src={pose.imageUrl} alt={pose.name} className="rounded-lg object-cover flex-shrink-0" style={{ width: '2.2rem', height: '2.2rem' }} />
                    : <span style={{ fontSize: '2.2rem', lineHeight: 1, flexShrink: 0 }}>{pose?.emoji ?? '🧘'}</span>
                  }
                  <span className="font-black text-base leading-tight">{pose?.name ?? opt}</span>
                  {isSelected && <span className="ml-auto text-xl">✅</span>}
                </motion.button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 w-full">
            {rs.publicChoiceOptions.map(opt => (
              <motion.button key={opt} whileTap={{ scale: 0.95 }}
                onClick={() => void post('choice', { choice: opt })} disabled={busy}
                className="w-full rounded-2xl px-5 py-3.5 text-base font-black"
                style={rs.publicChoice === opt
                  ? { background: 'linear-gradient(135deg,#34D399,#059669)', color: '#000', boxShadow: '0 0 20px rgba(52,211,153,0.5)' }
                  : { background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.85)' }}>
                {opt}
              </motion.button>
            ))}
          </div>
        )}
        {rs.publicChoice && <div className="text-xs text-white/45">Tuo voto: {rs.publicChoice}</div>}
        {msg && <div className="text-xs text-red-400">{msg}</div>}
      </div>
    );
  }

  // ── active ─────────────────────────────────────────────────────────────────
  if (rs.phase === 'active') {
    const ap = mission?.activePublicAction ?? 'none';
    const isYogaActive = mission?.id === 'yoga';
    const yogaPose = isYogaActive && rs.publicChoice
      ? YOGA_POSES.find(p => rs.publicChoice!.includes(p.name)) : null;
    return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <div className="text-5xl">{mission?.emoji}</div>
        {/* Yoga: show chosen pose prominently on phones */}
        {isYogaActive && yogaPose && (
          <div className="flex flex-col items-center gap-2 rounded-2xl px-6 py-5 w-full"
            style={{ background: 'rgba(52,211,153,0.10)', border: '2px solid rgba(52,211,153,0.4)' }}>
            {yogaPose.imageUrl
              ? <img src={yogaPose.imageUrl} alt={yogaPose.name} className="rounded-2xl object-cover" style={{ width: '4.5rem', height: '4.5rem' }} />
              : <div style={{ fontSize: '4.5rem', lineHeight: 1 }}>{yogaPose.emoji}</div>
            }
            <div className="text-lg font-black" style={{ color: '#34D399' }}>{yogaPose.name}</div>
            <div className="text-xs text-white/40">Mantieni la posa per 30 secondi!</div>
          </div>
        )}
        {!isYogaActive && rs.publicChoice && (
          <div className="rounded-xl px-5 py-2 text-sm font-bold text-white"
            style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.35)' }}>
            {rs.publicChoice}
          </div>
        )}
        {mission?.questions && (
          <div className="rounded-xl px-5 py-3 text-sm font-black text-white max-w-xs"
            style={{ background: 'rgba(245,182,66,0.12)', border: '2px solid rgba(245,182,66,0.35)' }}>
            ❓ {mission.questions[rs.questionIndex] ?? '—'}
          </div>
        )}
        {isBooked && (
          <div className="rounded-xl px-4 py-2 text-xs font-bold"
            style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.35)', color: '#34D399' }}>
            Il tuo ruolo: {myBooking.role}
          </div>
        )}

        {ap === 'validate' && !isBooked && (
          <motion.button onClick={() => void post('action', { action: 'validate', playerId: player.id, nickname: player.nickname })}
            disabled={busy} whileTap={{ scale: 0.92 }}
            className="rounded-2xl px-8 py-5 text-2xl font-black text-white w-full"
            style={{ background: 'linear-gradient(135deg,#ef4444,#b91c1c)', boxShadow: '0 0 50px rgba(239,68,68,0.45)' }}>
            🚨 {mission?.activePublicLabel ?? 'HA DETTO SÌ o NO!'}
          </motion.button>
        )}

        {ap === 'react' && (
          <div className="grid grid-cols-3 gap-2 w-full">
            {REACTION_EMOJIS.map(em => (
              <motion.button key={em} whileTap={{ scale: 0.88 }}
                onClick={() => void post('action', { action: 'react', playerId: player.id, nickname: player.nickname, emoji: em })}
                disabled={busy}
                className="flex items-center justify-center rounded-2xl py-5 text-3xl"
                style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)' }}>
                {em}
              </motion.button>
            ))}
          </div>
        )}

        {ap === 'ripetilo' && !isBooked && (() => {
          const used = rs.repeatRequestsUsed ?? 0;
          const remaining = 3 - used;
          const disabled = busy || remaining <= 0;
          return (
            <div className="flex flex-col items-center gap-2 w-full">
              <motion.button
                onClick={() => void post('action', { action: 'ripetilo', playerId: player.id, nickname: player.nickname })}
                disabled={disabled} whileTap={{ scale: disabled ? 1 : 0.92 }}
                className="rounded-2xl px-8 py-5 text-2xl font-black text-white w-full"
                style={{
                  background: disabled ? 'rgba(167,139,250,0.18)' : 'linear-gradient(135deg,#a78bfa,#7c3aed)',
                  boxShadow: disabled ? 'none' : '0 0 40px rgba(167,139,250,0.4)',
                  opacity: disabled ? 0.55 : 1,
                }}>
                🔁 RIPETILO!
              </motion.button>
              <div className="text-xs font-black" style={{ color: '#a78bfa' }}>
                {remaining > 0 ? `Rimasti: ${remaining}/3` : '❌ Esauriti'}
              </div>
            </div>
          );
        })()}

        {ap === 'cambio_stile' && !isBooked && (
          <motion.button onClick={() => void post('action', { action: 'cambio_stile', playerId: player.id, nickname: player.nickname })}
            disabled={busy} whileTap={{ scale: 0.92 }}
            className="rounded-2xl px-8 py-5 text-2xl font-black text-white w-full"
            style={{ background: 'linear-gradient(135deg,#f472b6,#be185d)', boxShadow: '0 0 40px rgba(244,114,182,0.4)' }}>
            🔀 CAMBIO STILE!
          </motion.button>
        )}

        {/* Cercatori: prompt "cerca!" — non confermano da soli */}
        {ap === 'found' && isBooked && mission?.id === 'oggetto' && (
          <div className="rounded-2xl px-6 py-5 w-full text-center"
            style={{ background: 'rgba(52,211,153,0.10)', border: '2px solid rgba(52,211,153,0.4)' }}>
            <div className="text-lg font-black" style={{ color: '#34D399' }}>🔍 CERCA E PORTA QUI!</div>
            <div className="text-sm text-white/70 mt-1">{(rs.oggettoTargets ?? []).join(' · ')}</div>
          </div>
        )}

        {ap === 'found' && !isBooked && (
          <div className="flex flex-col gap-2 w-full">
            {mission?.id === 'oggetto' && (rs.oggettoTargets ?? []).length > 0 ? (
              // Part 6: 3-target separate validation — pannello prominente per il PUBBLICO
              <>
                <div className="rounded-xl px-4 py-2 mb-1 text-center text-sm font-black"
                  style={{ background: 'rgba(52,211,153,0.15)', border: '1px solid rgba(52,211,153,0.45)', color: '#34D399' }}>
                  👀 PUBBLICO: quando lo portano, tocca il bersaglio! (2 conferme = trovato)
                </div>
                {rs.oggettoTargets!.map((target, idx) => {
                  const found = rs.oggettoFound?.[idx] ?? false;
                  return (
                    <motion.button key={idx}
                      whileTap={{ scale: found ? 1 : 0.95 }}
                      onClick={() => !found && void post('action', {
                        action: 'oggetto_validate', playerId: player.id,
                        nickname: player.nickname, targetIndex: idx,
                      })}
                      disabled={busy || found}
                      className="w-full rounded-2xl px-5 py-3.5 text-base font-black"
                      style={found
                        ? { background: 'rgba(52,211,153,0.22)', border: '2px solid rgba(52,211,153,0.55)', color: '#34D399' }
                        : { background: 'rgba(52,211,153,0.10)', border: '1px solid rgba(52,211,153,0.30)', color: 'rgba(255,255,255,0.85)' }}>
                      {found ? '✅' : '🔍'} {target}
                    </motion.button>
                  );
                })}
              </>
            ) : (
              // Legacy / first-found fallback
              <>
                <div className="text-xs text-white/50 mb-1">Chi ha trovato per primo?</div>
                {rs.bookings.map(b => (
                  <motion.button key={b.playerId} whileTap={{ scale: 0.95 }}
                    onClick={() => void post('action', { action: 'found', playerId: player.id, nickname: player.nickname, targetPlayerId: b.playerId })}
                    disabled={busy}
                    className="w-full rounded-2xl px-5 py-3.5 text-base font-black text-white"
                    style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.35)' }}>
                    {b.nickname} ✅
                  </motion.button>
                ))}
              </>
            )}
          </div>
        )}

        {mission?.id === 'giornalista' && myBooking?.role === 'Giornalista' && (
          <motion.button onClick={() => void post('action', { action: 'next_question', playerId: player.id, nickname: player.nickname })}
            disabled={busy} whileTap={{ scale: 0.95 }}
            className="rounded-2xl px-8 py-3 text-base font-black w-full"
            style={{ background: 'rgba(245,182,66,0.18)', border: '2px solid rgba(245,182,66,0.55)', color: '#F5B642' }}>
            ❓ Prossima Domanda
          </motion.button>
        )}

        {msg && <div className="text-xs text-red-400">{msg}</div>}
        <div className="text-xs text-white/25">Missione {rs.missionIndex + 1}/10</div>
      </div>
    );
  }

  // ── voting ─────────────────────────────────────────────────────────────────
  if (rs.phase === 'voting') {
    return <PercorsoVotePanel rs={rs} player={player} post={post} msg={msg} isBooked={isBooked} />;
  }

  // ── result ─────────────────────────────────────────────────────────────────
  if (rs.phase === 'result') {
    const me = rs.teams.find(t => t.id === player.id);
    return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <div className="text-5xl">{mission?.emoji}</div>
        {rs.missionResult && (
          <div className="rounded-2xl px-5 py-3 text-sm font-bold text-white max-w-xs leading-relaxed"
            style={{ background: 'rgba(52,211,153,0.12)', border: '2px solid rgba(52,211,153,0.35)' }}>
            {rs.missionResult.text}
          </div>
        )}
        <div className="text-xs text-white/45">Il tuo punteggio</div>
        <div className="text-display text-4xl font-black" style={{ color: '#F5B642' }}>{me?.score ?? 0}pt</div>
        <div className="text-xs text-white/30">Aspetta la prossima missione…</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <div className="text-4xl">🎭</div>
      <div className="text-sm text-white/45">Fase: {rs.phase}</div>
    </div>
  );
}

// ── Lockdown BoardGame v1 — types + character mirror (from @workspace/db) ─────
// Stesso stato del board TV; qui il telefono rispecchia i campi che gli servono.

type LockdownPlayer = {
  id: string;
  nickname: string;
  avatarColor: string;
  characterId: string | null;
  lockEuro: number;
  eliminated: boolean;
  /** ANTI-ELIMINAZIONE: saldo a 0 → "in rosso", ma il giocatore continua a giocare e votare. */
  isBroke?: boolean;
  /** DOTTORE: ha già sedato (1 volta a partita). */
  dottoreUsed?: boolean;
  /** FIGLIO DI PAPÀ: ha già incassato il bonus selfie. */
  selfieBonusUsed?: boolean;
  /** Movimenti Lock-Euro (book 19-wallet). */
  ledger?: { label: string; amount: number }[];
  /** MERCATO: prezzo di vendita del personaggio; null/assente = non in vendita. */
  salePrice?: number | null;
};
type LockdownChallenge = {
  prompt: string;
  options?: string[];
  imageUrl?: string;
  words?: string[];
  ingredient?: string;
  submissions?: { playerId: string; nickname?: string; text?: string; answerIndex?: number }[];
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
  /** Scadenza (ISO) della prova corrente — usata per il countdown sul telefono. */
  endsAt?: string | null;
  /** Ultimo evento di gioco (flash pubblico) — usato in risultato/accusa. */
  lastFlash?: { text: string; type: string } | null;
  mode: string;
  winnerId: string | null;
  spyRevealed: boolean;
  spyPlayerId: string | null;
  /** Voto del pubblico per la sfida a giudizio corrente: voterId → id del votato. */
  votes?: Record<string, string>;
  /** La spia ha già usato il suo sabotaggio segreto. */
  spyPowerUsed?: boolean;
  /** Svelato SOLO al telefono della spia (GET .../state?playerId=<id>); mai spyPlayerId. */
  youAreSpy?: boolean;
  /** MERCATO DEI PERSONAGGI aperto dal Master. */
  marketOpen?: boolean;
};

// ── Lockdown — tema telefono (palette oro/nero/petrolio, serif Baskerville) ─────
// Reskin fedele alle tavole 05/06/09 del pacchetto mockup. NESSUN endpoint o wiring
// è stato cambiato: ogni azione passa dagli stessi POST già esistenti (answer, vote,
// accuse, choose-ingredient, choose-words, sedate, selfie-bonus, spy-sabotage…).
// Palette FEDELE al design book (mockups/lockdown-design-book): petrolio + oro + crema.
const LOCK_GOLD = '#E2BD77';        // accento oro del book
const LOCK_GOLD_HI = '#F0D9A0';     // oro chiaro (titoli/numeri)
const LOCK_GOLD_DEEP = '#C9972F';   // oro profondo (kicker)
const LOCK_TEAL = '#2fb8a6';        // accento "pronto"/selezione
const LOCK_PURPLE = '#A78BFA';      // spia / colpo di scena
const LOCK_INK = '#0B2528';         // fondo petrolio del book
const LOCK_INK_DEEP = '#081B1D';    // petrolio profondo
const LOCK_CREAM = '#F5E9D3';       // testo crema
const LOCK_MUTED = '#B8CBC5';       // testo smorzato
const LKA = ((import.meta.env.BASE_URL as string) ?? '/');          // base per asset/font
const LK_ASSET = `${LKA}lockdown/`;
const LK_DESIGN = `${LKA}lockdown/design/`;                          // asset del design book (kitchen.png, art-direction.png)

const LKD_CSS = `
@font-face{font-family:"Baskerville Lockdown";font-weight:400;font-style:normal;src:url(${LKA}casino/libre-baskerville-latin-400-normal.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Baskerville Lockdown";font-weight:700;font-style:normal;src:url(${LKA}casino/libre-baskerville-latin-700-normal.woff2) format("woff2");font-display:swap}
.lkp{font-family:"Baskerville Lockdown",Georgia,serif;position:relative;width:100%;min-height:100dvh;border-radius:0;overflow:hidden;background:${LOCK_INK};}
.lkp .scene{position:absolute;inset:0;background-size:cover;background-position:center top;filter:brightness(.78) saturate(1.06);}
.lkp .scrim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,27,29,.72) 0%,rgba(11,37,40,.18) 20%,rgba(11,37,40,.55) 42%,${LOCK_INK} 62%,${LOCK_INK} 100%);}
.lkp .body{position:relative;z-index:1;display:flex;flex-direction:column;align-items:stretch;gap:13px;padding:max(18px,env(safe-area-inset-top)) 20px max(20px,env(safe-area-inset-bottom));min-height:100dvh;}
.lkp .brand{height:30px;width:auto;filter:drop-shadow(0 2px 6px rgba(0,0,0,.8));}
/* ── Testata editoriale del book: brand a sinistra, saldo a destra ── */
.lkp .hdr{display:flex;justify-content:space-between;align-items:center;width:100%;margin-bottom:4px;}
.lkp .brandtxt{font:700 22px/1 "Baskerville Lockdown",serif;letter-spacing:.06em;color:${LOCK_GOLD};text-transform:uppercase;text-shadow:0 2px 8px rgba(0,0,0,.6);}
.lkp .pill{padding:7px 16px;border:1.5px solid rgba(226,189,119,.5);border-radius:999px;background:rgba(11,37,40,.82);color:${LOCK_GOLD_HI};font:700 14px/1 "Baskerville Lockdown",serif;letter-spacing:.02em;white-space:nowrap;}
/* ── Blocco eroe: kicker + titolo serif grande + lead ── */
.lkp .hero{width:100%;display:flex;flex-direction:column;gap:9px;align-items:flex-start;}
.lkp .hrule{width:120px;height:2px;background:${LOCK_GOLD};opacity:.82;border-radius:2px;margin:4px 0 2px;}
.lkp .kick{font:700 11px/1.2 "Baskerville Lockdown",serif;letter-spacing:.28em;text-transform:uppercase;color:${LOCK_GOLD};align-self:flex-start;}
.lkp .h1{font:700 31px/1.04 "Baskerville Lockdown",serif;color:${LOCK_CREAM};align-self:flex-start;text-align:left;letter-spacing:.005em;text-shadow:0 2px 12px rgba(0,0,0,.55);margin:2px 0;white-space:pre-line;}
.lkp .lead{font:400 15px/1.35 "Baskerville Lockdown",serif;color:${LOCK_CREAM};align-self:flex-start;text-align:left;}
.lkp .lead b{color:${LOCK_GOLD_HI};font-weight:700;}
.lkp .bbar{width:100%;margin-top:auto;display:flex;flex-direction:column;gap:7px;padding-top:12px;}
/* ── Vecchie classi, restailizzate sul book (retrocompatibili) ── */
.lkp .eyebrow{font:700 11px/1.2 "Baskerville Lockdown",serif;letter-spacing:.26em;text-transform:uppercase;color:${LOCK_GOLD};text-align:center;}
.lkp .ttl{font:700 26px/1.06 "Baskerville Lockdown",serif;letter-spacing:.02em;color:${LOCK_CREAM};text-shadow:0 2px 10px rgba(0,0,0,.6);text-align:center;}
.lkp .sub{font:400 14px/1.4 "Baskerville Lockdown",serif;color:${LOCK_CREAM};text-align:center;}
.lkp .sub b{color:${LOCK_GOLD_HI};font-weight:700;}
.lkp .panel{width:100%;border-radius:18px;background:rgba(11,37,40,.90);box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.40),0 10px 26px rgba(0,0,0,.35);padding:16px;display:flex;flex-direction:column;gap:11px;}
.lkp .panel.detail{box-shadow:inset 0 0 0 1px rgba(120,145,138,.42);background:rgba(9,31,34,.72);}
.lkp .ptitle{font-family:"Baskerville Lockdown",Georgia,serif;font-size:30px;line-height:1.06;color:${LOCK_CREAM};white-space:pre-line;}
.lkp .pval{font-size:19px;color:${LOCK_CREAM};font-weight:700;}
.lkp .timer{display:inline-flex;align-items:center;gap:7px;padding:7px 16px;border-radius:999px;font:700 20px/1 "Baskerville Lockdown",serif;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:${LOCK_GOLD_HI};background:rgba(11,37,40,.82);box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.5);}
.lkp .goldpill{display:inline-flex;align-items:center;gap:8px;padding:7px 16px;border-radius:999px;font:700 17px/1 "Baskerville Lockdown",serif;color:${LOCK_GOLD_HI};background:rgba(11,37,40,.82);box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.5);}
.lkp .goldpill .u{font-size:11px;letter-spacing:.12em;color:${LOCK_GOLD};font-weight:700;}
.lkp .coin{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9a8,#c9972f 70%,#8a5f17);color:#3a2708;font-weight:900;font-size:12px;box-shadow:0 1px 2px rgba(0,0,0,.5);}
.lkp .btn{width:100%;border:none;border-radius:18px;padding:17px 16px;font:700 17px/1.1 "Baskerville Lockdown",serif;letter-spacing:.02em;cursor:pointer;transition:transform .08s ease,filter .15s ease;display:flex;align-items:center;justify-content:center;gap:9px;min-height:56px;}
.lkp .btn:active{transform:scale(.97);}
.lkp .btn:disabled{opacity:.62;cursor:default;}
.lkp .btn-gold{color:${LOCK_INK};background:${LOCK_GOLD};box-shadow:0 6px 18px rgba(226,189,119,.28),inset 0 1px 0 rgba(255,255,255,.4);}
.lkp .btn-teal{color:#d5fff6;background:linear-gradient(180deg,#1c6a5e,#0f3f38);box-shadow:inset 0 0 0 1.5px rgba(47,184,166,.55);}
.lkp .btn-navy{color:${LOCK_CREAM};background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.75);}
.lkp .btn-ghost{color:${LOCK_CREAM};background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.6);}
.lkp .row{display:flex;gap:10px;width:100%;}
.lkp .row>.btn{flex:1;}
.lkp .opt{width:100%;display:flex;align-items:center;gap:12px;text-align:left;border:none;cursor:pointer;border-radius:16px;padding:16px 16px;font:700 16px/1.2 "Baskerville Lockdown",serif;color:${LOCK_CREAM};background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.55);transition:transform .08s ease;min-height:56px;}
.lkp .opt:active{transform:scale(.98);}
.lkp .opt.sel{box-shadow:inset 0 0 0 2px ${LOCK_TEAL},0 0 16px rgba(47,184,166,.3);color:#eafffb;}
.lkp .opt .lab{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;font-weight:900;font-size:13px;color:${LOCK_GOLD_HI};box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.6);flex:none;}
.lkp .optgrid{width:100%;display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.lkp .optcell{display:grid;place-items:center;text-align:center;min-height:108px;padding:14px 12px;border:none;cursor:pointer;border-radius:16px;font:700 17px/1.18 "Baskerville Lockdown",serif;color:${LOCK_CREAM};background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.5);transition:transform .08s ease;}
.lkp .optcell:active{transform:scale(.98);}
.lkp .optcell.sel{box-shadow:inset 0 0 0 2px ${LOCK_TEAL},0 0 16px rgba(47,184,166,.3);color:#eafffb;}
.lkp .hint{width:100%;text-align:center;font-size:12px;color:rgba(230,221,198,.55);}
.lkp .pill{width:100%;text-align:center;border-radius:999px;padding:15px 16px;font:700 15px/1 "Baskerville Lockdown",serif;letter-spacing:.05em;color:${LOCK_CREAM};box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.5);background:rgba(9,31,34,.5);}
.lkp .opt.sel .lab{color:#eafffb;box-shadow:inset 0 0 0 1.5px ${LOCK_TEAL};}
.lkp .radio{margin-left:auto;width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 2px rgba(226,189,119,.55);flex:none;}
.lkp .opt.sel .radio{background:radial-gradient(circle at 50% 50%,${LOCK_TEAL} 0 42%,transparent 46%);box-shadow:inset 0 0 0 2px ${LOCK_TEAL};}
.lkp .av{display:grid;place-items:center;border-radius:50%;font-weight:900;color:#2a1d06;flex:none;background-size:cover;background-position:center;box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.5);overflow:hidden;}
.lkp .pcard{position:relative;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 6px;background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.5);cursor:pointer;}
.lkp .pcard.sel{box-shadow:inset 0 0 0 2px ${LOCK_TEAL},0 0 16px rgba(47,184,166,.3);}
.lkp .pcard .pn{font:700 13px/1 "Baskerville Lockdown",serif;color:${LOCK_CREAM};}
.lkp .chip{border:none;cursor:default;border-radius:12px;padding:9px 10px;font:700 13px/1 "Baskerville Lockdown",serif;color:${LOCK_CREAM};background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(120,145,138,.5);text-align:center;}
.lkp .chip.pick{cursor:pointer;}
.lkp .chip.sel{color:#eafffb;box-shadow:inset 0 0 0 1.5px ${LOCK_TEAL};}
.lkp .divider{display:flex;align-items:center;gap:8px;color:${LOCK_GOLD};font:400 11px/1 "Baskerville Lockdown",serif;letter-spacing:.14em;width:100%;}
.lkp .divider::before,.lkp .divider::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,transparent,rgba(226,189,119,.5),transparent);}
.lkp input.fld,.lkp textarea.fld{width:100%;border:none;outline:none;border-radius:16px;padding:16px 16px;font:400 16px/1.4 "Baskerville Lockdown",serif;color:${LOCK_CREAM};background:#163B3D;box-shadow:inset 0 0 0 2px rgba(123,152,146,.8);resize:none;}
.lkp input.fld::placeholder,.lkp textarea.fld::placeholder{color:rgba(184,203,197,.55);}
.lkp .listrow{display:flex;align-items:center;gap:10px;padding:13px 14px;border-radius:14px;background:#163B3D;box-shadow:inset 0 0 0 1.5px rgba(123,152,146,.7);}
.lkp .listrow .n{color:${LOCK_GOLD};font-weight:900;font-size:15px;width:18px;flex:none;text-align:center;}
.lkp .listrow input{flex:1;background:transparent;border:none;outline:none;color:${LOCK_CREAM};font:400 15px/1.3 "Baskerville Lockdown",serif;}
.lkp .listrow input::placeholder{color:rgba(184,203,197,.45);}
.lkp .menu-btn{position:absolute;top:14px;right:14px;z-index:3;width:40px;height:40px;border:none;border-radius:12px;cursor:pointer;background:rgba(11,37,40,.8);box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.45);color:${LOCK_GOLD_HI};font-size:18px;display:grid;place-items:center;}
.lkp .emblem{display:grid;place-items:center;width:92px;height:92px;border-radius:50%;font-size:46px;background:radial-gradient(circle at 50% 38%,rgba(226,189,119,.26),rgba(11,37,40,.92) 72%);box-shadow:inset 0 0 0 2px rgba(226,189,119,.55),0 0 26px rgba(226,189,119,.22);}
/* ── Ritratto illustrato del personaggio, ritagliato dalla tavola cast del book ── */
.lkp .rolepic{width:200px;height:238px;background-repeat:no-repeat;background-size:contain;background-position:center bottom;margin:2px auto 0;filter:drop-shadow(0 14px 26px rgba(0,0,0,.55));}
.lkp .villa{position:absolute;top:0;left:0;right:0;height:53%;background-image:url(${LK_DESIGN}villa.png);background-size:cover;background-position:center 34%;z-index:0;}
.lkp .villa::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,37,40,.30) 0%,rgba(11,37,40,0) 22%,rgba(11,37,40,.52) 70%,${LOCK_INK} 100%);}
.lkp .villa-foot{display:flex;align-items:center;justify-content:space-between;width:100%;padding-top:10px;}
.lkp .villa-foot .conn{display:flex;align-items:center;gap:9px;color:${LOCK_MUTED};font-size:14px;}
.lkp .villa-foot .dot{width:9px;height:9px;border-radius:50%;background:${LOCK_TEAL};box-shadow:0 0 10px ${LOCK_TEAL};flex:0 0 auto;}
.lkp .villa-foot .ready{border:1.5px solid rgba(226,189,119,.55);border-radius:999px;padding:8px 18px;color:${LOCK_GOLD_HI};font-weight:700;letter-spacing:.08em;font-size:13px;background:rgba(11,37,40,.5);}
.lkp .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%;}
.lkp .grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;width:100%;}
.lkp .roomtile{position:relative;border-radius:14px;overflow:hidden;aspect-ratio:1;background:#153D40;box-shadow:inset 0 0 0 1.5px rgba(226,189,119,.28);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:6px 4px;}
.lkp .roomtile .em{font-size:23px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.7));}
.lkp .roomtile .rn{font:700 10px/1.1 "Baskerville Lockdown",serif;letter-spacing:.02em;color:${LOCK_CREAM};text-align:center;}
.lkp .roomtile.on{box-shadow:inset 0 0 0 2px ${LOCK_TEAL},0 0 18px rgba(47,184,166,.4);}
.lkp .roomtile.done{opacity:.45;}
.lkp .flash{width:100%;border-radius:16px;padding:14px 16px;text-align:center;font:700 14px/1.35 "Baskerville Lockdown",serif;color:#fff;}
`;

const LOCK_SCENES: Record<string, string> = {
  cucina: 'scene-cucina.jpg',
  biblioteca: 'scene-biblioteca.jpg',
  salone: 'scene-salone.jpg',
  balcone: 'scene-balcone.jpg',
  cinema: 'scene-cinema.jpg',
  studio: 'scene-studio.jpg',
  gabinetto: 'scene-gabinetto.jpg',
  palestra: 'scene-palestra.jpg',
  ufficio: 'scene-ufficio.jpg',
  dieci_sfumature: 'sfumature/scene_camera.jpg',
};

// subjective:true = sfida a GIUDIZIO (voto del pubblico); false = OGGETTIVA (l'app conosce la risposta).
const LOCKDOWN_ROOMS: Record<string, { name: string; emoji: string; subjective: boolean }> = {
  cucina:         { name: 'CUCINA',       emoji: '🍳', subjective: true },
  biblioteca:     { name: 'BIBLIOTECA',   emoji: '📚', subjective: false },
  salone:         { name: 'SALONE',       emoji: '🎬', subjective: true },
  balcone:        { name: 'BALCONE',      emoji: '🎤', subjective: true },
  cinema:         { name: 'CINEMA',       emoji: '🎞️', subjective: true },
  studio:         { name: 'STUDIO',       emoji: '🖼️', subjective: false },
  gabinetto:      { name: 'GABINETTO',    emoji: '🚽', subjective: true },
  palestra:       { name: 'PALESTRA',     emoji: '🏋️', subjective: true },
  ufficio:        { name: 'UFFICIO',      emoji: '💼', subjective: false },
  dieci_sfumature:{ name: '10 SFUMATURE', emoji: '🔥', subjective: false },
};
// Ordine mostrato sulla mappa (presentazione; il server resta la fonte dell'ordine reale).
const LOCK_ROOM_ORDER = ['cucina', 'dieci_sfumature', 'biblioteca', 'palestra', 'studio', 'cinema', 'balcone', 'salone', 'gabinetto', 'ufficio'];
// Titoli editoriali per stanza (fedeli al design book, schermate 05-15 telefono).
const LOCK_ROOM_HED: Record<string, string> = {
  cucina:          'Cosa metti\nin tavola?',
  dieci_sfumature: 'Quanto\nvi conoscete?',
  biblioteca:      'La risposta\nè tua.',
  palestra:        'Pari o\ndispari?',
  studio:          "Cos'è\nquell'oggetto?",
  cinema:          'Ciak.\nLa tua storia.',
  balcone:         'La parola\ndiventa musica.',
  salone:          'Il palco\nè tuo.',
  gabinetto:       'La verità?\nMai.',
  ufficio:         'Passa\nla risposta.',
};
// Titolo della schermata RISULTATO per stanza (book tavola 20: "Ben cucinato.").
// Solo la cucina è disegnata nel book; le altre usano una chiusa coerente, non un pun inventato.
const LOCK_ROOM_RESULT_HED: Record<string, string> = {
  cucina: 'Ben\ncucinato.',
};
// Sostantivo plurale delle "voci approvate" nel risultato (book: "3 ricette approvate").
const LOCK_RESULT_NOUN: Record<string, string> = {
  cucina: 'ricette', biblioteca: 'risposte', dieci_sfumature: 'risposte', ufficio: 'risposte',
  studio: 'risposte', gabinetto: 'bugie', cinema: 'storie', balcone: 'esibizioni',
  salone: 'scene', palestra: 'puntate',
};
// I ritratti del cast sono PNG per-ruolo ritagliati dalla tavola art-direction.png
// del book, in public/lockdown/design/cast/<characterId>.png.
const lockdownRoom = (id: string | null | undefined) =>
  (id ? LOCKDOWN_ROOMS[id] : undefined)
  ?? { name: id ? id.replace(/_/g, ' ').toUpperCase() : 'STANZA', emoji: '🚪', subjective: true };

// Etichetta del tipo di sfida (occhiello sopra il nome stanza), fedele alle tavole.
const LOCK_TYPE_LABEL: Record<string, string> = {
  cucina: 'CUCINA / 40 L€ PER RICETTA', biblioteca: 'BIBLIOTECA / QUIZ A COPPIE', salone: 'SALONE / SEI TU A MIMARE', balcone: 'BALCONE / IL TUO TURNO',
  cinema: 'CINEMA / GIUDICA IL MASTER', studio: 'STUDIO / INDOVINA', gabinetto: 'GABINETTO / SOLO BUGIE',
  palestra: 'PALESTRA / SCOMMETTI SUI DADI', ufficio: 'UFFICIO / SQUADRA BLU', dieci_sfumature: '10 SFUMATURE DI LOCK / 18+',
};
// Lead editoriale per stanza (fedele al design book, schermate 05-15). Vuoto = usa il prompt/ingrediente.
const LOCK_ROOM_LEAD: Record<string, string> = {
  salone: 'Guarda il titolo. Poi fai capire il film.',
  balcone: 'Canta una canzone che contenga la parola estratta.',
  cinema: 'Inventa una storia con le parole estratte.',
  studio: "Osserva l'immagine sulla TV.",
  palestra: "Scegli l'esito e la puntata.",
  ufficio: 'Un solo telefono per la catena.',
  dieci_sfumature: 'La coppia sceglie una risposta.',
};

const LOCKDOWN_CHARACTERS: Record<string, { name: string; emoji: string; power: string }> = {
  cuoco:          { name: 'CUOCO',          emoji: '👨‍🍳', power: "In Cucina scegli tu l'ingrediente che vuoi utilizzare per la ricetta." },
  figlio_di_papa: { name: 'FIGLIO DI PAPÀ', emoji: '🤑',   power: 'Parti con 1000 Lock-Euro; +500 col selfie.' },
  attore:         { name: 'ATTORE',         emoji: '🎭',   power: 'In Salone raddoppi il premio della tua coppia.' },
  cantante:       { name: 'CANTANTE',       emoji: '🎤',   power: 'In Balcone scegli 2 parole del mazzo musicale.' },
  dottore:        { name: 'DOTTORE',        emoji: '🩺',   power: 'Puoi sedare un giocatore per una prova (1 volta).' },
  master:         { name: 'MASTER',         emoji: '🎩',   power: 'Presidente di gioco.' },
  prostituta:     { name: 'PROSTITUTA',     emoji: '💋',   power: 'Superpotere segreto.' },
  politico:       { name: 'POLITICO',       emoji: '🗳️',   power: 'Superpotere segreto.' },
  influencer:     { name: 'INFLUENCER',     emoji: '📸',   power: 'Superpotere segreto.' },
  maestra:        { name: 'MAESTRA',        emoji: '👩‍🏫', power: 'Superpotere segreto.' },
  cinefilo:       { name: 'CINEFILO',       emoji: '🍿',   power: 'Superpotere segreto.' },
};
const lockdownChar = (id: string | null | undefined) =>
  (id ? LOCKDOWN_CHARACTERS[id] : undefined)
  ?? { name: id ? id.replace(/_/g, ' ').toUpperCase() : 'IN ATTESA', emoji: '🎭', power: 'Aspetta che il Master assegni il tuo ruolo.' };

// Articolo davanti al nome del ruolo (per il titolo "IL CUOCO", "LA MAESTRA"…), dal design book.
const LOCK_ART: Record<string, string> = {
  cuoco: 'IL', figlio_di_papa: 'IL', attore: "L'", cantante: 'IL', dottore: 'IL', master: 'IL',
  prostituta: 'LA', politico: 'IL', influencer: "L'", maestra: 'LA', cinefilo: 'IL',
};

// Poteri per ruolo — copy ESATTA dal design book (08-telefono/18-potere-*).
// sym = simbolo del potere, obj = oggetto, head = titolo azione, desc = descrizione,
// dk/dv = etichetta/valore del pannello dettaglio, cta = testo del bottone,
// reveal = titolo poetico mostrato nella schermata PERSONAGGIO (solo dove il book lo mostra).
const LOCK_POWER: Record<string, { sym: string; obj: string; head: string; desc: string; dk: string; dv: string; cta: string; reveal?: string }> = {
  cuoco:          { sym: 'ottagono',    obj: 'Pentola',      head: 'Scegli ingrediente',        desc: "In CUCINA scegli l'ingrediente principale della sfida.",            dk: 'INGREDIENTE PRINCIPALE',          dv: 'Pomodoro',                               cta: 'Scegli ingrediente',          reveal: 'Decidi tu\ncosa bolle.' },
  prostituta:     { sym: 'losanga',     obj: 'Enciclopedia', head: 'Apri consultazione · 30 s', desc: 'Puoi consultare Wikipedia per 30 secondi, fino a 2 volte.',          dk: 'CONSULTAZIONI RIMASTE',           dv: '2 disponibili · 30 secondi ciascuna',    cta: 'Apri consultazione · 30 s' },
  maestra:        { sym: 'arco',        obj: 'Libro',        head: 'Richiedi risposta',         desc: 'Una risposta gratis. La seconda costa 100 Lock-Euro.',               dk: 'RISPOSTA GRATIS',                 dv: 'Primo utilizzo disponibile · seconda risposta 100 L€', cta: 'Richiedi risposta' },
  politico:       { sym: 'scudo',       obj: 'Penna',        head: 'Proponi modifica',          desc: 'Modifica a tuo favore una regola scritta. La seconda modifica costa 1000.', dk: 'REGOLA DA MODIFICARE',       dv: 'Scrivi la tua proposta · seconda modifica 1000 L€', cta: 'Proponi modifica' },
  influencer:     { sym: 'triangolo',   obj: 'Telefono',     head: 'Mostra autorizzazione',     desc: "Nella prova UFFICIO sei l'unica a poter usare il cellulare.",        dk: 'UFFICIO / AUTORIZZAZIONE',        dv: 'Puoi usare il telefono durante la prova.', cta: 'Mostra autorizzazione' },
  attore:         { sym: 'ovale',       obj: 'Maschera',     head: 'Attiva versi',              desc: 'In SALONE puoi fare versi e raddoppi il premio.',                    dk: 'SALONE / PREMIO SPECIALE',        dv: 'Puoi fare versi · premio 400 L€',        cta: 'Attiva versi' },
  cantante:       { sym: 'stella',      obj: 'Microfono',    head: 'Scegli 2 parole',           desc: 'In BALCONE scegli 2 delle 5 parole del mazzo musicale.',             dk: 'SCEGLI 2 PAROLE SU 5',            dv: 'Notte · Mare · Cuore · Casa · Sole',     cta: 'Scegli 2 parole' },
  figlio_di_papa: { sym: 'corona',      obj: 'Banconota',    head: 'Presenta selfie · +500',    desc: 'Parti con 1000. Ottieni +500 postando un selfie col personaggio.',   dk: 'SELFIE COL PERSONAGGIO',          dv: 'Bonus +500 L€ · mostra il post al Master', cta: 'Presenta selfie · +500' },
  dottore:        { sym: 'croce',       obj: 'Stetoscopio',  head: 'Scegli chi sedare',         desc: "Puoi sedare un giocatore per un'intera prova.",                      dk: 'CHI VUOI SEDARE?',                dv: '',                                       cta: 'Scegli chi sedare' },
  cinefilo:       { sym: 'quadrato',    obj: 'Pellicola',    head: 'Fai zapping',               desc: 'Fai zapping spostando gli avversari al tavolo.',                     dk: 'ZAPPING / SPOSTA GLI AVVERSARI',  dv: 'Conferma gli spostamenti con il Master', cta: 'Fai zapping' },
  master:         { sym: 'rombo doppio', obj: 'Carte',       head: 'Apri regia',                desc: 'Conduci, gestisci la cassa e le regole; giudichi CINEMA.',           dk: 'REGIA DELLA SERATA',              dv: 'Cassa · Regole · Giudizio Cinema',       cta: 'Apri regia' },
};

// MERCATO DEI PERSONAGGI — ritratto pittorico per ruolo (asset del pacchetto; fallback al cast scontornato)
// e tagline breve FEDELE al potere reale (non al testo "placeholder" del mockup).
const LK_MARKET_ART: Record<string, string> = {
  cuoco: 'market/cuoco-hero.png', politico: 'market/politico.png', dottore: 'market/dottoressa.png',
  attore: 'market/attore.png', cantante: 'market/cantante.png',
};
const lkMarketImg = (cid: string): string => `${LK_DESIGN}${LK_MARKET_ART[cid] ?? `cast/${cid}.png`}`;
const LK_TAGLINE: Record<string, string> = {
  cuoco: 'Può scoprire un ingrediente segreto.', prostituta: 'Può consultare Wikipedia al volo.',
  maestra: 'Ha una risposta gratis.', politico: 'Può ribaltare una regola scritta.',
  influencer: 'In ufficio usa il cellulare.', attore: 'In salone raddoppia il premio.',
  cantante: 'Sceglie le parole del balcone.', figlio_di_papa: 'Parte ricco · +500 col selfie.',
  dottore: 'Può sedare un giocatore.', cinefilo: 'Sposta gli avversari al tavolo.',
};

// ── Mattoncini UI condivisi (serif + oro) ──────────────────────────────────────
function LkTimer({ endsAt }: { endsAt: string | null | undefined }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) { setLeft(null); return; }
    const tick = () => setLeft(Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000)));
    tick();
    const iv = setInterval(tick, 500);
    return () => clearInterval(iv);
  }, [endsAt]);
  if (left === null) return null;
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return <div className="timer"><Timer className="h-4 w-4" /> {mm}:{ss}</div>;
}

// Ruoli del cast che hanno una testa scontornata in public/lockdown/design/cast/head/<ruolo>.png
const LK_CAST_IDS = new Set(['cuoco','prostituta','maestra','politico','influencer','attore','cantante','figlio_di_papa','dottore','cinefilo','master']);
function LkAvatar({ p, size = 36 }: { p: { nickname: string; avatarColor: string; avatarUrl?: string | null; characterId?: string | null }; size?: number }) {
  const style: React.CSSProperties = { width: size, height: size, fontSize: Math.round(size * 0.34) };
  const cid = p.characterId ?? '';
  // Priorità: foto/avatar personale → faccia illustrata del cast → iniziali.
  if (p.avatarUrl) { style.backgroundImage = `url(${p.avatarUrl})`; style.backgroundSize = 'cover'; style.backgroundPosition = 'center'; }
  else if (LK_CAST_IDS.has(cid)) { style.backgroundImage = `url(${LK_DESIGN}cast/head/${cid}.png)`; style.backgroundSize = 'cover'; style.backgroundPosition = 'center top'; style.boxShadow = `inset 0 0 0 1.5px ${LOCK_GOLD}55`; }
  else style.background = p.avatarColor;
  const showInitials = !p.avatarUrl && !LK_CAST_IDS.has(cid);
  return <span className="av" style={style}>{showInitials ? p.nickname.slice(0, 2).toUpperCase() : ''}</span>;
}

// ── LockdownController — telefono / GIOCATORE ──────────────────────────────────

function LockdownController({ payload, player, session }: {
  payload: Record<string, unknown>;
  player: HomePlayer;
  session: HomeSession;
}) {
  void payload;
  const BASE = (import.meta.env.BASE_URL as string) ?? '/';
  const { on } = useEventSocket(null);
  const [ls, setLs] = useState<LockdownState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  // La spia è svelata SOLO al suo telefono, via GET .../state?playerId. Il socket
  // (home:lockdown_update) NON porta youAreSpy, quindi lo teniamo a parte.
  const [youAreSpy, setYouAreSpy] = useState(false);
  // CANTANTE: parole selezionate (max 2). DOTTORE: pannello bersaglio aperto.
  const [wordSel, setWordSel] = useState<string[]>([]);
  const [dottoreOpen, setDottoreOpen] = useState(false);
  // Stati di PRESENTAZIONE (solo-telefono, nessun endpoint nuovo): Pronto, rivela-spia, menu, accusa, dadi.
  const [ready, setReady] = useState(false);
  const [spyHold, setSpyHold] = useState(false);
  const [accuseOpen, setAccuseOpen] = useState(false);
  const [accuseSel, setAccuseSel] = useState<string | null>(null);
  const [accuseReview, setAccuseReview] = useState(false);   // book 17: "Rivedi l'accusa" → conferma
  const [powerOpen, setPowerOpen] = useState(false);         // book 18: schermata potere "Il tuo asso"
  const [walletOpen, setWalletOpen] = useState(false);       // book 19: portafoglio Lock-Euro
  const [marketTab, setMarketTab] = useState<'vendi' | 'compra'>('vendi'); // mercato personaggi
  const [sellPrice, setSellPrice] = useState(250);           // prezzo di vendita in composizione
  const [buySel, setBuySel] = useState<string>('');          // venditore selezionato in acquisto
  const [voteSel, setVoteSel] = useState<string | null>(null); // book 16: selezione voto prima di confermare
  const [ansSel, setAnsSel] = useState<number | null>(null);    // book 05/14/15: selezione quiz prima di inviare
  const [recipes, setRecipes] = useState<string[]>(['', '', '']);
  const [diceBet, setDiceBet] = useState<'pari' | 'dispari' | null>(null);
  const [titleHold, setTitleHold] = useState(false);
  const toggleWord = (w: string) =>
    setWordSel(prev => prev.includes(w) ? prev.filter(x => x !== w) : (prev.length >= 2 ? prev : [...prev, w]));

  // Fetch iniziale + polling di recupero (stesso pattern di PercorsoHomeController).
  useEffect(() => {
    let alive = true;
    const pull = () => fetch(`${BASE}api/home/sessions/${session.id}/lockdown/state?playerId=${encodeURIComponent(player.id)}`, { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: (LockdownState & { state?: LockdownState; error?: string; youAreSpy?: boolean }) | null) => {
        if (!alive || !d || d.error) return;
        const st = (d.state ?? d) as LockdownState;
        setLs(st);
        setYouAreSpy(Boolean(d.youAreSpy ?? d.state?.youAreSpy ?? (st as { youAreSpy?: boolean }).youAreSpy));
      })
      .catch(() => {});
    pull();
    const iv = setInterval(pull, 2500);
    return () => { alive = false; clearInterval(iv); };
  }, [session.id, BASE, player.id]);

  useEffect(() => {
    return on<{ state: LockdownState }>('home:lockdown_update', ({ state }) => setLs(prev => {
      // Il broadcast socket è redatto per tutti (niente challenge.answer). Se il poll
      // per-giocatore aveva già dato la soluzione per QUESTA stessa sfida (es. l'attore
      // che mima in salone), la conserviamo: evita lo sfarfallio del titolo sul telefono.
      const pc = prev?.currentChallenge, nc = state.currentChallenge;
      if (prev && pc?.answer && nc && !nc.answer && prev.currentRoomId === state.currentRoomId && pc.prompt === nc.prompt) {
        return { ...state, currentChallenge: { ...nc, answer: pc.answer } };
      }
      return state;
    }));
  }, [on]);

  // Reset stato locale di risposta quando cambia sfida/fase.
  const chKey = ls ? `${ls.roomIndex}:${ls.phase}:${ls.currentChallenge?.prompt ?? ''}:${ls.currentChallenge?.rollCount ?? 0}` : '';
  useEffect(() => {
    setSent(false); setText(''); setWordSel([]); setDottoreOpen(false);
    setAccuseOpen(false); setAccuseSel(null); setRecipes(['', '', '']); setDiceBet(null); setTitleHold(false);
  }, [chKey]);

  const post = async (path: string, body?: Record<string, unknown>) => {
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

  // ── Guscio: scena a tutto schermo + scrim + corpo (funzione, non componente:
  //    mantiene stabile l'identità degli elementi → gli input non perdono il focus). ──
  const sceneUrl = (roomId: string | null | undefined, fallback = '') => {
    const f = roomId ? LOCK_SCENES[roomId] : undefined;
    return f ? `${LK_ASSET}${f}` : (fallback ? `${LK_ASSET}${fallback}` : '');
  };
  const brand = <img className="brand" src={`${LK_ASSET}logo-lockdown-t.png`} alt="LOCKDOWN — IDEAeventi" />;
  const renderShell = (bg: string, children: React.ReactNode, onMenu?: () => void) => (
    <div className="lkp">
      <style>{LKD_CSS}</style>
      {bg
        ? <div className="scene" style={{ backgroundImage: `url(${bg})` }} />
        : <div className="scene" style={{ background: 'radial-gradient(130% 120% at 50% 0%,#2a1620 0%,#120a12 55%,#05080c 100%)' }} />}
      <div className="scrim" />
      {/* ☰ rimosso: niente menu persistente (fedele al book). Potere/accusa stanno tra una stanza e l'altra. */}
      <div className="body">{children}</div>
      {msg && <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', color: '#fca5a5', fontSize: 12, padding: '0 0 10px' }}>{msg}</div>}
    </div>
  );

  // ── Loader ──────────────────────────────────────────────────────────────────
  if (!ls) {
    return renderShell(`${LK_ASSET}scene-accesso.jpg`, (
      <>
        <div className="hdr"><span className="brandtxt">LOCKDOWN</span></div>
        <div className="hero"><div className="kick">La villa è chiusa</div><div className="h1">IN ATTESA{'\n'}DEL MASTER</div></div>
        <div className="bbar" style={{ alignItems: 'center' }}>
          <motion.div animate={{ rotate: IS_LOW_POWER ? 0 : 360 }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 2, ease: 'linear' }} className="text-4xl">🔒</motion.div>
        </div>
      </>
    ));
  }

  const me = ls.players.find(p => p.id === player.id);
  const c = lockdownChar(me?.characterId);
  const ch = ls.currentChallenge;
  const room = lockdownRoom(ls.currentRoomId);
  const subjective = room.subjective;
  const roomId = ls.currentRoomId;
  const myBalance = me?.lockEuro ?? 0;
  // Il Master (conduttore) non è un bersaglio: niente voti/accuse/poteri verso di lui.
  const others = ls.players.filter(p => p.id !== player.id && p.characterId !== 'master');
  const typeLabel = roomId ? (LOCK_TYPE_LABEL[roomId] ?? 'SFIDA') : 'SFIDA';
  // Sfondo sfida: per la cucina la cappa in rame del book; altrove la scena della stanza.
  const bg = roomId === 'cucina' ? `${LK_DESIGN}kitchen.png` : sceneUrl(roomId, 'scene-accesso.jpg');

  // ── REGÌA: il Master comanda TUTTO dal telefono; la TV è solo display. ──
  if (me?.characterId === 'master') {
    return renderShell(bg, (
      <>
        {brand}
        <LockdownMasterConsole ls={ls} busy={busy} subjective={subjective} post={post} />
      </>
    ));
  }

  // ── Flag di gioco (INVARIATI rispetto all'originale) ───────────────────────────
  const hasChallenge = !!ch && (ls.phase === 'challenge' || ls.phase === 'result');
  const iAmSedated = !!ch && ch.sedatedPlayerId === player.id;
  const canAnswer = !subjective && ls.phase === 'challenge' && !!ch && !iAmSedated;
  // Il voto è una schermata separata (16-voto): non appare mentre scrivi la tua prova.
  const canVote = subjective && hasChallenge && (sent || ls.phase === 'result');
  const myVote = ls.votes?.[player.id] ?? null;
  const iAmCuocoPicking = !!ch && ch.awaitingIngredientFrom === player.id;
  const iAmCantantePicking = !!ch && ch.awaitingWordsFrom === player.id;
  // SALONE: l'Attore mima (book 07), tutti gli altri indovinano (book 08).
  const iAmActor = me?.characterId === 'attore';
  const saloneGuesser = roomId === 'salone' && !iAmActor;
  const iAmDottore = me?.characterId === 'dottore';
  const iAmFiglio = me?.characterId === 'figlio_di_papa';
  const broke = me ? (me.isBroke ?? me.lockEuro <= 0) : false;

  const balancePill = (
    <div className="goldpill"><span className="coin">Ⱡ</span><span>{myBalance}</span><span className="u">Lock-Euro</span></div>
  );
  // Testata editoriale del book: brand a sinistra, saldo "L€" a destra.
  const hdr = (
    <div className="hdr"><span className="brandtxt">LOCKDOWN</span>
      <button type="button" className="pill" onClick={() => setWalletOpen(true)}
        style={{ appearance: 'none', cursor: 'pointer', font: 'inherit' }} aria-label="Apri il portafoglio">{myBalance} L€</button></div>
  );
  // Blocco eroe editoriale (kicker + titolo serif grande + lead facoltativo).
  const hero = (kicker: React.ReactNode, title: string, lead?: React.ReactNode) => (
    <div className="hero"><div className="kick">{kicker}</div><div className="h1">{title}</div>{lead && <div className="lead">{lead}</div>}</div>
  );

  // ── Potere segreto SPIA — accessibile ovunque (solo sul suo telefono) ──────────
  const spyBlock = youAreSpy ? (
    <button className="btn" disabled={busy || !!ls.spyPowerUsed}
      onClick={() => { void post('spy-sabotage', { spyId: player.id }); }}
      style={{ color: '#fff', background: `linear-gradient(180deg,${LOCK_PURPLE}33,${LOCK_PURPLE}14)`, boxShadow: `inset 0 0 0 1.5px ${LOCK_PURPLE}88` }}>
      {ls.spyPowerUsed ? '🕵️ Sabotaggio già usato' : '🕵️ Sabota — 20% al Master'}
    </button>
  ) : null;

  // ── FINALE (ended) ──────────────────────────────────────────────────────────── (tavola finale)
  if (ls.status === 'ended' || ls.phase === 'ended') {
    const iWon = ls.winnerId === player.id;
    const spy = ls.spyRevealed ? ls.players.find(p => p.id === ls.spyPlayerId) : null;
    return renderShell(`${LK_ASSET}scene-accesso.jpg`, (
      <>
        {hdr}
        {hero(iWon ? 'La casa ha un vincitore' : 'La partita è finita', iWon ? 'HAI VINTO\nLOCKDOWN' : 'FINE\nPARTITA')}
        <div className="panel" style={{ textAlign: 'center' }}>
          <div className="kick">Il tuo saldo finale</div>
          <div style={{ font: '700 46px/1 "Baskerville Lockdown",serif', color: LOCK_GOLD_HI, marginTop: 4 }}>{myBalance} <span style={{ fontSize: 22 }}>L€</span></div>
        </div>
        {spy && <div className="panel" style={{ textAlign: 'center', boxShadow: `inset 0 0 0 1px ${LOCK_PURPLE}66` }}><div className="lead">🕵️ La spia era <b style={{ color: LOCK_PURPLE }}>{spy.nickname}</b></div></div>}
      </>
    ));
  }

  // ── SPIA — teaser "tieni premuto" (privacy su schermo condiviso) ───────────────
  if (youAreSpy && ls.phase === 'roles' && !ready && !spyHold) {
    return renderShell(`${LK_ASSET}scene-spia.jpg`, (
      <>
        {hdr}
        {hero('Un messaggio riservato', 'HAI UN\nSEGRETO')}
        <div className="bbar"><button className="btn btn-ghost" onPointerDown={() => setSpyHold(true)} onContextMenu={e => e.preventDefault()}>👆 Tieni premuto per leggere</button></div>
      </>
    ));
  }

  // ── SPIA RIVELATA (book 08-telefono/03-spia) — "Sei tu la spia" ─────────────────
  if (youAreSpy && ls.phase === 'roles' && !ready && spyHold) {
    return (
      <div className="lkp">
        <style>{LKD_CSS}</style>
        <div className="scene" style={{ background: LOCK_INK }} />
        <div className="body">
          {hdr}
          <div className="hero">
            <div className="kick">Solo per i tuoi occhi</div>
            <div className="h1">{'Sei tu\nla spia.'}</div>
            <div className="hrule" />
            <div className="lead">Giochi con il Master.<br />Il tuo personaggio resta lo stesso.</div>
          </div>
          <div className="panel">
            <div className="kick">Sabotaggio</div>
            <div className="ptitle" style={{ fontSize: 26 }}>Dirotta parte di un premio verso la cassa del Master.</div>
            <div className="lead" style={{ opacity: .72, fontSize: 13 }}>Durante le prove apri «⚡ Il tuo asso» per sabotare. Il segreto non appare mai sulla TV.</div>
          </div>
          <div className="bbar">
            <button className="btn btn-gold" onClick={() => setReady(true)}>Prepara sabotaggio</button>
            <button className="btn btn-ghost" onClick={() => setSpyHold(false)} style={{ marginTop: 8 }}>Nascondi il segreto</button>
            <div className="lead" style={{ textAlign: 'center', fontSize: 12, opacity: .6, marginTop: 8 }}>Il segreto non appare sulla TV.</div>
          </div>
        </div>
        {msg && <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', color: '#fca5a5', fontSize: 12, padding: '0 0 10px' }}>{msg}</div>}
      </div>
    );
  }

  // ── POTERE — CUOCO sceglie l'ingrediente (tavola 11) ───────────────────────────
  if (iAmCuocoPicking) {
    return renderShell(`${LK_DESIGN}kitchen.png`, (
      <>
        {hdr}
        {hero('Potere · Cuoco', 'SCEGLI\nL\'INGREDIENTE')}
        <div className="panel">
          {(ch?.ingredientOptions ?? []).map((opt, i) => (
            <button key={i} className="opt" disabled={busy}
              onClick={() => { void post('choose-ingredient', { playerId: player.id, ingredient: opt }); }}>
              <span>🥗</span><span>{opt}</span><span className="radio" />
            </button>
          ))}
        </div>
      </>
    ));
  }

  // ── POTERE — CANTANTE sceglie 2 parole (balcone) ───────────────────────────────
  if (iAmCantantePicking) {
    return renderShell(sceneUrl('balcone'), (
      <>
        {hdr}
        {hero('Potere · Cantante', 'SCEGLI\n2 PAROLE')}
        <div className="panel">
          <div className="grid2">
            {(ch?.wordOptions ?? []).map((opt, i) => (
              <button key={i} className={`chip pick${wordSel.includes(opt) ? ' sel' : ''}`} disabled={busy || (!wordSel.includes(opt) && wordSel.length >= 2)}
                onClick={() => toggleWord(opt)} style={{ padding: '13px 10px', fontSize: 15 }}>{opt}</button>
            ))}
          </div>
          <button className="btn btn-gold" disabled={busy || wordSel.length === 0}
            onClick={() => { void post('choose-words', { playerId: player.id, words: wordSel }); }}>Conferma ({wordSel.length}/2)</button>
        </div>
      </>
    ));
  }

  // ── ACCUSA (book 08-telefono/17-accusa) — "Chi sta col Master?" ─────────────────
  if (accuseOpen) {
    const accusato = others.find(p => p.id === accuseSel);
    return renderShell(`${LK_DESIGN}kitchen.png`, (
      <>
        {hdr}
        {!accuseReview ? (
          <>
            {hero('Fidarsi è un bel rischio', 'Chi sta\ncol Master?', 'Scegli chi accusare.\nPrima dell’invio potrai confermare.')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {others.map(p => (
                <button key={p.id} className="opt" disabled={busy}
                  onClick={() => setAccuseSel(p.id)}
                  style={accuseSel === p.id ? { boxShadow: `inset 0 0 0 2px ${LOCK_GOLD}`, background: '#19474a' } : undefined}>
                  <span>{p.nickname}</span>
                </button>
              ))}
            </div>
            <div className="bbar">
              <button className="btn btn-gold" disabled={busy || !accuseSel} onClick={() => setAccuseReview(true)}>Rivedi l&rsquo;accusa</button>
              <div className="lead" style={{ textAlign: 'center', fontSize: 12, opacity: .62, marginTop: 8 }}>Conseguenze spiegate prima di confermare.</div>
            </div>
          </>
        ) : (
          <>
            {hero('Prima di confermare', 'Accusi\n' + (accusato?.nickname ?? ''))}
            <div className="panel" style={{ boxShadow: `inset 0 0 0 1.5px ${LOCK_GOLD}66` }}>
              <div className="kick">Conseguenze</div>
              <div className="lead">Una sola accusa a partita. Se <b>sbagli</b> perdi metà del saldo. Se <b>indovini</b> incassi la cassa del Master.</div>
            </div>
            <div className="bbar">
              <button className="btn btn-gold" disabled={busy || !accuseSel}
                onClick={() => { if (accuseSel) { void post('accuse', { accuserId: player.id, suspectId: accuseSel }).then(() => { setAccuseOpen(false); setAccuseReview(false); }); } }}>Confermo l&rsquo;accusa</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => setAccuseReview(false)} style={{ marginTop: 8 }}>Torna indietro</button>
            </div>
          </>
        )}
      </>
    ));
  }

  // ── POTERE (book 08-telefono/18-potere) — "Il tuo asso" ────────────────────────
  if (powerOpen) {
    const cid = me?.characterId ?? '';
    const pw = LOCK_POWER[cid];
    // Azione reale del potere, dove esiste un effetto lato telefono.
    const action = (() => {
      if (iAmFiglio) return me?.selfieBonusUsed
        ? <div className="lead" style={{ opacity: .6 }}>📸 Selfie già incassato.</div>
        : <button className="btn btn-gold" disabled={busy} onClick={() => { void post('selfie-bonus', { playerId: player.id }); }}><Camera className="h-5 w-5" /> {pw?.cta ?? 'Selfie +500 Ⱡ'}</button>;
      if (iAmDottore) return me?.dottoreUsed
        ? <div className="lead" style={{ opacity: .6 }}>🩺 Sedazione già usata.</div>
        : (
          <>
            <button className="btn btn-gold" disabled={busy} onClick={() => setDottoreOpen(o => !o)}>{pw?.cta ?? 'Scegli chi sedare'}</button>
            {dottoreOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                {others.map(p => (
                  <button key={p.id} className="opt" disabled={busy}
                    onClick={() => { void post('sedate', { playerId: player.id, targetId: p.id }); setPowerOpen(false); }}>
                    <LkAvatar p={p} size={28} /><span>{p.nickname}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        );
      if (spyBlock) return spyBlock;
      // Poteri gestiti nella prova o dal Master: la schermata è informativa.
      return <div className="lead" style={{ opacity: .72, fontSize: 13 }}>Usa il potere al momento giusto durante la prova. Il Master conferma l&rsquo;effetto.</div>;
    })();
    return renderShell(`${LK_DESIGN}kitchen.png`, (
      <>
        {hdr}
        {hero(`${(c.name || '').toUpperCase()}${pw ? ' / ' + pw.sym : ''}`, 'Il tuo\nasso.')}
        <div className="panel">
          <div className="kick">{(pw?.obj ?? 'Potere').toUpperCase()}</div>
          <div className="ptitle" style={{ fontSize: 26 }}>{pw?.head ?? c.power}</div>
          <div className="lead">{pw?.desc ?? c.power}</div>
        </div>
        {pw?.dv ? (
          <div className="panel detail">
            <div className="kick">{pw.dk}</div>
            <div className="pval">{pw.dv}</div>
          </div>
        ) : null}
        <div className="bbar">
          {action}
          <button className="btn btn-ghost" disabled={busy} onClick={() => { setPowerOpen(false); setDottoreOpen(false); }} style={{ marginTop: 8 }}>Torna alla prova</button>
        </div>
      </>
    ));
  }

  // ── PORTAFOGLIO (book 08-telefono/19-wallet) — "Il tuo bottino" ────────────────
  if (walletOpen) {
    const moves = (me?.ledger ?? []).slice().reverse().slice(0, 6);
    return renderShell(`${LK_DESIGN}kitchen.png`, (
      <>
        {hdr}
        {hero('Il tuo bottino', 'LOCK-EURO')}
        <div style={{ textAlign: 'center', width: '100%', margin: '10px 0 2px' }}>
          <div style={{ fontFamily: '"Baskerville Lockdown",Georgia,serif', fontWeight: 700, fontSize: String(myBalance).length <= 3 ? 150 : String(myBalance).length === 4 ? 118 : 94, lineHeight: 1, color: LOCK_GOLD_HI, letterSpacing: '.02em' }}>{myBalance}</div>
          <div className="pill" style={{ display: 'inline-block', marginTop: 20 }}>RESTI SEMPRE IN GIOCO</div>
        </div>
        <div className="panel">
          <div className="kick">Gli ultimi movimenti</div>
          {moves.length === 0 ? (
            <div className="lead" style={{ opacity: .6, fontSize: 14 }}>Ancora nessun movimento. Gioca le stanze per guadagnare Lock-Euro.</div>
          ) : moves.map((m, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(120,145,138,.28)', padding: '7px 0' }}>
              <span style={{ fontSize: 15, color: LOCK_CREAM }}>{m.label}</span>
              <span style={{ fontWeight: 800, color: m.amount >= 0 ? LOCK_GOLD_HI : '#f87171' }}>{m.amount >= 0 ? '+' : ''}{m.amount}</span>
            </div>
          ))}
        </div>
        <div className="bbar">
          <button className="btn btn-gold" disabled={busy} onClick={() => setWalletOpen(false)}>Torna alla partita</button>
        </div>
      </>
    ));
  }

  // ── MERCATO DEI PERSONAGGI (pacchetto mercato: vendi / compra) ─────────────────
  if (ls.marketOpen) {
    const cid = me?.characterId ?? 'cuoco';
    const myName = `${LOCK_ART[cid] ? LOCK_ART[cid] + ' ' : ''}${(c.name || '').toUpperCase()}`;
    const listed = me?.salePrice != null;
    const forSale = others.filter(p => p.salePrice != null && (p.salePrice ?? 0) > 0);

    if (marketTab === 'vendi') {
      return renderShell(`${LK_DESIGN}market/villa.png`, (
        <>
          {hdr}
          <div className="hero" style={{ alignItems: 'stretch', textAlign: 'center' }}>
            <div className="kick" style={{ textAlign: 'center' }}>Il mercato è aperto</div>
            <div className="h1" style={{ alignSelf: 'center', textAlign: 'center' }}>Vendi il tuo<br />personaggio.</div>
          </div>
          <div className="rolepic" style={{ backgroundImage: `url(${lkMarketImg(cid)})`, height: 186, WebkitMaskImage: 'radial-gradient(ellipse 72% 74% at 50% 46%, #000 58%, transparent 92%)', maskImage: 'radial-gradient(ellipse 72% 74% at 50% 46%, #000 58%, transparent 92%)' }} />
          <div style={{ textAlign: 'center', width: '100%', margin: '2px 0 2px' }}>
            <div className="ptitle" style={{ fontSize: 28 }}>{myName}</div>
            <div className="lead" style={{ fontStyle: 'italic', opacity: .85, fontSize: 15 }}>{LK_TAGLINE[cid] ?? c.power}</div>
          </div>
          <div className="panel">
            <div className="kick" style={{ textAlign: 'center' }}>Metti in vendita</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <button disabled={busy || listed} onClick={() => setSellPrice(p => Math.max(50, p - 10))}
                style={{ width: 56, height: 56, flex: '0 0 auto', borderRadius: 12, border: `1.5px solid ${LOCK_GOLD}`, background: 'rgba(3,20,22,.5)', color: LOCK_GOLD_HI, fontSize: 30, lineHeight: 1, opacity: (busy || listed) ? 0.4 : 1 }}>−</button>
              <div style={{ flex: 1, maxWidth: 220, textAlign: 'center', fontFamily: '"Baskerville Lockdown",Georgia,serif', fontSize: 38, fontWeight: 700, color: LOCK_GOLD_HI, border: `1.5px solid ${LOCK_GOLD}`, borderRadius: 12, padding: '6px 4px', whiteSpace: 'nowrap' }}>{listed ? me?.salePrice : sellPrice} L€</div>
              <button disabled={busy || listed} onClick={() => setSellPrice(p => p + 10)}
                style={{ width: 56, height: 56, flex: '0 0 auto', borderRadius: 12, border: `1.5px solid ${LOCK_GOLD}`, background: 'rgba(3,20,22,.5)', color: LOCK_GOLD_HI, fontSize: 30, lineHeight: 1, opacity: (busy || listed) ? 0.4 : 1 }}>+</button>
            </div>
          </div>
          <div className="bbar">
            {listed
              ? <button className="btn btn-ghost" disabled={busy} onClick={() => { void post('list-character', { playerId: player.id, price: null }); }}>Ritira dal mercato</button>
              : <button className="btn btn-gold" disabled={busy} onClick={() => { void post('list-character', { playerId: player.id, price: sellPrice }); }}>Mettilo sul mercato</button>}
            <button className="btn btn-ghost" disabled={busy} style={{ marginTop: 8 }} onClick={() => setMarketTab('compra')}>Vedi chi è in vendita →</button>
          </div>
        </>
      ));
    }

    // COMPRA — listino dei personaggi in vendita
    const selPrice = forSale.find(p => p.id === buySel)?.salePrice ?? 0;
    return renderShell(`${LK_DESIGN}market/villa.png`, (
      <>
        {hdr}
        <div className="hero" style={{ alignItems: 'stretch', textAlign: 'center' }}>
          <div className="kick">Scegli e compra</div>
          <div className="h1">Chi vuoi<br />diventare?</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, width: '100%', flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {forSale.length === 0
            ? <div className="lead" style={{ opacity: .7, textAlign: 'center', marginTop: 20 }}>Nessuno in vendita ancora.</div>
            : forSale.map(p => {
                const pc = lockdownChar(p.characterId);
                const pcid = p.characterId ?? 'cuoco';
                const sel = buySel === p.id;
                const afford = myBalance >= (p.salePrice ?? 0);
                return (
                  <button key={p.id} disabled={busy} onClick={() => setBuySel(p.id)}
                    style={{ display: 'grid', gridTemplateColumns: '60px 1fr auto', alignItems: 'center', gap: 10, textAlign: 'left',
                      border: `1.5px solid ${sel ? LOCK_GOLD : 'rgba(226,189,119,.5)'}`, borderRadius: 14, padding: 7,
                      background: sel ? 'rgba(226,189,119,.12)' : 'rgba(9,31,34,.6)', boxShadow: sel ? `0 0 14px ${LOCK_GOLD}55` : 'none', opacity: afford ? 1 : .55 }}>
                    <img src={lkMarketImg(pcid)} alt="" style={{ width: 60, height: 60, objectFit: 'cover', objectPosition: 'center top', borderRadius: 10 }} />
                    <span style={{ display: 'grid', gap: 2 }}>
                      <strong style={{ fontFamily: '"Baskerville Lockdown",Georgia,serif', fontSize: 19, color: LOCK_CREAM }}>{`${LOCK_ART[pcid] ? LOCK_ART[pcid] + ' ' : ''}${(pc.name || '').toUpperCase()}`}</strong>
                      <em style={{ fontSize: 12.5, color: 'rgba(230,221,198,.7)' }}>{LK_TAGLINE[pcid] ?? pc.power}</em>
                    </span>
                    <span style={{ fontWeight: 800, color: LOCK_GOLD_HI, fontSize: 18, paddingRight: 4 }}>{p.salePrice} L€</span>
                  </button>
                );
              })}
        </div>
        <div className="bbar">
          <button className="btn btn-gold" disabled={busy || !buySel || myBalance < selPrice}
            onClick={() => { void Promise.resolve(post('buy-character', { buyerId: player.id, sellerId: buySel })).then(() => setBuySel('')); }}>Compra e scambia</button>
          <button className="btn btn-ghost" disabled={busy} style={{ marginTop: 8 }} onClick={() => setMarketTab('vendi')}>← Metti in vendita il tuo</button>
        </div>
      </>
    ));
  }

  // ── PERSONAGGIO (tavola 03) — fase ruoli ──────────────────────────────────────
  if (ls.phase === 'roles') {
    const cid = me?.characterId ?? 'cuoco';
    const roleImg = `${LK_DESIGN}cast/${cid}.png`;
    const art = LOCK_ART[cid] ?? '';
    const pw = LOCK_POWER[cid];
    const title = `${art ? art + ' ' : ''}${(c.name || '').toUpperCase()}`;
    return renderShell(`${LK_DESIGN}kitchen.png`, (
      <>
        {hdr}
        {hero('Il tuo personaggio', title)}
        <div className="rolepic" style={{ backgroundImage: `url(${roleImg})` }} />
        <div className="panel">
          <div className="kick">{pw ? `Il tuo potere / ${pw.obj}` : 'Il tuo potere'}</div>
          <div className="ptitle">{pw?.reveal ?? pw?.head ?? c.power}</div>
          <div className="lead">{pw?.desc ?? c.power}</div>
        </div>
        <div className="bbar">
          {ready
            ? <div className="flash" style={{ background: 'rgba(28,106,94,.35)', boxShadow: `inset 0 0 0 1px ${LOCK_TEAL}` }}>✓ Pronto — attendi il Master</div>
            : <button className="btn btn-gold" onClick={() => setReady(true)}>Ho capito. Sono pronto.</button>}
        </div>
      </>
    ));
  }

  // ── ATTESA / "SEI DENTRO" (book 08-telefono/04-attesa) — villa dollhouse ────────
  if (ls.phase === 'room_intro') {
    const nextRoom = (room?.name ?? 'La prossima').toUpperCase();
    return (
      <div className="lkp">
        <style>{LKD_CSS}</style>
        <div className="villa" />
        <div className="body">
          {hdr}
          {hero('Sei dentro', 'Alza\nlo sguardo.', <>Il Master sta preparando<br />la prossima stanza.</>)}
          <div style={{ flex: 1 }} />
          <div className="panel">
            <div className="kick">Prossima tappa</div>
            <div className="ptitle" style={{ fontSize: 32 }}>{nextRoom}</div>
            <div className="lead">Il tuo telefono si attiverà<br />quando toccherà a te.</div>
          </div>
          {/* Accesso a potere/accusa — il book li tiene su schermate dedicate (17/18); qui l'ingresso discreto. */}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-ghost" onClick={() => setPowerOpen(true)} style={{ fontSize: 14 }}><Zap className="h-4 w-4" /> Il tuo asso</button>
            <button className="btn btn-ghost" onClick={() => setAccuseOpen(true)} style={{ fontSize: 14 }}>🎩 Accusa</button>
          </div>
          <div className="villa-foot">
            <span className="conn"><span className="dot" /> Connesso alla partita</span>
            <span className="ready">PRONTO</span>
          </div>
        </div>
        {msg && <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', color: '#fca5a5', fontSize: 12, padding: '0 0 10px' }}>{msg}</div>}
      </div>
    );
  }

  // ── COLPO DI SCENA (dpcm) ─────────────────────────────────────────────────────
  if (ls.phase === 'dpcm') {
    return renderShell('', (
      <>
        {hdr}
        {hero(<span style={{ color: LOCK_PURPLE }}>📜 Colpo di scena</span>, 'LA CASA\nCAMBIA')}
        <div className="panel" style={{ textAlign: 'center', boxShadow: `inset 0 0 0 1px ${LOCK_PURPLE}66` }}>
          <div className="lead" style={{ color: '#fff', fontSize: 16 }}>{ls.dpcm?.text ?? '…'}</div>
        </div>
        <div className="lead" style={{ opacity: .7 }}>Attendi il Master…</div>
      </>
    ));
  }

  // ── ACCUSA risolta (fase accuse) — flash pubblico ─────────────────────────────
  if (ls.phase === 'accuse') {
    return renderShell(bg, (
      <>
        {hdr}
        {hero('Il verdetto', 'L\'ACCUSA')}
        {ls.lastFlash && <div className="flash" style={{ background: 'rgba(12,17,24,.9)', boxShadow: 'inset 0 0 0 1px rgba(201,151,47,.4)' }}>{ls.lastFlash.text}</div>}
        <div className="lead" style={{ opacity: .7 }}>Attendi il Master…</div>
      </>
    ));
  }

  // ── RISULTATO (tavola 20) — schermata editoriale dedicata ─────────────────────
  if (ls.phase === 'result') {
    const curIdx = roomId ? LOCK_ROOM_ORDER.indexOf(roomId) : -1;
    const nextId = curIdx >= 0 ? LOCK_ROOM_ORDER[curIdx + 1] : undefined;
    const nextRoom = nextId ? LOCKDOWN_ROOMS[nextId] : undefined;
    const delta = ls.lastFlash?.text && /^[+\-]/.test(ls.lastFlash.text.trim()) ? ls.lastFlash.text.trim() : null;
    // Titolo: book "Ben cucinato." per la cucina; altrove chiusa coerente "{Stanza} completata."
    const resultHed = (roomId && LOCK_ROOM_RESULT_HED[roomId]) || `${room.name}\ncompletata.`;
    // "N ricette approvate" — conteggio reale delle voci inviate nella sfida.
    const subCount = ch?.submissions ? Object.keys(ch.submissions).length : 0;
    const noun = (roomId && LOCK_RESULT_NOUN[roomId]) || 'voci';
    return renderShell(`${LK_DESIGN}kitchen.png`, (
      <>
        {hdr}
        {hero('La casa paga', resultHed)}
        <div className="score gold" style={{ font: `700 46px/1 "Baskerville Lockdown",serif`, color: LOCK_GOLD_HI, alignSelf: 'flex-start', margin: '2px 0' }}>
          {delta ?? `${myBalance} L€`}
        </div>
        <div className="lead" style={{ whiteSpace: 'pre-line' }}>
          {subCount > 0 ? `${subCount} ${noun} approvate.\n` : ''}Il tuo saldo è <b>{myBalance} L€</b>.{ls.lastFlash && !delta ? ` ${ls.lastFlash.text}` : ''}
        </div>
        {nextRoom && (
          <div className="panel"><div className="kick">Prossima stanza</div><div className="ttl" style={{ textAlign: 'left', fontSize: 30 }}>{nextRoom.name}</div><div className="lead">Il Master ti chiamerà.</div></div>
        )}
        <div className="bbar"><div className="btn btn-gold" style={{ pointerEvents: 'none', textAlign: 'center' }}>Guarda la TV</div></div>
      </>
    ));
  }

  // ── SFIDA (challenge) ─────────────────────────────────────────────────────────
  // Testata editoriale comune (book: kicker + timer in riga, titolo serif, ingrediente come lead)
  // Per il SALONE la testata cambia: Attore = "SEI TU A MIMARE" (07), gli altri = "INDOVINA" (08).
  const typeLabelEff = saloneGuesser ? 'SALONE / INDOVINA' : typeLabel;
  const roomHed = saloneGuesser ? 'Che film\nsta mimando?' : (roomId ? (LOCK_ROOM_HED[roomId] ?? room.name) : room.name);
  const leadEff = saloneGuesser ? 'Guarda chi è sul palco.' : (roomId ? LOCK_ROOM_LEAD[roomId] : undefined);
  const challengeHeader = (
    <>
      {hdr}
      <div className="hero">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div className="kick" style={{ whiteSpace: 'nowrap', fontSize: 11, letterSpacing: '.06em', flex: '0 0 auto' }}>{typeLabelEff}</div>
          {ls.phase === 'challenge' && ls.endsAt && <LkTimer endsAt={ls.endsAt} />}
        </div>
        <div className="h1">{roomHed}</div>
        {ls.phase === 'challenge' && roomId === 'cucina' && ch?.ingredient && (
          <div className="lead" style={{ whiteSpace: 'pre-line' }}>Ingrediente: <b>{ch.ingredient}</b>.</div>
        )}
        {ls.phase === 'challenge' && roomId === 'gabinetto' && ch?.prompt && (
          <div className="lead">“{ch.prompt}”</div>
        )}
        {ls.phase === 'challenge' && roomId && roomId !== 'cucina' && roomId !== 'gabinetto' && leadEff && (
          <div className="lead">{leadEff}</div>
        )}
      </div>
    </>
  );

  // Blocchi comuni
  const sedatedBanner = iAmSedated ? (
    <div className="flash" style={{ background: `${LOCK_PURPLE}22`, boxShadow: `inset 0 0 0 1.5px ${LOCK_PURPLE}66` }}>😴 Sei stato sedato per questa prova</div>
  ) : null;
  const brokeBanner = broke ? (
    <div className="flash" style={{ background: 'rgba(248,113,113,.15)', boxShadow: 'inset 0 0 0 1.5px rgba(248,113,113,.5)', color: '#fca5a5' }}>🔴 Sei in rosso — continui a giocare e votare, puoi risalire!</div>
  ) : null;

  // Pannello VOTO (sfide a giudizio) — castVote, logica invariata
  // Pannello RISPOSTA OGGETTIVA (quiz / oggetti / ufficio) — /answer, logica invariata
  // book 05-quiz / 14-quiz-18 / 15-ufficio: prompt (box per i quiz di squadra) + griglia 2×2, invio in fondo.
  const answerIsGrid = !!ch?.options && ch.options.length > 0;
  const promptInBox = roomId === 'dieci_sfumature' || roomId === 'ufficio';
  const answerPanel = canAnswer && ch ? (
    <>
      {/* STUDIO (book 12): l'immagine resta sulla TV, sul telefono solo una nota. */}
      {roomId === 'studio'
        ? <div className="panel"><div className="sub" style={{ fontSize: 15, color: '#f3ead2' }}>L'immagine della prova resta sulla TV.</div></div>
        : ch.imageUrl && <img src={ch.imageUrl} alt="" style={{ width: '100%', borderRadius: 16, boxShadow: 'inset 0 0 0 1px rgba(201,151,47,.4)' }} />}
      {roomId !== 'studio' && ch.prompt && (promptInBox
        ? <div className="panel"><div className="sub" style={{ fontSize: 16, color: '#f3ead2', fontWeight: 700 }}>{ch.prompt}</div></div>
        : <div className="lead" style={{ fontSize: 16, color: '#f3ead2' }}>{ch.prompt}</div>)}
      {/* 10 SFUMATURE — la posizione pegno che la coppia perdente dovrà simulare.
          Card compatta (fascia bassa) per non far scrollare la schermata con le risposte. */}
      {roomId === 'dieci_sfumature' && ch.penitenza && (
        <div className="panel" style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src={ch.penitenza.image} alt={ch.penitenza.label}
            style={{ width: 92, height: 60, objectFit: 'cover', borderRadius: 10, flex: '0 0 auto', boxShadow: 'inset 0 0 0 1px rgba(201,151,47,.4)' }} />
          <div style={{ minWidth: 0 }}>
            <div className="kick" style={{ margin: 0 }}>Pegno · chi perde simula</div>
            <div className="sub" style={{ fontSize: 16, color: '#E2BD77', fontWeight: 700 }}>{ch.penitenza.label}</div>
          </div>
        </div>
      )}
      {sent ? (
        <div className="flash" style={{ background: 'rgba(28,106,94,.3)', boxShadow: `inset 0 0 0 1.5px ${LOCK_TEAL}`, color: '#d5fff6' }}>✅ Risposta inviata!</div>
      ) : answerIsGrid ? (
        <div className="optgrid">
          {ch.options!.map((o, i) => (
            <button key={i} className={`optcell${ansSel === i ? ' sel' : ''}`} disabled={busy} onClick={() => setAnsSel(i)}>
              {String.fromCharCode(65 + i)} · {o}
            </button>
          ))}
        </div>
      ) : (
        <input className="fld" value={text} onChange={e => setText(e.target.value)} placeholder="Scrivi la tua risposta…" />
      )}
      {roomId === 'ufficio' && !sent && <div className="lead" style={{ opacity: .7, fontSize: 13 }}>Solo il capitano invia la risposta per la squadra.</div>}
      {!sent && (
        <div className="bbar">
          <button className="btn btn-gold"
            disabled={busy || (answerIsGrid ? ansSel === null : !text.trim())}
            onClick={() => {
              if (answerIsGrid) { if (ansSel !== null) void post('answer', { playerId: player.id, answerIndex: ansSel }).then(() => setSent(true)); }
              else { void post('answer', { playerId: player.id, text: text.trim() }).then(() => setSent(true)); }
            }}>Invia risposta</button>
          <div className="hint">Puoi inviare quando hai finito.</div>
        </div>
      )}
    </>
  ) : null;

  // Pannello PERFORM soggettivo (ricette / storia / canto / mimo / bugie / dadi) in CHALLENGE.
  const performPanel = (subjective && ls.phase === 'challenge' && ch && !iAmSedated) ? (() => {
    // RICETTE (cucina) — mockup 06-cucina: UN campo, "Invia risposta", si può ripetere.
    if (roomId === 'cucina') {
      const submitted = recipes.filter(r => r.trim());
      const sendRecipe = () => {
        const d = text.trim(); if (!d) return;
        const all = [...recipes, d];
        void post('answer', { playerId: player.id, text: all.map(r => r.trim()).filter(Boolean).join('\n') })
          .then(() => { setRecipes(all); setText(''); setSent(true); });
      };
      return (
        <>
          <div className="kick" style={{ marginTop: 2 }}>La tua ricetta</div>
          <textarea className="fld" rows={3} value={text} placeholder={'Pasta al pomodoro\ncon basilico fresco'} onChange={e => setText(e.target.value)} style={{ fontSize: 16 }} />
          <div className="lead" style={{ fontSize: 13, opacity: .72 }}>
            {submitted.length > 0 ? `✓ ${submitted.length} ricett${submitted.length === 1 ? 'a inviata' : 'e inviate'}. ` : ''}Dopo l'invio puoi aggiungerne un'altra.
          </div>
          <div className="bbar">
            <button className="btn btn-gold" disabled={busy || !text.trim()} onClick={sendRecipe}>Invia risposta</button>
            <div className="lead" style={{ textAlign: 'center', fontSize: 12, opacity: .6, marginTop: 8 }}>Puoi inviare quando hai finito.</div>
          </div>
        </>
      );
    }
    // STORIA (cinema, book 10) — pill parole + grande editor + invio in fondo
    if (roomId === 'cinema') {
      const words = ch.words ?? [];
      return (
        <>
          {words.length > 0 && <div className="pill">{words.map(String).join(' · ').toUpperCase()}</div>}
          {sent ? <div className="flash" style={{ background: 'rgba(28,106,94,.3)', boxShadow: `inset 0 0 0 1.5px ${LOCK_TEAL}`, color: '#d5fff6' }}>✅ Storia inviata!</div> : (
            <>
              <textarea className="fld" rows={6} value={text} placeholder="Tutto iniziò con una chiave…" onChange={e => setText(e.target.value)} style={{ fontSize: 16 }} />
              <div className="bbar">
                <button className="btn btn-gold" disabled={busy || !text.trim()}
                  onClick={() => { void post('answer', { playerId: player.id, text: text.trim() }).then(() => setSent(true)); }}>Invia risposta</button>
                <div className="hint">Puoi inviare quando hai finito.</div>
              </div>
            </>
          )}
        </>
      );
    }
    // CANTO (balcone, book 09) — pannello "LA PAROLA" + parola grande + premio + invio
    if (roomId === 'balcone') {
      const word = (ch.words && ch.words[0]) ?? ch.answer ?? '—';
      return (
        <>
          <div className="panel" style={{ alignItems: 'center', textAlign: 'center' }}>
            <div className="kick" style={{ color: LOCK_GOLD_HI }}>La parola</div>
            <div style={{ font: '700 52px/1 "Baskerville Lockdown",serif', color: LOCK_CREAM, letterSpacing: '.02em', margin: '8px 0 4px' }}>{String(word).toUpperCase()}</div>
            <div className="lead">Premio · 200 L€</div>
          </div>
          <div className="bbar">
            <button className="btn btn-gold" disabled={busy || sent} onClick={() => { void post('answer', { playerId: player.id, text: 'CANTATO' }).then(() => setSent(true)); }}>{sent ? 'Inviato ✓' : 'Invia risposta'}</button>
            <div className="hint">Puoi inviare quando hai finito.</div>
          </div>
        </>
      );
    }
    // SALONE — l'Attore mima (book 07, titolo in chiaro sul suo telefono);
    // tutti gli altri indovinano (book 08, campo "Scrivi il titolo…").
    if (roomId === 'salone') {
      if (!iAmActor) {
        return (
          <>
            <div className="kick" style={{ marginTop: 2 }}>Il titolo del film</div>
            {sent ? <div className="flash" style={{ background: 'rgba(28,106,94,.3)', boxShadow: `inset 0 0 0 1.5px ${LOCK_TEAL}`, color: '#d5fff6' }}>✅ Risposta inviata!</div> : (
              <>
                <input className="fld" value={text} onChange={e => setText(e.target.value)} placeholder="Scrivi il titolo…" />
                <div className="bbar">
                  <button className="btn btn-gold" disabled={busy || !text.trim()}
                    onClick={() => { void post('answer', { playerId: player.id, text: text.trim() }).then(() => setSent(true)); }}>Invia risposta</button>
                  <div className="hint">Puoi inviare quando hai finito.</div>
                </div>
              </>
            )}
          </>
        );
      }
      return (
        <>
          <div className="panel">
            <div className="kick">Titolo riservato a te</div>
            <div className="ptitle" style={{ color: LOCK_CREAM }}>{ch.answer ? String(ch.answer) : '—'}</div>
            <div className="lead" style={{ opacity: .72 }}>Solo l'Attore può fare versi.</div>
          </div>
          <div className="bbar">
            <button className="btn btn-gold" disabled={busy || sent} onClick={() => { void post('answer', { playerId: player.id, text: 'MIMATO' }).then(() => setSent(true)); }}>{sent ? 'Inviato ✓' : 'Invia risposta'}</button>
            <div className="hint">Puoi inviare quando hai finito.</div>
          </div>
        </>
      );
    }
    // BUGIE (gabinetto, book 11) — la domanda è già nel lead; grande campo bugia + invio
    if (roomId === 'gabinetto') {
      return (
        <>
          {sent ? <div className="flash" style={{ background: 'rgba(28,106,94,.3)', boxShadow: `inset 0 0 0 1.5px ${LOCK_TEAL}`, color: '#d5fff6' }}>✅ Inviata!</div> : (
            <>
              <textarea className="fld" rows={6} value={text} placeholder="Scrivi la tua bugia…" onChange={e => setText(e.target.value)} style={{ fontSize: 16 }} />
              <div className="bbar">
                <button className="btn btn-gold" disabled={busy || !text.trim()}
                  onClick={() => { void post('answer', { playerId: player.id, text: text.trim() }).then(() => setSent(true)); }}>Invia risposta</button>
                <div className="hint">Puoi inviare quando hai finito.</div>
              </div>
            </>
          )}
        </>
      );
    }
    // DADI (palestra, book 13) — PARI/DISPARI a griglia + puntata + saldo + invio
    if (roomId === 'palestra') {
      return (
        <>
          <div className="optgrid">
            <button className={`optcell${diceBet === 'pari' ? ' sel' : ''}`} disabled={busy || sent} onClick={() => setDiceBet('pari')} style={{ minHeight: 92 }}>PARI</button>
            <button className={`optcell${diceBet === 'dispari' ? ' sel' : ''}`} disabled={busy || sent} onClick={() => setDiceBet('dispari')} style={{ minHeight: 92 }}>DISPARI</button>
          </div>
          <div className="kick" style={{ marginTop: 4 }}>Puntata · Lock-Euro</div>
          <input className="fld" inputMode="numeric" value={text} onChange={e => setText(e.target.value.replace(/[^0-9]/g, ''))} placeholder="100" style={{ fontSize: 18 }} />
          <div className="lead" style={{ fontSize: 13, opacity: .72 }}>Saldo disponibile: {myBalance} L€</div>
          {sent ? <div className="flash" style={{ background: 'rgba(28,106,94,.3)', boxShadow: `inset 0 0 0 1.5px ${LOCK_TEAL}`, color: '#d5fff6' }}>✅ Scelta inviata!</div> : (
            <div className="bbar">
              <button className="btn btn-gold" disabled={busy || !diceBet}
                onClick={() => { if (diceBet) void post('answer', { playerId: player.id, text: diceBet, bet: Number(text) || 0 }).then(() => setSent(true)); }}>Invia risposta</button>
              <div className="hint">Puoi inviare quando hai finito.</div>
            </div>
          )}
        </>
      );
    }
    return null;
  })() : null;

  // RISULTATO (tavola 06)
  const resultPanel = ls.phase === 'result' ? (
    <div className="panel" style={{ alignItems: 'center' }}>
      <div className="text-4xl">✅</div>
      <div className="ttl" style={{ fontSize: 18 }}>{room.name} completata</div>
      <div style={{ textAlign: 'center' }}>
        <div className="eyebrow">Nuovo saldo</div>
        <div style={{ font: '700 32px/1 "Baskerville Lockdown",serif', color: LOCK_GOLD_HI }}>{myBalance} <span style={{ fontSize: 18 }}>Ⱡ</span></div>
      </div>
      {ls.lastFlash && <div className="sub">{ls.lastFlash.text}</div>}
      <div className="sub" style={{ opacity: .7 }}>👥 Nessuno viene eliminato</div>
      <div className="flash" style={{ background: 'rgba(12,17,24,.8)', boxShadow: 'inset 0 0 0 1px rgba(201,151,47,.35)' }}>⏳ Attendi prossima stanza</div>
    </div>
  ) : null;

  const waiting = (!answerPanel && !performPanel && !resultPanel) ? (
    <div className="sub" style={{ padding: '18px 0' }}>In attesa del Master…</div>
  ) : null;

  // ── VOTO (book 08-telefono/16-voto) — "A chi va l'applauso?" ───────────────────
  if (canVote && ls.phase !== 'result' && ch) {
    const ENTRY_NOUN: Record<string, string> = { cucina: 'Ricetta', storia: 'Storia', canto: 'Canto', balcone: 'Canto', salone: 'Scena', cinema: 'Scena', gabinetto: 'Bugia', studio: 'Prova', palestra: 'Prova', ufficio: 'Risposta' };
    const entryNoun = ENTRY_NOUN[roomId ?? ''] ?? 'Voce';
    return renderShell(bg, (
      <>
        {hdr}
        {hero('Il pubblico decide', "A chi va\nl’applauso?", 'Scegli la tua preferita.')}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {others.map((p, i) => (
            <button key={p.id} className="opt" disabled={busy}
              onClick={() => setVoteSel(p.id)}
              style={(voteSel ?? myVote) === p.id ? { boxShadow: `inset 0 0 0 2px ${LOCK_GOLD}`, background: '#19474a' } : undefined}>
              <span>{p.nickname} · {entryNoun} {String(i + 1).padStart(2, '0')}</span>
            </button>
          ))}
        </div>
        <div className="bbar">
          <button className="btn btn-gold" disabled={busy || !(voteSel ?? myVote)}
            onClick={() => { const v = voteSel ?? myVote; if (v) void post('vote', { voterId: player.id, votedPlayerId: v }); }}>
            {myVote ? 'Voto inviato ✓ — cambia' : 'Conferma il voto'}
          </button>
        </div>
      </>
    ));
  }

  return renderShell(bg, (
    <>
      {challengeHeader}
      {brokeBanner}
      {sedatedBanner}
      {resultPanel}
      {answerPanel}
      {performPanel}
      {waiting}
    </>
  ));
}


// ── SimpleController (Ballo, Adult, WordBack) ──────────────────────────────────

function SimpleController({ payload, color, emoji, label, timeLeft }: {
  payload: Record<string,unknown>;
  color: string;
  emoji: string;
  label: string;
  timeLeft: number | null;
}) {
  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <div className="text-6xl">{emoji}</div>
      <div className="text-xl font-black text-white">{String(payload.title ?? payload.name ?? label)}</div>
      {!!payload.description && (
        <div className="text-sm text-white/55 leading-relaxed px-2">{String(payload.description)}</div>
      )}
      {timeLeft !== null && (
        <div className="flex items-center gap-2 rounded-xl px-5 py-2"
          style={{background:`${color}18`,border:`1px solid ${color}45`,color}}>
          <Timer className="h-4 w-4"/>
          <span className="text-2xl font-black tabular-nums">{timeLeft}s</span>
        </div>
      )}
      <div className="text-xs text-white/35">L'animatore assegna i punti dalla TV</div>
    </div>
  );
}

// ── BalloController ────────────────────────────────────────────────────────────

const MOTION_PERM_KEY = 'ideagame:motion-permission';

function BalloController({ payload, timeLeft, sessionId, emit, playerId, nickname, avatarColor, round, adminSensitivity = 1.0 }: {
  payload: Record<string,unknown>;
  timeLeft: number | null;
  sessionId: string;
  emit: (event: string, data: unknown) => void;
  playerId: string;
  nickname: string;
  avatarColor: string;
  round?: number;
  adminSensitivity?: number;
}) {
  // Fase del Ballo: preparing → get_ready → dancing → result → (prossima) → finished
  const balloPhase = String(payload.balloPhase ?? 'preparing');

  // ── Nuovo Ballo "tutti ballano ogni manche" ──────────────────────────────────
  const manche = Number(payload.manche ?? 1);
  const totalManche = Number(payload.totalManche ?? 3);
  const currentVideo = (payload.currentVideo ?? null) as { title?: string; artist?: string } | null;
  const mancheResult = (payload.mancheResult ?? null) as { winnerId: string | null; ranking: Array<{ playerId: string; nickname: string; energy: number; points: number; isWinner: boolean }> } | null;
  const danceEndsAt = payload.danceEndsAt as string | undefined;
  const mancheRef = useRef(manche);
  useEffect(() => { mancheRef.current = manche; }, [manche]);
  const dancingRef = useRef(balloPhase === 'dancing');
  useEffect(() => { dancingRef.current = balloPhase === 'dancing'; }, [balloPhase]);
  const [armed, setArmed] = useState<boolean>(() => SensorBridge.getStatus().started);
  const [danceLeft, setDanceLeft] = useState<number | null>(null);
  useEffect(() => {
    if (balloPhase !== 'dancing' || !danceEndsAt) { setDanceLeft(null); return; }
    const tick = () => setDanceLeft(Math.max(0, Math.ceil((new Date(danceEndsAt).getTime() - Date.now()) / 1000)));
    tick();
    const iv = setInterval(tick, 500);
    return () => clearInterval(iv);
  }, [balloPhase, danceEndsAt]);

  const [energy, setEnergy] = useState(0);
  // Eagerly init from localStorage — if permission was granted during booking, sensors
  // SensorBridge owns all sensor listeners — BalloController only reads from it.
  const smoothedEnergyRef = useRef<number>(0);

  // adminSensitivity is broadcast by the TV host and applies session-wide.
  const adminSensitivityRef = useRef(adminSensitivity);
  useEffect(() => { adminSensitivityRef.current = adminSensitivity; }, [adminSensitivity]);

  const [sensorError, setSensorError] = useState(false);

  // Read booking-phase diagnostic (console only — no UI)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('ideagame:ballo-diag');
      if (raw) _log('[SensorFinal] BalloController mount — bookingDiag:', JSON.parse(raw));
      else      _log('[SensorFinal] BalloController mount — no bookingDiag in sessionStorage');
    } catch { /* ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const timeLeftRef = useRef(timeLeft);
  useEffect(() => { timeLeftRef.current = timeLeft; }, [timeLeft]);



  // Aggressively prevent iOS "Shake to Undo" popup for the entire ballo session.
  // iOS "Annulla inserimento" (Shake to Undo) mitigation.
  // NOTE: Shake to Undo cannot be fully disabled from Safari/PWA.
  // Strategy: on mount add .ballo-mode to <body> (hides all inputs via CSS),
  // blur any focused element, lock user-select, intercept focusin+selectionchange.
  // The .ballo-mode CSS class is defined in index.css.
  useEffect(() => {
    document.body.classList.add('ballo-mode');

    const blurActive = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement) el.blur();
      window.getSelection()?.removeAllRanges();
    };
    blurActive();

    const guardFocus = (e: FocusEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)
      ) { t.blur(); }
    };
    const guardSelection = () => { window.getSelection()?.removeAllRanges(); };

    window.addEventListener('focusin', guardFocus, true);
    document.addEventListener('selectionchange', guardSelection);
    document.body.style.userSelect = 'none';
    document.body.style.setProperty('-webkit-user-select', 'none');
    document.body.style.touchAction = 'manipulation';

    return () => {
      document.body.classList.remove('ballo-mode');
      window.removeEventListener('focusin', guardFocus, true);
      document.removeEventListener('selectionchange', guardSelection);
      document.body.style.userSelect = '';
      document.body.style.removeProperty('-webkit-user-select');
      document.body.style.touchAction = '';
    };
  }, []);

  // Permission state is initialised eagerly from localStorage (see useState above).
  // If the player granted permission during the booking phase (GameFlowPhone),
  // SensorBridge.start() was called in GameFlowPhone.book() — listeners are already
  // attached. BalloController just reads samples via drainSamples() every 400ms.

  // ── SensorBridge polling — drain samples every 400ms, compute energy, emit ─
  useEffect(() => {
    const bridge = SensorBridge.getStatus();
    _log('[SensorBridge] BalloController mount — started:', bridge.started,
      '| motion:', bridge.motionEvents, '| orient:', bridge.orientEvents);

    setSensorError(false);
    let stalledErrorActive = false;

    // 5s watchdog: show non-blocking warning if no sensor events arrive
    const sensorWatchdog = setTimeout(() => {
      const s = SensorBridge.getStatus();
      if (s.motionEvents === 0 && s.orientEvents === 0) {
        _log('[SensorBridge] 5s watchdog — zero events');
        stalledErrorActive = true;
        setSensorError(true);
      }
    }, 5000);

    // 400ms drain: read samples from SensorBridge, compute smoothed energy, emit
    const interval = setInterval(() => {
      const { orient, accel } = SensorBridge.drainSamples();
      const s = SensorBridge.getStatus();

      // Auto-clear stall warning once events arrive
      if (stalledErrorActive && (s.motionEvents > 0 || s.orientEvents > 0)) {
        stalledErrorActive = false;
        setSensorError(false);
      }

      let rawEnergy = 0;
      if (orient.length > 0) {
        const avg = orient.reduce((a, b) => a + b, 0) / orient.length;
        // 0–25° avg → 0–100. Normal arm swing ~10–15° → 40–60%
        rawEnergy = Math.min(100, Math.round((avg / 25) * 100));
      } else if (accel.length > 0) {
        const avg = accel.reduce((a, b) => a + b, 0) / accel.length;
        // 0–8 m/s² → 0–100
        rawEnergy = Math.min(100, Math.round((avg / 8) * 100));
      } else {
        return; // no samples — keep displayed energy
      }

      const as = adminSensitivityRef.current;
      const adjusted = Math.min(100, Math.max(0, rawEnergy * as));
      const smoothed = Math.round(smoothedEnergyRef.current * 0.5 + adjusted * 0.5);
      smoothedEnergyRef.current = smoothed;
      setEnergy(smoothed);

      // Emette energia solo mentre si balla (fase dancing), con round = manche
      // corrente (così il server raggruppa le energie per manche).
      if (dancingRef.current) {
        emit('home:ballo_energy', { sessionId, playerId, energy: smoothed, round: mancheRef.current });
        SensorBridge.setLastEmit(smoothed);
        _log('[SensorBridge] energy emit —', { smoothed, manche: mancheRef.current, motion: s.motionEvents, orient: s.orientEvents });
      }
    }, 400);

    // Visibility / focus regain — iOS popup briefly hides the page
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && (timeLeftRef.current ?? 0) > 0) {
        const el = document.activeElement;
        if (el instanceof HTMLElement) el.blur();
        window.getSelection()?.removeAllRanges();
      }
    };
    const handleWindowFocus = () => {
      if ((timeLeftRef.current ?? 0) > 0) {
        const el = document.activeElement;
        if (el instanceof HTMLElement) el.blur();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      clearTimeout(sensorWatchdog);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleWindowFocus);
      SensorBridge.stop(); // remove bridge listeners when BalloController unmounts
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emit, sessionId, playerId]);

  const energyColor = energy > 70 ? '#22c55e' : energy > 35 ? '#eab308' : '#A78BFA';
  const songLabel = currentVideo ? `${currentVideo.title ?? 'Brano'}${currentVideo.artist ? ` · ${currentVideo.artist}` : ''}` : '';

  // ══ NUOVO BALLO: tutti ballano ogni manche — render per fase ══════════════════
  if (balloPhase === 'preparing') {
    return (
      <div className="flex flex-col items-center gap-5 py-10 text-center">
        <motion.div animate={{ scale: [1, 1.15, 1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.4 }} className="text-6xl">💿</motion.div>
        <div className="text-xl font-black text-white">Preparo la pista…</div>
        <div className="text-sm text-white/50">Sto scegliendo le 3 canzoni della serata.</div>
      </div>
    );
  }
  if (balloPhase === 'no_videos') {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="text-6xl">📵</div>
        <div className="text-lg font-black text-white">Video non disponibili</div>
        <div className="text-sm text-white/50">Riprova ad avviare il Ballo tra poco.</div>
      </div>
    );
  }
  if (balloPhase === 'get_ready') {
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="text-xs font-black uppercase tracking-widest" style={{ color: '#A78BFA' }}>Manche {manche} di {totalManche}</div>
        <div className="text-5xl">🕺</div>
        <div className="text-xl font-black text-white">Preparati a ballare!</div>
        {songLabel && (
          <div className="rounded-xl px-4 py-2 text-sm font-black" style={{ background: 'rgba(167,139,250,0.18)', color: '#c084fc', border: '1px solid rgba(167,139,250,0.4)' }}>
            🎵 {songLabel}
          </div>
        )}
        <div className="text-sm text-white/55 leading-relaxed px-3">Guarda la TV e <b className="text-white">imita i passi</b>. Il telefono misura quanto ti muovi!</div>
        {!armed ? (
          <button
            onClick={async () => { try { await SensorBridge.start(); } finally { setArmed(true); } }}
            className="rounded-3xl px-10 py-6 text-2xl font-black text-black transition-all active:scale-95"
            style={{ background: 'linear-gradient(135deg,#A78BFA,#7C3AED)', boxShadow: '0 0 30px rgba(167,139,250,0.5)' }}>
            📱 ATTIVA E BALLA
          </button>
        ) : (
          <div className="rounded-3xl px-8 py-5 text-xl font-black" style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.5)', color: '#4ade80' }}>
            ✓ Pronto! Aspetta il VIA 💃
          </div>
        )}
      </div>
    );
  }
  if (balloPhase === 'dancing') {
    return (
      <div className="flex flex-col items-center gap-5 py-4 text-center" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
        <div className="text-xs font-black uppercase tracking-widest" style={{ color: '#A78BFA' }}>Manche {manche} di {totalManche}</div>
        {danceLeft !== null && (
          <div className="flex items-center gap-2 rounded-xl px-5 py-2" style={{ background: 'rgba(167,139,250,0.18)', border: '1px solid rgba(167,139,250,0.45)', color: '#A78BFA' }}>
            <Timer className="h-4 w-4" />
            <span className="text-2xl font-black tabular-nums">{danceLeft}s</span>
          </div>
        )}
        <div className="text-lg font-black text-white">👀 Guarda la TV e imita i passi!</div>
        {songLabel && <div className="text-xs font-bold" style={{ color: '#c084fc' }}>🎵 {songLabel}</div>}
        {sensorError && (
          <div style={{ width: '100%', maxWidth: 340, background: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.3)', borderRadius: 12, padding: '9px 14px', color: '#facc15', fontSize: 12, fontWeight: 600, textAlign: 'center', lineHeight: 1.5 }}>
            📱 Muovi il telefono per attivare i sensori
          </div>
        )}
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between text-xs font-bold" style={{ color: '#A78BFA' }}>
            <span>⚡ Energia</span><span className="tabular-nums">{energy}%</span>
          </div>
          <div className="relative h-10 w-full overflow-hidden rounded-full bg-white/10">
            <motion.div className="absolute inset-y-0 left-0 rounded-full" animate={{ width: `${energy}%` }} transition={{ duration: 0.2 }}
              style={{ background: energyColor, boxShadow: `0 0 16px ${energyColor}80` }} />
            <div className="absolute inset-0 flex items-center justify-center text-sm font-black text-white">
              {energy > 60 ? '🔥 FUOCO!' : energy > 30 ? '💃 Bene!' : '📱 Muoviti!'}
            </div>
          </div>
        </div>
        <div className="text-2xl font-black" style={{ color: '#A78BFA' }}>BALLA! 🕺</div>
      </div>
    );
  }
  if (balloPhase === 'result') {
    const me = mancheResult?.ranking.find(r => r.playerId === playerId);
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <div className="text-5xl">{me?.isWinner ? '🏆' : '👏'}</div>
        <div className="text-xl font-black text-white">Manche {manche} finita!</div>
        {me ? (
          <div className="rounded-2xl px-6 py-4 flex flex-col gap-1" style={{ background: me.isWinner ? 'rgba(245,182,66,0.14)' : 'rgba(167,139,250,0.12)', border: `1px solid ${me.isWinner ? 'rgba(245,182,66,0.5)' : 'rgba(167,139,250,0.35)'}` }}>
            <div className="text-3xl font-black" style={{ color: me.isWinner ? '#F5B642' : '#A78BFA' }}>+{me.points} pt</div>
            {me.isWinner && <div className="text-sm font-black text-yellow-300">Migliore della manche! 🔥</div>}
          </div>
        ) : (
          <div className="text-sm text-white/50">In attesa della classifica…</div>
        )}
        <div className="text-sm text-white/45">Guarda la TV per la classifica completa.</div>
      </div>
    );
  }
  if (balloPhase === 'finished') {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="text-6xl">🎉</div>
        <div className="text-xl font-black text-white">Fine del Ballo!</div>
        <div className="text-sm text-white/50">Guarda la classifica finale sulla TV.</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <div className="text-5xl">💃</div>
      <div className="text-sm text-white/50">In attesa…</div>
    </div>
  );
}

// ── SaraMusicaController ──────────────────────────────────────────────────────

function SaraMusicaController({ payload, player, session }: {
  payload: Record<string,unknown>;
  player: HomePlayer;
  session: HomeSession;
}) {
  const SM = '#60A5FA';
  const phase = String(payload.phase ?? '');
  const rounds = (payload.rounds ?? []) as Record<string,unknown>[];
  const currentIndex = Number(payload.currentIndex ?? 0);
  const currentQ = rounds[currentIndex] as Record<string,unknown> | undefined;

  const [answered, setAnswered] = useState<number | null>(null);
  const [sentResult, setSentResult] = useState<'sent' | 'late' | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset when question changes
  useEffect(() => { setAnswered(null); setSentResult(null); }, [currentIndex, phase === 'question']);

  const submitAnswer = async (answerIndex: number) => {
    if (answered !== null) return;
    setAnswered(answerIndex);
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/saramusica/answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, answerIndex }),
      });
      const data = await r.json() as { ok: boolean; code?: string };
      setSentResult(data.code === 'time_expired' ? 'late' : 'sent');
    } catch { setSentResult('sent'); }
  };

  // ── Waiting phases ──────────────────────────────────────────────────────────
  const WAIT_PHASES: Record<string, { emoji: string; msg: string; sub?: string }> = {
    setup_theme: { emoji: '🎵', msg: 'L\'host sceglie il tema…' },
    setup_count: { emoji: '🎵', msg: 'L\'host sceglie le manche…' },
    generating:  { emoji: '⭐', msg: 'Johhy prepara il quiz!', sub: 'Ci vorrà qualche secondo…' },
    countdown:   { emoji: '🎵', msg: 'Si comincia!', sub: 'Pronto?' },
    ranking:     { emoji: '📊', msg: 'Classifica in corso…' },
    finale:      { emoji: '🏆', msg: 'Fine dello spettacolo!' },
  };

  if (phase in WAIT_PHASES || !['question','reveal'].includes(phase)) {
    const w = WAIT_PHASES[phase] ?? { emoji: '🎵', msg: 'Attendi…' };
    return (
      <div className="flex flex-col items-center gap-5 py-8 text-center">
        <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.6 }}
          className="text-6xl">{w.emoji}</motion.div>
        <div className="text-xl font-black text-white">{w.msg}</div>
        {w.sub && <div className="text-white/40 text-sm">{w.sub}</div>}
        {phase === 'finale' && (
          <div className="text-white/50 text-sm mt-2">🏆 Grazie per aver giocato!</div>
        )}
      </div>
    );
  }

  // ── Sfida di canto ──────────────────────────────────────────────────────────
  if (phase === 'question' && String(currentQ?.type ?? '') === 'singing_duel') {
    return <SaraDuelController duel={(payload.duel as SaraDuelState) ?? null} player={player} sessionId={session.id} />;
  }

  // ── Question phase ──────────────────────────────────────────────────────────
  if (phase === 'question' && currentQ) {
    const qType = String(currentQ.type ?? 'guess_song');
    const answers = (currentQ.answers as string[]) ?? [];
    const isSongVsSong = qType === 'song_vs_song';
    const isSpeed = qType === 'speed_music';
    const isFinal = qType === 'final_tormentone';
    const ANS_COLORS = ['#60A5FA', '#A78BFA', '#34D399', '#FBBF24'];

    const TYPE_LABELS: Record<string, string> = {
      guess_song: '🎵 Che canzone è?',
      guess_artist: '🎤 Chi canta?',
      complete_lyrics: '📝 Completa il testo',
      speed_music: '⚡ RISPOSTA RAPIDA!',
      song_vs_song: '⚔️ Quale scegli?',
      progressive_clue_music: '🔍 Indovina dagli indizi',
      final_tormentone: '🏆 TORMENTONE FINALE!',
    };

    // After answering: lock screen
    if (answered !== null) {
      return (
        <div className="flex flex-col items-center gap-5 py-6 text-center">
          {sentResult === 'late' ? (
            <div className="rounded-2xl p-6 text-center w-full"
              style={{ background: 'rgba(245,182,66,0.18)', border: '2px solid rgba(245,182,66,0.4)', color: '#F5B642' }}>
              <div className="text-4xl mb-2">⏱</div>
              <div className="text-2xl font-black">Tempo scaduto!</div>
              <div className="text-sm opacity-70 mt-1">Meglio la prossima!</div>
            </div>
          ) : (
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              className="rounded-2xl p-6 text-center w-full"
              style={{ background: 'rgba(96,165,250,0.15)', border: '2px solid rgba(96,165,250,0.4)', color: SM }}>
              <div className="text-4xl mb-2">📬</div>
              <div className="text-2xl font-black">Risposta inviata!</div>
              <div className="text-sm opacity-70 mt-1">Attendi la rivelazione sulla TV</div>
            </motion.div>
          )}
        </div>
      );
    }

    const ytClip = currentQ.youtubeClip as { youtubeId: string; clipType: string } | undefined;
    const CLIP_TYPE_LABELS: Record<string,string> = {
      chorus_guess:      '🎵 Ascolta il ritornello sulla TV',
      missing_word:      '🤐 Qual è la parola mancante?',
      artist_guess:      '🎤 Indovina chi canta il clip',
      stop_and_continue: '✋ Come continua la canzone?',
      duel_song:         '⚔️ Sfida clip — scegli la risposta',
    };

    return (
      <div className="flex flex-col items-center gap-4 py-3 text-center">
        <div className="text-sm font-black"
          style={{ color: isSpeed ? '#FBBF24' : isFinal ? '#F97316' : SM }}>
          {TYPE_LABELS[qType] ?? '🎵 Rispondi!'}
        </div>
        {isFinal && <div className="text-xs text-orange-400 font-bold animate-pulse">DOPPIO PUNTEGGIO 200pt!</div>}
        {isSpeed && <div className="text-xs text-yellow-400 font-bold">⚡ Più veloce = più punti bonus!</div>}

        {ytClip && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
            className="w-full rounded-2xl px-4 py-3 flex items-center gap-3"
            style={{ background: `${SM}12`, border: `1px solid ${SM}30` }}>
            <div className="text-2xl">📺</div>
            <div className="text-left flex-1">
              <div className="text-sm font-black text-white">Guarda il clip sulla TV!</div>
              <div className="text-xs mt-0.5" style={{ color: SM }}>
                {CLIP_TYPE_LABELS[ytClip.clipType] ?? '🎵 Clip musicale in riproduzione'}
              </div>
            </div>
          </motion.div>
        )}

        {isSongVsSong ? (
          <div className="flex flex-col gap-3 w-full">
            {answers.map((ans, i) => (
              <button key={i} onClick={() => void submitAnswer(i)}
                className="rounded-3xl px-4 py-6 text-sm font-black text-white transition-all active:scale-95"
                style={{ background: i === 0 ? 'linear-gradient(135deg,rgba(96,165,250,0.3),rgba(37,99,235,0.2))' : 'linear-gradient(135deg,rgba(167,139,250,0.3),rgba(109,40,217,0.2))', border: `2px solid ${i === 0 ? 'rgba(96,165,250,0.6)' : 'rgba(167,139,250,0.6)'}` }}>
                <div className="text-lg font-black mb-1">{i === 0 ? 'A' : 'B'}</div>
                <div className="text-xs opacity-80">{ans}</div>
              </button>
            ))}
          </div>
        ) : isSpeed ? (
          <div className="grid grid-cols-2 gap-3 w-full">
            {answers.map((ans, i) => (
              <button key={i} onClick={() => void submitAnswer(i)}
                className="rounded-2xl px-3 py-7 text-sm font-black text-white transition-all active:scale-95"
                style={{ background: `linear-gradient(135deg,${ANS_COLORS[i] ?? SM}44,${ANS_COLORS[i] ?? SM}22)`, border: `3px solid ${ANS_COLORS[i] ?? SM}`, boxShadow: `0 0 30px ${ANS_COLORS[i] ?? SM}44` }}>
                <div className="text-2xl font-black mb-1">{['A','B','C','D'][i]}</div>
                <div className="text-xs">{ans}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 w-full">
            {answers.map((ans, i) => (
              <button key={i} onClick={() => void submitAnswer(i)}
                className="rounded-2xl px-3 py-5 text-sm font-black text-white transition-all hover:scale-[1.02] active:scale-95"
                style={{ background: `${ANS_COLORS[i] ?? SM}22`, border: `2px solid ${ANS_COLORS[i] ?? SM}55` }}>
                <div className="text-base font-black mb-1" style={{ color: ANS_COLORS[i] ?? SM }}>{['A','B','C','D'][i]}</div>
                <div className="text-xs leading-tight">{ans}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Reveal phase ────────────────────────────────────────────────────────────
  if (phase === 'reveal') {
    const revealData = payload.revealData as { correctAnswerIndex: number; playerResults: { playerId: string; correct: boolean; points: number }[] } | null;
    const myResult = revealData?.playerResults.find(r => r.playerId === player.id);
    const correctIdx = revealData?.correctAnswerIndex ?? 0;
    const correctAns = String((currentQ?.answers as string[] | undefined)?.[correctIdx] ?? '');

    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        {myResult?.correct ? (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}
            className="rounded-2xl p-6 text-center w-full"
            style={{ background: 'rgba(34,197,94,0.18)', border: '2px solid rgba(34,197,94,0.5)', color: '#4ade80' }}>
            <div className="text-4xl mb-2">✅</div>
            <div className="text-2xl font-black">Corretto!</div>
            <div className="text-2xl font-black mt-1">+{myResult.points}pt</div>
          </motion.div>
        ) : myResult !== undefined ? (
          <div className="rounded-2xl p-6 text-center w-full"
            style={{ background: 'rgba(239,68,68,0.18)', border: '2px solid rgba(239,68,68,0.4)', color: '#f87171' }}>
            <div className="text-4xl mb-2">❌</div>
            <div className="text-2xl font-black">Sbagliato!</div>
            {correctAns && <div className="text-sm opacity-70 mt-2">Era: <span className="font-black text-white">{correctAns}</span></div>}
          </div>
        ) : (
          <div className="rounded-2xl p-6 text-center w-full"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.5)' }}>
            <div className="text-4xl mb-2">⏱</div>
            <div className="text-2xl font-black">Non hai risposto</div>
            {correctAns && <div className="text-sm opacity-70 mt-2">Risposta: <span className="font-black text-white">{correctAns}</span></div>}
          </div>
        )}
        <div className="text-white/30 text-xs">Prossima domanda in arrivo…</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 py-6 text-center">
      <div className="text-5xl">🎵</div>
      <div className="text-white/50">Sara'Musica</div>
    </div>
  );
}

// ── SaraDuelController — sfida di canto sul telefono ─────────────────────────
type SaraDuelState = {
  phase: 'booking' | 'song' | 'sing' | 'vote' | 'result';
  challengers: { id: string; nickname: string }[];
  prescelto: { id: string; nickname: string } | null;
  video: { videoId: string; title: string } | null;
  votes: Record<string, 'A' | 'B'>;
  votingEndsAt: string | null;
  winner: number | null;
};

function SaraDuelController({ duel, player, sessionId }: {
  duel: SaraDuelState | null;
  player: HomePlayer;
  sessionId: string;
}) {
  const SM = '#60A5FA';
  const d: SaraDuelState = duel ?? { phase: 'booking', challengers: [], prescelto: null, video: null, votes: {}, votingEndsAt: null, winner: null };
  const myIdx = d.challengers.findIndex(c => c.id === player.id);
  const amChallenger = myIdx >= 0;
  const amPrescelto = d.prescelto?.id === player.id;
  const myVote = d.votes[player.id] ?? null;

  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<YTSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const post = async (sub: string, body?: Record<string, unknown>) => {
    setBusy(true);
    try { await fetch(`/api/home/sessions/${sessionId}/saramusica/${sub}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }); }
    finally { setBusy(false); }
  };

  const runSearch = async () => {
    const raw = q.trim();
    if (!raw) return;
    setSearching(true);
    try {
      // È una SFIDA DI CANTO: serve la base karaoke (testo a schermo, senza voce
      // solista), non il video ufficiale. Aggiungo "karaoke" se non c'è già.
      const query = /karaoke|strumentale|instrumental/i.test(raw) ? raw : `${raw} karaoke`;
      const r = await fetch(`/api/home/sessions/${sessionId}/ballo/search`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
      });
      const dd = await r.json() as { ok?: boolean; results?: YTSearchResult[] };
      setResults(dd.results ?? []);
    } catch { setResults([]); } finally { setSearching(false); }
  };

  const Wrap = ({ children }: { children: React.ReactNode }) => (
    <div className="flex flex-col items-center gap-5 py-6 text-center">{children}</div>
  );

  // ── BOOKING ─────────────────────────────────────────────────────────────────
  if (d.phase === 'booking') {
    if (amChallenger) {
      return <Wrap>
        <div className="text-6xl">🎤</div>
        <div className="rounded-2xl p-6 w-full" style={{ background: `${SM}22`, border: `2px solid ${SM}` }}>
          <div className="text-2xl font-black" style={{ color: SM }}>Sei lo SFIDANTE {myIdx === 0 ? 'A' : 'B'}!</div>
          <div className="text-sm text-white/60 mt-2">Preparati a cantare. Aspetta il secondo sfidante…</div>
        </div>
      </Wrap>;
    }
    return <Wrap>
      <div className="text-5xl">🎤</div>
      <div className="text-xl font-black text-white">Sfida di canto!</div>
      <div className="text-sm text-white/50">I primi due che si prenotano si sfidano a colpi di voce.</div>
      <button disabled={busy || d.challengers.length >= 2}
        onClick={() => void post('duel/book', { playerId: player.id, nickname: player.nickname })}
        className="rounded-3xl px-10 py-6 text-2xl font-black text-black transition-all active:scale-95 disabled:opacity-40"
        style={{ background: `linear-gradient(135deg,${SM},#2563eb)`, boxShadow: `0 0 30px ${SM}66` }}>
        🎤 MI SFIDO!
      </button>
      <div className="text-white/40 text-sm">{d.challengers.length}/2 prenotati</div>
    </Wrap>;
  }

  // ── SONG (prescelto sceglie il brano) ────────────────────────────────────────
  if (d.phase === 'song') {
    // Se non c'è un prescelto (gruppo piccolo o disconnesso) scelgono gli sfidanti.
    const canPickSong = amPrescelto || (!d.prescelto && amChallenger);
    if (canPickSong) {
      return <div className="flex flex-col gap-3 py-4">
        <div className="text-center">
          <div className="text-3xl">🎲</div>
          <div className="text-lg font-black text-white mt-1">{amPrescelto ? 'Sei il prescelto!' : 'Scegliete il brano!'}</div>
          <div className="text-sm text-white/50">Scegli la canzone che dovranno cantare entrambi.</div>
        </div>
        <div className="flex gap-2">
          <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void runSearch(); }}
            placeholder="Cerca una canzone (karaoke)…"
            className="flex-1 rounded-xl px-4 py-3 text-white bg-white/10 border border-white/20 outline-none" />
          <button onClick={() => void runSearch()} disabled={searching}
            className="rounded-xl px-5 py-3 font-black text-black" style={{ background: SM }}>
            {searching ? '…' : '🔍'}
          </button>
        </div>
        <div className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto">
          {results.map(r => (
            <button key={r.videoId} disabled={busy}
              onClick={() => void post('duel/set-song', { videoId: r.videoId, title: r.title })}
              className="flex items-center gap-3 rounded-xl p-2 text-left bg-white/5 border border-white/10 active:scale-95">
              {r.thumbnailUrl && <img src={r.thumbnailUrl} alt="" className="h-12 w-16 rounded object-cover" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-white truncate">{r.title}</div>
                <div className="text-xs text-white/40 truncate">{r.channel}</div>
              </div>
            </button>
          ))}
        </div>
      </div>;
    }
    return <Wrap>
      <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.6 }} className="text-6xl">🎲</motion.div>
      <div className="text-xl font-black text-white">{d.prescelto?.nickname ?? 'Il prescelto'} sceglie il brano…</div>
      {amChallenger && <div className="text-sm text-white/50">Tieniti pronto a cantare!</div>}
    </Wrap>;
  }

  // ── SING ──────────────────────────────────────────────────────────────────────
  if (d.phase === 'sing') {
    if (amChallenger) {
      return <Wrap>
        <motion.div animate={{ scale: [1, 1.15, 1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1 }} className="text-6xl">🎤</motion.div>
        <div className="text-2xl font-black" style={{ color: SM }}>CANTA!</div>
        <div className="text-sm text-white/60">Segui il video sulla TV. Dai il massimo!</div>
      </Wrap>;
    }
    return <Wrap>
      <div className="text-6xl">👂</div>
      <div className="text-xl font-black text-white">Ascolta i due sfidanti…</div>
      <div className="text-sm text-white/50">Tra poco potrai votare chi ha cantato meglio.</div>
    </Wrap>;
  }

  // ── VOTE ──────────────────────────────────────────────────────────────────────
  if (d.phase === 'vote') {
    if (amChallenger) {
      return <Wrap>
        <div className="text-6xl">🗳️</div>
        <div className="text-xl font-black text-white">Il pubblico sta votando…</div>
        <div className="text-sm text-white/50">In bocca al lupo!</div>
      </Wrap>;
    }
    if (myVote) {
      return <Wrap>
        <div className="text-6xl">✅</div>
        <div className="text-2xl font-black" style={{ color: SM }}>Voto inviato: {myVote}</div>
        <div className="text-sm text-white/50">Attendi il risultato sulla TV.</div>
      </Wrap>;
    }
    const A = d.challengers[0]; const B = d.challengers[1];
    return <div className="flex flex-col gap-4 py-4">
      <div className="text-center text-xl font-black text-white">Chi ha cantato meglio?</div>
      <button disabled={busy} onClick={() => void post('duel/vote', { playerId: player.id, choice: 'A' })}
        className="rounded-3xl px-4 py-8 text-white font-black active:scale-95"
        style={{ background: 'linear-gradient(135deg,rgba(96,165,250,0.35),rgba(37,99,235,0.2))', border: '3px solid #60A5FA' }}>
        <div className="text-3xl">A</div><div className="text-lg">{A?.nickname}</div>
      </button>
      <button disabled={busy} onClick={() => void post('duel/vote', { playerId: player.id, choice: 'B' })}
        className="rounded-3xl px-4 py-8 text-white font-black active:scale-95"
        style={{ background: 'linear-gradient(135deg,rgba(244,114,182,0.35),rgba(190,24,93,0.2))', border: '3px solid #F472B6' }}>
        <div className="text-3xl">B</div><div className="text-lg">{B?.nickname}</div>
      </button>
    </div>;
  }

  // ── RESULT ──────────────────────────────────────────────────────────────────
  const iWon = amChallenger && d.winner === myIdx;
  return <Wrap>
    <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }} className="text-7xl">
      {iWon ? '🏆' : amChallenger ? '💪' : '🎉'}
    </motion.div>
    <div className="text-2xl font-black" style={{ color: iWon ? '#F5B642' : SM }}>
      {iWon ? 'Hai vinto la sfida! +300pt' : amChallenger ? 'Bella gara! Sarà per la prossima.' : `Ha vinto ${d.winner === 0 ? d.challengers[0]?.nickname : d.challengers[1]?.nickname}!`}
    </div>
  </Wrap>;
}

// ── AdultController ────────────────────────────────────────────────────────────

const AO_PHONE_LEVELS = [
  { level: 1, label: 'Sociale',    emoji: '🥂',  color: '#34D399' },
  { level: 2, label: 'Flirt',      emoji: '💋',  color: '#FB7185' },
  { level: 3, label: 'Hot',        emoji: '🔥',  color: '#EF4444' },
  { level: 4, label: 'Pack Admin', emoji: '🔒',  color: '#A855F7' },
  { level: 5, label: 'Esclusivo',  emoji: '🌙',  color: '#818CF8' },
] as const;

const AO_PHONE_POWERS: Record<string, { label: string; emoji: string }> = {
  reroll:        { label: 'Rigioca',     emoji: '🎲' },
  extra_time:    { label: '+30 sec',     emoji: '⏱️' },
  swap_player:   { label: 'Scambia',     emoji: '🔄' },
  validate:      { label: 'Auto-Valida', emoji: '✅' },
  double_points: { label: 'Doppio',      emoji: '2️⃣' },
  public_vote:   { label: 'Voto totale', emoji: '👥' },
};

function AdultController({ payload, player, session, players }: {
  payload: Record<string,unknown>;
  player: HomePlayer;
  session: HomeSession;
  players: HomePlayer[];
}) {
  const phase             = String(payload.phase ?? 'consent');
  const level             = Number(payload.level ?? 1);
  const levelLabel        = String(payload.levelLabel ?? `Livello ${level}`);
  const consentMap        = (payload.consentMap ?? {}) as Record<string, string>;
  const activePlayers     = (payload.activePlayers ?? []) as string[];
  const spectatorPlayers  = (payload.spectatorPlayers ?? []) as string[];
  const selectedId        = payload.selectedPlayerId as string | null;
  const selectedNickname  = payload.selectedPlayerNickname as string | null;
  const challenge         = payload.currentChallenge as { text: string; category: string; durationSeconds: number; allowPublicVote: boolean } | null;
  const challengeEndsAt   = payload.challengeEndsAt as string | null;
  const votes             = (payload.votes ?? {}) as Record<string, string>;
  const lastValidated     = payload.lastValidated as boolean | null;
  const lastPoints        = Number(payload.lastPoints ?? 0);
  const escalationTarget  = payload.escalationTarget as number | null;
  const escalationVotes   = (payload.escalationVotes ?? {}) as Record<string, boolean>;
  const spectatorPowers   = (payload.spectatorPowers ?? {}) as Record<string, string | null>;
  const rankingData       = (payload.rankingData ?? []) as { playerId: string; nickname: string; score: number; delta: number }[];
  const emergencyStop     = Boolean(payload.emergencyStop);

  const levelObj = AO_PHONE_LEVELS.find(l => l.level === level) ?? AO_PHONE_LEVELS[0]!;
  const AC = levelObj.color;

  const isActive    = activePlayers.includes(player.id);
  const isSpectator = spectatorPlayers.includes(player.id);
  const isSelected  = player.id === selectedId;
  const myPower     = spectatorPowers[player.id] ?? null;
  const myConsent   = consentMap[player.id];
  const adults18Map = (payload.adults18 ?? {}) as Record<string, boolean>;
  const my18        = !!adults18Map[player.id];
  const playerAvatars = ((session.gameConfig as Record<string, unknown> | undefined)?.playerAvatars ?? {}) as Record<string, string>;

  // Preferiti SEGRETI: solo io li vedo (il server non li rimanda). Stato locale,
  // aggiornato dalla risposta del toggle. Nessun altro sa chi ho scelto.
  const [myFavs, setMyFavs] = useState<Set<string>>(new Set());
  const [favBusy, setFavBusy] = useState<string | null>(null);
  const toggleFav = async (targetId: string) => {
    const on = !myFavs.has(targetId);
    setFavBusy(targetId);
    // optimistic
    setMyFavs(prev => { const n = new Set(prev); if (on) n.add(targetId); else n.delete(targetId); return n; });
    try {
      const r = await fetch(`/api/home/sessions/${session.id}/adult/favorite`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voterId: player.id, targetId, on }),
      });
      if (r.ok) { const d = await r.json() as { mine?: string[] }; if (Array.isArray(d.mine)) setMyFavs(new Set(d.mine)); }
    } catch { /* resta lo stato ottimistico */ }
    finally { setFavBusy(null); }
  };

  type AoStarVotePhone = { intensity: number; courage: number; show: number; performance: number };
  const votesTyped = (payload.votes ?? {}) as Record<string, AoStarVotePhone>;

  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!challengeEndsAt || phase !== 'challenge') { setTimeLeft(null); return; }
    const tick = () => setTimeLeft(Math.max(0, Math.ceil((new Date(challengeEndsAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [challengeEndsAt, phase]);

  const [starRatings, setStarRatings] = useState<AoStarVotePhone>({ intensity: 0, courage: 0, show: 0, performance: 0 });
  useEffect(() => {
    setStarRatings({ intensity: 0, courage: 0, show: 0, performance: 0 });
  }, [phase]);

  const [busy, setBusy] = useState(false);
  const aoPost = async (sub: string, body?: Record<string, unknown>) => {
    setBusy(true);
    try { await fetch(`/api/home/sessions/${session.id}/adult/${sub}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }); }
    finally { setBusy(false); }
  };

  // ── consent ───────────────────────────────────────────────────────────────
  if (phase === 'consent') {
    const OPTS = [
      { key: 'participate', label: 'Partecipo!', emoji: '🎮', color: AC },
      { key: 'watch',       label: 'Guardo',     emoji: '👀', color: '#94A3B8' },
      { key: 'leave',       label: 'Me ne vado', emoji: '🚪', color: '#EF4444' },
    ] as const;
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="text-5xl">🍾</div>
        <div className="text-xl font-black text-white">Johhy After Dark</div>
        <div className="rounded-2xl px-4 py-2 text-sm font-black"
          style={{ background: `${AC}22`, border: `1px solid ${AC}44`, color: AC }}>
          {levelObj.emoji} {levelLabel}
        </div>

        {/* Conferma 18+ — sblocca i livelli 4 e 5 (club). Basta un minorenne per bloccarli. */}
        <button disabled={busy} onClick={() => void aoPost('confirm-18', { playerId: player.id, is18: !my18 })}
          className="w-full rounded-2xl py-3 text-sm font-black transition-all"
          style={{ background: my18 ? 'rgba(74,222,128,0.15)' : 'rgba(252,165,165,0.12)', border: `1.5px solid ${my18 ? '#4ADE80' : '#FCA5A5'}`, color: my18 ? '#4ADE80' : '#FCA5A5' }}>
          {my18 ? '✅ Ho confermato: ho 18 anni' : '🔞 Tocca per confermare che hai 18 anni'}
        </button>
        <div className="text-[11px] text-white/30 -mt-2">Serve per sbloccare i livelli 4 e 5. Senza, resti ai livelli 1-3.</div>

        {/* Preferiti SEGRETI — tocca chi ti piace: nessuno lo vede, ma la bottiglia
            userà i preferiti per creare le coppie. */}
        {players.filter(p => p.id !== player.id).length > 0 && (
          <div className="w-full rounded-2xl p-3" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)' }}>
            <div className="text-xs font-black mb-2" style={{ color: AC }}>💘 I tuoi preferiti (segreti)</div>
            <div className="flex flex-wrap gap-3 justify-center">
              {players.filter(p => p.id !== player.id).map(p => {
                const fav = myFavs.has(p.id);
                return (
                  <button key={p.id} disabled={favBusy === p.id} onClick={() => void toggleFav(p.id)}
                    className="flex flex-col items-center gap-1" style={{ width: 62, opacity: favBusy === p.id ? 0.5 : 1 }}>
                    <div style={{ position: 'relative' }}>
                      <PlayerAvatar nickname={p.nickname} avatarColor={p.avatarColor} avatarUrl={playerAvatars[p.id]} size={52} ring={fav ? '#FB7185' : 'rgba(255,255,255,0.2)'} />
                      <div style={{ position: 'absolute', right: -4, bottom: -4, fontSize: 18, filter: fav ? 'none' : 'grayscale(1) opacity(0.5)' }}>{fav ? '❤️' : '🤍'}</div>
                    </div>
                    <span className="text-[10px] font-bold text-white/70 truncate" style={{ maxWidth: 60 }}>{p.nickname}</span>
                  </button>
                );
              })}
            </div>
            <div className="text-[10px] text-white/30 mt-2 text-center">Solo tu li vedi. La bottiglia tende a formare le coppie che piacciono a entrambi.</div>
          </div>
        )}

        {myConsent ? (
          <div className="flex flex-col items-center gap-3 w-full">
            <div className="rounded-2xl p-4 w-full"
              style={{ background: `${AC}15`, border: `1px solid ${AC}40` }}>
              <div className="text-sm text-white/50 mb-1">La tua scelta:</div>
              <div className="font-black text-white">{OPTS.find(o => o.key === myConsent)?.emoji} {OPTS.find(o => o.key === myConsent)?.label}</div>
            </div>
            <div className="text-xs text-white/30">Aspetta che l'host avvii la bottiglia…</div>
            <div className="flex gap-2 w-full">
              {OPTS.filter(o => o.key !== myConsent).map(o => (
                <button key={o.key} disabled={busy} onClick={() => void aoPost('consent', { playerId: player.id, response: o.key })}
                  className="flex-1 rounded-xl py-2 text-xs font-black disabled:opacity-40"
                  style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.1)' }}>
                  {o.emoji} {o.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 w-full">
            <div className="text-sm text-white/50">Come vuoi partecipare?</div>
            {OPTS.map(o => (
              <button key={o.key} disabled={busy} onClick={() => void aoPost('consent', { playerId: player.id, response: o.key })}
                className="w-full rounded-2xl py-4 text-lg font-black disabled:opacity-50 transition-all active:scale-95"
                style={{ background: `${o.color}22`, border: `2px solid ${o.color}55`, color: o.color }}>
                {o.emoji} {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── spinning (bottle animation in progress) ───────────────────────────────
  if (phase === 'spinning') {
    return (
      <div className="flex flex-col items-center gap-6 py-8 text-center">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 0.8, ease: 'linear' }}
          style={{ fontSize: 56, lineHeight: 1 }}>
          🍾
        </motion.div>
        <div className="text-xl font-black text-white">La bottiglia sta girando…</div>
        <div className="text-white/40 text-sm">Aspetta che si fermi!</div>
        <div className="rounded-2xl px-5 py-3 font-black text-sm"
          style={{ background: `${AC}18`, border: `1px solid ${AC}40`, color: AC }}>
          {levelObj.emoji} {levelLabel}
        </div>
      </div>
    );
  }

  // ── choice (selected player picks Obbligo or Verità) ─────────────────────
  if (phase === 'choice') {
    const choiceDeadlineAt = payload.choiceDeadlineAt as string | null;
    if (isSelected) {
      return (
        <div className="flex flex-col items-center gap-5 py-4 text-center">
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}
            className="rounded-full px-5 py-2 text-sm font-black"
            style={{ background: `${AC}25`, border: `2px solid ${AC}66`, color: AC }}>
            🍾 LA BOTTIGLIA PUNTA SU DI TE!
          </motion.div>
          <div className="text-white/60 text-base font-bold">Scegli la tua sfida:</div>
          <div className="flex flex-col gap-4 w-full">
            <button disabled={busy}
              onClick={() => void aoPost('choose', { choice: 'obbligo' })}
              className="w-full rounded-3xl py-8 text-3xl font-black text-white disabled:opacity-50 transition-all active:scale-95 hover:scale-105"
              style={{ background: 'linear-gradient(135deg,#EF4444,#DC2626)', boxShadow: '0 0 60px rgba(239,68,68,0.5)' }}>
              🔥 OBBLIGO
            </button>
            <button disabled={busy}
              onClick={() => void aoPost('choose', { choice: 'verita' })}
              className="w-full rounded-3xl py-8 text-3xl font-black text-white disabled:opacity-50 transition-all active:scale-95 hover:scale-105"
              style={{ background: 'linear-gradient(135deg,#3B82F6,#2563EB)', boxShadow: '0 0 60px rgba(59,130,246,0.5)' }}>
              👀 VERITÀ
            </button>
          </div>
          {choiceDeadlineAt && (
            <div className="text-white/30 text-xs">Scegli entro 8 secondi · altrimenti sceglie Johhy!</div>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-5 py-8 text-center">
        <motion.div animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.4 }}
          className="text-5xl">⏳</motion.div>
        <div className="text-display text-2xl font-black" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
        <div className="text-white/60 font-bold">sta scegliendo la sua sfida…</div>
        <div className="flex gap-6 justify-center opacity-40">
          <div className="text-4xl">🔥</div>
          <div className="text-white/30 text-2xl font-black">o</div>
          <div className="text-4xl">👀</div>
        </div>
      </div>
    );
  }

  // ── challenge ─────────────────────────────────────────────────────────────
  if (phase === 'challenge') {
    const dur = challenge?.durationSeconds ?? 60;
    const timerPct = timeLeft !== null ? timeLeft / dur : 1;
    const timerColor = timerPct > 0.5 ? '#4ade80' : timerPct > 0.25 ? '#facc15' : '#ef4444';
    if (isSelected) return (
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        {timeLeft !== null && (
          <>
            <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.1)' }}>
              <div className="h-full rounded-full transition-all duration-[250ms]" style={{ background: timerColor, width: `${timerPct * 100}%` }}/>
            </div>
            <div className="text-5xl font-black tabular-nums" style={{ color: timerColor }}>{timeLeft}s</div>
          </>
        )}
        <motion.div initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}
          className="rounded-full px-5 py-2 text-sm font-black" style={{ background: `${AC}25`, border: `2px solid ${AC}66`, color: AC }}>
          🍾 LA BOTTIGLIA PUNTA SU DI TE!
        </motion.div>
        {challenge && (
          <div className="rounded-2xl p-5 w-full text-left" style={{ background: `${AC}15`, border: `2px solid ${AC}44` }}>
            <div className="text-xs font-black uppercase tracking-widest mb-2 text-white/40">{challenge.category}</div>
            <div className="text-base font-black text-white leading-snug">{challenge.text}</div>
          </div>
        )}
        <div className="text-white/30 text-xs">Guarda la TV — l'host deciderà il risultato</div>
      </div>
    );
    if (isSpectator && myPower) {
      const pw = AO_PHONE_POWERS[myPower];
      return (
        <div className="flex flex-col items-center gap-5 py-6 text-center">
          <div className="text-sm text-white/40">Sei spettatore</div>
          <div className="text-display text-2xl font-black" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
          <div className="text-white/50 text-sm">sta completando la sfida</div>
          <div className="rounded-2xl p-4 w-full" style={{ background: 'rgba(255,220,0,0.1)', border: '1px solid rgba(255,220,0,0.3)' }}>
            <div className="text-xs text-yellow-400/60 mb-1">HAI UN SUPERPOTERE!</div>
            <div className="text-2xl mb-1">{pw?.emoji ?? '⚡'}</div>
            <div className="font-black text-yellow-300">{pw?.label ?? myPower}</div>
          </div>
          <button disabled={busy} onClick={() => void aoPost('use-power', { playerId: player.id, power: myPower })}
            className="w-full rounded-2xl py-4 text-lg font-black disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg,#FBBF24,#F59E0B)', color: '#000' }}>
            {busy ? '…' : `⚡ Usa ${pw?.label ?? myPower}!`}
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        {timeLeft !== null && (
          <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.1)' }}>
            <div className="h-full rounded-full transition-all duration-[250ms]" style={{ background: timerColor, width: `${timerPct * 100}%` }}/>
          </div>
        )}
        <div className="text-4xl">👀</div>
        <div className="text-white/60 font-bold">Tocca a…</div>
        <div className="text-display text-3xl font-black" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
        <div className="text-white/25 text-xs mt-2">Guarda la TV per i dettagli</div>
      </div>
    );
  }

  // ── voting ────────────────────────────────────────────────────────────────
  if (phase === 'voting') {
    const myVote    = votesTyped[player.id];
    const isPerf    = player.id === selectedId;
    const CATS: { key: keyof AoStarVotePhone; emoji: string; label: string }[] = [
      { key: 'intensity',   emoji: '🔥', label: 'Intensità'  },
      { key: 'courage',     emoji: '😈', label: 'Coraggio'   },
      { key: 'show',        emoji: '😂', label: 'Spettacolo' },
      { key: 'performance', emoji: '👑', label: 'Performance' },
    ];
    const allVoted = Object.values(starRatings).every(v => v >= 1);
    const StarRow = ({ cat }: { cat: typeof CATS[0] }) => (
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-black text-white">{cat.emoji} {cat.label}</span>
          <span className="text-sm font-bold" style={{ color: starRatings[cat.key] === 0 ? 'rgba(255,255,255,0.2)' : AC }}>
            {starRatings[cat.key] === 0 ? '— ⭐' : `${starRatings[cat.key]} ⭐`}
          </span>
        </div>
        <div className="flex gap-2">
          {[1,2,3,4,5].map(s => (
            <button key={s}
              onClick={() => setStarRatings(prev => ({ ...prev, [cat.key]: s }))}
              className="flex-1 rounded-xl py-2.5 text-xl transition-all active:scale-90"
              style={{
                background: s <= starRatings[cat.key] ? `${AC}33` : 'rgba(255,255,255,0.06)',
                border: `2px solid ${s <= starRatings[cat.key] ? AC : 'rgba(255,255,255,0.12)'}`,
              }}>
              {s <= starRatings[cat.key] ? '⭐' : '☆'}
            </button>
          ))}
        </div>
      </div>
    );

    if (isPerf) {
      return (
        <div className="flex flex-col items-center gap-5 py-8 text-center">
          <div className="text-5xl">🎭</div>
          <div className="text-xl font-black text-white">Non puoi votare</div>
          <div className="text-sm text-white/40">la tua performance</div>
          <div className="rounded-2xl px-5 py-3 font-black text-sm"
            style={{ background: `${AC}18`, border: `1px solid ${AC}40`, color: AC }}>
            {selectedNickname ?? '?'} — in attesa dei voti…
          </div>
        </div>
      );
    }

    if (myVote) {
      return (
        <div className="flex flex-col items-center gap-5 py-8 text-center">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}
            className="text-5xl">✅</motion.div>
          <div className="text-xl font-black text-white">Voto inviato!</div>
          <div className="text-white/40 text-sm">Aspetta il risultato…</div>
          <div className="grid grid-cols-2 gap-2 w-full mt-2">
            {CATS.map(cat => (
              <div key={cat.key} className="rounded-xl px-4 py-2 flex items-center justify-between"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <span className="text-xs text-white/60">{cat.emoji} {cat.label}</span>
                <span className="text-xs font-black" style={{ color: AC }}>{myVote[cat.key]}⭐</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-5 py-4">
        <div className="text-center">
          <div className="text-xs font-black uppercase tracking-widest text-white/40 mb-1">VALUTA LA PERFORMANCE</div>
          <div className="text-xl font-black" style={{ color: AC }}>{selectedNickname ?? '?'}</div>
        </div>
        <div className="flex flex-col gap-4">
          {CATS.map(cat => <StarRow key={cat.key} cat={cat} />)}
        </div>
        {!allVoted && (
          <div className="text-center text-xs text-white/30 -mb-1">Assegna almeno 1 stella per ogni categoria</div>
        )}
        <button disabled={busy || !allVoted}
          onClick={() => void aoPost('vote', { playerId: player.id, ...starRatings })}
          className="w-full rounded-2xl py-5 text-xl font-black text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95"
          style={{ background: allVoted ? `linear-gradient(135deg,${AC},${AC}88)` : 'rgba(255,255,255,0.08)', boxShadow: allVoted ? `0 0 40px ${AC}44` : 'none' }}>
          {busy ? '…' : '⭐ INVIA VOTO'}
        </button>
      </div>
    );
  }

  // ── escalation ────────────────────────────────────────────────────────────
  if (phase === 'escalation') {
    const myVoteEsc = escalationVotes[player.id];
    const tgt = AO_PHONE_LEVELS.find(l => l.level === escalationTarget) ?? { label: `Livello ${escalationTarget}`, emoji: '🔼', color: '#A855F7' };
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="text-4xl">🔼</div>
        <div className="text-xl font-black text-white">Escalation proposta!</div>
        <div className="rounded-2xl px-5 py-3 font-black" style={{ background: `${tgt.color}22`, border: `1px solid ${tgt.color}55`, color: tgt.color }}>
          {tgt.emoji} {tgt.label}
        </div>
        <div className="text-white/50 text-sm">Vuoi giocare a questo livello?</div>
        {!isActive ? (
          <div className="text-white/30 text-xs">Solo i giocatori attivi votano</div>
        ) : myVoteEsc !== undefined ? (
          <div className="rounded-2xl p-4 w-full" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div className="font-black text-white">{myVoteEsc ? '👍 Hai approvato' : '👎 Hai rifiutato'}</div>
            <div className="text-white/30 text-xs mt-1">Aspetta gli altri…</div>
          </div>
        ) : (
          <div className="flex gap-4 w-full">
            <button disabled={busy} onClick={() => void aoPost('level-vote', { playerId: player.id, approve: false })}
              className="flex-1 rounded-2xl py-5 text-2xl font-black disabled:opacity-50"
              style={{ background: 'rgba(239,68,68,0.2)', border: '2px solid rgba(239,68,68,0.5)', color: '#EF4444' }}>
              👎 No
            </button>
            <button disabled={busy} onClick={() => void aoPost('level-vote', { playerId: player.id, approve: true })}
              className="flex-1 rounded-2xl py-5 text-2xl font-black disabled:opacity-50"
              style={{ background: 'rgba(74,222,128,0.2)', border: '2px solid rgba(74,222,128,0.5)', color: '#4ADE80' }}>
              👍 Sì
            </button>
          </div>
        )}
      </div>
    );
  }

  // ── result ────────────────────────────────────────────────────────────────
  if (phase === 'result') {
    const myRank = rankingData.find(r => r.playerId === player.id);
    const myDelta = myRank?.delta ?? 0;
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        {myDelta > 0 ? (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}
            className="rounded-2xl p-6 w-full" style={{ background: `${AC}18`, border: `2px solid ${AC}55`, color: AC }}>
            <div className="text-4xl mb-2">🎉</div>
            <div className="text-xl font-black">Completata!</div>
            <div className="text-2xl font-black mt-1">+{myDelta}pt</div>
          </motion.div>
        ) : (
          <div className="rounded-2xl p-6 w-full" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.5)' }}>
            <div className="text-4xl mb-2">{lastValidated ? '🎉' : '😅'}</div>
            <div className="text-xl font-black">{lastValidated ? 'Completata!' : 'Saltata'}</div>
          </div>
        )}
        {myRank && (
          <div className="text-sm text-white/40">Punteggio: <span className="font-black text-white">{myRank.score}pt</span></div>
        )}
        <div className="text-white/25 text-xs">⏳ Aspetta la prossima bottiglia…</div>
      </div>
    );
  }

  // ── ended ─────────────────────────────────────────────────────────────────
  if (phase === 'ended') {
    const myRankIdx = rankingData.findIndex(r => r.playerId === player.id);
    const myScore = rankingData.find(r => r.playerId === player.id);
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="text-5xl">{emergencyStop ? '🛑' : '🏆'}</div>
        <div className="text-2xl font-black text-white">{emergencyStop ? 'Gioco interrotto' : 'Fine After Dark!'}</div>
        {myScore && (
          <div className="rounded-2xl px-8 py-5 w-full" style={{ background: `${AC}18`, border: `2px solid ${AC}44` }}>
            <div className="text-xs uppercase tracking-widest text-white/40 mb-1">IL TUO RISULTATO</div>
            <div className="text-display text-4xl font-black" style={{ color: AC }}>{myScore.score}pt</div>
            {myRankIdx >= 0 && <div className="text-white/50 text-sm mt-1">#{myRankIdx + 1} in classifica</div>}
          </div>
        )}
        <div className="flex flex-col gap-2 w-full">
          {rankingData.slice(0, 5).map((p, i) => (
            <div key={p.playerId} className="flex items-center gap-3 rounded-xl px-4 py-2"
              style={{ background: p.playerId === player.id ? `${AC}18` : 'rgba(255,255,255,0.04)', border: `1px solid ${p.playerId === player.id ? AC + '44' : 'rgba(255,255,255,0.07)'}` }}>
              <div className="text-white/30 text-sm w-5">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</div>
              <div className="flex-1 font-bold text-sm" style={{ color: p.playerId === player.id ? AC : 'rgba(255,255,255,0.7)' }}>{p.nickname}</div>
              <div className="font-black text-sm" style={{ color: AC }}>{p.score}pt</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <div className="text-4xl">🍾</div>
      <div className="text-white/40">Johhy After Dark</div>
    </div>
  );
}

// ── WordBackBookingPhone (phone view during pair-rotation window) ───────────────

function WordBackBookingPhone({ payload, player, sessionId }: {
  payload: Record<string, unknown>;
  player: HomePlayer;
  sessionId: string;
}) {
  const bookedRoles = (payload.bookedRoles as {
    guesser:   { id: string; nickname: string } | null;
    suggester: { id: string; nickname: string } | null;
  } | null) ?? { guesser: null, suggester: null };
  const bookingUntil = Number(payload.bookingOpenUntil ?? 0);

  const [myRole,  setMyRole]  = useState<'guesser' | 'suggester' | null>(null);
  const [booking, setBooking] = useState(false);
  const [micReady, setMicReady] = useState<boolean | null>(null);
  const [now,     setNow]     = useState(() => Date.now());

  useEffect(() => {
    const iid = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(iid);
  }, []);

  const secsLeft       = Math.max(0, Math.ceil((bookingUntil - now) / 1000));
  const guesserTaken   = !!bookedRoles.guesser;
  const suggesterTaken = !!bookedRoles.suggester;

  const bookRole = useCallback(async (role: 'guesser' | 'suggester') => {
    if (booking || myRole) return;
    setBooking(true);
    // Mic per INDOVINO: chiedo il permesso NEL gesto ma SENZA aspettarlo — così la
    // prenotazione non resta bloccata se il prompt è lento o l'utente tarda. Il
    // permesso negato non impedisce di giocare (fallback a risposte scritte).
    if (role === 'guesser' && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then(stream => {
          stream.getTracks().forEach(t => t.stop());
          try { sessionStorage.setItem('ideagame:wordback-mic-ready', 'true'); } catch { /* ignore */ }
          setMicReady(true);
        })
        .catch(() => {
          try { sessionStorage.setItem('ideagame:wordback-mic-ready', 'false'); } catch { /* ignore */ }
          setMicReady(false);
        });
    }
    try {
      const r = await fetch(`/api/home/sessions/${sessionId}/wordback-book-role`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, nickname: player.nickname, role }),
      });
      if (r.ok) setMyRole(role);
    } catch { /* ignore — network error, player can retry */ }
    finally { setBooking(false); }
  }, [booking, myRole, sessionId, player.id, player.nickname]);

  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <div className="text-5xl">🔄</div>
      <div className="text-xl font-black text-white">Cambio giocatori!</div>
      {secsLeft > 0 && (
        <div className="text-sm font-black" style={{color:'#A78BFA'}}>{secsLeft}s per prenotarsi</div>
      )}

      {myRole ? (
        <div className="rounded-2xl px-6 py-5 w-full text-center"
          style={{background:'rgba(34,197,94,0.15)',border:'1.5px solid rgba(34,197,94,0.5)'}}>
          <div className="text-3xl mb-2">{myRole === 'guesser' ? '🙈' : '💬'}</div>
          <div className="text-base font-black text-white">
            Sei il {myRole === 'guesser' ? 'INDOVINO' : 'SUGGERITORE'}!
          </div>
          <div className="text-xs text-white/40 mt-1">In attesa dell'inizio…</div>
          {myRole === 'guesser' && micReady !== null && (
            <div className="mt-2 rounded-lg px-3 py-2 text-xs font-semibold"
              style={micReady
                ? { background: 'rgba(34,197,94,0.12)', color: '#4ade80' }
                : { background: 'rgba(251,146,60,0.1)', border: '1px solid rgba(251,146,60,0.35)', color: 'rgba(251,146,60,0.9)' }}>
              {micReady ? '🎤 Microfono pronto — puoi rispondere a voce' : (
                <span>
                  ✏️ Microfono non autorizzato — userai la risposta scritta.<br/>
                  <span style={{color:'rgba(251,146,60,0.7)',fontWeight:400}}>Su iPhone funziona meglio con Safari.</span>
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 w-full">
          <button onClick={() => void bookRole('guesser')} disabled={booking || guesserTaken}
            className="w-full rounded-2xl py-5 text-base font-black text-white transition-all active:scale-95 disabled:opacity-60"
            style={{
              background: guesserTaken ? 'rgba(167,139,250,0.12)' : 'linear-gradient(135deg,#A78BFA,#7C3AED)',
              border: '2px solid rgba(167,139,250,0.6)',
              boxShadow: guesserTaken ? 'none' : '0 0 30px rgba(167,139,250,0.4)',
            }}>
            {guesserTaken
              ? `🙈 ${bookedRoles.guesser!.nickname} è l'INDOVINO`
              : '🙈 MI PRENOTO COME INDOVINO'}
          </button>
          <button onClick={() => void bookRole('suggester')} disabled={booking || suggesterTaken}
            className="w-full rounded-2xl py-5 text-base font-black text-white transition-all active:scale-95 disabled:opacity-60"
            style={{
              background: suggesterTaken ? 'rgba(34,211,238,0.12)' : 'linear-gradient(135deg,#22D3EE,#0891b2)',
              border: '2px solid rgba(34,211,238,0.6)',
              boxShadow: suggesterTaken ? 'none' : '0 0 30px rgba(34,211,238,0.4)',
            }}>
            {suggesterTaken
              ? `💬 ${bookedRoles.suggester!.nickname} è il SUGGERITORE`
              : '💬 MI PRENOTO COME SUGGERITORE'}
          </button>
        </div>
      )}
    </div>
  );
}

// ── WordBackController ─────────────────────────────────────────────────────────

function WordBackController({ payload, timeLeft, player, sessionId, emit, wordbackSolved, wordbackTimedOut }: {
  payload: Record<string,unknown>;
  timeLeft: number | null;
  player: HomePlayer;
  sessionId: string;
  emit: (event: string, data: unknown) => void;
  wordbackSolved?: boolean;
  wordbackTimedOut?: boolean;
}) {
  const guesserId = String(payload.guesserId ?? '');
  const suggesterId = String(payload.suggesterId ?? '');
  const tabooWords = (payload.tabooWords as string[]) ?? [];
  const secretWord = String(payload.word ?? '');
  const pts = Number(payload.points ?? 150);
  const round = typeof payload.roundIndex === 'number' ? payload.roundIndex : 0;
  const isGuesser = !!guesserId && player.id === guesserId;
  const isSuggester = !!suggesterId && player.id === suggesterId;
  const [alarmPressed, setAlarmPressed] = useState(false);
  const [answered, setAnswered] = useState(false);
  // `scored` = server confirmed the answer for this round. Persists until round
  // index changes so the guesser can't re-open the mic after the overlay clears.
  const [scored, setScored] = useState(false);
  const overlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Wrong-answer inline feedback: {attempts: number, remaining: number} | null
  const [wrongInfo, setWrongInfo] = useState<{ attempts: number; remaining: number; penalty: number } | null>(null);

  // Reset all per-round state when the word changes (new round from host).
  useEffect(() => {
    setAnswered(false);
    setScored(false);
    setWrongInfo(null);
    if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);
  }, [round]);

  // Cleanup on unmount
  useEffect(() => () => { if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current); }, []);

  // isPostingRef prevents a duplicate wrong-answer POST while one is already in flight
  const isPostingRef = useRef(false);

  const handleCorrect = useCallback(async (answerText: string): Promise<AnswerResult | void> => {
    if (answered || scored) {
      _log('[WordBackAnswer] guard — already answered/scored', { answered, scored });
      return { ok: false, code: '409', message: 'Risposta già registrata per questo round' };
    }
    setAnswered(true);
    setWrongInfo(null);
    _log('[WordBackAnswer] POST correct', { answerText, sessionId, playerId: player.id, round });
    try {
      const res = await fetch(`/api/home/sessions/${sessionId}/wordback-correct`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, answerText, round }),
      });
      _log('[WordBackAnswer] POST status', res.status);
      if (res.ok) {
        _log('[WordBackAnswer] success — overlay shown, locking round');
        setScored(true);
        if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);
        overlayTimerRef.current = setTimeout(() => {
          _log('[WordBackAnswer] overlay cleared — waiting for host next-round');
          setAnswered(false);
        }, 2000);
        return { ok: true };
      } else {
        const body = await res.json().catch(() => ({})) as {
          error?: string;
          correct?: boolean;
          wrongAttempts?: number;
          remainingAttempts?: number;
          penalty?: number;
          roundClosed?: boolean;
          reason?: string;
        };
        _log('[WordBackAnswer] POST failure', { status: res.status, body });
        setAnswered(false);

        if (res.status === 409) {
          return { ok: false, code: '409', message: 'Risposta già registrata per questo round' };
        }
        if (res.status === 422) {
          const wAttempts = body.wrongAttempts ?? 1;
          const remaining = body.remainingAttempts ?? 2;
          const penalty   = body.penalty ?? 50;
          if (!body.roundClosed) {
            setWrongInfo({ attempts: wAttempts, remaining, penalty });
          }
          return { ok: false, code: '422', message: remaining > 0 ? `Sbagliato! Tentativi rimasti: ${remaining}` : 'Parola persa' };
        }
        return { ok: false, code: 'error', message: body.error ?? `Errore ${res.status}` };
      }
    } catch (err) {
      _log('[WordBackAnswer] POST exception', { err: String(err) });
      setAnswered(false);
      return { ok: false, code: 'error', message: 'Errore di connessione, riprova' };
    }
  }, [answered, scored, sessionId, player.id, round]);

  // handleWrong — called by PressToTalkAnswer when local match fails.
  // POSTs to /wordback-correct so the server can enforce the penalty rule.
  // Does NOT set answered=true (avoids false "CORRETTO!" flash).
  const handleWrong = useCallback(async (answerText: string): Promise<void> => {
    if (scored || isPostingRef.current) {
      _log('[WordBackWrong] guard — scored or posting in flight', { scored });
      return;
    }
    if (!answerText.trim()) return;
    isPostingRef.current = true;
    _log('[WordBackWrong] POST wrong answer to server', { answerText, round });
    try {
      const res = await fetch(`/api/home/sessions/${sessionId}/wordback-correct`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, answerText, round }),
      });
      const body = await res.json().catch(() => ({})) as {
        error?: string;
        wrongAttempts?: number;
        remainingAttempts?: number;
        penalty?: number;
        roundClosed?: boolean;
      };
      _log('[WordBackWrong] POST result', { status: res.status, body });
      if (res.status === 422) {
        const wAttempts = body.wrongAttempts ?? 1;
        const remaining = body.remainingAttempts ?? 2;
        const penalty   = body.penalty ?? 50;
        if (!body.roundClosed) {
          setWrongInfo({ attempts: wAttempts, remaining, penalty });
        }
        // If roundClosed=true the home:wordback_timeout socket arrives and
        // wordbackTimedOut becomes true in parent — no extra UI needed here.
      } else if (res.ok) {
        // Server normalization accepted it as correct even though local match failed.
        // Treat as correct: lock the round.
        _log('[WordBackWrong] server accepted as correct despite local mismatch');
        setScored(true);
        setAnswered(true);
        if (overlayTimerRef.current) clearTimeout(overlayTimerRef.current);
        overlayTimerRef.current = setTimeout(() => setAnswered(false), 2000);
      }
      // 409 = already closed, nothing to do
    } catch (err) {
      _log('[WordBackWrong] POST exception', { err: String(err) });
    } finally {
      isPostingRef.current = false;
    }
  }, [scored, sessionId, player.id, round]);

  const handleAlarm = useCallback(() => {
    if (alarmPressed) return;
    setAlarmPressed(true);
    emit('home:wordback_taboo_alarm', { sessionId, playerId: player.id, nickname: player.nickname, round });
    setTimeout(() => setAlarmPressed(false), 2000);
  }, [alarmPressed, emit, sessionId, player.id, player.nickname, round]);

  // When wordbackSolved=true the interval has been cleared in the parent — show frozen value with ✓ tint
  const timerBadge = timeLeft !== null ? (
    <div className="flex items-center gap-2 rounded-xl px-5 py-2"
      style={wordbackSolved
        ? {background:'rgba(34,197,94,0.18)',border:'1px solid rgba(34,197,94,0.45)',color:'#4ade80'}
        : {background:'rgba(34,211,238,0.18)',border:'1px solid rgba(34,211,238,0.45)',color:'#22D3EE'}}>
      <Timer className="h-4 w-4"/>
      <span className="text-2xl font-black tabular-nums">{wordbackSolved ? '✓' : `${timeLeft}s`}</span>
    </div>
  ) : null;

  // Pair-rotation booking window — all hooks already called above
  if (String(payload.mode ?? '') === 'home-wordback-booking') {
    return <WordBackBookingPhone payload={payload} player={player} sessionId={sessionId}/>;
  }

  if (isGuesser) {
    // Round timed-out or 3 wrong answers: lock screen
    if (wordbackTimedOut) {
      return (
        <div className="flex flex-col items-center gap-5 py-4 text-center">
          <div className="text-7xl">⏰</div>
          <div className="text-2xl font-black text-white">Parola persa!</div>
          <div className="rounded-2xl px-4 py-3 w-full text-sm font-semibold"
            style={{background:'rgba(239,68,68,0.12)',border:'1px solid rgba(239,68,68,0.4)',color:'rgba(239,68,68,0.9)'}}>
            Tempo scaduto — in attesa del prossimo round…
          </div>
          {timerBadge}
        </div>
      );
    }

    // Phase 1 (2 s): big green success overlay — auto-dismisses via timer
    if (answered) {
      return (
        <div className="flex flex-col items-center gap-5 py-4 text-center">
          <div className="text-7xl">✅</div>
          <div className="text-2xl font-black text-white">CORRETTO!</div>
          <div className="text-sm font-semibold" style={{color:'rgba(34,197,94,0.8)'}}>+{pts} punti assegnati a entrambi</div>
          {timerBadge}
        </div>
      );
    }

    // Phase 2 (after overlay clears, same round): quiet waiting state
    if (scored) {
      return (
        <div className="flex flex-col items-center gap-5 py-4 text-center">
          <div className="text-5xl">✅</div>
          <div className="text-xl font-black text-white">Risposta corretta!</div>
          <div className="rounded-2xl px-4 py-3 w-full text-sm font-semibold"
            style={{background:'rgba(34,197,94,0.10)',border:'1px solid rgba(34,197,94,0.35)',color:'rgba(34,197,94,0.8)'}}>
            In attesa del prossimo round…
          </div>
          {timerBadge}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center gap-5 py-4 text-center">
        <div className="text-6xl">🙈</div>
        <div className="text-xl font-black text-white">Indovina la parola!</div>
        <div className="rounded-2xl px-4 py-3 w-full text-sm font-semibold"
          style={{background:'rgba(167,139,250,0.12)',border:'1px solid rgba(167,139,250,0.35)',color:'rgba(167,139,250,0.85)'}}>
          Ascolta i suggerimenti del Suggeritore e rispondi qui sotto!
        </div>

        {/* Wrong-answer inline feedback — shown after each failed attempt */}
        {wrongInfo && (
          <div className="rounded-2xl px-4 py-3 w-full text-sm font-black"
            style={{background:'rgba(239,68,68,0.15)',border:'1px solid rgba(239,68,68,0.5)',color:'rgba(239,68,68,1)'}}>
            <div>❌ Risposta sbagliata: -{wrongInfo.penalty} punti</div>
            <div className="mt-1" style={{color: wrongInfo.remaining <= 1 ? 'rgba(251,146,60,1)' : 'rgba(239,68,68,0.8)'}}>
              Tentativi rimasti: {wrongInfo.remaining}
              {wrongInfo.remaining === 1 && ' — ultimo tentativo!'}
            </div>
          </div>
        )}

        {timerBadge}

        <PressToTalkAnswer
          expectedAnswer={secretWord}
          language="it-IT"
          disabled={answered || scored}
          onCorrect={handleCorrect}
          onWrong={handleWrong}
          sessionId={sessionId}
          playerId={player.id}
        />

        <div className="text-xs text-white/30">Solo tu vedi questo pulsante — sei l'Indovinatore!</div>
      </div>
    );
  }

  if (isSuggester) {
    if (wordbackSolved) {
      return (
        <div className="flex flex-col items-center gap-5 py-4 text-center">
          <div className="text-5xl">✅</div>
          <div className="text-xl font-black text-white">Risposta corretta!</div>
          <div className="rounded-2xl px-4 py-3 w-full text-sm font-semibold"
            style={{background:'rgba(34,197,94,0.10)',border:'1px solid rgba(34,197,94,0.35)',color:'rgba(34,197,94,0.8)'}}>
            In attesa del prossimo round…
          </div>
          {timerBadge}
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-5 py-4 text-center">
        <div className="text-6xl">💬</div>
        <div className="text-xl font-black text-white">Fai indovinare!</div>
        <div className="rounded-2xl p-5 w-full"
          style={{background:'rgba(34,211,238,0.12)',border:'1px solid rgba(34,211,238,0.4)'}}>
          <div className="text-xs font-black uppercase tracking-widest mb-2" style={{color:'rgba(34,211,238,0.9)'}}>LA PAROLA SEGRETA</div>
          <div className="text-display text-4xl font-black" style={{color:'#22D3EE',textShadow:'0 0 30px rgba(34,211,238,0.6)'}}>
            {String(payload.word ?? '?')}
          </div>
        </div>
        {tabooWords.length > 0 && (
          <div className="rounded-2xl p-4 w-full"
            style={{background:'rgba(239,68,68,0.12)',border:'1px solid rgba(239,68,68,0.4)'}}>
            <div className="text-xs font-black uppercase tracking-widest mb-3" style={{color:'rgba(239,68,68,0.9)'}}>⛔ PAROLE VIETATE</div>
            <div className="flex flex-col gap-1.5">
              {tabooWords.map((w, i) => (
                <div key={i} className="text-sm font-bold text-white/80">{i+1}. {w}</div>
              ))}
            </div>
            <div className="mt-3 text-xs text-white/40 italic">Non puoi dire queste parole!</div>
          </div>
        )}
        {timerBadge}
      </div>
    );
  }

  // All other players → Controllo Taboo
  if (wordbackSolved) {
    return (
      <div className="flex flex-col items-center gap-5 py-4 text-center">
        <div className="text-5xl">✅</div>
        <div className="text-xl font-black text-white">Risposta corretta!</div>
        <div className="rounded-2xl px-4 py-3 w-full text-sm font-semibold"
          style={{background:'rgba(34,197,94,0.10)',border:'1px solid rgba(34,197,94,0.35)',color:'rgba(34,197,94,0.8)'}}>
          In attesa del prossimo round…
        </div>
        {timerBadge}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <div className="text-6xl">🚨</div>
      <div className="text-xl font-black text-white">Controllo Taboo</div>
      {tabooWords.length > 0 && (
        <div className="rounded-2xl p-4 w-full"
          style={{background:'rgba(239,68,68,0.12)',border:'1px solid rgba(239,68,68,0.35)'}}>
          <div className="text-xs font-black uppercase tracking-widest mb-3" style={{color:'rgba(239,68,68,0.9)'}}>⛔ PAROLE VIETATE</div>
          <div className="flex flex-col gap-1.5">
            {tabooWords.map((w, i) => (
              <div key={i} className="text-sm font-bold text-white/80">{i+1}. {w}</div>
            ))}
          </div>
        </div>
      )}
      <button onClick={handleAlarm} disabled={alarmPressed}
        className="w-full rounded-2xl py-5 text-xl font-black text-white transition-all active:scale-95 disabled:opacity-60"
        style={{
          background: alarmPressed ? 'rgba(239,68,68,0.35)' : 'linear-gradient(135deg,#ef4444,#b91c1c)',
          border: '2px solid rgba(239,68,68,0.8)',
          boxShadow: alarmPressed ? 'none' : '0 0 40px rgba(239,68,68,0.5)',
        }}>
        {alarmPressed ? '🚨 Inviato!' : '🚨 ALLARME TABOO'}
      </button>
      {timerBadge}
      <div className="text-xs text-white/35">Premi il bottone se senti una parola vietata!</div>
    </div>
  );
}

// ── KaraokeController ─────────────────────────────────────────────────────────

function KaraokeController({ payload, sessionId: _sessionId }: {
  payload: Record<string,unknown>;
  sessionId: string;
}) {
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState('');
  const micRef = useRef<MediaStream | null>(null);
  const analyzerRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const startMic = useCallback(async () => {
    if (micActive) return;
    setMicError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyzer = ctx.createAnalyser();
      analyzer.fftSize = 256;
      src.connect(analyzer);
      micRef.current = stream;
      analyzerRef.current = analyzer;
      setMicActive(true);
      const buf = new Uint8Array(analyzer.frequencyBinCount);
      const tick = () => {
        analyzer.getByteFrequencyData(buf);
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
        setMicLevel(Math.round((avg / 255) * 100));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch { setMicError('Microfono non disponibile — controlla i permessi'); }
  }, [micActive]);

  const stopMic = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    micRef.current?.getTracks().forEach(t => t.stop());
    micRef.current = null; analyzerRef.current = null;
    setMicActive(false); setMicLevel(0);
  }, []);

  useEffect(() => () => stopMic(), [stopMic]);

  const micColor = micLevel > 70 ? '#22c55e' : micLevel > 35 ? '#eab308' : '#FB923C';

  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <div className="text-6xl">🎤</div>
      <div className="text-xl font-black text-white">{String(payload.title ?? 'Karaoke')}</div>
      <div className="text-base font-bold" style={{color:'#FB923C'}}>— {String(payload.artist ?? '')}</div>
      {!!payload.lyricSnippet && (
        <div className="rounded-2xl p-4 w-full"
          style={{background:'rgba(251,146,60,0.12)',border:'1px solid rgba(251,146,60,0.35)'}}>
          <div className="text-sm text-white/70 italic leading-relaxed whitespace-pre-line">
            "{String(payload.lyricSnippet)}"
          </div>
        </div>
      )}

      {/* ── Microfono ── */}
      {!micActive ? (
        <button onClick={() => void startMic()}
          className="flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-black"
          style={{background:'linear-gradient(135deg,#FB923C,#ea580c)',color:'#fff',boxShadow:'0 0 30px rgba(251,146,60,0.45)'}}>
          <Mic className="h-4 w-4"/> Attiva microfono
        </button>
      ) : (
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between text-xs font-bold" style={{color:'#FB923C'}}>
            <span className="flex items-center gap-1"><Mic className="h-3 w-3"/> Microfono attivo</span>
            <span className="tabular-nums">{micLevel}%</span>
          </div>
          <div className="relative h-8 w-full overflow-hidden rounded-full bg-white/10">
            <motion.div className="absolute inset-y-0 left-0 rounded-full"
              animate={{ width: `${micLevel}%` }} transition={{ duration: 0.08 }}
              style={{ background: micColor, boxShadow: `0 0 12px ${micColor}80` }} />
            <div className="absolute inset-0 flex items-center justify-center text-xs font-black text-white">
              {micLevel > 60 ? '🔥 Dai tutto!' : micLevel > 25 ? '🎤 Bene!' : '🔇 Canta più forte!'}
            </div>
          </div>
          <button onClick={stopMic} className="text-xs text-white/30 hover:text-white/60 transition-colors mt-1">
            Disattiva mic
          </button>
        </div>
      )}
      {micError && <div className="text-xs text-red-400">{micError}</div>}

      <div className="text-2xl font-black" style={{color:'#FB923C'}}>CANTA! 🎤</div>
      <div className="text-xs text-white/35">Guarda i testi sulla TV</div>
    </div>
  );
}

// ── FreestyleController ───────────────────────────────────────────────────────

// BUG FREESTYLE (Andrea "non valida davvero accendendo il microfono del giocatore"):
// prima questo controller NON riceveva sessionId/playerId, apriva SOLO il riconoscimento
// vocale (assente su iPhone) e accendeva un pallino LOCALE senza mai avvisare il server.
// Ora accende il MICROFONO VERO (getUserMedia + Web Audio AnalyserNode), misura la voce
// sostenuta (volume × durata) e, appena il giocatore ha rappato abbastanza, chiama
// /freestyle/validate → la validazione si riflette sul server e sulla TV. Il
// riconoscimento vocale resta solo come scorciatoia opzionale dove esiste (non su iOS).
function FreestyleController({ payload, timeLeft, sessionId, playerId }: {
  payload: Record<string,unknown>; timeLeft: number | null; sessionId: string; playerId: string;
}) {
  const targetWord = String(payload.word ?? '').toLowerCase().trim();
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [validated, setValidated] = useState(false);
  const [wordHeard, setWordHeard] = useState(false);
  const [micError, setMicError] = useState('');

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const voiceMsRef = useRef<number>(0);      // ms cumulati di voce sostenuta sopra soglia
  const validatedRef = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const VOLUME_THRESHOLD = 20;     // su 100: soglia "sta rappando/parlando forte"
  const REQUIRED_VOICE_MS = 3000;  // voce sostenuta richiesta per validare la performance

  const sendValidation = useCallback(() => {
    if (validatedRef.current) return;
    validatedRef.current = true;
    setValidated(true);
    void fetch(`/api/home/sessions/${sessionId}/freestyle/validate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'include', body: JSON.stringify({ playerId }),
    }).catch(() => { /* lo stato autorevole arriva comunque via socket */ });
  }, [sessionId, playerId]);

  const stopMic = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => { /* già chiuso */ });
    ctxRef.current = null; analyserRef.current = null;
    try { recognitionRef.current?.stop?.(); } catch { /* noop */ }
    recognitionRef.current = null;
    setMicActive(false); setMicLevel(0);
  }, []);

  const startMic = useCallback(async () => {
    if (micActive) return;
    setMicError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      streamRef.current = stream; ctxRef.current = ctx; analyserRef.current = analyser;
      setMicActive(true);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      lastTsRef.current = performance.now();
      const tick = () => {
        analyser.getByteFrequencyData(buf);
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
        const level = Math.round((avg / 255) * 100);
        setMicLevel(level);
        const now = performance.now();
        const dt = now - lastTsRef.current; lastTsRef.current = now;
        if (level >= VOLUME_THRESHOLD) {
          voiceMsRef.current += dt;
          if (voiceMsRef.current >= REQUIRED_VOICE_MS) sendValidation();
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      // Scorciatoia OPZIONALE: dove esiste il riconoscimento vocale (NON su iPhone), se
      // sente la parola valida subito. Su iOS non c'è → non blocca nulla, resta la
      // validazione volume/durata come segnale PRIMARIO.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = window as any;
      const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
      if (SR) {
        try {
          const r = new SR();
          r.lang = 'it-IT'; r.continuous = true; r.interimResults = true;
          r.onresult = (ev: { resultIndex: number; results: { transcript: string }[][] }) => {
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              const t = (ev.results[i]![0]?.transcript ?? '').toLowerCase();
              if (targetWord && t.includes(targetWord)) { setWordHeard(true); sendValidation(); }
            }
          };
          r.onend = () => { try { r.start(); } catch { /* chiuso */ } };
          r.onerror = () => { /* ignora: il volume/durata basta */ };
          recognitionRef.current = r;
          r.start();
        } catch { /* SR non utilizzabile: va bene lo stesso */ }
      }
    } catch { setMicError('Microfono non disponibile — controlla i permessi'); }
  }, [micActive, targetWord, sendValidation]);

  useEffect(() => () => stopMic(), [stopMic]);
  // Reset a ogni nuova parola/round.
  useEffect(() => {
    validatedRef.current = false; voiceMsRef.current = 0;
    setValidated(false); setWordHeard(false);
  }, [targetWord, payload.roundIndex]);

  const micColor = micLevel > 60 ? '#22c55e' : micLevel > 30 ? '#eab308' : '#FB923C';
  const progressPct = Math.min(100, Math.round((voiceMsRef.current / REQUIRED_VOICE_MS) * 100));

  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <div className="text-6xl">🎙️</div>
      <div className="text-xl font-black text-white">FREESTYLE RAP</div>

      {/* Word chip — illuminates when validated */}
      <motion.div
        animate={validated ? { scale: [1, 1.15, 1], boxShadow: ['0 0 0px #FB923C', '0 0 40px #FB923C', '0 0 20px #FB923C'] } : {}}
        transition={{ duration: 0.5 }}
        className="rounded-2xl px-6 py-4 w-full"
        style={{
          background: validated ? 'rgba(74,222,128,0.22)' : 'rgba(251,146,60,0.12)',
          border: `2px solid ${validated ? '#4ade80' : 'rgba(251,146,60,0.45)'}`,
          boxShadow: validated ? '0 0 50px rgba(74,222,128,0.5)' : '0 0 30px rgba(251,146,60,0.2)',
        }}>
        <div className="text-xs font-black uppercase tracking-widest mb-2" style={{color:'rgba(251,146,60,0.8)'}}>LA PAROLA</div>
        <div className="text-4xl font-black" style={{color: validated ? '#4ade80' : '#FB923C'}}>
          {String(payload.word ?? '?')}
          {validated && <span className="ml-2 text-green-400">✓</span>}
        </div>
        {validated && (
          <div className="mt-1 text-xs font-bold text-green-400 animate-pulse">
            🎉 {wordHeard ? 'Parola riconosciuta!' : 'Freestyle validato!'}
          </div>
        )}
      </motion.div>

      {/* Timer */}
      {timeLeft !== null && (
        <div className="flex items-center gap-2 rounded-xl px-5 py-2"
          style={{background:'rgba(251,146,60,0.18)',border:'1px solid rgba(251,146,60,0.45)',color:'#FB923C'}}>
          <Timer className="h-4 w-4"/>
          <span className="text-2xl font-black tabular-nums">{timeLeft}s</span>
        </div>
      )}

      {/* Mic button + live level + validation progress */}
      {!micActive ? (
        <button onClick={() => void startMic()}
          className="flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-black"
          style={{background:'linear-gradient(135deg,#FB923C,#ea580c)',color:'#fff',boxShadow:'0 0 24px rgba(251,146,60,0.45)'}}>
          <Mic className="h-4 w-4"/> Attiva il microfono
        </button>
      ) : (
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between text-xs font-bold" style={{color:'#FB923C'}}>
            <span className="flex items-center gap-1"><Mic className="h-3 w-3"/> Microfono attivo</span>
            <span className="tabular-nums">{micLevel}%</span>
          </div>
          <div className="relative h-8 w-full overflow-hidden rounded-full bg-white/10">
            <motion.div className="absolute inset-y-0 left-0 rounded-full"
              animate={{ width: `${micLevel}%` }} transition={{ duration: 0.08 }}
              style={{ background: micColor, boxShadow: `0 0 12px ${micColor}80` }} />
            <div className="absolute inset-0 flex items-center justify-center text-xs font-black text-white">
              {validated ? '✓ Validato!' : micLevel > 40 ? '🔥 Dai tutto!' : '🎤 Rappa più forte!'}
            </div>
          </div>
          {/* Barra "quanto manca a validare" (voce sostenuta) */}
          {!validated && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{ width: `${progressPct}%`, background: '#4ade80' }} />
            </div>
          )}
          <button onClick={stopMic} className="text-xs text-white/30 hover:text-white/60 transition-colors mt-1">
            Disattiva mic
          </button>
        </div>
      )}
      {micError && <div className="text-xs text-red-400">{micError}</div>}

      <div className="text-sm text-white/60">Improvvisa un rap e di' la parola ad alta voce!</div>
    </div>
  );
}

// ── KaraokeLiveController (v3 — telefono) ─────────────────────────────────

const BASE_URL_JOIN = (import.meta.env.BASE_URL as string) ?? '/';
const homeFetch = (path: string, body?: unknown) =>
  fetch(`${BASE_URL_JOIN}api${path}`.replace(/\/\//g, '/'), {
    method: body !== undefined ? 'POST' : 'GET',
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

const KK_J = '#FB923C';

function KaraokeLiveController({ sessionId, playerId, nickname, avatarColor, initialState }: {
  sessionId: string; playerId: string; nickname: string; avatarColor: string;
  initialState: KaraokeHomeState;
}) {
  const { on } = useEventSocket(null);
  const [state, setState] = useState<KaraokeHomeState>(initialState);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YTSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [noKaraokeFound, setNoKaraokeFound] = useState(false);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  const [myBallot, setMyBallot] = useState<VotingBallot>({ intonazione: 0, presenza: 0, emozione: 0, originalita: 0 });
  const [voted, setVoted] = useState(false);
  const [reactionSent, setReactionSent] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState('');
  const [backstageReadyVideoId, setBackstageReadyVideoId] = useState<string | null>(null);
  const [changingBook, setChangingBook] = useState(false);
  // Dedication flow
  const [selectedVideo, setSelectedVideo] = useState<YTSearchResult | null>(null);
  const [dedicateeId, setDedicateeId] = useState<string | null>(null);
  const [dedicateeNick, setDedicateeNick] = useState<string | null>(null);
  const [dedicationStep, setDedicationStep] = useState<'confirm' | 'pick_player' | null>(null);

  useEffect(() => { setState(initialState); }, [initialState]);
  // FIX 2: Reset vote + ballot whenever a new performance starts (currentQueueItemId changes)
  useEffect(() => {
    setVoted(false);
    setMyBallot({ intonazione: 0, presenza: 0, emozione: 0, originalita: 0 });
  }, [state.currentQueueItemId]);
  // Sto eseguendo io ora? (per vibrare quando mi buzzano)
  const performingRef = useRef(false);
  useEffect(() => {
    const item = state.queue.find(q => q.id === state.currentQueueItemId);
    performingRef.current = !!item && item.playerId === playerId;
  }, [state, playerId]);

  useEffect(() => {
    const u1 = on<{ state: KaraokeHomeState }>('home:karaoke_state', ({ state: s }) => {
      setState(s);
      if (s.karaokePhase !== 'voting') { setVoted(false); }
    });
    const u2 = on<{ nextVideoId: string; status: string }>('home:karaoke_backstage_update', ({ nextVideoId, status }) => {
      if (status === 'ready') setBackstageReadyVideoId(nextVideoId);
      else setBackstageReadyVideoId(null);
    });
    // BUZZ: se stai eseguendo e qualcuno ti buzza, il telefono VIBRA.
    const u3 = on<{ sessionId: string }>('home:freestyle_taboo', () => {
      if (performingRef.current) { try { navigator.vibrate?.([140, 70, 140]); } catch { /* no vibrate */ } }
    });
    return () => { u1(); u2(); u3(); };
  }, [on]);

  useEffect(() => {
    const tick = () => setRemaining(remainingSessionSeconds(state));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [state.sessionEndAt]);

  const post = useCallback(async (path: string, body?: unknown) => {
    const r = await homeFetch(`/home/sessions/${sessionId}${path}`, body ?? {});
    if (!r.ok) {
      const d = await r.json().catch(() => ({})) as { error?: string };
      setError(d.error ?? 'Errore imprevisto');
      setTimeout(() => setError(''), 3000);
    }
  }, [sessionId]);

  // ── Freestyle: il MIC del rapper valida le parole dette DENTRO le frasi ───────
  // Regola (Andrea): se le parole le dici una dietro l'altra (elencate) NON valgono
  // → errore a schermo + vibrazione. Dentro una frase (con altre parole intorno) → valida.
  const [micError, setMicError] = useState('');
  const battleRef = useRef(state.currentBattle);
  useEffect(() => { battleRef.current = state.currentBattle; }, [state.currentBattle]);
  const amRapperBattling = state.freestylePhase === 'battling'
    && state.currentBattle?.playerId === playerId
    && !(state.currentBattle?.battleLocked ?? false);
  const battleId = `${state.currentBattle?.playerId ?? ''}:${state.currentBattle?.startedAt ?? ''}`;
  // Il riconoscimento vocale (che identifica QUALE parola) esiste solo su Chrome/Android,
  // NON su iPhone (tutti i browser iOS sono WebKit senza SpeechRecognition). Prima, su
  // iPhone, l'effetto usciva subito e il microfono del rapper NON si accendeva mai →
  // Andrea "non valida accendendo il microfono". Teniamo traccia della disponibilità per
  // mostrare testo onesto e, in ogni caso, accendiamo un microfono VERO col misuratore.
  const hasBattleSR = typeof window !== 'undefined' && !!(
    (window as unknown as Record<string, unknown>).SpeechRecognition
    ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  );
  const [battleMicLevel, setBattleMicLevel] = useState(0);
  const [battleMicOn, setBattleMicOn] = useState(false);
  // Microfono VERO (getUserMedia + Web Audio) mentre il rapper è sul palco: dà il
  // misuratore di livello su OGNI telefono (iPhone compresi), così "il mic si attiva"
  // davvero. Dove c'è SR la spunta delle parole resta automatica (effetto sotto);
  // dove non c'è, le parole le confermano gli spettatori (tap) — testo onesto in UI.
  useEffect(() => {
    if (!amRapperBattling) { setBattleMicOn(false); setBattleMicLevel(0); return; }
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0; let cancelled = false;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        setBattleMicOn(true);
        const tick = () => {
          analyser.getByteFrequencyData(buf);
          const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
          setBattleMicLevel(Math.round((avg / 255) * 100));
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch { /* permesso negato: resta la conferma del pubblico */ }
    })();
    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      stream?.getTracks().forEach(t => t.stop());
      void ctx?.close().catch(() => { /* già chiuso */ });
      setBattleMicOn(false); setBattleMicLevel(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amRapperBattling, battleId]);
  useEffect(() => {
    if (!amRapperBattling) return;
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition
      ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) return; // niente riconoscimento vocale → resta la validazione del pubblico
    const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SR as any)();
    rec.lang = 'it-IT'; rec.continuous = true; rec.interimResults = true;
    let stopped = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const battle = battleRef.current; if (!battle) return;
      const text = Array.from(e.results).map((r: { [k: number]: { transcript?: string } }) => r[0]?.transcript ?? '').join(' ');
      const tokens = text.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
      const byNorm = new Map(battle.words.map(w => [norm(w.word), w]));
      const isTargetTok = (t: string) => byNorm.has(t);
      let listed = false;
      for (let i = 0; i < tokens.length; i++) {
        const w = byNorm.get(tokens[i]!);
        if (!w || w.validated) continue;
        const prevT = i > 0 && isTargetTok(tokens[i - 1]!);
        const nextT = i < tokens.length - 1 && isTargetTok(tokens[i + 1]!);
        if (prevT || nextT) { listed = true; continue; } // elencata → non vale
        void post('/freestyle/word-mic', { playerId, wordId: w.id }); // dentro la frase → valida
      }
      if (listed) {
        setMicError('🚫 Dì le parole DENTRO le frasi, non una dietro l\'altra!');
        try { navigator.vibrate?.([200, 80, 200]); } catch { /* no vibrate */ }
        setTimeout(() => setMicError(''), 2500);
      }
    };
    rec.onend = () => { if (!stopped) { try { rec.start(); } catch { /* ignore */ } } };
    try { rec.start(); } catch { /* ignore */ }
    return () => { stopped = true; try { rec.onend = null; rec.stop(); } catch { /* ignore */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amRapperBattling, battleId, playerId, post]);

  const doSearch = useCallback(async () => {
    const rawInput = searchQuery.trim();
    if (!rawInput) return;
    setSearching(true);
    setNoKaraokeFound(false);
    setSearchWarning(null);
    try {
      const r = await homeFetch(`/home/sessions/${sessionId}/karaoke/search`, { query: rawInput });
      const d = await r.json() as
        | { ok: true;  results: YTSearchResult[]; noKaraokeFound: boolean; warning?: string | null; mock?: boolean; youtubeQuery: string }
        | { ok: false; error: string; youtubeQuery: string; status?: number; code?: number; message?: string };

      if (!d.ok) {
        // Surface the real YouTube error to the user (temporarily, for diagnosis)
        const msg =
          d.error === "youtube_api_error"    ? `Errore YouTube ${d.status ?? ''}: ${d.message ?? 'API error'}` :
          d.error === "youtube_zero_results" ? `YouTube ha restituito 0 risultati per: ${d.youtubeQuery}` :
                                               `Errore ricerca: ${d.message ?? d.error}`;
        setSearchWarning(msg);
        setNoKaraokeFound(true);
        console.warn(`[KARAOKE_SEARCH] error=${d.error} | youtubeQuery="${d.youtubeQuery}" | status=${(d as {status?:number}).status ?? '-'} | message=${(d as {message?:string}).message ?? '-'}`);
        return;
      }

      const results = d.results ?? [];
      setSearchResults(results);
      setNoKaraokeFound(d.noKaraokeFound ?? results.length === 0);
      setSearchWarning(results.length > 0 ? (d.warning ?? null) : null);
      _log(`[KARAOKE_SEARCH] ok | youtubeQuery="${d.youtubeQuery}" | mock=${d.mock ?? false} | results=${results.length} | noKaraokeFound=${d.noKaraokeFound} | warning=${d.warning ?? null} | first="${results[0]?.title ?? 'none'}" (${results[0]?.videoId ?? 'none'})`);
    } finally { setSearching(false); }
  }, [searchQuery, sessionId]);

  const doBook = useCallback(async (
    video: YTSearchResult,
    dedId: string | null,
    dedNick: string | null,
  ) => {
    setBooking(true);
    try {
      await post('/karaoke/book-song', {
        playerId, nickname, avatarColor,
        videoId: video.videoId, title: video.title, channel: video.channel,
        thumbnailUrl: video.thumbnailUrl, durationSeconds: video.durationSeconds,
        dedicationTargetPlayerId: dedId ?? null,
        dedicationTargetNickname: dedNick ?? null,
      });
      setSearchResults([]);
      setSearchQuery('');
      setNoKaraokeFound(false);
      setSearchWarning(null);
      setSelectedVideo(null);
      setDedicationStep(null);
      setDedicateeId(null);
      setDedicateeNick(null);
    } finally { setBooking(false); }
  }, [post, playerId, nickname, avatarColor]);

  const doChangeBook = useCallback(async (video: YTSearchResult) => {
    setBooking(true);
    try {
      await post('/karaoke/change-song', {
        playerId, nickname, avatarColor,
        videoId: video.videoId, title: video.title, channel: video.channel,
        thumbnailUrl: video.thumbnailUrl, durationSeconds: video.durationSeconds,
      });
      setSearchResults([]);
      setSearchQuery('');
      setNoKaraokeFound(false);
      setSearchWarning(null);
      setChangingBook(false);
    } finally { setBooking(false); }
  }, [post, playerId, nickname, avatarColor]);

  const doCancel = useCallback(async () => {
    await post('/karaoke/cancel-song', { playerId });
    setSearchResults([]);
    setSearchQuery('');
    setChangingBook(false);
  }, [post, playerId]);

  const sendReaction = useCallback(async (emoji: string) => {
    setReactionSent(emoji);
    setTimeout(() => setReactionSent(''), 1500);
    await post('/karaoke/react', { emoji });
  }, [post]);

  const submitVote = useCallback(async () => {
    await post('/karaoke/vote', { voterId: playerId, ballot: myBallot });
    setVoted(true);
  }, [post, playerId, myBallot]);

  const s = state;
  const myQueueItem = getPlayerQueueItem(s, playerId);
  const isCurrentSinger = s.currentQueueItemId !== null &&
    s.queue.find(q => q.id === s.currentQueueItemId)?.playerId === playerId;
  // Hoisted — used across playing / voting / queue_open phases
  const waitingQueue = s.queue.filter(q => q.status === 'queued');
  const myPos = myQueueItem ? waitingQueue.findIndex(q => q.id === myQueueItem.id) + 1 : -1;
  const canBook = canQueueAnyMore(s);
  const waitLabel = waitEstimateLabel(s);

  // ── Modo MISTO: anche sulla schermata karaoke il telefono può prenotare il
  // freestyle (prima il pulsante compariva solo in modo freestyle puro). ──────
  const mioFreestyle = (s.freestyleBookings ?? []).filter(b => b.status === 'waiting');
  const miaPosFreestyle = mioFreestyle.findIndex(b => b.playerId === playerId) + 1;
  const barraMista = s.subMode === 'mixed' && s.freestylePhase === 'idle' && !isCurrentSinger ? (
    <div className="fixed bottom-3 left-3 right-3 z-40">
      {miaPosFreestyle > 0 ? (
        <div className="rounded-2xl px-4 py-3 text-center text-sm font-black text-amber-300"
          style={{ background: '#1f1608ee', border: '1px solid #f59e0b55' }}>
          🎙️ Sei in coda freestyle · posizione {miaPosFreestyle}
        </div>
      ) : (
        <button onClick={() => void post('/freestyle/book', { playerId, nickname, avatarColor })}
          className="w-full rounded-2xl py-3 font-black text-black"
          style={{ background: 'linear-gradient(135deg,#f59e0b,#d97706)', boxShadow: '0 0 20px #f59e0b55' }}>
          🎙️ Voglio rappare (freestyle)
        </button>
      )}
    </div>
  ) : null;

  const corpo = (() => {
    // ── Waiting for mode selection ──────────────────────────────────────────
    if (s.subMode === 'mode_select') {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-4">
          <div className="text-4xl">🎤</div>
          <div className="text-xl font-black text-white">Karaoke Live</div>
          <div className="text-sm text-white/50">Aspetta che l'host scelga la modalità…</div>
        </div>
      );
    }

    // ── Freestyle controller ────────────────────────────────────────────────
    if (s.subMode === 'freestyle' || s.freestylePhase === 'battling' || s.freestylePhase === 'booking') {
      // Solo la prenotazione ANCORA IN ATTESA: con quella già "completed" il rapper
      // vedeva "Posizione: 0" e nessun pulsante, e non poteva più riprenotarsi.
      const myBooking = s.freestyleBookings.find(b => b.playerId === playerId && b.status === 'waiting');
      const battle = s.currentBattle;
      const isRapper = battle?.playerId === playerId;

      if (s.freestylePhase === 'battling' && battle) {
        const confirmedCount = battle.words.filter(w => w.validated).length;
        const liveScore = confirmedCount * 20;

        if (isRapper) {
          return (
            <div className="flex flex-col h-full gap-4 px-4 py-5">
              <div className="text-center shrink-0">
                <div className="text-xs font-black uppercase tracking-widest text-amber-400 mb-1">🎙️ Sei sul palco!</div>
                <div className="text-xs text-white/40">
                  {hasBattleSR
                    ? <>Rappa le parole <b className="text-white/70">dentro le frasi</b> — il mic le spunta da solo</>
                    : <>Rappa le parole <b className="text-white/70">dentro le frasi</b> — il pubblico le conferma</>}
                </div>
              </div>
              {/* Misuratore microfono REALE: prova che il mic è acceso su ogni telefono. */}
              <div className="shrink-0 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-amber-400/80">
                  <span className="flex items-center gap-1"><Mic className="h-3 w-3"/> {battleMicOn ? 'Microfono attivo' : 'Attivazione microfono…'}</span>
                  <span className="tabular-nums">{battleMicLevel}%</span>
                </div>
                <div className="relative h-5 w-full overflow-hidden rounded-full bg-white/10">
                  <motion.div className="absolute inset-y-0 left-0 rounded-full"
                    animate={{ width: `${battleMicLevel}%` }} transition={{ duration: 0.08 }}
                    style={{ background: battleMicLevel > 60 ? '#22c55e' : battleMicLevel > 30 ? '#eab308' : '#F59E0B' }} />
                </div>
              </div>
              {micError && (
                <div className="shrink-0 rounded-xl px-3 py-2 text-center text-sm font-black"
                  style={{ background: 'rgba(239,68,68,0.18)', border: '1px solid rgba(239,68,68,0.5)', color: '#fca5a5' }}>
                  {micError}
                </div>
              )}
              <div className="flex-1 grid grid-cols-3 gap-2 content-center">
                {battle.words.map(w => (
                  <div key={w.id}
                    className="rounded-xl px-2 py-2 text-center text-xs font-black"
                    style={{
                      background: w.validated ? '#22c55e18' : 'rgba(255,255,255,0.04)',
                      border: `1.5px solid ${w.validated ? '#22c55e' : 'rgba(255,255,255,0.08)'}`,
                      color: w.validated ? '#4ade80' : 'rgba(255,255,255,0.4)',
                    }}>
                    {w.validated && '✅ '}{w.word}
                  </div>
                ))}
              </div>
              <div className="shrink-0 text-center">
                <div className="text-3xl font-black tabular-nums text-amber-400">{liveScore} pt</div>
                <div className="text-xs text-white/30">{confirmedCount} / {battle.words.length} parole</div>
              </div>
            </div>
          );
        }

        // Spectator: tap words to confirm you heard them
        return (
          <div className="flex flex-col h-full gap-3 px-4 py-5">
            <div className="text-center shrink-0">
              <div className="text-sm text-white/60">
                <span className="text-amber-400 font-bold">{battle.nickname}</span> sta rappando…
              </div>
              <div className="text-xs text-white/30 mt-1">Tocca le parole che senti pronunciare!</div>
            </div>
            <div className="flex-1 grid grid-cols-3 gap-2 content-center">
              {battle.words.map(w => {
                const iAlreadyTapped = w.validatedBy.includes(playerId);
                const isConfirmed = w.validated;
                const isLocked = battle.battleLocked ?? false;
                return (
                  <motion.button key={w.id}
                    whileTap={!isConfirmed && !iAlreadyTapped && !isLocked ? { scale: 0.91 } : {}}
                    disabled={isConfirmed || iAlreadyTapped || isLocked}
                    onClick={() => {
                      if (!isConfirmed && !iAlreadyTapped && !isLocked) {
                        void post('/freestyle/word-tap', { playerId, wordId: w.id });
                      }
                    }}
                    className="rounded-xl px-2 py-3 text-center text-xs font-black transition-all"
                    style={{
                      background: isConfirmed ? '#22c55e18' : iAlreadyTapped ? '#f59e0b20' : 'rgba(255,255,255,0.06)',
                      border: `2px solid ${isConfirmed ? '#22c55e' : iAlreadyTapped ? '#f59e0b88' : 'rgba(255,255,255,0.1)'}`,
                      color: isConfirmed ? '#4ade80' : iAlreadyTapped ? '#f59e0b' : 'rgba(255,255,255,0.7)',
                      opacity: isLocked && !isConfirmed ? 0.4 : 1,
                    }}>
                    {isConfirmed ? '✅ ' : iAlreadyTapped ? '👆 ' : ''}{w.word}
                  </motion.button>
                );
              })}
            </div>
            <div className="shrink-0 text-center">
              <div className="text-sm text-white/40">
                {confirmedCount} / {battle.words.length} confermate ·{' '}
                <span style={{ color: '#F59E0B' }}>{liveScore} pt</span>
              </div>
            </div>
            {/* TABOO: chiunque può segnalare → bip aspro sulla TV */}
            <button
              onClick={() => { try { getSocket().emit('home:freestyle_taboo', { sessionId }); } catch { /* ignore */ } }}
              disabled={battle.battleLocked ?? false}
              className="shrink-0 rounded-2xl px-6 py-3.5 text-lg font-black text-white disabled:opacity-40"
              style={{ background: 'linear-gradient(135deg,#ef4444,#b91c1c)', boxShadow: '0 0 24px rgba(239,68,68,0.4)' }}>
              🚫 TABOO!
            </button>
          </div>
        );
      }

      // Booking phase
      return (
        <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-4">
          <div className="text-4xl">🎙️</div>
          <div className="text-xl font-black text-white">Freestyle Battle</div>
          {myBooking ? (
            <div className="rounded-2xl p-4 w-full" style={{ background: '#f59e0b15', border: '2px solid #f59e0b44' }}>
              <div className="text-sm text-white/50 mb-1">Sei in coda!</div>
              <div className="text-lg font-black text-amber-400">
                Posizione: {s.freestyleBookings.filter(b => b.status === 'waiting').findIndex(b => b.playerId === playerId) + 1}
              </div>
            </div>
          ) : (
            <button onClick={() => void post('/freestyle/book', { playerId, nickname, avatarColor })}
              className="w-full rounded-3xl py-5 text-xl font-black"
              style={{ background: 'linear-gradient(135deg,#f59e0b,#d97706)', boxShadow: '0 0 30px #f59e0b55' }}>
              🎙️ Voglio rappare!
            </button>
          )}
        </div>
      );
    }

    // ── Duration select ─────────────────────────────────────────────────────
    if (s.karaokePhase === 'duration_select') {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-4">
          <div className="text-4xl">🎤</div>
          <div className="text-xl font-black text-white">Karaoke Live</div>
          <div className="text-sm text-white/50">L'host sta scegliendo la durata della serata…</div>
        </div>
      );
    }

    // ── Is current singer ───────────────────────────────────────────────────
    if (isCurrentSinger && (s.karaokePhase === 'playing' || s.karaokePhase === 'voting')) {
      const item = s.queue.find(q => q.id === s.currentQueueItemId);
      return (
        <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-4">
          <motion.div animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: IS_LOW_POWER ? 0 : Infinity, duration: 1.5 }}>
            <div className="text-7xl">🎤</div>
          </motion.div>
          <div className="text-display text-3xl font-black" style={{ color: KK_J }}>Sei sul palco!</div>
          {item && <div className="text-white/60 font-bold">{item.title}</div>}
          {s.karaokePhase === 'voting' && <div className="text-sm text-white/40">Gli altri stanno votando la tua esibizione…</div>}
        </div>
      );
    }

    // ── Dedication/booking confirmation — intercepts any non-singer phase ────
    if (selectedVideo && dedicationStep) {
      const connectedPlayers = s.players.filter(p => p.id !== playerId);
      if (dedicationStep === 'pick_player') {
        return (
          <div className="flex flex-col gap-4 px-4 py-6 h-full">
            <button onClick={() => setDedicationStep('confirm')}
              className="self-start text-xs text-white/40 flex items-center gap-1">
              ← Indietro
            </button>
            <div className="text-display text-lg font-black text-white text-center">A chi dedichi il brano?</div>
            <div className="text-sm text-white/40 text-center truncate">🎵 {selectedVideo.title}</div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {connectedPlayers.map(p => (
                <button key={p.id} onClick={() => { setDedicateeId(p.id); setDedicateeNick(p.nickname); setDedicationStep('confirm'); }}
                  className="w-full rounded-2xl p-4 flex items-center gap-3 text-left transition-all"
                  style={{
                    background: dedicateeId === p.id ? `${KK_J}25` : 'rgba(255,255,255,0.05)',
                    border: `2px solid ${dedicateeId === p.id ? KK_J : 'rgba(255,255,255,0.1)'}`,
                  }}>
                  <div className="h-10 w-10 rounded-full flex items-center justify-center text-base font-black text-black shrink-0"
                    style={{ background: p.avatarColor }}>{p.nickname[0]?.toUpperCase()}</div>
                  <span className="font-bold text-white">{p.nickname}</span>
                  {dedicateeId === p.id && <span className="ml-auto text-xl">❤️</span>}
                </button>
              ))}
              {connectedPlayers.length === 0 && (
                <div className="text-center text-white/30 text-sm py-8">Nessun altro giocatore collegato</div>
              )}
            </div>
          </div>
        );
      }
      return (
        <div className="flex flex-col gap-5 px-4 py-6 h-full">
          <button onClick={() => { setSelectedVideo(null); setDedicationStep(null); setDedicateeId(null); setDedicateeNick(null); }}
            className="self-start text-xs text-white/40 flex items-center gap-1">
            ← Torna alla ricerca
          </button>
          <div className="rounded-3xl p-4 flex items-center gap-3"
            style={{ background: `${KK_J}18`, border: `2px solid ${KK_J}55` }}>
            <img src={selectedVideo.thumbnailUrl} alt={selectedVideo.title} className="h-14 w-20 rounded-xl object-cover shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-black text-white leading-tight line-clamp-2">{selectedVideo.title}</div>
              <div className="text-xs text-white/40 mt-0.5">{selectedVideo.channel} • {selectedVideo.durationFormatted}</div>
            </div>
          </div>
          {dedicateeNick ? (
            <div className="rounded-2xl p-4 text-center" style={{ background: 'rgba(239,68,68,0.1)', border: '1.5px solid rgba(239,68,68,0.35)' }}>
              <div className="text-sm text-white/60 mb-1">Dedica selezionata</div>
              <div className="text-lg font-black text-white">❤️ {dedicateeNick}</div>
              <button onClick={() => { setDedicateeId(null); setDedicateeNick(null); }}
                className="mt-2 text-xs text-red-400/60 underline">Rimuovi dedica</button>
            </div>
          ) : (
            <div className="rounded-2xl p-4 text-center" style={{ background: 'rgba(255,255,255,0.04)', border: '1.5px solid rgba(255,255,255,0.12)' }}>
              <div className="text-sm text-white/40 mb-3">Vuoi dedicare questo brano a qualcuno?</div>
              <button onClick={() => setDedicationStep('pick_player')}
                className="w-full rounded-2xl py-3 font-black mb-2"
                style={{ background: `${KK_J}20`, border: `1.5px solid ${KK_J}50`, color: KK_J }}>
                ❤️ Dedica il brano
              </button>
            </div>
          )}
          {error && <div className="text-sm text-red-400 text-center rounded-xl p-2 bg-red-500/10">{error}</div>}
          <button onClick={() => void doBook(selectedVideo, dedicateeId, dedicateeNick)}
            disabled={booking}
            className="mt-auto rounded-3xl py-5 text-xl font-black disabled:opacity-40"
            style={{ background: `linear-gradient(135deg,${KK_J},#ea580c)`, boxShadow: `0 0 30px ${KK_J}55` }}>
            {booking ? <Loader2 className="h-5 w-5 animate-spin inline" /> : '🎤 Conferma prenotazione'}
          </button>
        </div>
      );
    }

    // ── Voting phase ────────────────────────────────────────────────────────
    if (s.karaokePhase === 'voting') {
      const cats = ['intonazione', 'presenza', 'emozione', 'originalita'] as const;
      const labels: Record<string, string> = { intonazione: 'Intonazione', presenza: 'Presenza', emozione: 'Emozione', originalita: 'Originalità' };
      // FIX 5: disable vote UI after timer expires
      const votingExpired = !!(s.voteCloseAt && Date.now() > new Date(s.voteCloseAt).getTime());
      if (voted || votingExpired) {
        return (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-4">
            <div className="text-5xl">{votingExpired && !voted ? '⏰' : '⭐'}</div>
            <div className={`text-xl font-black ${votingExpired && !voted ? 'text-amber-400' : 'text-green-400'}`}>
              {votingExpired && !voted ? 'Votazione chiusa' : 'Voto inviato!'}
            </div>
            <div className="text-sm text-white/40">Aspetta i risultati…</div>
            {/* Booking strip — still visible after voting */}
            {myQueueItem ? (
              <div className="w-full rounded-xl px-3 py-2 flex items-center gap-2 mt-2"
                style={{ background: `${KK_J}12`, border: `1px solid ${KK_J}28` }}>
                <span className="text-sm">🎤</span>
                <span className="flex-1 text-xs font-bold text-white truncate text-left">{myQueueItem.title}</span>
                {myPos > 0 && <span className="text-xs font-black shrink-0" style={{ color: KK_J }}>#{myPos}</span>}
              </div>
            ) : canBook ? (
              <div className="w-full flex gap-2 mt-2">
                <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && void doSearch()}
                  placeholder="Prenota prossimo brano…"
                  className="flex-1 rounded-xl px-3 py-2.5 text-white bg-white/08 border border-white/15 text-sm outline-none focus:border-orange-400/60"
                  style={{fontSize:16}}
                />
                <button onClick={() => void doSearch()} disabled={searching}
                  className="rounded-xl px-3 py-2.5 font-black text-sm"
                  style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                  {searching ? <Loader2 className="h-3 w-3 animate-spin" /> : '🔍'}
                </button>
              </div>
            ) : null}
          </div>
        );
      }
      return (
        <div className="flex flex-col gap-4 px-4 py-6 h-full overflow-y-auto">
          <div className="text-display text-xl font-black text-white text-center">Vota l'esibizione!</div>
          {cats.map(cat => (
            <div key={cat}>
              <div className="text-xs font-black uppercase tracking-widest mb-1" style={{ color: `${KK_J}aa` }}>{labels[cat]}</div>
              <div className="flex gap-2">
                {[1,2,3,4,5].map(n => (
                  <button key={n} onClick={() => setMyBallot(b => ({ ...b, [cat]: n }))}
                    className="flex-1 rounded-xl py-3 font-black transition-all"
                    style={{
                      background: (myBallot[cat] as number) >= n ? `${KK_J}30` : 'rgba(255,255,255,0.06)',
                      border: `2px solid ${(myBallot[cat] as number) >= n ? KK_J : 'rgba(255,255,255,0.12)'}`,
                      color: (myBallot[cat] as number) >= n ? KK_J : 'rgba(255,255,255,0.4)',
                      fontSize: '1.25rem',
                    }}>
                    ★
                  </button>
                ))}
              </div>
            </div>
          ))}
          <button onClick={() => void submitVote()}
            disabled={cats.some(c => myBallot[c] === 0)}
            className="rounded-3xl py-5 text-xl font-black disabled:opacity-40"
            style={{ background: `linear-gradient(135deg,${KK_J},#ea580c)`, boxShadow: `0 0 30px ${KK_J}55` }}>
            ⭐ Invia voto
          </button>
          {/* Booking strip below vote button */}
          {myQueueItem ? (
            <div className="shrink-0 rounded-xl px-3 py-2 flex items-center gap-2"
              style={{ background: `${KK_J}12`, border: `1px solid ${KK_J}28` }}>
              <span className="text-sm">🎤</span>
              <span className="flex-1 text-xs font-bold text-white truncate">{myQueueItem.title}</span>
              {myPos > 0 && <span className="text-xs font-black shrink-0" style={{ color: KK_J }}>#{myPos}</span>}
            </div>
          ) : canBook ? (
            <div className="shrink-0 flex gap-2">
              <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && void doSearch()}
                placeholder="Prenota prossimo brano…"
                className="flex-1 rounded-xl px-3 py-2.5 text-white bg-white/08 border border-white/15 text-sm outline-none focus:border-orange-400/60"
                style={{fontSize:16}}
              />
              <button onClick={() => void doSearch()} disabled={searching}
                className="rounded-xl px-3 py-2.5 font-black text-sm"
                style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                {searching ? <Loader2 className="h-3 w-3 animate-spin" /> : '🔍'}
              </button>
            </div>
          ) : null}
        </div>
      );
    }

    // ── Playing phase (public) — reactions + persistent booking strip ────────
    if (s.karaokePhase === 'playing') {
      const currentItem = s.queue.find(q => q.id === s.currentQueueItemId);
      return (
        <div className="flex flex-col h-full gap-3 px-4 py-4">
          {/* TOP: current singer info */}
          {currentItem && (
            <div className="shrink-0 flex items-center gap-3 rounded-2xl px-4 py-3"
              style={{ background: `${KK_J}18`, border: `1.5px solid ${KK_J}35` }}>
              <div className="h-9 w-9 rounded-full flex items-center justify-center text-sm font-black text-black shrink-0"
                style={{ background: currentItem.avatarColor }}>{currentItem.nickname[0]?.toUpperCase()}</div>
              <div className="flex-1 min-w-0">
                <div className="text-xs text-white/40">Sta cantando</div>
                <div className="text-sm font-bold text-white truncate">{currentItem.title}</div>
                <div className="text-xs font-bold truncate" style={{ color: `${KK_J}cc` }}>{currentItem.nickname}</div>
              </div>
              {reactionSent && <div className="text-2xl shrink-0">{reactionSent}</div>}
            </div>
          )}
          {/* MIDDLE: emoji reactions */}
          <div className="flex-1 flex flex-col justify-center gap-2">
            <div className="grid grid-cols-4 gap-3 w-full">
              {ALL_REACTIONS.map(emoji => (
                <motion.button key={emoji} whileTap={{ scale: 0.85 }}
                  onClick={() => void sendReaction(emoji)}
                  className="rounded-2xl py-4 text-3xl text-center transition-all"
                  style={{
                    background: reactionSent === emoji ? `${KK_J}30` : 'rgba(255,255,255,0.07)',
                    border: `2px solid ${reactionSent === emoji ? KK_J : 'rgba(255,255,255,0.12)'}`,
                  }}>
                  {emoji}
                </motion.button>
              ))}
            </div>
            <div className="text-xs text-white/30 text-center">Reagisci all'esibizione in tempo reale!</div>
          </div>
          {/* BOTTOM: booking strip — always visible */}
          {myQueueItem ? (
            <div className="shrink-0 rounded-2xl px-4 py-3 flex items-center gap-3"
              style={{ background: myQueueItem.videoId === backstageReadyVideoId
                ? 'rgba(34,197,94,0.1)'
                : `${KK_J}12`,
                border: myQueueItem.videoId === backstageReadyVideoId
                ? '1px solid rgba(34,197,94,0.4)'
                : `1px solid ${KK_J}30` }}>
              <div className="text-base shrink-0">🎤</div>
              <div className="flex-1 min-w-0">
                <div className="text-[11px] flex items-center gap-1"
                  style={{ color: myQueueItem.videoId === backstageReadyVideoId ? '#4ade80' : 'rgba(255,255,255,0.4)' }}>
                  {myQueueItem.videoId === backstageReadyVideoId ? '🟢 Il tuo brano è pronto!' : 'Sei in coda'}
                </div>
                <div className="text-sm font-bold text-white truncate">{myQueueItem.title}</div>
              </div>
              {myPos > 0 && <div className="shrink-0 text-sm font-black" style={{ color: KK_J }}>#{myPos}</div>}
            </div>
          ) : canBook ? (
            <div className="shrink-0 space-y-2">
              <div className="flex gap-2">
                <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && void doSearch()}
                  placeholder="Prenota il prossimo brano…"
                  className="flex-1 rounded-2xl px-4 py-3 text-white bg-white/08 border border-white/15 text-sm outline-none focus:border-orange-400/60"
                  style={{fontSize:16}}
                />
                <button onClick={() => void doSearch()} disabled={searching}
                  className="rounded-2xl px-4 py-3 font-black"
                  style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : '🔍'}
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {searchResults.map(r => (
                    <div key={r.videoId} className="rounded-xl p-2 flex items-center gap-2"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <img src={r.thumbnailUrl} alt={r.title} className="h-9 w-14 rounded object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-white leading-tight line-clamp-2">{r.title}</div>
                        <div className="text-[10px] text-white/40">{r.durationFormatted}</div>
                      </div>
                      <button onClick={() => { setSelectedVideo(r); setDedicateeId(null); setDedicateeNick(null); setDedicationStep('confirm'); }}
                        className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-black"
                        style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                        ➕
                      </button>
                    </div>
                  ))}
                  {noKaraokeFound && !searching && (
                    <div className="text-[11px] text-amber-400/70 text-center">🎤 Nessun risultato — riprova</div>
                  )}
                  {searchWarning && !searching && (
                    <div className="text-[11px] text-amber-300/60 text-center">⚠️ {searchWarning}</div>
                  )}
                </div>
              )}
              {searchResults.length === 0 && !searching && (noKaraokeFound || searchWarning) && (
                <div className="text-xs text-amber-400/70 text-center">
                  {noKaraokeFound ? '🎤 Nessun risultato — riprova' : `⚠️ ${searchWarning ?? ''}`}
                </div>
              )}
            </div>
          ) : (
            <div className="shrink-0 text-center text-xs text-white/25 py-2">Coda al completo per questa sessione</div>
          )}
        </div>
      );
    }

    // ── Queue open — search & book ───────────────────────────────────────────
    if (s.karaokePhase === 'queue_open') {
      if (myQueueItem) {
        return (
          <div className="flex flex-col gap-4 px-4 py-6 h-full">
            {/* Booking card */}
            <div className="rounded-3xl p-5 text-center shrink-0" style={{ background: `${KK_J}15`, border: `2px solid ${KK_J}55` }}>
              <div className="text-xs font-black uppercase tracking-widest mb-1" style={{ color: `${KK_J}aa` }}>🎤 Sei già in coda</div>
              <div className="text-lg font-black text-white mb-1">{myQueueItem.title}</div>
              <div className="text-sm text-white/40">{myQueueItem.channel}</div>
              {myPos > 0 && <div className="mt-2 text-xl font-black" style={{ color: KK_J }}>#{myPos} in coda</div>}
              {myQueueItem.estimatedStartAt && (
                <div className="text-xs text-white/30 mt-1">
                  ~{new Date(myQueueItem.estimatedStartAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>

            {/* Action buttons */}
            {!changingBook ? (
              <div className="flex gap-3 shrink-0">
                <button onClick={() => { setChangingBook(true); setSearchResults([]); setSearchQuery(''); }}
                  className="flex-1 rounded-2xl py-3 text-sm font-black"
                  style={{ background: `${KK_J}20`, border: `1.5px solid ${KK_J}50`, color: KK_J }}>
                  🔄 Modifica brano
                </button>
                <button onClick={() => void doCancel()}
                  className="flex-1 rounded-2xl py-3 text-sm font-black text-red-400"
                  style={{ background: 'rgba(239,68,68,0.10)', border: '1.5px solid rgba(239,68,68,0.30)' }}>
                  ✕ Annulla
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => { setChangingBook(false); setSearchResults([]); setSearchQuery(''); }}
                    className="rounded-xl px-3 py-2 text-xs font-black text-white/50"
                    style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)' }}>
                    ← Indietro
                  </button>
                  <div className="text-xs font-black uppercase tracking-widest text-white/30">Cerca un nuovo brano</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && void doSearch()}
                    placeholder="Cerca su YouTube…"
                    className="flex-1 rounded-2xl px-4 py-3 text-white bg-white/08 border border-white/15 text-sm outline-none focus:border-orange-400/60"
                    style={{fontSize:16}}
                  />
                  <button onClick={() => void doSearch()} disabled={searching}
                    className="rounded-2xl px-4 py-3 font-black"
                    style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                    {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : '🔍'}
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2">
                  {searchResults.map(r => (
                    <div key={r.videoId} className="rounded-2xl p-3 flex items-center gap-3"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <img src={r.thumbnailUrl} alt={r.title} className="h-12 w-20 rounded-lg object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-white leading-tight line-clamp-2">{r.title}</div>
                        <div className="text-xs text-white/40">{r.channel} • {r.durationFormatted}</div>
                      </div>
                      <button onClick={() => void doChangeBook(r)} disabled={booking}
                        className="shrink-0 rounded-xl px-3 py-2 text-xs font-black"
                        style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                        {booking ? <Loader2 className="h-3 w-3 animate-spin" /> : '↩️'}
                      </button>
                    </div>
                  ))}
                  {noKaraokeFound && !searching && (
                    <div className="rounded-2xl p-4 text-center text-sm text-amber-400/80" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)' }}>
                      🎤 Nessuna base karaoke trovata — prova a scrivere titolo + artista
                    </div>
                  )}
                  {searchWarning && !searching && searchResults.length > 0 && (
                    <div className="rounded-xl px-3 py-2 text-center text-xs text-amber-300/70" style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.18)' }}>
                      ⚠️ {searchWarning}
                    </div>
                  )}
                </div>
              </>
            )}
            {error && <div className="text-sm text-red-400 text-center rounded-xl p-2 bg-red-500/10 shrink-0">{error}</div>}
          </div>
        );
      }

      // Not booked yet: dynamic CTA + search

      if (!canBook) {
        return (
          <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-4">
            <div className="text-5xl">⚠️</div>
            <div className="rounded-3xl p-6 w-full" style={{ background: 'rgba(239,68,68,0.12)', border: '2px solid rgba(239,68,68,0.35)' }}>
              <div className="text-lg font-black text-red-400">Coda al completo</div>
              <div className="text-sm text-white/50 mt-2 leading-relaxed">
                Non c'è più tempo sufficiente per aggiungere un altro brano in questa sessione.
              </div>
            </div>
            <div className="text-xs text-white/25">Tempo rimasto: {formatCountdown(remaining)}</div>
          </div>
        );
      }

      return (
        <div className="flex flex-col gap-4 px-4 py-6 h-full">
          {/* Dynamic CTA */}
          <div className="rounded-3xl p-5 text-center shrink-0"
            style={{ background: `${KK_J}18`, border: `2px solid ${KK_J}55` }}>
            <div className="text-2xl font-black text-white">🎤 Prenotati adesso</div>
            <div className="mt-1 font-bold text-base" style={{ color: KK_J }}>{waitLabel}</div>
            <div className="mt-2 text-xs text-white/30">Tempo rimasto: {formatCountdown(remaining)}</div>
          </div>

          <div className="flex gap-2 shrink-0">
            <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && void doSearch()}
              placeholder="Cerca un brano karaoke…"
              className="flex-1 rounded-2xl px-4 py-3 text-white bg-white/08 border border-white/15 text-sm outline-none focus:border-orange-400/60"
              style={{fontSize:16}}
            />
            <button onClick={() => void doSearch()} disabled={searching}
              className="rounded-2xl px-4 py-3 font-black"
              style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : '🔍'}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2">
            {searchResults.map(r => (
              <div key={r.videoId} className="rounded-2xl p-3 flex items-center gap-3"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <img src={r.thumbnailUrl} alt={r.title} className="h-12 w-20 rounded-lg object-cover shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-white leading-tight line-clamp-2">{r.title}</div>
                  <div className="text-xs text-white/40">{r.channel} • {r.durationFormatted}</div>
                </div>
                <button onClick={() => { setSelectedVideo(r); setDedicateeId(null); setDedicateeNick(null); setDedicationStep('confirm'); }}
                  className="shrink-0 rounded-xl px-3 py-2 text-xs font-black"
                  style={{ background: `${KK_J}25`, border: `1px solid ${KK_J}55`, color: KK_J }}>
                  ➕
                </button>
              </div>
            ))}
            {searchWarning && !searching && searchResults.length > 0 && (
              <div className="rounded-xl px-3 py-2 text-center text-xs text-amber-300/70" style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.18)' }}>
                ⚠️ {searchWarning}
              </div>
            )}
            {noKaraokeFound && !searching && searchResults.length === 0 && (
              <div className="rounded-2xl p-4 text-center text-sm text-amber-400/80" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)' }}>
                🎤 Nessuna base karaoke trovata — prova a scrivere titolo + artista
              </div>
            )}
            {!noKaraokeFound && !searchWarning && searchResults.length === 0 && searchQuery && !searching && (
              <div className="text-center text-white/30 text-sm py-8">Nessun risultato — prova con un altro brano</div>
            )}
            {searchResults.length === 0 && !searchQuery && (
              <div className="text-center text-white/20 text-sm py-4">Cerca il tuo brano preferito sopra</div>
            )}
          </div>
          {error && <div className="text-sm text-red-400 text-center rounded-xl p-2 bg-red-500/10">{error}</div>}
        </div>
      );
    }

    // ── Transition / Finale ─────────────────────────────────────────────────
    if (s.karaokePhase === 'transition' || s.karaokePhase === 'finale') {
      const sorted = [...s.results].sort((a, b) => b.score - a.score);
      const myRank = sorted.findIndex(r => r.playerId === playerId) + 1;
      const myResult = sorted.find(r => r.playerId === playerId);
      const myAwards = s.karaokePhase === 'finale'
        ? computeAwards(s.results).filter(a => a.playerId === playerId)
        : [];
      return (
        <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-4">
          <div className="text-4xl">{s.karaokePhase === 'finale' ? '🏆' : '⏸️'}</div>
          {myResult ? (
            <div className="rounded-2xl p-4 w-full" style={{ background: `${KK_J}15`, border: `2px solid ${KK_J}44` }}>
              <div className="text-sm text-white/40">Il tuo punteggio</div>
              <div className="text-display text-4xl font-black" style={{ color: KK_J }}>{myResult.score}</div>
              {myRank > 0 && <div className="text-sm text-white/50">#{myRank} in classifica</div>}
            </div>
          ) : (
            <div className="text-white/40">Non hai ancora cantato questa serata</div>
          )}
          {myAwards.length > 0 && (
            <div className="w-full space-y-2">
              <div className="text-xs font-black uppercase tracking-widest text-white/30">I tuoi premi</div>
              {myAwards.map(a => (
                <div key={a.id} className="rounded-2xl p-3 flex items-center gap-3"
                  style={{ background: `${KK_J}15`, border: `1.5px solid ${KK_J}44` }}>
                  <div className="text-2xl shrink-0">{a.emoji}</div>
                  <div className="text-left">
                    <div className="text-xs font-black text-white/80">{a.title}</div>
                    <div className="text-xs text-white/40">{a.valueLabel}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // Fase non prevista: schermata d'attesa invece di schermo nero.
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="text-5xl animate-pulse">🎤</div>
        <div className="text-lg font-black text-white">Un attimo…</div>
        <div className="text-white/40 text-sm">In attesa del prossimo brano</div>
      </div>
    );
  })();
  return <>{corpo}{barraMista}</>;
}

export default function HomeJoin() {
  const resyncRef = useRef<(() => void) | null>(null);
  return (
    <HomeJoinErrorBoundary onResync={() => { resyncRef.current?.(); }}>
      <HomeJoinInner />
    </HomeJoinErrorBoundary>
  );
}
