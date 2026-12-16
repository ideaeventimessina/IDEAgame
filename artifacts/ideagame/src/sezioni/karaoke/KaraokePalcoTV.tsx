/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* KaraokePalcoTV — tabellone TV della sezione KARAOKE ("palco elettrico").
   Identità propria approvata (palco_score.png): indaco + neon magenta/ciano, anello
   luminoso, maxischermi LED laterali, folla. "Guitar Hero del canto": al centro il
   punteggio + il testo che scorre + la traccia di intonazione. Una schermata, no scroll
   (ScreenFit su stage fisso 1920×1080). Regioni dalla spec mockup-replica palco-tv.spec.md.

   NOTA: qui è lo SCHELETRO visivo con dati di esempio, per il giudizio di Andrea; il
   cablaggio al motore karaoke-home-engine (cantante reale, pitch dal DSP, score) segue. */

import { ScreenFit } from '@/components/ScreenFit';

const BG = `${import.meta.env.BASE_URL}karaoke/palco-bg.png`;

const K = {
  magenta: '#FF2EA6',
  ciano: '#27E7FF',
  oro: '#F5C877',
  testo: '#EAF0FF',
  pannello: 'rgba(14,6,24,0.58)',
};

// dati di esempio (verranno dal motore)
const BRANO = { titolo: 'Nel blu dipinto di blu', artista: 'Domenico Modugno' };
const CANTANTE = { nome: 'BEA', colore: '#FF2EA6', punti: 8420, accuratezza: 92 };
const CODA = ['Cleo', 'Dario', 'Gina'];
const LYRIC_ORA = 'Volare… oh, oh!';
const LYRIC_DOPO = 'Cantare… oh, oh, oh, oh!';
// traccia intonazione: altezze note target (0..1) e posizione cantata
const NOTE = [0.4, 0.55, 0.7, 0.62, 0.8, 0.95, 0.72, 0.5, 0.6, 0.78, 0.9, 0.66];
const SUNG_IDX = 7; // dove sta cantando ora

export default function KaraokePalcoTV() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0E0618', overflow: 'hidden' }}>
      <style>{`
        @keyframes kPulse { 0%,100%{opacity:.85;transform:scale(1)} 50%{opacity:1;transform:scale(1.04)} }
        @keyframes kGlow  { 0%,100%{filter:drop-shadow(0 0 14px ${K.magenta})} 50%{filter:drop-shadow(0 0 26px ${K.magenta})} }
      `}</style>

      <ScreenFit maxScale={1}>
        <div style={{ width: 1920, height: 1080, position: 'relative', background: `#0E0618 url(${BG}) center / cover no-repeat`, fontFamily: "'Outfit',system-ui,sans-serif", color: K.testo }}>

          {/* ── Wordmark KARAOKE (alto-sx) ───────────────────────────── */}
          <div style={{ position: 'absolute', left: 54, top: 42, display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ fontSize: 38, fontWeight: 900, letterSpacing: '0.14em', background: `linear-gradient(90deg,${K.ciano},${K.magenta})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', textShadow: `0 0 30px ${K.magenta}55` }}>
              KARAOKE
            </div>
            <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.2em', color: K.testo, opacity: 0.55, border: `1px solid ${K.ciano}66`, borderRadius: 999, padding: '4px 12px' }}>SERATA · LIVE</span>
          </div>

          {/* ── Titolo brano (alto-centro) ───────────────────────────── */}
          <div style={{ position: 'absolute', top: 40, left: '50%', transform: 'translateX(-50%)', textAlign: 'center' }}>
            <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '0.24em', color: K.ciano, opacity: 0.85 }}>♪ ORA IN SCENA</div>
            <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: '-0.01em' }}>{BRANO.titolo}</div>
            <div style={{ fontSize: 15, opacity: 0.6 }}>{BRANO.artista}</div>
          </div>

          {/* ── Dentro l'ANELLO (cx 960, cy ~235): tempo ─────────────── */}
          <div style={{ position: 'absolute', left: 960, top: 235, transform: 'translate(-50%,-50%)', textAlign: 'center', animation: 'kPulse 2.4s ease-in-out infinite' }}>
            <div style={{ fontSize: 72, fontWeight: 900, lineHeight: 1, textShadow: `0 0 28px ${K.magenta}` }}>01:48</div>
            <div style={{ fontSize: 15, letterSpacing: '0.25em', opacity: 0.7, marginTop: 4 }}>TEMPO</div>
          </div>

          {/* ── CENTRO LIBERO #5 (sotto l'anello): score + testo + pitch ──
               Parto a y=470 per non collidere con l'anello (che arriva a ~0.46→497). */}
          <div style={{ position: 'absolute', left: 576, top: 470, width: 768, height: 300, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 10 }}>

            {/* score + accuratezza */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
              <div style={{ fontSize: 78, fontWeight: 900, lineHeight: 1, letterSpacing: '-0.02em', color: '#fff', textShadow: `0 0 34px ${K.magenta}` }}>
                {CANTANTE.punti.toLocaleString('it-IT')}
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: 14, letterSpacing: '0.2em', opacity: 0.6 }}>PUNTI</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: K.ciano, textShadow: `0 0 18px ${K.ciano}` }}>{CANTANTE.accuratezza}%</div>
              </div>
            </div>

            {/* testo che scorre */}
            <div style={{ marginTop: 4, textAlign: 'center' }}>
              <div style={{ fontSize: 56, fontWeight: 900, letterSpacing: '-0.01em', color: '#fff', animation: 'kGlow 1.6s ease-in-out infinite' }}>{LYRIC_ORA}</div>
              <div style={{ fontSize: 28, fontWeight: 700, opacity: 0.4, marginTop: 6 }}>{LYRIC_DOPO}</div>
            </div>

            {/* traccia intonazione — "Guitar Hero del canto" */}
            <div style={{ marginTop: 14, width: 640, height: 92, position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6 }}>
              {NOTE.map((h, i) => {
                const attiva = i === SUNG_IDX;
                return (
                  <div key={i} style={{ flex: 1, height: `${h * 100}%`, borderRadius: 6, background: attiva ? K.magenta : `${K.ciano}5e`, boxShadow: attiva ? `0 0 20px ${K.magenta}` : `0 0 8px ${K.ciano}44`, transition: 'all .2s' }} />
                );
              })}
              {/* indicatore "YOU" */}
              <div style={{ position: 'absolute', left: `${(SUNG_IDX + 0.5) / NOTE.length * 100}%`, top: -22, transform: 'translateX(-50%)', fontSize: 13, fontWeight: 900, color: K.magenta }}>▲ TU</div>
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: '0.1em', color: K.oro, textShadow: `0 0 16px ${K.oro}`, marginTop: 4 }}>PERFETTO!</div>
          </div>

          {/* ── LED SINISTRO #2 (202–509 × 227–756): cantante attivo ──── */}
          <div style={{ position: 'absolute', left: 230, top: 300, width: 250, textAlign: 'center' }}>
            <div style={{ width: 128, height: 128, borderRadius: '50%', margin: '0 auto', background: CANTANTE.colore, border: `4px solid #fff`, boxShadow: `0 0 34px ${CANTANTE.colore}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 52, fontWeight: 900, color: '#fff' }}>
              {CANTANTE.nome[0]}
            </div>
            <div style={{ fontSize: 34, fontWeight: 900, marginTop: 12 }}>{CANTANTE.nome}</div>
            <div style={{ display: 'inline-block', marginTop: 6, padding: '5px 14px', borderRadius: 999, background: `${K.magenta}22`, border: `1px solid ${K.magenta}`, color: K.magenta, fontSize: 14, fontWeight: 800, letterSpacing: '0.08em' }}>🎤 STA CANTANDO</div>
          </div>

          {/* ── LED DESTRO #3 (1430–1738 × 227–756): coda ────────────── */}
          <div style={{ position: 'absolute', left: 1450, top: 300, width: 280 }}>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '0.22em', color: K.ciano, textAlign: 'center', marginBottom: 14 }}>IN CODA</div>
            {CODA.map((n, i) => (
              <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', marginBottom: 10, borderRadius: 14, background: K.pannello, border: '1px solid rgba(255,255,255,0.12)' }}>
                <span style={{ width: 30, height: 30, borderRadius: 8, background: `${K.ciano}22`, border: `1px solid ${K.ciano}66`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 900, color: K.ciano }}>{i + 1}</span>
                <span style={{ fontSize: 22, fontWeight: 800 }}>{n}</span>
              </div>
            ))}
          </div>

        </div>
      </ScreenFit>
    </div>
  );
}
