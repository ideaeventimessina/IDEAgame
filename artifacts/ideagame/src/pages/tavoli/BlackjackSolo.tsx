/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Blackjack SOLO — tavolo da casinò STANDALONE (single-device, no QR) ─────
   Giocatore contro MAZZIERE-CPU su un solo dispositivo. Nessuna rete: niente
   fetch, niente socket, niente displayCode, niente server. Tutto il motore
   (mazzo francese, conteggio assi, regole del banco) vive in questo file e lo
   stato sta in memoria. Saldo fiche locale che parte da 1000.

   Regole classiche da casinò:
   · Punta prima della mano (fiche locali).
   · Giocatore: CARTA (hit) / STAI (stand) / RADDOPPIA (double: +puntata, 1 carta).
   · Blackjack naturale (A + figura/10 iniziale) paga 3:2; vittoria 1:1; pareggio = push.
   · Il mazziere scopre la coperta e pesca fino a 17, STA SU TUTTI I 17 (anche soft).
   · Sballo oltre 21. Mazziere sballa → vince il giocatore.

   Una sola schermata, niente scroll: il feltro è avvolto in <ScreenFit> che scala
   il tavolo per farlo entrare sempre; la barra comandi resta sotto, fissa.
   Stile coerente col casinò (kit.tsx + casino-ui.css): panno verde, oro, legno. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CasScreen, Hero, CAS_LOGO } from '@/casino-ui/kit';
import '@/casino-ui/casino-ui.css';
import { ScreenFit } from '@/components/ScreenFit';

/* ── Motore carte ── */
type Suit = 's' | 'h' | 'd' | 'c';
type Card = { r: string; s: Suit };

const SUIT: Record<Suit, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
const SUITS: Suit[] = ['s', 'h', 'd', 'c'];

const START = 1000;
const MIN_BET = 10;
const MAX_BET = 500;
const RESHUFFLE_AT = 15;
const CHIPS = [10, 25, 50, 100];

type Phase = 'bet' | 'player' | 'dealer' | 'result';
type Outcome = 'win' | 'blackjack' | 'push' | 'lose' | 'bust';

function freshDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) d.push({ r, s });
  // Fisher–Yates
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0, aces = 0;
  for (const c of cards) {
    if (c.r === 'A') { aces++; total += 11; }
    else if (c.r === 'J' || c.r === 'Q' || c.r === 'K') total += 10;
    else total += Number(c.r);
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 && total <= 21 };
}

const isNatural = (cards: Card[]) => cards.length === 2 && handValue(cards).total === 21;

function settle(player: Card[], dealer: Card[], bet: number, playerNat: boolean): { outcome: Outcome; profit: number } {
  const pv = handValue(player).total;
  const dv = handValue(dealer).total;
  const dealerNat = isNatural(dealer);
  if (pv > 21) return { outcome: 'bust', profit: -bet };
  if (playerNat && !dealerNat) return { outcome: 'blackjack', profit: Math.round(bet * 1.5) };
  if (playerNat && dealerNat) return { outcome: 'push', profit: 0 };
  if (dealerNat) return { outcome: 'lose', profit: -bet };
  if (dv > 21) return { outcome: 'win', profit: bet };
  if (pv > dv) return { outcome: 'win', profit: bet };
  if (pv < dv) return { outcome: 'lose', profit: -bet };
  return { outcome: 'push', profit: 0 };
}

const OUTCOME: Record<Outcome, { t: string; lose: boolean }> = {
  blackjack: { t: 'BLACKJACK! Paga 3:2', lose: false },
  win: { t: 'HAI VINTO', lose: false },
  push: { t: 'PAREGGIO — puntata resa', lose: false },
  lose: { t: 'HAI PERSO', lose: true },
  bust: { t: 'SBALLATO', lose: true },
};

const grp = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const softLabel = (h: { total: number; soft: boolean }) => (h.soft ? `${h.total} morbido` : String(h.total));

/* ── Stile locale (scoped .bjs) ── */
const CSS = `
.bjs .cas{overflow:hidden;display:flex;flex-direction:column;background:radial-gradient(ellipse at 50% -10%,#1e4535 0,#0a1c15 70%)}
.bjs .casmain{flex:1;min-height:0;display:flex;flex-direction:column;gap:0;padding:14px var(--pad) 0}
.bjs .felt{display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:18px;
  padding:26px 42px;border-radius:200px/120px;background:
    radial-gradient(ellipse at 50% 32%,#1d7a4e 0,#14593a 48%,#0d3f28 100%);
  box-shadow:inset 0 0 0 7px #6b4a24,inset 0 0 0 11px #c79a53,inset 0 0 70px rgba(0,0,0,.55),0 20px 60px rgba(0,0,0,.6);}
.bjs .rowlab{font:750 11px system-ui;letter-spacing:.18em;text-transform:uppercase;color:#e5c680;text-align:center;margin-bottom:8px}
.bjs .hand{display:flex;align-items:flex-end;justify-content:center;gap:10px;min-height:118px}
.bjs .arc{display:flex;flex-direction:column;align-items:center}
.bjs .felt .mid{display:flex;align-items:center;gap:14px;color:#f3e6c4}
.bjs .felt .mid .brand{font:800 15px Georgia,serif;letter-spacing:.14em;color:#e5c680;opacity:.85;text-align:center}
.bjs .felt .mid .brand small{display:block;font:600 9px system-ui;letter-spacing:.3em;opacity:.7}

.bjs-card{position:relative;background:linear-gradient(158deg,#ffffff,#eceadf);border-radius:9px;
  box-shadow:0 5px 12px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.12);
  font-family:Georgia,"Times New Roman",serif;font-weight:700;color:#15110c;flex:none;
  animation:bjsDeal .34s cubic-bezier(.2,.9,.3,1) both}
.bjs-card.red{color:#c40812}
.bjs-card .cr{position:absolute;top:5px;left:7px;line-height:.9;font-size:.42em;text-align:center}
.bjs-card .cr.br{top:auto;left:auto;bottom:5px;right:7px;transform:rotate(180deg)}
.bjs-card .cs{font-size:1em;line-height:1}
.bjs-card.back{background:repeating-linear-gradient(45deg,#0a1c4d,#0a1c4d 6px,#15367e 6px,#15367e 12px);
  box-shadow:0 5px 12px rgba(0,0,0,.55),inset 0 0 0 2px #e6c268,inset 0 0 0 5px #0a1c4d}
.bjs-card.back::after{content:"◆";position:absolute;inset:0;display:grid;place-items:center;color:#e6c268;
  font-size:1.5em;text-shadow:0 0 8px rgba(0,0,0,.6)}
@keyframes bjsDeal{from{opacity:0;transform:translateY(-38px) rotate(-8deg) scale(.9)}to{opacity:1;transform:none}}

.bjs-tot{display:inline-grid;place-items:center;min-width:2.2em;height:1.7em;padding:0 .5em;margin-top:10px;
  border-radius:999px;background:#0c0c08;border:2px solid #e6c268;color:#ffe9a6;font:800 15px system-ui}
.bjs-tot.bust{border-color:#e0484a;color:#ff9b9b;background:#2a0a0a}
.bjs-tot.q{color:#e6c268}

.bjs .bar{flex:none;display:flex;flex-direction:column;align-items:center;gap:12px;
  padding:16px var(--pad) calc(16px + env(safe-area-inset-bottom));border-top:1px solid var(--line);background:#081811}
.bjs .chips{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.bjs .acts{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.bjs .acts .btn{min-width:126px}
.bjs .betline{display:flex;align-items:center;gap:14px;color:var(--muted);font:600 13px system-ui}
.bjs .betline b{color:#e5c680;font:800 20px "Cinzel Cas",Georgia,serif}
.bjs .result{font:800 20px Georgia,serif;letter-spacing:.04em;text-align:center}
.bjs .result.win{color:#8ff0bb}.bjs .result.lose{color:#ff9a92}
.bjs .result small{display:block;font:600 13px system-ui;color:var(--muted);margin-top:3px;letter-spacing:0}
`;

function CardView({ c, hidden, i }: { c?: Card; hidden?: boolean; i: number }) {
  const W = 82, H = Math.round(W * 1.42);
  const delay = { animationDelay: `${i * 0.12}s` } as const;
  if (hidden || !c) return <div className="bjs-card back" style={{ width: W, height: H, ...delay }} />;
  const red = c.s === 'h' || c.s === 'd';
  return (
    <div className={`bjs-card${red ? ' red' : ''}`} style={{ width: W, height: H, fontSize: Math.round(W * 0.5), ...delay }}>
      <span className="cr">{c.r}<br />{SUIT[c.s]}</span>
      <span className="cs">{SUIT[c.s]}</span>
      <span className="cr br">{c.r}<br />{SUIT[c.s]}</span>
    </div>
  );
}

function Totale({ h, hidden }: { h: { total: number; soft: boolean }; hidden?: boolean }) {
  if (hidden) return <span className="bjs-tot q">?</span>;
  const bust = h.total > 21;
  return <span className={`bjs-tot${bust ? ' bust' : ''}`}>{softLabel(h)}</span>;
}

export default function BlackjackSolo() {
  const deckRef = useRef<Card[]>(freshDeck());
  const [balance, setBalance] = useState(START);
  const [bet, setBet] = useState(50);
  const [player, setPlayer] = useState<Card[]>([]);
  const [dealer, setDealer] = useState<Card[]>([]);
  const [hidden, setHidden] = useState(true);
  const [phase, setPhase] = useState<Phase>('bet');
  const [doubled, setDoubled] = useState(false);
  const [result, setResult] = useState<{ outcome: Outcome; profit: number } | null>(null);
  const [handId, setHandId] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const draw = useCallback((): Card => {
    if (deckRef.current.length < RESHUFFLE_AT) deckRef.current = freshDeck();
    return deckRef.current.pop()!;
  }, []);

  // Rivela la coperta, fa giocare il banco (già calcolato) e risolve dopo l'animazione.
  const finish = useCallback((p: Card[], d: Card[], stake: number, playerNat: boolean) => {
    setHidden(false);
    setDealer(d);
    setPhase('dealer');
    const { outcome, profit } = settle(p, d, stake, playerNat);
    const delay = 450 + Math.max(0, d.length - 2) * 480;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setBalance(b => b + profit);
      setResult({ outcome, profit });
      setPhase('result');
    }, delay);
  }, []);

  const dealerPlay = useCallback((from: Card[]): Card[] => {
    const d = [...from];
    while (handValue(d).total < 17) d.push(draw()); // sta su TUTTI i 17 (soft inclusi)
    return d;
  }, [draw]);

  const deal = useCallback(() => {
    if (phase !== 'bet' || bet < MIN_BET || bet > balance) return;
    const p = [draw(), draw()];
    const d = [draw(), draw()];
    setPlayer(p); setDealer(d); setHidden(true); setDoubled(false); setResult(null);
    setHandId(h => h + 1);
    const pN = isNatural(p), dN = isNatural(d);
    if (pN || dN) { finish(p, d, bet, pN); return; }
    setPhase('player');
  }, [phase, bet, balance, draw, finish]);

  const hit = useCallback(() => {
    if (phase !== 'player') return;
    const np = [...player, draw()];
    setPlayer(np);
    const v = handValue(np).total;
    if (v > 21) finish(np, dealer, bet, false);          // sballo: il banco non pesca
    else if (v === 21) finish(np, dealerPlay(dealer), bet, false); // 21: stand automatico
  }, [phase, player, dealer, bet, draw, finish, dealerPlay]);

  const stand = useCallback(() => {
    if (phase !== 'player') return;
    finish(player, dealerPlay(dealer), bet, false);
  }, [phase, player, dealer, bet, finish, dealerPlay]);

  const double = useCallback(() => {
    if (phase !== 'player' || player.length !== 2 || balance < bet * 2) return;
    const stake = bet * 2;
    const np = [...player, draw()];
    setPlayer(np); setBet(stake); setDoubled(true);
    if (handValue(np).total > 21) finish(np, dealer, stake, false);
    else finish(np, dealerPlay(dealer), stake, false);
  }, [phase, player, balance, bet, dealer, draw, finish, dealerPlay]);

  const newHand = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setPlayer([]); setDealer([]); setHidden(true); setResult(null); setDoubled(false);
    setBet(b => Math.min(Math.max(MIN_BET, b > balance ? MIN_BET : b), Math.max(MIN_BET, balance)));
    setPhase('bet');
  }, [balance]);

  const addChip = (v: number) => setBet(b => Math.min(MAX_BET, balance, b + v));
  const canDouble = phase === 'player' && player.length === 2 && balance >= bet * 2;
  const pHand = handValue(player);
  const dHand = handValue(hidden ? dealer.slice(0, 1) : dealer);

  const badge = <>Saldo <b style={{ color: '#ffe9a6' }}>{grp(balance)}</b> fiche</>;

  return (
    <div className="bjs" style={{ position: 'fixed', inset: 0 }}>
      <style>{CSS}</style>
      <CasScreen
        eyebrow="Casinò IDEAeventi — Tavolo singolo"
        title="Blackjack"
        right={<span className="badge">{badge}</span>}
      >
        <Hero
          label={
            phase === 'bet' ? 'Fai la tua puntata' :
            phase === 'player' ? 'Il tuo turno' :
            phase === 'dealer' ? 'Gioca il mazziere' : 'Esito mano'
          }
          badge={doubled ? 'Raddoppio' : `Puntata ${grp(bet)}`}
        />

        <ScreenFit pad={6} maxScale={1} style={{ flex: 1, minHeight: 0 }}>
          <div className="felt">
            <div className="arc">
              <div className="rowlab">Mazziere{!hidden && dHand.soft ? ' · soft' : ''}</div>
              <div className="hand">
                {dealer.length === 0
                  ? <CardView hidden i={0} />
                  : dealer.map((c, i) => <CardView key={`d${handId}-${i}`} c={c} hidden={hidden && i === 1} i={i} />)}
              </div>
              {dealer.length > 0 && <Totale h={dHand} hidden={hidden && dealer.length > 1} />}
            </div>

            <div className="mid">
              <img src={CAS_LOGO} alt="" style={{ height: 34, opacity: .9 }} />
              <div className="brand">BLACKJACK<small>PAGA 3 : 2 — IL BANCO STA SUL 17</small></div>
            </div>

            <div className="arc">
              {player.length > 0 && <Totale h={pHand} />}
              <div className="hand">
                {player.length === 0
                  ? <CardView hidden i={0} />
                  : player.map((c, i) => <CardView key={`p${handId}-${i}`} c={c} i={i} />)}
              </div>
              <div className="rowlab" style={{ marginTop: 8, marginBottom: 0 }}>Tu{pHand.soft ? ' · soft' : ''}</div>
            </div>
          </div>
        </ScreenFit>

        <div className="bar">
          {phase === 'bet' && (
            <>
              <div className="chips">
                {CHIPS.map(v => (
                  <button key={v} className="chip" disabled={bet + v > balance || bet + v > MAX_BET}
                    onClick={() => addChip(v)}>{v}</button>
                ))}
                <button className="chip" style={{ borderStyle: 'solid', background: '#142a22', color: '#fcf1d7' }}
                  onClick={() => setBet(MIN_BET)}>Azzera</button>
              </div>
              <div className="betline">
                <span>Puntata</span><b>{grp(bet)}</b><span>min {MIN_BET} · max {Math.min(MAX_BET, balance)}</span>
              </div>
              {balance < MIN_BET
                ? <button className="btn" onClick={() => setBalance(START)}>Ricarica {grp(START)} fiche</button>
                : <button className="btn" disabled={bet < MIN_BET || bet > balance} onClick={deal}>Distribuisci</button>}
            </>
          )}

          {phase === 'player' && (
            <div className="acts">
              <button className="btn" onClick={hit}>Carta</button>
              <button className="btn ghost" onClick={stand}>Stai</button>
              <button className="btn ghost" disabled={!canDouble} onClick={double}>Raddoppia</button>
            </div>
          )}

          {phase === 'dealer' && (
            <div className="betline" style={{ minHeight: 46, alignItems: 'center' }}>Il mazziere pesca…</div>
          )}

          {phase === 'result' && result && (
            <>
              <div className={`result ${OUTCOME[result.outcome].lose ? 'lose' : 'win'}`}>
                {OUTCOME[result.outcome].t}
                <small>
                  {result.profit > 0 ? `+${grp(result.profit)} fiche` : result.profit < 0 ? `${grp(result.profit)} fiche` : 'Nessuna variazione'}
                  {'  ·  '}Mazziere {handValue(dealer).total} — Tu {pHand.total}
                </small>
              </div>
              <div className="acts">
                <button className="btn" onClick={newHand}>Nuova mano</button>
                {balance < MIN_BET && <button className="btn ghost" onClick={() => setBalance(START)}>Ricarica {grp(START)}</button>}
              </div>
            </>
          )}
        </div>
      </CasScreen>
    </div>
  );
}
