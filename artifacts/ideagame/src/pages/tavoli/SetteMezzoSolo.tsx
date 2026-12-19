/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Sette e Mezzo — Tavolo SINGOLO (standalone, vs BANCO-CPU) ──────────────────
   UN solo dispositivo, NIENTE rete, NIENTE QR: il giocatore sfida il Banco mosso
   dalla CPU. Saldo fiche locale (parti da 1000), si punta prima di ogni mano.
   Carte siciliane vere (mazzo da 40, atlanti per seme). Regole classiche:
   · 1–7 valgono il loro numero · figure (8 fante, 9 cavallo, 10 re) = ½
   · il RE DI DENARI è la MATTA: vale il valore che vuoi (scelto per non sballare)
   · obiettivo 7½ senza superarlo; se superi → SBALLATO, perdi subito
   · dopo lo STO del giocatore il Banco pesca finché non arriva ad almeno 5½, poi sta
   · se il Banco sballa vince il giocatore; a PARITÀ vince il BANCO (regola classica)
   · vincita 1:1; il 7½ naturale (due carte) paga 2:1.
   Una sola schermata, niente scroll: ScreenFit scala il tavolo per riempire lo schermo.
   Stile coerente col casinò (kit casino-ui + carte siciliane del mazzo Corsa Siciliana). */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScreenFit } from '@/components/ScreenFit';
import { CAS_LOGO, Hero } from '@/casino-ui/kit';
import '@/casino-ui/casino-ui.css';

const AB = (import.meta.env.BASE_URL as string) || '/';

/* ── Carta siciliana (seme + rango 1..10, dove 8/9/10 = fante/cavallo/re) ── */
type Suit = 'coppe' | 'denari' | 'spade' | 'bastoni';
type Card = { suit: Suit; rank: number };
const SUITS: Suit[] = ['coppe', 'denari', 'spade', 'bastoni'];

/* ── Ritagli dall'atlante per seme (stesse misure del mazzo.json verificato) ── */
const ATLAS: Record<Suit, [number, number]> = { coppe: [1983, 793], denari: [1983, 793], spade: [1536, 1024], bastoni: [1536, 1024] };
const RECTS: Record<Suit, Record<number, [number, number, number, number]>> = {
  coppe: { 1: [74, 11, 336, 377], 2: [431, 11, 357, 377], 3: [802, 11, 379, 377], 4: [1194, 11, 362, 377], 5: [1571, 11, 339, 377], 6: [74, 400, 336, 381], 7: [431, 400, 357, 381], 8: [802, 400, 379, 381], 9: [1194, 400, 362, 381], 10: [1571, 400, 339, 381] },
  denari: { 1: [17, 11, 371, 375], 2: [410, 11, 375, 375], 3: [804, 11, 373, 375], 4: [1199, 11, 376, 375], 5: [1596, 11, 371, 375], 6: [17, 399, 371, 379], 7: [410, 399, 375, 379], 8: [804, 399, 373, 379], 9: [1199, 399, 376, 379], 10: [1596, 399, 371, 379] },
  spade: { 1: [17, 16, 289, 461], 2: [319, 16, 293, 461], 3: [623, 16, 290, 461], 4: [925, 16, 293, 461], 5: [1231, 16, 288, 461], 6: [17, 487, 289, 489], 7: [319, 487, 293, 489], 8: [623, 487, 290, 489], 9: [925, 487, 293, 489], 10: [1231, 487, 288, 489] },
  bastoni: { 1: [11, 9, 295, 476], 2: [315, 9, 298, 476], 3: [622, 9, 293, 476], 4: [925, 9, 297, 476], 5: [1231, 9, 296, 476], 6: [11, 495, 295, 505], 7: [315, 495, 298, 505], 8: [622, 495, 293, 505], 9: [925, 495, 297, 505], 10: [1231, 495, 296, 505] },
};
const CARD_RATIO = 0.70;
const isMatta = (c?: Card) => !!c && c.suit === 'denari' && c.rank === 10;
const isFigure = (r: number) => r >= 8; // 8 fante · 9 cavallo · 10 re → ½

/* ── Punteggio della mano con la MATTA scelta al meglio (più alto senza sballare) ── */
type HandScore = { total: number; bust: boolean; mattaValue: number | null };
function handScore(cards: Card[]): HandScore {
  let base = 0; let hasMatta = false;
  for (const c of cards) {
    if (isMatta(c)) { hasMatta = true; continue; }
    base += isFigure(c.rank) ? 0.5 : c.rank;
  }
  if (!hasMatta) return { total: base, bust: base > 7.5, mattaValue: null };
  // la matta prende il valore più alto che non fa sballare (fallback ½)
  let best = 0.5;
  for (const v of [7, 6, 5, 4, 3, 2, 1, 0.5]) { if (base + v <= 7.5) { best = v; break; } }
  const total = base + best;
  return { total, bust: total > 7.5, mattaValue: best };
}
/** 7 → "7", 7.5 → "7½", 0.5 → "½" */
function pt(v: number | null): string { if (v == null) return '—'; const i = Math.floor(v); const half = v - i >= 0.5; return half ? (i === 0 ? '½' : `${i}½`) : String(i); }
const grp = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function freshDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (let r = 1; r <= 10; r++) d.push({ suit: s, rank: r });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

/* ════════════════════════════════════════════════════════════════════════════ */
const START_BALANCE = 1000;
const MIN_BET = 50, STEP = 50;
const BANCO_STAND = 5.5; // il banco pesca finché non arriva ad almeno 5½
const CHIPS = [50, 100, 200, 500];
const CHIP_BG: Record<number, string> = {
  50: 'radial-gradient(circle at 40% 30%,#5aa0f6,#13408a 62%,#0c2d63)',
  100: 'radial-gradient(circle at 40% 30%,#4a4a4a,#111110 62%,#060606)',
  200: 'radial-gradient(circle at 40% 30%,#4fd277,#0c7a33 62%,#064d1f)',
  500: 'radial-gradient(circle at 40% 30%,#c07cf7,#5b1a8a 62%,#3c0f5e)',
};

type Phase = 'bet' | 'player' | 'banco' | 'result';
type Outcome = 'win' | 'natural' | 'lose' | 'bust';

const FONT = `@font-face{font-family:"Baskerville Casino";font-weight:400;src:url(${AB}casino/libre-baskerville-latin-400-normal.woff2) format("woff2");font-display:swap}@font-face{font-family:"Baskerville Casino";font-weight:700;src:url(${AB}casino/libre-baskerville-latin-700-normal.woff2) format("woff2");font-display:swap}`;

const CSS = FONT + `
.sms{font-family:"Baskerville Casino",Georgia,serif;}
.sms .siccard{position:relative;background:#f4f1e6;border-radius:9px;box-shadow:0 4px 9px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.14);overflow:hidden;flex:none;display:grid;place-items:center;animation:smsDeal .42s cubic-bezier(.22,1.1,.4,1) both;}
.sms .siccard .art{background-repeat:no-repeat;}
.sms .siccard.back{background:#2a1a3a url(${AB}corsa-siciliana/dorso-maiolica.png) center/cover;box-shadow:0 4px 9px rgba(0,0,0,.55),inset 0 0 0 1px #0007;}
.sms .siccard.matta{box-shadow:0 0 0 2px #ffdd87,0 0 14px #ffdd8788,0 4px 9px rgba(0,0,0,.55);}
.sms .siccard .mt{position:absolute;top:3px;right:4px;color:#e0a000;font-size:14px;text-shadow:0 1px 2px #fff,0 0 4px #ffdd87;z-index:2;line-height:1;}
.sms .smtot{display:inline-grid;place-items:center;min-width:2em;height:1.55em;padding:0 .4em;border-radius:999px;background:#0c0c08;border:2px solid #e6c268;color:#ffe9a6;font-weight:700;font-family:"Baskerville Casino",Georgia,serif;}
.sms .smtot.bust{border-color:#e0484a;color:#ff9b9b;background:#2a0a0a;}
.sms .smtot.seven{border-color:#8ee6a8;color:#bdf5cf;background:#0a2a14;}

.sms .stage{position:relative;width:1024px;height:620px;flex:none;border-radius:24px;overflow:hidden;color:#fff;display:flex;flex-direction:column;
  background:radial-gradient(ellipse 120% 85% at 50% 22%,#0c7a31 0%,#086226 42%,#044a1a 70%,#022e12 100%);
  box-shadow:inset 0 0 0 7px #11361f,inset 0 0 0 10px #c9972f,inset 0 0 120px #000a,0 24px 64px #000;}
.sms .felt-logo{position:absolute;left:50%;top:52%;transform:translate(-50%,-50%);width:320px;opacity:.06;filter:grayscale(1) brightness(2);pointer-events:none;}

.sms .top{display:flex;align-items:center;justify-content:space-between;padding:16px 24px 8px;z-index:3;}
.sms .brand{display:flex;align-items:center;gap:13px;}
.sms .brand img{width:62px;height:auto;filter:drop-shadow(0 2px 6px #000a);}
.sms .brand .tt{font:700 26px/1 "Baskerville Casino",serif;letter-spacing:.12em;background:linear-gradient(180deg,#fff3c4,#ffdd87 48%,#e0a847);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 1px #000a);}
.sms .brand .st{color:#bfe6cc;font-size:12.5px;letter-spacing:.04em;margin-top:3px;}
.sms .bal{display:flex;align-items:center;gap:10px;background:linear-gradient(180deg,#0d2a19,#061710);border:2px solid #c6992f;border-radius:14px;padding:8px 16px;box-shadow:inset 0 0 0 1px rgba(255,235,160,.16),0 4px 12px #0007;}
.sms .bal .mchip{width:26px;height:26px;border-radius:50%;flex:none;background:radial-gradient(circle at 38% 30%,#5fd481,#1a9247 60%,#0c6a32);box-shadow:0 1px 3px #0009,inset 0 0 0 1px #0004;}
.sms .bal b{font:700 24px/1 "Baskerville Casino",serif;color:#ffe9a6;}
.sms .bal small{display:block;color:#9fe0b4;font-size:10px;letter-spacing:.14em;}

.sms .felt{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;z-index:2;position:relative;}
.sms .zone{width:760px;max-width:92%;border-radius:16px;border:2px solid #b98b38;background:linear-gradient(160deg,rgba(12,39,23,.78),rgba(6,22,13,.78));padding:10px 16px;display:flex;align-items:center;gap:16px;box-shadow:inset 0 0 0 1px rgba(255,235,160,.12),0 4px 12px #0006;}
.sms .zone.turn{border-color:#ffe08a;box-shadow:0 0 22px #ffe08a55,inset 0 0 0 1px rgba(255,235,160,.3);}
.sms .zone .lbl{width:120px;flex:none;text-align:left;}
.sms .zone .lbl .who{font:700 19px/1.1 "Baskerville Casino",serif;color:#ffe9a6;}
.sms .zone .lbl .sub{color:#9fe0b4;font-size:11.5px;margin-top:3px;line-height:1.3;}
.sms .zone .cards{flex:1;display:flex;gap:9px;justify-content:center;align-items:center;min-height:128px;flex-wrap:wrap;}
.sms .zone .score{width:92px;flex:none;display:flex;justify-content:flex-end;}
.sms .vs{font:700 15px/1 "Baskerville Casino",serif;letter-spacing:.3em;color:#e8c879;opacity:.75;}

.sms .ctrl{padding:10px 24px 20px;z-index:3;display:flex;flex-direction:column;align-items:center;gap:10px;}
.sms .ctrl .hero{margin-bottom:4px;}
.sms .chips{display:flex;gap:14px;justify-content:center;align-items:flex-end;}
.sms .chipcol{display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;}
.sms .chip{width:56px;height:56px;border-radius:50%;position:relative;flex:none;box-shadow:0 3px 7px #0009,inset 0 0 0 2px #0003;transition:transform .14s ease;}
.sms .chip::before{content:"";position:absolute;inset:3px;border-radius:50%;border:3px dashed #ffffffe0;}
.sms .chip b{position:absolute;inset:0;display:grid;place-items:center;z-index:1;font:700 16px/1 Georgia,serif;color:#fff;text-shadow:0 1px 2px #000a;}
.sms .chip.off{opacity:.34;filter:grayscale(.5);cursor:not-allowed;}
.sms .chipcol.sel .chip{transform:translateY(-4px) scale(1.06);box-shadow:0 0 0 3px #ffe9a6,0 0 16px #ffe9a6aa,0 5px 9px #0009;}
.sms .step{display:flex;align-items:center;gap:16px;}
.sms .rnd{width:52px;height:52px;border-radius:50%;border:3px solid #e8cd7a;background:radial-gradient(circle at 40% 28%,#201708,#0a0a07);color:#ffe9a6;font:700 32px/1 serif;cursor:pointer;display:grid;place-items:center;box-shadow:0 0 12px #e8c87933,inset 0 2px 5px #fff2,0 3px 6px #0007;}
.sms .rnd:active{transform:scale(.93);} .sms .rnd:disabled{opacity:.4;cursor:default;}
.sms .stepval{min-width:150px;text-align:center;}
.sms .stepval b{font:700 50px/1 "Baskerville Casino",serif;color:#ffe9a6;text-shadow:0 2px 6px #0008;}
.sms .stepval small{display:block;color:#9fe0b4;font-size:11px;letter-spacing:.14em;margin-top:2px;}
.sms .btns{display:flex;gap:14px;}
.sms .gbtn{display:flex;align-items:center;justify-content:center;gap:10px;min-width:210px;padding:15px 26px;border-radius:14px;border:1px solid #f3dea0;background:linear-gradient(180deg,#ffe694,#f0c357 48%,#d59a34 52%,#eab74a);color:#231503;font:700 20px/1 "Baskerville Casino",serif;cursor:pointer;box-shadow:0 3px 0 #7a4d12,0 7px 15px #0007,inset 0 1px 0 #fff8;}
.sms .gbtn:active:not(:disabled){transform:translateY(2px);box-shadow:0 1px 0 #7a4d12;}
.sms .gbtn:disabled{opacity:.5;cursor:default;}
.sms .gbtn.hit{background:linear-gradient(180deg,#2fd06a,#1fb356 50%,#0b7531 52%,#149b47);color:#07230f;border-color:#8ee6a8;box-shadow:0 3px 0 #0a5223,0 7px 15px #0007,inset 0 1px 0 #ffffff55;}
.sms .gbtn.stand{background:linear-gradient(180deg,#ff6a72,#e03a44 50%,#9c0208 52%,#c42028);color:#fff;border-color:#ffb3b3;box-shadow:0 3px 0 #5a0206,0 7px 15px #0007,inset 0 1px 0 #ffffff33;}
.sms .hint{color:#cbd8c9;font-size:13px;text-align:center;max-width:640px;line-height:1.4;}
.sms .hint b{color:#ffe9a6;}

.sms .result{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:radial-gradient(ellipse at 50% 42%,rgba(4,30,14,.62),rgba(2,20,10,.9));z-index:8;animation:smsFade .4s ease both;}
.sms .result .big{font:700 70px/1 "Baskerville Casino",serif;letter-spacing:.03em;animation:smsPop .6s cubic-bezier(.22,1.3,.4,1) both;}
.sms .result .big.win{background:linear-gradient(180deg,#fff3c4,#ffdd87 46%,#e0a847);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 18px rgba(243,201,95,.6));}
.sms .result .big.lose{color:#ff7a7a;text-shadow:0 0 20px rgba(220,40,40,.5);}
.sms .result .sub{color:#e9f3ec;font-size:19px;}
.sms .result .sub b{color:#ffe9a6;}
.sms .result .delta{font:700 34px/1 "Baskerville Casino",serif;}
.sms .result .delta.up{color:#8ee6a8;} .sms .result .delta.down{color:#ff8e8e;}

.sms .foot{color:#9fe0b4;font-size:11px;letter-spacing:.02em;text-align:center;opacity:.8;}

@keyframes smsDeal{from{opacity:0;transform:translateY(-26px) rotate(-6deg) scale(1.12);}to{opacity:1;transform:none;}}
@keyframes smsFade{from{opacity:0;}to{opacity:1;}}
@keyframes smsPop{0%{transform:scale(.6);opacity:0;}60%{transform:scale(1.08);opacity:1;}100%{transform:scale(1);}}
@media (prefers-reduced-motion:reduce){.sms *{animation:none!important;}}
`;

function SicCard({ c, back, w = 88 }: { c?: Card; back?: boolean; w?: number }) {
  const h = Math.round(w / CARD_RATIO);
  if (back || !c) return <div className="siccard back" style={{ width: w, height: h }} />;
  const rect = RECTS[c.suit]?.[c.rank]; const atlas = ATLAS[c.suit];
  if (!rect || !atlas) return <div className="siccard" style={{ width: w, height: h }} />;
  const [rx, ry, rw, rh] = rect; const [aw, ah] = atlas;
  const ratio = rw / rh, frameRatio = w / h;
  let iw: number, ih: number;
  if (ratio < frameRatio) { ih = h; iw = h * ratio; } else { iw = w; ih = w / ratio; }
  const scale = iw / rw;
  return (
    <div className={`siccard${isMatta(c) ? ' matta' : ''}`} style={{ width: w, height: h }}>
      <div className="art" style={{ width: iw, height: ih, backgroundImage: `url(${AB}corsa-siciliana/atlanti/${c.suit}.png)`, backgroundSize: `${aw * scale}px ${ah * scale}px`, backgroundPosition: `${-rx * scale}px ${-ry * scale}px` }} />
      {isMatta(c) && <span className="mt" aria-label="matta">★</span>}
    </div>
  );
}
function Score({ s, size = 15 }: { s: HandScore | null; size?: number }) {
  if (!s) return null;
  return <span className={`smtot${s.bust ? ' bust' : s.total === 7.5 ? ' seven' : ''}`} style={{ fontSize: size }}>{pt(s.total)}</span>;
}

const wait = (ms: number) => new Promise<void>(res => setTimeout(res, ms));

export default function SetteMezzoSolo() {
  const [balance, setBalance] = useState(START_BALANCE);
  const [phase, setPhase] = useState<Phase>('bet');
  const [bet, setBet] = useState(MIN_BET);
  const [player, setPlayer] = useState<Card[]>([]);
  const [banco, setBanco] = useState<Card[]>([]);
  const [bancoRevealed, setBancoRevealed] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [profit, setProfit] = useState(0);
  const [busy, setBusy] = useState(false);
  const deckRef = useRef<Card[]>([]);
  const bancoRef = useRef<Card[]>([]);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const draw = useCallback((): Card => {
    if (deckRef.current.length === 0) deckRef.current = freshDeck();
    return deckRef.current.pop()!;
  }, []);

  const pScore = useMemo(() => (player.length ? handScore(player) : null), [player]);
  const bScore = useMemo(() => (banco.length ? handScore(banco) : null), [banco]);

  const maxBet = balance;
  const broke = balance < MIN_BET;

  const settle = useCallback((pCards: Card[], bCards: Card[], stake: number) => {
    const p = handScore(pCards), b = handScore(bCards);
    let out: Outcome; let delta: number;
    const naturalWin = p.total === 7.5 && pCards.length === 2;
    if (p.bust) { out = 'bust'; delta = -stake; }
    else if (b.bust) { out = naturalWin ? 'natural' : 'win'; delta = naturalWin ? stake * 2 : stake; }
    else if (p.total > b.total) { out = naturalWin ? 'natural' : 'win'; delta = naturalWin ? stake * 2 : stake; }
    else { out = 'lose'; delta = -stake; } // a parità vince il BANCO
    setOutcome(out); setProfit(delta);
    setBalance(v => v + delta);
    setPhase('result');
  }, []);

  // Turno del BANCO-CPU: rivela la carta coperta, poi pesca finché non arriva ad almeno 5½.
  const runBanco = useCallback(async (pCards: Card[], stake: number) => {
    setBusy(true);
    setBancoRevealed(true);
    await wait(650);
    const bCards = [...bancoRef.current];
    let s = handScore(bCards);
    while (s.total < BANCO_STAND && !s.bust) {
      bCards.push(draw());
      bancoRef.current = bCards;
      setBanco([...bCards]);
      await wait(720);
      s = handScore(bCards);
    }
    await wait(450);
    if (!alive.current) return;
    settle(pCards, bCards, stake);
    setBusy(false);
  }, [draw, settle]);

  const startHand = useCallback((stake: number) => {
    deckRef.current = freshDeck();
    setBet(stake);
    setOutcome(null); setProfit(0); setBancoRevealed(false);
    const p = [draw()];
    const b = [draw()];
    bancoRef.current = b;
    setPlayer(p); setBanco(b);
    setPhase('player');
  }, [draw]);

  const hit = useCallback(() => {
    if (phase !== 'player' || busy) return;
    const p = [...player, draw()];
    setPlayer(p);
    const s = handScore(p);
    if (s.bust) { setPhase('banco'); settle(p, bancoRef.current, bet); return; } // sballato: perde subito
    if (s.total === 7.5) { setPhase('banco'); void runBanco(p, bet); } // 7½: sta in automatico
  }, [phase, busy, player, bet, draw, settle, runBanco]);

  const stand = useCallback(() => {
    if (phase !== 'player' || busy) return;
    setPhase('banco');
    void runBanco(player, bet);
  }, [phase, busy, player, bet, runBanco]);

  const nextHand = useCallback(() => {
    setPhase('bet'); setPlayer([]); setBanco([]); bancoRef.current = []; setOutcome(null); setProfit(0); setBancoRevealed(false);
    setBet(b => Math.min(Math.max(MIN_BET, b), Math.max(MIN_BET, balance)));
  }, [balance]);

  const resetBank = useCallback(() => { setBalance(START_BALANCE); nextHand(); }, [nextHand]);

  // badge di stato (occhiello kit) per fase
  const statusBadge = phase === 'bet' ? `Banco sta su ${pt(BANCO_STAND)}`
    : phase === 'player' ? 'Il tuo turno'
      : phase === 'banco' ? 'Gioca il Banco…'
        : outcome === 'win' || outcome === 'natural' ? 'Hai vinto' : 'Hai perso';

  const showBancoBack = phase === 'player' && !bancoRevealed;
  const bancoSub = showBancoBack ? 'Carta coperta' : bScore ? (bScore.bust ? 'Sballato' : bScore.total >= BANCO_STAND ? 'Sta' : 'Pesca') : 'In attesa';

  return (
    <div className="cas sms" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <style>{CSS}</style>
      <div style={{ flex: 1, minHeight: 0 }}>
        <ScreenFit maxScale={1.6} pad={14}>
          <div className="stage">
            <img className="felt-logo" src={CAS_LOGO} alt="" />

            {/* Intestazione: marchio casinò + saldo fiche locale */}
            <div className="top">
              <div className="brand">
                <img src={CAS_LOGO} alt="IDEAeventi Casinò" />
                <div><div className="tt">SETTE E MEZZO</div><div className="st">Tavolo singolo · tu contro il Banco</div></div>
              </div>
              <div className="bal"><span className="mchip" /><div><b>{grp(balance)}</b><small>FICHE</small></div></div>
            </div>

            {/* Tavolo: Banco in alto, giocatore in basso */}
            <div className="felt">
              <div className={`zone${phase === 'banco' ? ' turn' : ''}`}>
                <div className="lbl"><div className="who">BANCO</div><div className="sub">{bancoSub}</div></div>
                <div className="cards">
                  {showBancoBack
                    ? banco.map((_, i) => <SicCard key={i} back w={88} />)
                    : banco.map((c, i) => <SicCard key={i} c={c} w={88} />)}
                  {banco.length === 0 && <SicCard back w={88} />}
                </div>
                <div className="score">{!showBancoBack && <Score s={bScore} size={17} />}</div>
              </div>

              <div className="vs">· VS ·</div>

              <div className={`zone${phase === 'player' ? ' turn' : ''}`}>
                <div className="lbl"><div className="who">TU</div><div className="sub">{pScore ? (pScore.bust ? 'Sballato!' : pScore.total === 7.5 ? 'Sette e mezzo!' : `Hai ${pt(pScore.total)}`) : 'In attesa'}{pScore?.mattaValue != null && <> · ★ matta = {pt(pScore.mattaValue)}</>}</div></div>
                <div className="cards">
                  {player.map((c, i) => <SicCard key={i} c={c} w={88} />)}
                  {player.length === 0 && <SicCard back w={88} />}
                </div>
                <div className="score"><Score s={pScore} size={17} /></div>
              </div>
            </div>

            {/* Comandi per fase */}
            <div className="ctrl">
              <Hero label="7½ · Casinò" badge={statusBadge} />

              {phase === 'bet' && (broke ? (
                <>
                  <div className="hint">Hai finito le fiche. Il banco della serata si riapre a <b>{grp(START_BALANCE)}</b>.</div>
                  <div className="btns"><button className="gbtn" onClick={resetBank}>↻ Ricarica il tavolo</button></div>
                </>
              ) : (
                <>
                  <div className="chips">
                    {CHIPS.map(c => {
                      const off = c > maxBet;
                      return (
                        <div key={c} className={`chipcol${bet === c ? ' sel' : ''}`} onClick={() => { if (!off) setBet(c); }}>
                          <span className={`chip${off ? ' off' : ''}`} style={{ background: CHIP_BG[c] }}><b>{c}</b></span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="step">
                    <button className="rnd" disabled={bet <= MIN_BET} onClick={() => setBet(v => Math.max(MIN_BET, v - STEP))}>−</button>
                    <div className="stepval"><b>{grp(bet)}</b><small>PUNTATA</small></div>
                    <button className="rnd" disabled={bet >= maxBet} onClick={() => setBet(v => Math.min(maxBet, v + STEP))}>+</button>
                  </div>
                  <div className="btns"><button className="gbtn" disabled={bet < MIN_BET || bet > balance} onClick={() => startHand(bet)}>Punta e distribuisci ›</button></div>
                  <div className="hint">Avvicìnati a <b>7½</b> senza sballare · figure = <b>½</b> · il <b>Re di denari</b> è la matta.</div>
                </>
              ))}

              {phase === 'player' && (
                <>
                  <div className="btns">
                    <button className="gbtn hit" disabled={busy} onClick={hit}>🂠 Carta</button>
                    <button className="gbtn stand" disabled={busy} onClick={stand}>✋ Sto</button>
                  </div>
                  <div className="hint">Punti puntati: <b>{grp(bet)}</b> · chiedi <b>Carta</b> per avvicinarti a 7½ o <b>Sto</b> per lasciar giocare il Banco.</div>
                </>
              )}

              {phase === 'banco' && (
                <div className="hint">Il Banco pesca finché non arriva ad almeno <b>{pt(BANCO_STAND)}</b>…</div>
              )}

              {phase === 'result' && (
                <div className="btns"><button className="gbtn" onClick={nextHand}>▸ Nuova mano</button></div>
              )}

              <div className="foot">IDEAeventi · 7½ siciliano · a parità vince il Banco · 7½ naturale paga 2:1 · nessuna puntata reale, fiche virtuali</div>
            </div>

            {/* Overlay esito */}
            {phase === 'result' && outcome && (
              <div className="result">
                <div className={`big ${outcome === 'win' || outcome === 'natural' ? 'win' : 'lose'}`}>
                  {outcome === 'natural' ? 'SETTE E MEZZO!' : outcome === 'win' ? 'HAI VINTO' : outcome === 'bust' ? 'SBALLATO' : 'HAI PERSO'}
                </div>
                <div className="sub">Tu <b>{pt(pScore?.total ?? null)}</b> · Banco <b>{bScore?.bust ? 'sballa' : pt(bScore?.total ?? null)}</b></div>
                <div className={`delta ${profit >= 0 ? 'up' : 'down'}`}>{profit >= 0 ? '+' : ''}{grp(profit)} fiche</div>
                <div className="btns"><button className="gbtn" onClick={nextHand}>▸ Nuova mano</button></div>
              </div>
            )}
          </div>
        </ScreenFit>
      </div>
    </div>
  );
}
