<!-- Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M -->

# Sezione KARAOKE staccata — mappa accoppiamento, piano di sgancio, implementazione

Fondamenta gettate 2026-12-15. Volontà di Andrea: il Karaoke si **stacca** dal
"percorso ideagame" (rinominato **Serata Live**); dentro Serata Live resta SOLO la
parte **karaoke-freestyle**; il Karaoke pieno diventa sezione a sé (come Lockdown/Casinò),
con identità propria ("palco elettrico") e **scoring vocale reale**.

## 1. Mappa dell'accoppiamento attuale

**Backend (api-server)** — tutto già isolato in pochi file:
- `routes/home-karaoke.ts` (625 righe): rotte `/karaoke/*` e `/freestyle/*`, serializzate
  sotto lock di riga; stato in `homeSessionsTable.gameConfig.karaokeHomeState` (version 3).
- `lib/karaoke-home-engine.ts` (532 righe): UN motore con `subMode` =
  `mode_select | karaoke-live | freestyle | mixed`. Il **freestyle vive dentro** questo
  motore (`freestyle*`, `mistoVaiAlFreestyle`, `mistoTornaAlKaraoke`).
- `routes/karaoke.ts` + `routes/freestyle.ts`: versione **legacy** (payload-based) del
  vecchio percorso. `lib/content-generator.ts`, `lib/jonny-voice.ts` toccano karaoke/freestyle.
- Gate tier: `lib/regole-serata.ts` → `GIOCHI_SOLO_FULL = [..., "karaoke-battle", ...]`.

**Frontend (ideagame)**:
- TV: `pages/HomeGame.tsx` → `KaraokeLiveBoard` (v3, gameSlug `karaoke-battle` + ks.version===3),
  più i legacy `KaraokeBoard`/`FreestyleBoard` (mode `home-karaoke`/`home-freestyle`).
- Telefono: `pages/HomeJoin.tsx` (7424 righe) → `KaraokeLiveController` (v3) e i legacy
  `KaraokeController`/`FreestyleController`. Dati condivisi in `data/karaoke-home.ts`.
- Admin: `admin/KaraokeBattle.tsx`, `admin/FreestyleBattle.tsx`.

**Accoppiamento col percorso/Serata Live**: debole. `karaoke-battle` è un gioco a sé
nella ruota giochi (HomeGame), NON un passo interno al percorso. L'unico legame è il
routing per `mode`/`gameSlug` e il gate tier. → Lo sgancio è **organizzativo**, non una
riscrittura della logica.

## 2. Piano di sgancio

| Cosa | Diventa | Dove |
|------|---------|------|
| Karaoke pieno (canto + scoring + palco TV) | **Sezione Karaoke standalone** | nuova `src/sezioni/karaoke/` (questo folder) |
| Parte karaoke-**freestyle** (rap/battle) | **Resta interna a Serata Live** | motore `karaoke-home-engine` subMode `freestyle` |
| Motore `karaoke-home-engine` | **Condiviso**: lo usano entrambe le sezioni | api-server/lib (invariato) |

Passi (ordine, incrementale, niente rimozioni ora):
1. Rinominare lato UI "percorso ideagame" → **Serata Live** (etichette/label; lo slug
   tecnico `percorso-a-risate` può restare).
2. Creare la **sezione Karaoke** come voce di primo livello (parco giochi G2), accanto a
   Lockdown/Casinò, con identità "palco elettrico".
3. In Serata Live esporre SOLO il freestyle (subMode `freestyle`); il Karaoke pieno
   (`karaoke-live`/`mixed`) si raggiunge dalla sezione Karaoke.
4. Vestire `KaraokeLiveBoard`/`KaraokeLiveController` con la nuova identità (mockup-replica).
5. Collegare lo **scoring vocale reale** (modulo DSP) allo score-meter del telefono e al
   centro-TV.
6. Solo DOPO il collaudo: ritirare i legacy `KaraokeController`/`KaraokeBoard`/
   `FreestyleController`/`FreestyleBoard` se non più usati.

## 3. Modulo DSP estratto (fatto)

`src/sezioni/karaoke/dsp/` — portato da comecanto (era inline in `index.src.html`):
- `pitch.ts`: `detectPitch` (McLeod/MPM su NSDF + interpolazione parabolica),
  `PitchTracker` (ex singleton `TRK` → classe per-cantante), helper `hzToMidi`/`midiToHz`/`centsOff`.
- `formants.ts` (opzionale): `formants` (LPC Levinson-Durbin) + `vowelWeights` (vocale cantata).
- `index.ts`: barrel. `pitch.test.ts`: **7/7 verde** su seni sintetici (≤5 cent puro,
  niente salti d'ottava con armoniche, silenzio/rumore→0, tracker su melodia). Compila pulito.

## 4. Mockup-replica (setup fatto)

`src/sezioni/karaoke/mockup-spec/` — `palco-tv.spec.md` e `telefono-controller.spec.md`:
frame approvati (1360×768), regioni misurate normalizzate, palette token, invariante
"una schermata no-scroll", gate numerico. Pronti per la costruzione (loop di critica all'ingegnere capo).

## 5. Prossimi passi

- UI rename → Serata Live; registrare la sezione Karaoke nel parco giochi G2.
- Costruire TV palco + controller dai due SPEC (visual-craft + loop ≥3 giri).
- Cablare DSP→score-meter (mic telefono → `detectPitch`/`PitchTracker` → cent dal target).
- Collaudo (skill `collaudo`, harness API) prima di ritirare i legacy.
