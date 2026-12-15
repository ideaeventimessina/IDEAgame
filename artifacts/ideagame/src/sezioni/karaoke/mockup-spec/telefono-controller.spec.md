<!-- Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M -->

# SPEC — Telefono-controller "Mic cromo" (Karaoke)

> SCHELETRO mockup-replica (fase fondamenta). NON è la UI finale: solo frame,
> misure e invarianti. Costruzione e loop di critica visiva all'ingegnere capo.

## Frame di riferimento (approvati 2026-12-15)

- Primario: `karaoke-id/phone.png` — mano che tiene il telefono; sullo schermo:
  microfono cromo/oro in alto, **score-meter verticale** a destra, **onde sonore**
  orizzontali sul fondo indaco/viola.
- Il frame mostra il telefono in prospettiva: le misure sotto sono per la **viewport
  propria** del controller (ritratto), non per i pixel inclinati del frame.

## Canvas e invariante schermo

- Viewport di progetto: **ritratto mobile**, riferimento **390×844** (logico, iPhone-class);
  layout fluido con `min()/clamp()`, safe-area insets rispettati.
- INVARIANTE FERREA (memoria [una schermata, no scroll]): il controller entra in UNA
  schermata, **nessuno scroll**. Testo auto-shrink, niente overflow verticale.
- Il controller è un client del motore `karaoke-home-engine` (stato via socket
  `home:karaoke_state`): la grafica cambia con `subMode`/`karaokePhase`, mai scroll.

## Regioni (normalizzate sulla viewport ritratto 390×844)

| # | Regione | x0 | y0 | x1 | y1 | Note |
|---|---------|----|----|----|----|------|
| 1 | Header mic cromo | 0.00 | 0.00 | 1.00 | 0.14 | icona microfono cromo/oro (materiale-firma) + nickname |
| 2 | Onde sonore (sfondo) | 0.00 | 0.14 | 1.00 | 0.86 | strisce orizzontali magenta/indigo che reagiscono al mic |
| 3 | **Score-meter verticale** | 0.78 | 0.18 | 0.96 | 0.82 | barra segmentata ciano(basso)→magenta(alto); riempimento = punteggio live |
| 4 | Zona centrale azione | 0.06 | 0.20 | 0.74 | 0.80 | testo brano / coda / voto / pulsanti di fase |
| 5 | Barra azione primaria | 0.06 | 0.86 | 0.94 | 0.98 | CTA di fase (prenota, canta, vota, "voglio rappare") |

## Palette

Stessi token della TV (`palco-tv.spec.md`): notte indaco/viola, neon magenta `#FF2EA6`
+ ciano `#27E7FF`, oro spot `#F5C877`, microfono **cromo** come materiale-firma.

## Dati e sorgenti (già esistenti, da riusare — NON duplicare)

- Stato di gioco: `KaraokeLiveController` in `src/pages/HomeJoin.tsx` (socket + fetch
  `/api/home/sessions/:id/karaoke/*` e `/freestyle/*`). La nuova grafica VESTE questo
  controller, non ne riscrive la logica.
- **Scoring vocale reale**: `src/sezioni/karaoke/dsp` (`detectPitch` + `PitchTracker`).
  Il mic del telefono alimenta il DSP; l'uscita (cent dal target, chiarezza) pilota lo
  score-meter #3. Oggi il freestyle usa il mic solo per validare parole: lo scoring
  d'intonazione è il nuovo pezzo che il DSP abilita.

## Stati da coprire

`mode_select` (scelta) · `queue_open`/ricerca brano · `duration_select` · sono-io-che-canto
(`playing`) · `voting` · freestyle (`booking`/`battling`) · modo `mixed` (barra "voglio rappare").

## Controllo numerico (gate mockup-replica)

- [ ] Ogni regione entro ±2% della box normalizzata.
- [ ] Nessuno scroll a 390×844, 360×640 (Android piccolo) e 430×932 (telefono grande).
- [ ] Score-meter #3 legato all'uscita reale del DSP (non un placeholder animato).
- [ ] Palette: solo i token dell'identità Karaoke.
- [ ] Confronto affiancato con `phone.png` al passo finale (giudizio visivo: ingegnere capo).
