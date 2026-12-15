<!-- Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M -->

# SPEC — Schermata TV "Palco elettrico" (Karaoke)

> SCHELETRO mockup-replica (fase fondamenta). NON è la UI finale: qui si fissano
> frame di riferimento, misure e invarianti. La costruzione sezione-per-sezione e
> il loop di critica visiva (≥3 giri di screenshot) spettano all'ingegnere capo.

## Frame di riferimento (approvati 2026-12-15)

- Primario (vuoto, centro libero per lo scoring): `karaoke-id/palco_score.png`
- Atmosfera piena (microfono + folla): `karaoke-id/tv_stage.png`
- Lounge/attesa: `karaoke-id/lounge.png`
- Tutti **1360×768** (≈16:9). Percorso book: `/private/tmp/.../scratchpad/karaoke-id/`.

## Canvas e invariante schermo

- Canvas TV di progetto: **1920×1080** (16:9), scalato a schermo con `computeFitScale`
  (`src/lib/fitScale.ts`) come gli altri tabelloni HOME.
- INVARIANTE FERREA (memoria [una schermata, no scroll]): tutto entra in **una**
  schermata, nessuno scroll/overflow su TV, regìa e telefono. Palco fisso scalato +
  testo auto-shrink.
- Fattore di mappatura frame→canvas: ×1.4118 in X (1920/1360), ×1.4063 in Y (1080/768).
  Le misure sotto sono in **frazioni normalizzate** (0..1) del frame, indipendenti dal canvas.

## Regioni misurate (normalizzate sul frame 1360×768)

| # | Regione | x0 | y0 | x1 | y1 | Note |
|---|---------|----|----|----|----|------|
| 1 | Anello luminoso (ring) | 0.40 | 0.02 | 0.60 | 0.46 | cx≈0.50, cy≈0.24, Ø≈0.21 larghezza; doppio anello neon magenta+ciano |
| 2 | Maxischermo LED sinistro | 0.105 | 0.21 | 0.265 | 0.70 | pixel-LED, leggermente in prospettiva |
| 3 | Maxischermo LED destro | 0.745 | 0.21 | 0.905 | 0.70 | speculare al #2 |
| 4 | Fasci laser | 0.30 | 0.05 | 0.70 | 0.45 | dietro il ring, divergono verso i lati bassi |
| 5 | **CENTRO LIBERO (scoring)** | 0.30 | 0.30 | 0.70 | 0.72 | zona buia: punteggio + testo scorrevole ("Guitar Hero del canto"). NON coprire con video |
| 6 | Pavimento riflettente | 0.00 | 0.70 | 1.00 | 0.90 | riflessi dei neon, ancora visiva del palco |
| 7 | Folla + lucine telefoni | 0.00 | 0.85 | 1.00 | 1.00 | puntini luminosi animati in basso |

## Palette (identità "palco elettrico", da project_rifacimento_programma.md)

```
--k-notte-1:   #1A0B2E   /* indaco profondo (alto sfondo) */
--k-notte-2:   #0E0618   /* quasi-nero (fondo scena / centro) */
--k-magenta:   #FF2EA6   /* neon primario */
--k-ciano:     #27E7FF   /* neon secondario */
--k-oro-spot:  #F5C877   /* spot caldo dall'alto */
--k-cromo:     microfono cromo = materiale-firma (gradiente argento→bianco)
```

## Livelli di composizione (z, dal fondo)

1. Gradiente notte indaco→nero (sfondo).
2. Fasci laser magenta/ciano (additivi, animati lenti).
3. Maxischermi LED laterali (texture pixel animata; ospitano cam/nickname/reaction).
4. Anello luminoso in alto (pulsa a tempo).
5. Pavimento riflettente (riflesso dei livelli 2–4).
6. **Centro libero**: HUD scoring + testo scorrevole del brano (sopra tutto, ma dentro box #5).
7. Folla + lucine (foreground basso, non invade il centro).

## Slot dinamici (dove vanno i dati del gioco)

- `#5 CENTRO`: punteggio live (score-meter), nota target vs nota cantata, testo che scorre.
- `#2/#3 LED`: cantante attivo (nickname + avatarColor), prossimo in coda, reaction emoji.
- `#1 ANELLO`: countdown fase / pulsazione a tempo.
- Reaction floating e QR "saldato" (join) come overlay, fuori dal box #5.

## Stati da coprire (dal motore `karaoke-home-engine`)

`mode_select` · `duration_select` · `queue_open` · `playing` · `voting` · awards.
(Nel modo `mixed` la stessa scena ospita anche il freestyle: vedi sezione Serata Live.)

## Controllo numerico (gate mockup-replica, da passare prima del "fatto")

- [ ] Ogni regione costruita entro ±2% della box normalizzata sopra.
- [ ] Box #5 resta libero (nessun video/elemento opaco dentro) in ogni stato.
- [ ] `computeFitScale` tiene tutto dentro altezza+larghezza a 1920×1080, 1280×720, e su telefono-regìa.
- [ ] Palette: solo i token sopra; nessun viola-lobby IDEAgame, nessun verde/oro Casinò, nessun petrolio Lockdown.
- [ ] Confronto affiancato con `palco_score.png` al passo finale (giudizio visivo: ingegnere capo).
