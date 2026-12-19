/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ════════════════════════════════════════════════════════════════════════════
   CORSA SICILIANA — STANDALONE (single-device, da soli, SENZA QR e SENZA server).
   Si punta un importo su UN seme, poi la corsa parte da sola: si pescano le carte del
   mazzo siciliano (40) una alla volta; ad ogni carta il cavallo del seme uscito avanza
   di un passo. Il primo seme che taglia il traguardo vince. Se vince il tuo seme, paga
   3,75× la puntata (4 semi → vincita poco sotto 4×, leggero vantaggio del banco).
   Tutto in locale: nessun fetch/socket/API, saldo fiche in memoria (parte da 1000).
   Una sola schermata, niente scroll: palco a misura fissa scalato per entrarci sempre.
   Look casinò siciliano: sfondo maiolica/mare, 4 corsie coi cavalli dipinti come fantini.
   ════════════════════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CAS_LOGO } from '@/casino-ui/kit';
import '@/casino-ui/casino-ui.css';

const BASE = (import.meta.env.BASE_URL as string) || '/';
const ASSET = `${BASE}corsa-siciliana/`;

type Suit = 'coppe' | 'denari' | 'spade' | 'bastoni';
const SUITS: Suit[] = ['coppe', 'denari', 'spade', 'bastoni'];
const SUIT_META: Record<Suit, { label: string; color: string; glow: string; cavallo: string }> = {
  coppe:   { label: 'COPPE',   color: '#7a1f1f', glow: '#e86a4a', cavallo: 'coppe-rosso.png' },
  denari:  { label: 'DENARI',  color: '#9a6a12', glow: '#ffcf5a', cavallo: 'denari-oro.png' },
  spade:   { label: 'SPADE',   color: '#26407a', glow: '#6ea0ff', cavallo: 'spade-blu.png' },
  bastoni: { label: 'BASTONI', color: '#2e6b2e', glow: '#6fe08a', cavallo: 'bastoni-verde.png' },
};

type Card = { suit: Suit; value: number };
type Phase = 'bet' | 'racing' | 'result';

const N = 7;                     // passi fino al traguardo
const QUOTA = 3.75;              // quota totale di vincita (4 semi → poco sotto 4×)
const START_BALANCE = 1000;
const CHIPS = [10, 50, 100, 250];
const STEP_MS = 850;             // tempo fra una pescata e l'altra
const zeroPos = (): Record<Suit, number> => ({ coppe: 0, denari: 0, spade: 0, bastoni: 0 });

/* nome siciliano del valore (1 Asso · 8 Fante · 9 Cavallo · 10 Re) */
const RANK_NAME: Record<number, string> = { 1: 'ASSO', 8: 'FANTE', 9: 'CAVALLO', 10: 'RE' };
const rankLabel = (v: number) => RANK_NAME[v] ?? String(v);

function buildDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (let v = 1; v <= 10; v++) d.push({ suit: s, value: v });
  // Fisher–Yates
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

/* ── Geometria del palco (coordinate virtuali, poi scalate per entrare a schermo) ── */
const STAGE_W = 1280, STAGE_H = 800;
const LANE_Y = [162, 260, 358, 456];
const PILL_L = 128, PILL_R = 1016, PILL_H = 74;
const CELLS_L = 250, CELLS_R = 1000;
const FIN_L = 1022, FIN_W = 66;
const cellW = (CELLS_R - CELLS_L) / N;
const cellLeft = (i: number) => CELLS_L + i * cellW;                 // i = 0..N-1
const horseX = (pos: number) => (CELLS_L - 24) + (Math.min(pos, N) / N) * (FIN_L - (CELLS_L - 24));

const CSS = `
.cssolo{position:fixed;inset:0;overflow:hidden;background:#06204f;display:grid;place-items:center;
  font-family:"Cinzel Cas",Georgia,serif;-webkit-font-smoothing:antialiased;user-select:none;}
.cssolo .stage{position:relative;width:${STAGE_W}px;height:${STAGE_H}px;flex:none;transform-origin:center center;
  background:#0b2a5e url(${ASSET}sfondo-sicilia-pulito.png) center/cover no-repeat;border-radius:4px;}
.cssolo .stage::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse at 50% 42%,transparent 55%,rgba(6,20,54,.5) 100%),
             linear-gradient(180deg,rgba(255,220,140,.06),transparent 30%);}
.cssolo .logo{position:absolute;left:26px;top:20px;height:56px;width:auto;filter:drop-shadow(0 2px 6px #0007);z-index:5}
.cssolo .plancia{position:absolute;left:50%;top:12px;transform:translateX(-50%);width:452px;height:auto;pointer-events:none;z-index:4;filter:drop-shadow(0 4px 10px #0006)}
.cssolo .wallet{position:absolute;right:26px;top:26px;height:50px;padding:0 20px;display:flex;align-items:center;gap:10px;
  border-radius:14px;background:linear-gradient(180deg,#17386f,#0c1f49);border:3px solid #e8c45f;z-index:5;
  box-shadow:0 5px 14px #0006;color:#ffe9a6;font:700 24px/1 "Cinzel Cas",serif;letter-spacing:.02em}
.cssolo .wallet small{font:600 12px/1 "Cinzel Cas",serif;letter-spacing:.2em;opacity:.8}

.cssolo .medal{position:absolute;width:88px;height:88px;z-index:3;filter:drop-shadow(0 3px 5px #0005)}
.cssolo .lname{position:absolute;z-index:2;font:700 24px/1 "Cinzel Cas",serif;text-shadow:0 1px 0 #fff9}
.cssolo .pill{position:absolute;height:${PILL_H}px;border-radius:16px;
  background:linear-gradient(180deg,#fffdf4,#f0e6cc);border:3px solid #cdae6a;
  box-shadow:inset 0 2px 0 #fff,inset 0 -3px 6px #c9b680,0 4px 10px #0003;}
.cssolo .cellnum{position:absolute;display:grid;place-items:center;font:600 26px/1 "Cinzel Cas",serif;color:#2b3c63}
.cssolo .celldiv{position:absolute;width:2px;background:#cdae6a88}
.cssolo .cellglow{position:absolute;border-radius:9px}
.cssolo .fin{position:absolute;height:${PILL_H}px;width:${FIN_W}px;border-radius:12px;overflow:hidden;
  border:3px solid #c9972f;background:repeating-conic-gradient(#14213d 0 25%,#fbf6e6 0 50%) 0 0/18px 18px;box-shadow:0 4px 10px #0003}
.cssolo .horse{position:absolute;transform:translate(-50%,-50%);transition:left .6s cubic-bezier(.22,.8,.3,1);z-index:4;
  animation:csbob 2.3s ease-in-out infinite}
.cssolo .horse img{display:block;height:100px;width:auto;filter:drop-shadow(0 6px 5px #0006)}
@keyframes csbob{0%,100%{transform:translate(-50%,-50%)}50%{transform:translate(-50%,calc(-50% - 5px))}}

.cssolo .deck{position:absolute;left:26px;top:528px;width:270px;height:244px;border-radius:18px;
  background:radial-gradient(ellipse at 50% 0%,#17386f,#0c1f49);border:4px solid #e8c45f;
  box-shadow:0 10px 26px #0008,inset 0 0 0 2px #0a1b44;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px}
.cssolo .card{width:148px;height:200px;border-radius:12px;position:relative;overflow:hidden;
  background:linear-gradient(170deg,#fffaf0,#efe2c4);border:3px solid #c9972f;box-shadow:0 10px 22px #0008}
.cssolo .card .cmed{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:110px;height:110px;opacity:.95}
.cssolo .card .cv{position:absolute;font:800 30px/1 "Cinzel Cas",serif;letter-spacing:.01em}
.cssolo .card .cv.tl{left:10px;top:9px}
.cssolo .card .cv.br{right:10px;bottom:9px;transform:rotate(180deg)}
.cssolo .card .crk{position:absolute;left:0;right:0;bottom:10px;text-align:center;font:700 13px/1 "Cinzel Cas",serif;color:#5a4a2a;letter-spacing:.14em}
.cssolo .cardback{width:148px;height:200px;border-radius:12px;background:url(${ASSET}dorso-maiolica.png) center/cover;border:3px solid #c9972f;box-shadow:0 10px 22px #0008}
.cssolo .usc{text-align:center;color:#ffe9a6}
.cssolo .usc b{display:block;font:700 22px/1 "Cinzel Cas",serif;letter-spacing:.04em}
.cssolo .usc em{display:block;font:italic 400 13px/1.3 Georgia,serif;color:#cfe0f5;margin-top:4px}

.cssolo .ctrl{position:absolute;left:316px;top:528px;width:938px;height:244px;border-radius:18px;
  background:radial-gradient(ellipse at 50% 0%,rgba(23,56,111,.92),rgba(12,31,73,.94));border:4px solid #e8c45f;
  box-shadow:0 10px 26px #0008,inset 0 0 0 2px #0a1b44;padding:16px 20px;display:flex;flex-direction:column}
.cssolo .ctrl .ttl{font:700 17px/1 "Cinzel Cas",serif;letter-spacing:.16em;color:#ffe9a6;text-transform:uppercase;text-align:center;margin-bottom:10px}
.cssolo .suits{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;flex:1}
.cssolo .sbtn{border-radius:14px;border:3px solid #ffffff22;background:#ffffff10;cursor:pointer;color:#fff;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:8px;transition:.15s}
.cssolo .sbtn img{width:58px;height:58px}
.cssolo .sbtn .nm{font:700 18px/1 "Cinzel Cas",serif}
.cssolo .sbtn .od{font:italic 400 12px/1 Georgia,serif;color:#cfe0f5}
.cssolo .sbtn.sel{border-color:#f1d98c;box-shadow:0 0 0 2px #f1d98c,0 0 20px #f1d98c66;background:#ffffff1c}
.cssolo .sbtn.dim{opacity:.4}
.cssolo .betrow{display:flex;align-items:center;gap:12px;margin-top:12px}
.cssolo .chips{display:flex;gap:8px}
.cssolo .chipb{min-width:52px;height:46px;padding:0 10px;border-radius:999px;border:3px dashed #f0d993;background:#784323;color:#fff;
  font:800 17px/1 system-ui,sans-serif;cursor:pointer}
.cssolo .chipb.sel{border-style:solid;box-shadow:0 0 0 2px #e8c45f}
.cssolo .chipb:disabled{opacity:.35;cursor:default}
.cssolo .go{flex:1;height:60px;border-radius:14px;border:3px solid #f0d886;cursor:pointer;
  background:linear-gradient(180deg,#ffe694,#f0c357 52%,#d59a34);color:#2a1803;
  font:700 26px/1 "Cinzel Cas",serif;letter-spacing:.02em;box-shadow:0 5px 0 #7a4d12,inset 0 1px 0 #fff8}
.cssolo .go:disabled{opacity:.55;cursor:default;box-shadow:0 3px 0 #7a4d12}
.cssolo .go.ghost{background:#ffffff14;color:#ffe9a6;border-color:#f1d98c66;box-shadow:0 4px 0 #0a1b44}
.cssolo .racebox{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;color:#ffe9a6}
.cssolo .racebox .hl{font:700 34px/1 "Cinzel Cas",serif;background:linear-gradient(180deg,#fff6c8,#ffe08a 55%,#e4ad4b);-webkit-background-clip:text;background-clip:text;color:transparent}
.cssolo .racebox .sub{font:italic 400 16px/1.4 Georgia,serif;color:#cfe0f5;max-width:640px}
.cssolo .outcome{display:flex;align-items:center;gap:20px;justify-content:center;flex:1}
.cssolo .outcome img{width:120px;height:120px;filter:drop-shadow(0 4px 8px #0007)}
.cssolo .outcome .res h2{margin:0;font:700 44px/1 "Cinzel Cas",serif;background:linear-gradient(180deg,#fff6c8,#ffe08a 55%,#e4ad4b);-webkit-background-clip:text;background-clip:text;color:transparent}
.cssolo .outcome .res p{margin:8px 0 0;font:600 20px/1.3 "Cinzel Cas",serif}
.cssolo .outcome .res .won{color:#8ee6b0}
.cssolo .outcome .res .lost{color:#ff9a92}
.cssolo .hint{text-align:center;color:#cfe0f5;font:italic 400 13px/1 Georgia,serif;margin-top:8px}
`;

export default function CorsaSicilianaSolo() {
  const [dim, setDim] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  useEffect(() => {
    const r = () => setDim({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    window.addEventListener('orientationchange', r);
    return () => { window.removeEventListener('resize', r); window.removeEventListener('orientationchange', r); };
  }, []);
  const scale = Math.min(dim.w / STAGE_W, dim.h / STAGE_H);

  const [phase, setPhase] = useState<Phase>('bet');
  const [balance, setBalance] = useState(START_BALANCE);
  const [sel, setSel] = useState<Suit | null>(null);
  const [chip, setChip] = useState(50);
  const [positions, setPositions] = useState<Record<Suit, number>>(zeroPos());
  const [drawn, setDrawn] = useState<Card | null>(null);
  const [count, setCount] = useState(0);
  const [winner, setWinner] = useState<Suit | null>(null);
  const [betSuit, setBetSuit] = useState<Suit | null>(null);
  const [stake, setStake] = useState(0);

  const deckRef = useRef<Card[]>([]);
  const posRef = useRef<Record<Suit, number>>(zeroPos());
  const betSuitRef = useRef<Suit | null>(null);
  const stakeRef = useRef(0);

  const canStart = sel != null && chip <= balance && balance >= CHIPS[0];

  const start = useCallback(() => {
    if (phase !== 'bet' || sel == null || chip > balance) return;
    setBalance(b => b - chip);
    betSuitRef.current = sel; stakeRef.current = chip;
    setBetSuit(sel); setStake(chip);
    deckRef.current = buildDeck();
    posRef.current = zeroPos();
    setPositions(zeroPos()); setDrawn(null); setCount(0); setWinner(null);
    setPhase('racing');
  }, [phase, sel, chip, balance]);

  // Motore della corsa: pesca automatica finché un seme non taglia il traguardo.
  useEffect(() => {
    if (phase !== 'racing') return;
    const settle = (win: Suit) => {
      setWinner(win);
      if (betSuitRef.current === win && stakeRef.current > 0) {
        setBalance(b => b + Math.round(stakeRef.current * QUOTA));
      }
      setPhase('result');
    };
    const id = window.setInterval(() => {
      const deck = deckRef.current;
      if (deck.length === 0) {
        // mazzo finito senza traguardo (eventualità rara): vince chi è più avanti
        const lead = SUITS.reduce((a, b) => (posRef.current[b] > posRef.current[a] ? b : a), SUITS[0]);
        window.clearInterval(id);
        settle(lead);
        return;
      }
      const card = deck.shift()!;
      posRef.current = { ...posRef.current, [card.suit]: posRef.current[card.suit] + 1 };
      setDrawn(card);
      setCount(c => c + 1);
      setPositions({ ...posRef.current });
      if (posRef.current[card.suit] >= N) {
        window.clearInterval(id);
        settle(card.suit);
      }
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [phase]);

  const newRace = useCallback(() => {
    setPhase('bet');
    setPositions(zeroPos());
    setDrawn(null); setCount(0); setWinner(null);
    setBetSuit(null); setStake(0);
    if (balance < CHIPS[0]) setSel(null);
  }, [balance]);

  const recharge = useCallback(() => { setBalance(START_BALANCE); }, []);

  const won = winner != null && betSuit === winner && stake > 0;
  const prize = won ? Math.round(stake * QUOTA) : 0;
  const quotaLabel = String(QUOTA).replace('.', ',');

  return (
    <div className="cssolo">
      <style>{CSS}</style>
      <div className="stage" style={{ transform: `scale(${scale})` }}>
        {/* intestazione */}
        <img className="logo" src={CAS_LOGO} alt="IDEAeventi" draggable={false} />
        <img className="plancia" src={`${ASSET}crops/plancia-titolo.png`} alt="Corsa Siciliana" draggable={false} />
        <div className="wallet"><small>FICHE</small>{balance}</div>

        {/* 4 corsie */}
        {SUITS.map((s, i) => {
          const cy = LANE_Y[i];
          const pos = positions[s];
          const m = SUIT_META[s];
          const isWin = winner === s;
          return (
            <div key={s}>
              <img className="medal" src={`${ASSET}crops/medaglione-${s}.png`} alt="" draggable={false}
                style={{ left: 28, top: cy - 44, filter: isWin ? `drop-shadow(0 0 16px ${m.glow})` : undefined }} />
              <div className="lname" style={{ left: 150, top: cy - 12, color: m.color }}>{m.label}</div>
              <div className="pill" style={{ left: PILL_L, top: cy - PILL_H / 2, width: PILL_R - PILL_L }} />
              <div className="celldiv" style={{ left: CELLS_L, top: cy - PILL_H / 2 + 12, height: PILL_H - 24 }} />
              {Array.from({ length: N }).map((_, c) => (
                <div key={c}>
                  {c > 0 && <div className="celldiv" style={{ left: cellLeft(c), top: cy - PILL_H / 2 + 12, height: PILL_H - 24 }} />}
                  <div className="cellnum" style={{ left: cellLeft(c), top: cy - 16, width: cellW, height: 32, color: pos === c + 1 ? m.color : '#2b3c63' }}>{c + 1}</div>
                </div>
              ))}
              {pos >= 1 && pos <= N && (
                <div className="cellglow" style={{ left: cellLeft(pos - 1) + 3, top: cy - PILL_H / 2 + 4, width: cellW - 6, height: PILL_H - 8, background: `radial-gradient(ellipse at 50% 50%, ${m.glow}cc 0%, ${m.glow}44 55%, transparent 78%)` }} />
              )}
              <div className="fin" style={{ left: FIN_L, top: cy - PILL_H / 2 }} />
              <div className="horse" style={{ left: horseX(pos), top: cy, animationDelay: `${i * 0.3}s`, filter: pos >= 1 ? `drop-shadow(0 0 12px ${m.glow})` : 'none' }}>
                <img src={`${ASSET}cavalli/${m.cavallo}`} alt={m.label} draggable={false} />
              </div>
            </div>
          );
        })}

        {/* pannello mazzo + carta estratta */}
        <div className="deck">
          {drawn ? (
            <div className="card">
              <div className="cmed" style={{ background: `url(${ASSET}crops/medaglione-${drawn.suit}.png) center/contain no-repeat` }} />
              <div className="cv tl" style={{ color: SUIT_META[drawn.suit].color }}>{drawn.value}</div>
              <div className="cv br" style={{ color: SUIT_META[drawn.suit].color }}>{drawn.value}</div>
              <div className="crk">{rankLabel(drawn.value)}</div>
            </div>
          ) : <div className="cardback" />}
          <div className="usc">
            {drawn
              ? <><b style={{ color: SUIT_META[drawn.suit].glow }}>È USCITO {SUIT_META[drawn.suit].label}</b><em>avanza di 1 · carte pescate {count}</em></>
              : <em style={{ fontSize: 14 }}>{phase === 'bet' ? 'Punta, poi avvia la corsa' : 'Pesco la prima carta…'}</em>}
          </div>
        </div>

        {/* pannello comandi / stato */}
        <div className="ctrl">
          {phase === 'bet' && <>
            <div className="ttl">Scegli il tuo cavallo e punta · vince chi arriva primo · paga {quotaLabel}×</div>
            <div className="suits">
              {SUITS.map(s => {
                const m = SUIT_META[s];
                return (
                  <button key={s} className={`sbtn${sel === s ? ' sel' : ''}`} onClick={() => setSel(s)}>
                    <img src={`${ASSET}crops/medaglione-${s}.png`} alt="" draggable={false} />
                    <span className="nm" style={{ color: m.glow }}>{m.label}</span>
                    <span className="od">paga {quotaLabel}×</span>
                  </button>
                );
              })}
            </div>
            <div className="betrow">
              <div className="chips">
                {CHIPS.map(c => <button key={c} className={`chipb${chip === c ? ' sel' : ''}`} disabled={c > balance} onClick={() => setChip(c)}>{c}</button>)}
              </div>
              {balance < CHIPS[0]
                ? <button className="go ghost" onClick={recharge}>↻ RICARICA {START_BALANCE} FICHE</button>
                : <button className="go" disabled={!canStart} onClick={start}>
                    ▶ AVVIA LA CORSA{sel ? ` · ${chip} su ${SUIT_META[sel].label}` : ''}
                  </button>}
            </div>
            <div className="hint">{sel ? `Puntata ${chip} fiche su ${SUIT_META[sel].label} · saldo ${balance}` : 'Tocca un seme per scegliere il cavallo'}</div>
          </>}

          {phase === 'racing' && (
            <div className="racebox">
              <div className="hl">LA CORSA È PARTITA</div>
              <div className="sub">
                {betSuit ? <>Hai puntato <b style={{ color: SUIT_META[betSuit].glow }}>{stake} fiche su {SUIT_META[betSuit].label}</b>. </> : null}
                Ogni carta spinge avanti il suo cavallo di una casella: tifa e guarda chi taglia per primo il traguardo.
              </div>
              <div className="sub" style={{ opacity: .85 }}>Traguardo a {N} caselle · carte pescate {count}/40</div>
            </div>
          )}

          {phase === 'result' && winner && (
            <>
              <div className="outcome">
                <img src={`${ASSET}crops/medaglione-${winner}.png`} alt="" draggable={false} />
                <div className="res">
                  <h2>VINCE {SUIT_META[winner].label}</h2>
                  {stake > 0
                    ? <p className={won ? 'won' : 'lost'}>{won ? `Hai vinto +${prize} fiche!` : `Hai perso −${stake} fiche`}</p>
                    : <p style={{ color: '#cfe0f5' }}>Nessuna puntata su questo giro</p>}
                </div>
              </div>
              <div className="betrow">
                <button className="go" onClick={newRace}>↻ NUOVA CORSA</button>
              </div>
              <div className="hint">Saldo: {balance} fiche · in {count} carte</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
