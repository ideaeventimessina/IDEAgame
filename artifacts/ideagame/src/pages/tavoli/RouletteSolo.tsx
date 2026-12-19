/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * ROULETTE EUROPEA STANDALONE (rotta a sé, single-device, SENZA QR e SENZA server).
 *
 * Si gioca DA SOLI contro il banco: scegli importo + tipo di puntata, premi GIRA,
 * la ruota accelera e decelera fino al numero, poi paga. Tutto locale: nessun
 * fetch / socket / displayCode. Saldo fiche in stato React (parte da 1000). Non
 * puoi puntare oltre il saldo. Una sola schermata full-screen, niente scroll:
 * la ruota è disegnata in SVG (più nitida dell'immagine su TV + telefono) e il
 * numero uscito esce in grande. La rifinitura visiva finale la giudica Andrea.
 *
 * Regole europee standard (singolo zero 0-36):
 *   Numero pieno 35:1 · Rosso/Nero 1:1 · Pari/Dispari 1:1 · Manque 1-18 / Passe
 *   19-36 1:1 · Dozzina 1ª/2ª/3ª 2:1. Lo 0 fa perdere tutte le puntate esterne.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CAS_LOGO, useFullscreenOnFirstGesture } from '@/casino-ui/kit';
import '@/casino-ui/casino-ui.css';

const BASE = (import.meta.env.BASE_URL as string) || '/';
const IMG_COINS = BASE + 'casino/regia/coins.png';
const IMG_TROPHY = BASE + 'casino/regia/trophy.png';

/* ─── Regole roulette europea ─────────────────────────────────────────────── */

// Ordine reale della ruota europea (singolo zero), in senso orario dallo 0.
const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24,
  16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const SLOT_COUNT = WHEEL_ORDER.length; // 37
const SLOT_ANGLE = 360 / SLOT_COUNT;

const RED_SET = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

type BetKind =
  | 'red'
  | 'black'
  | 'even'
  | 'odd'
  | 'low' // Manque 1-18
  | 'high' // Passe 19-36
  | 'dozen1'
  | 'dozen2'
  | 'dozen3'
  | 'straight'; // numero pieno

function colorOf(n: number): 'green' | 'red' | 'black' {
  if (n === 0) return 'green';
  return RED_SET.has(n) ? 'red' : 'black';
}

// Ritorna il moltiplicatore di VINCITA (payout), escluso lo stake, se la puntata vince; 0 se perde.
// Es. 35:1 → ritorna 35 (riprendi anche lo stake), 1:1 → 1, 2:1 → 2.
function payoutMultiplier(kind: BetKind, straightNumber: number, result: number): number {
  if (kind === 'straight') return result === straightNumber ? 35 : 0;
  if (result === 0) return 0; // lo zero batte tutte le esterne
  switch (kind) {
    case 'red':
      return colorOf(result) === 'red' ? 1 : 0;
    case 'black':
      return colorOf(result) === 'black' ? 1 : 0;
    case 'even':
      return result % 2 === 0 ? 1 : 0;
    case 'odd':
      return result % 2 === 1 ? 1 : 0;
    case 'low':
      return result >= 1 && result <= 18 ? 1 : 0;
    case 'high':
      return result >= 19 && result <= 36 ? 1 : 0;
    case 'dozen1':
      return result >= 1 && result <= 12 ? 2 : 0;
    case 'dozen2':
      return result >= 13 && result <= 24 ? 2 : 0;
    case 'dozen3':
      return result >= 25 && result <= 36 ? 2 : 0;
    default:
      return 0;
  }
}

const BET_LABEL: Record<BetKind, string> = {
  red: 'Rosso',
  black: 'Nero',
  even: 'Pari',
  odd: 'Dispari',
  low: 'Manque 1-18',
  high: 'Passe 19-36',
  dozen1: '1ª Dozzina',
  dozen2: '2ª Dozzina',
  dozen3: '3ª Dozzina',
  straight: 'Numero pieno',
};

const BET_ODDS: Record<BetKind, string> = {
  red: '1:1',
  black: '1:1',
  even: '1:1',
  odd: '1:1',
  low: '1:1',
  high: '1:1',
  dozen1: '2:1',
  dozen2: '2:1',
  dozen3: '2:1',
  straight: '35:1',
};

const CHIPS = [10, 25, 50, 100, 250];

type Phase = 'bet' | 'spinning' | 'result';

/* ─── Ruota disegnata in SVG ──────────────────────────────────────────────── */

function wheelFill(n: number): string {
  const c = colorOf(n);
  if (c === 'green') return '#1f8a52';
  if (c === 'red') return '#b11522';
  return '#15110c';
}

// Crea il path di un settore (anello) per lo slot i-esimo.
function slotPath(i: number, rOuter: number, rInner: number, cx: number, cy: number): string {
  const a0 = (i * SLOT_ANGLE - 90 - SLOT_ANGLE / 2) * (Math.PI / 180);
  const a1 = ((i + 1) * SLOT_ANGLE - 90 - SLOT_ANGLE / 2) * (Math.PI / 180);
  const x0o = cx + rOuter * Math.cos(a0);
  const y0o = cy + rOuter * Math.sin(a0);
  const x1o = cx + rOuter * Math.cos(a1);
  const y1o = cy + rOuter * Math.sin(a1);
  const x0i = cx + rInner * Math.cos(a1);
  const y0i = cy + rInner * Math.sin(a1);
  const x1i = cx + rInner * Math.cos(a0);
  const y1i = cy + rInner * Math.sin(a0);
  return `M ${x0o} ${y0o} A ${rOuter} ${rOuter} 0 0 1 ${x1o} ${y1o} L ${x0i} ${y0i} A ${rInner} ${rInner} 0 0 0 ${x1i} ${y1i} Z`;
}

function RouletteWheel({ rotation, winning }: { rotation: number; winning: number | null }) {
  const SIZE = 420;
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const rOuter = 200;
  const rInner = 150;
  const rLabel = (rOuter + rInner) / 2;

  const slots = useMemo(
    () =>
      WHEEL_ORDER.map((n, i) => {
        const mid = (i * SLOT_ANGLE - 90) * (Math.PI / 180);
        return {
          n,
          i,
          d: slotPath(i, rOuter, rInner, cx, cy),
          lx: cx + rLabel * Math.cos(mid),
          ly: cy + rLabel * Math.sin(mid),
          rot: i * SLOT_ANGLE,
        };
      }),
    [],
  );

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      style={{ width: '100%', height: '100%', display: 'block', filter: 'drop-shadow(0 18px 34px #000a)' }}
      aria-hidden
    >
      <defs>
        <radialGradient id="rsRim" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#f6e3ad" />
          <stop offset="55%" stopColor="#d8b063" />
          <stop offset="100%" stopColor="#7c5a21" />
        </radialGradient>
        <radialGradient id="rsHub" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#f6e3ad" />
          <stop offset="100%" stopColor="#8a6526" />
        </radialGradient>
      </defs>

      {/* Cornice dorata fissa */}
      <circle cx={cx} cy={cy} r={rOuter + 14} fill="url(#rsRim)" />
      <circle cx={cx} cy={cy} r={rOuter + 2} fill="#06110e" />

      {/* Parte rotante */}
      <g transform={`rotate(${rotation} ${cx} ${cy})`}>
        {slots.map((s) => (
          <g key={s.i}>
            <path d={s.d} fill={wheelFill(s.n)} stroke="#e5c680" strokeWidth={0.8} />
            <text
              x={s.lx}
              y={s.ly}
              fill="#fcf1d7"
              fontSize={15}
              fontWeight={800}
              textAnchor="middle"
              dominantBaseline="central"
              transform={`rotate(${s.rot} ${s.lx} ${s.ly})`}
              style={{ fontFamily: 'system-ui, sans-serif' }}
            >
              {s.n}
            </text>
          </g>
        ))}
        {/* mozzo dorato */}
        <circle cx={cx} cy={cy} r={rInner - 6} fill="#0a1c15" stroke="#e5c680" strokeWidth={1.5} />
        <circle cx={cx} cy={cy} r={54} fill="url(#rsHub)" />
        <circle cx={cx} cy={cy} r={54} fill="none" stroke="#5c421a" strokeWidth={2} />
        {/* crociera */}
        <path
          d={`M ${cx - 46} ${cy} L ${cx + 46} ${cy} M ${cx} ${cy - 46} L ${cx} ${cy + 46}`}
          stroke="#6f5120"
          strokeWidth={6}
          strokeLinecap="round"
        />
        {winning != null && (
          <text
            x={cx}
            y={cy}
            fill={colorOf(winning) === 'green' ? '#82d5aa' : colorOf(winning) === 'red' ? '#ff9a92' : '#fcf1d7'}
            fontSize={34}
            fontWeight={900}
            textAnchor="middle"
            dominantBaseline="central"
            style={{ fontFamily: '"Cinzel Cas", Georgia, serif' }}
          >
            {winning}
          </text>
        )}
      </g>

      {/* Indicatore fisso in alto (la pallina si ferma qui) */}
      <path d={`M ${cx} 16 l 15 26 l -30 0 Z`} fill="#e5c680" stroke="#06110e" strokeWidth={1.5} />
      <circle cx={cx} cy={48} r={7} fill="#fcf1d7" stroke="#06110e" strokeWidth={1.5} />
    </svg>
  );
}

/* ─── Componente principale ───────────────────────────────────────────────── */

export default function RouletteSolo() {
  useFullscreenOnFirstGesture();

  const [balance, setBalance] = useState(1000);
  const [stake, setStake] = useState(25);
  const [betKind, setBetKind] = useState<BetKind>('red');
  const [straight, setStraight] = useState(17); // numero scelto per il "pieno"
  const [phase, setPhase] = useState<Phase>('bet');
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<number | null>(null);
  const [delta, setDelta] = useState(0); // guadagno/perdita netto dell'ultimo giro
  const [message, setMessage] = useState('Scegli la puntata e premi GIRA.');

  const rafRef = useRef<number | null>(null);

  const canBet = stake > 0 && stake <= balance && phase !== 'spinning';

  useEffect(() => {
    // il massimo puntabile non può superare il saldo
    if (stake > balance) setStake(balance);
  }, [balance, stake]);

  useEffect(() => () => { if (rafRef.current != null) cancelAnimationFrame(rafRef.current); }, []);

  const spin = useCallback(() => {
    if (!canBet) return;

    // Estrai il numero vincente in modo equo e locale.
    const winning = WHEEL_ORDER[Math.floor(Math.random() * SLOT_COUNT)];
    const slotIndex = WHEEL_ORDER.indexOf(winning);

    // Scala subito lo stake dal saldo (puntata piazzata).
    setBalance((b) => b - stake);
    setPhase('spinning');
    setResult(null);
    setDelta(0);
    setMessage('La pallina gira…');

    // Angolo finale: lo slot vincente deve finire sotto l'indicatore in alto.
    const base = rotation - (rotation % 360); // normalizza
    const turns = 6 + Math.floor(Math.random() * 3); // 6-8 giri
    const target = base + turns * 360 - slotIndex * SLOT_ANGLE;

    const start = performance.now();
    const duration = 4200;
    const from = rotation;
    const to = target;
    const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setRotation(from + (to - from) * easeOut(t));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        const mult = payoutMultiplier(betKind, straight, winning);
        const win = mult > 0;
        const gained = win ? stake * (mult + 1) : 0; // riprende stake + vincita
        if (win) setBalance((b) => b + gained);
        setResult(winning);
        setDelta(win ? stake * mult : -stake);
        setPhase('result');
        const col = colorOf(winning);
        const colName = col === 'green' ? 'Verde' : col === 'red' ? 'Rosso' : 'Nero';
        setMessage(
          win
            ? `Esce il ${winning} ${colName}. Hai vinto ${stake * mult} fiche!`
            : `Esce il ${winning} ${colName}. Puntata persa.`,
        );
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [canBet, rotation, stake, betKind, straight]);

  const newRound = useCallback(() => {
    setPhase('bet');
    setResult(null);
    setDelta(0);
    setMessage('Scegli la puntata e premi GIRA.');
  }, []);

  const resetBank = useCallback(() => {
    setBalance(1000);
    setStake(25);
    newRound();
  }, [newRound]);

  const outsideBtns: BetKind[] = ['red', 'black', 'even', 'odd', 'low', 'high', 'dozen1', 'dozen2', 'dozen3'];
  const broke = balance <= 0 && phase !== 'spinning';

  return (
    <div
      className="cas rsolo"
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Responsività "una schermata": in verticale/stretto impila e rimpicciolisce la ruota. */}
      <style>{`
        @media (max-width: 760px), (orientation: portrait) {
          .rsolo .rsolo-main { grid-template-columns: 1fr !important; grid-auto-rows: minmax(0, auto); }
          .rsolo .rsolo-wheel-box { max-height: 34vh !important; }
        }
        @media (max-height: 520px) {
          .rsolo .rsolo-wheel-box { max-height: 44vh !important; }
        }
      `}</style>
      {/* Header */}
      <header
        className="cashead"
        style={{ flex: '0 0 auto', gap: 18, padding: '12px clamp(14px,3vw,42px)' }}
      >
        <img src={CAS_LOGO} alt="IDEAeventi" style={{ width: 64 }} />
        <div>
          <small className="eyebrow">Tavolo standalone · vs Banco</small>
          <h1 style={{ fontSize: 'clamp(18px,2.4vw,32px)', margin: '4px 0 0' }}>Roulette Europea</h1>
        </div>
        <span className="badge" style={{ fontSize: 14 }}>
          <img src={IMG_COINS} alt="" style={{ width: 22, marginRight: 8 }} />
          {balance} fiche
        </span>
      </header>

      {/* Corpo: due colonne che riempiono senza scroll */}
      <main
        className="rsolo-main"
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)',
          gap: 'clamp(12px, 2vw, 28px)',
          padding: 'clamp(12px,2vw,28px)',
          maxWidth: 1550,
          width: '100%',
          margin: '0 auto',
          alignItems: 'stretch',
        }}
      >
        {/* Colonna ruota */}
        <section
          className="panel"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'clamp(12px,2vw,24px)',
            minHeight: 0,
            position: 'relative',
          }}
        >
          <div
            style={{
              flex: '1 1 auto',
              minHeight: 0,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              className="rsolo-wheel-box"
              style={{ aspectRatio: '1 / 1', height: '100%', maxHeight: '58vh', maxWidth: '100%' }}
            >
              <RouletteWheel rotation={rotation} winning={result} />
            </div>
          </div>

          {/* Esito in grande */}
          <div style={{ flex: '0 0 auto', textAlign: 'center', marginTop: 10, minHeight: 92 }}>
            {phase === 'result' && result != null ? (
              <>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '8px 22px',
                    borderRadius: 999,
                    border: '1px solid #625334',
                    background: '#091c15',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-grid',
                      placeItems: 'center',
                      width: 56,
                      height: 56,
                      borderRadius: '50%',
                      fontFamily: '"Cinzel Cas", Georgia, serif',
                      fontWeight: 900,
                      fontSize: 30,
                      color: '#fcf1d7',
                      background: wheelFill(result),
                      border: '2px solid #e5c680',
                    }}
                  >
                    {result}
                  </span>
                  <span
                    className="metric"
                    style={{ margin: 0, color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}
                  >
                    {delta >= 0 ? `+${delta}` : delta}
                  </span>
                  {delta > 0 && <img src={IMG_TROPHY} alt="" style={{ width: 40 }} />}
                </div>
              </>
            ) : (
              <div className="status" style={{ display: 'inline-block', margin: 0 }}>
                {message}
              </div>
            )}
          </div>
        </section>

        {/* Colonna controlli */}
        <section
          className="panel"
          style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, overflow: 'hidden' }}
        >
          {/* Importo */}
          <div style={{ flex: '0 0 auto' }}>
            <small className="eyebrow">Importo puntata</small>
            <div className="row" style={{ gap: 8, marginTop: 6 }}>
              {CHIPS.map((c) => {
                const disabled = c > balance || phase === 'spinning';
                return (
                  <button
                    key={c}
                    className={'chip' + (stake === c ? ' sel' : '')}
                    style={{ opacity: disabled ? 0.4 : 1 }}
                    disabled={disabled}
                    onClick={() => setStake(c)}
                  >
                    {c}
                  </button>
                );
              })}
              <button
                className={'chip' + (!CHIPS.includes(stake) && stake === balance ? ' sel' : '')}
                style={{ borderStyle: 'solid', opacity: balance > 0 && phase !== 'spinning' ? 1 : 0.4 }}
                disabled={balance <= 0 || phase === 'spinning'}
                onClick={() => setStake(balance)}
                title="Punta tutto"
              >
                MAX
              </button>
            </div>
            <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
              <span style={{ color: 'var(--muted)', fontSize: 13 }}>Puntata attuale</span>
              <strong style={{ color: 'var(--gold)', fontSize: 20, fontFamily: '"Cinzel Cas", serif' }}>
                {stake} fiche
              </strong>
            </div>
          </div>

          {/* Tipo di puntata esterna */}
          <div style={{ flex: '0 0 auto' }}>
            <small className="eyebrow">Puntata</small>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 6,
                marginTop: 6,
              }}
            >
              {outsideBtns.map((k) => {
                const sel = betKind === k;
                const isRed = k === 'red';
                const isBlack = k === 'black';
                return (
                  <button
                    key={k}
                    className={'btn' + (sel ? '' : ' ghost')}
                    disabled={phase === 'spinning'}
                    onClick={() => setBetKind(k)}
                    style={{
                      minHeight: 40,
                      padding: '6px 4px',
                      fontSize: 12,
                      flexDirection: 'column',
                      lineHeight: 1.2,
                      ...(sel && isRed ? { background: 'linear-gradient(#d84a4a,#b11522)', color: '#fff', borderColor: '#e5c680' } : {}),
                      ...(sel && isBlack ? { background: 'linear-gradient(#2a2620,#15110c)', color: '#fcf1d7', borderColor: '#e5c680' } : {}),
                    }}
                  >
                    <span>{BET_LABEL[k]}</span>
                    <small style={{ opacity: 0.8, fontWeight: 700 }}>{BET_ODDS[k]}</small>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Numero pieno */}
          <div style={{ flex: '0 0 auto' }}>
            <button
              className={'btn' + (betKind === 'straight' ? '' : ' ghost')}
              disabled={phase === 'spinning'}
              onClick={() => setBetKind('straight')}
              style={{ width: '100%', minHeight: 40, fontSize: 13 }}
            >
              Numero pieno {BET_ODDS.straight} — scegli: {straight}
            </button>
            {betKind === 'straight' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(30px, 1fr))',
                  gap: 3,
                  marginTop: 6,
                  maxHeight: '18vh',
                  overflow: 'auto',
                }}
              >
                {Array.from({ length: 37 }, (_, n) => n).map((n) => (
                  <button
                    key={n}
                    disabled={phase === 'spinning'}
                    onClick={() => setStraight(n)}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 6,
                      border: straight === n ? '2px solid #e5c680' : '1px solid #405442',
                      background: wheelFill(n),
                      color: '#fcf1d7',
                      fontWeight: 800,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Riepilogo scelta */}
          <div
            className="line"
            style={{ flex: '0 0 auto', marginTop: 'auto' }}
          >
            <strong>{betKind === 'straight' ? `Numero ${straight}` : BET_LABEL[betKind]}</strong>
            <span>
              {stake} fiche · paga {betKind === 'straight' ? BET_ODDS.straight : BET_ODDS[betKind]}
            </span>
          </div>

          {/* Azioni */}
          <div className="actions" style={{ flex: '0 0 auto', marginTop: 4 }}>
            {phase === 'result' ? (
              <button className="btn" style={{ flex: 1 }} onClick={newRound}>
                Nuovo giro
              </button>
            ) : (
              <button
                className="btn"
                style={{ flex: 1, fontSize: 18, minHeight: 54 }}
                disabled={!canBet}
                onClick={spin}
              >
                {phase === 'spinning' ? 'GIRA…' : 'GIRA'}
              </button>
            )}
            {broke && (
              <button className="btn ghost" onClick={resetBank}>
                Ricarica 1000
              </button>
            )}
          </div>
          {stake > balance && (
            <p className="err" style={{ margin: 0 }}>
              Saldo insufficiente per questa puntata.
            </p>
          )}
          {broke && (
            <p className="err" style={{ margin: 0 }}>
              Fiche finite! Ricarica per continuare a giocare.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
