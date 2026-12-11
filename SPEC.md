<!-- Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M -->
# SPEC — 06-cucina (telefono giocatore, fase sfida CUCINA)

Larghezza di costruzione: **360 CSS @3x** (mockup 1080×2340). Margine laterale contenuto: **24px**.

## Colori (da measure.json)
- Petrolio fondo: `#0e2527` (base) / `#0b2528` (fondo basso)
- Pannello/area testo: `#163b3d`
- Oro: `#e2bd77`  · Crema testo: `#f7ebd5`
- Rame (dalla foto cappa): toni `#703a1e`/`#854222` — vengono dalla SCENA, non da CSS

## Struttura (sezioni, y in CSS)
- §01 y0–45 — **Testata**: `LOCKDOWN` (serif oro ~22px, x24) a sx · pill `640 L€` a dx (bordo oro, radius 50).
- §02 y45–295 — **Eroe** sopra la foto della cappa in rame:
  - kicker `CUCINA / 40 L€ PER RICETTA` (oro, ~11px, uppercase, tracking ~.18em, y~88) · a dx pill **timer** `00:42`.
  - Titolo `Cosa metti in tavola?` serif crema ~44px, 2 righe, y~115–200.
  - Lead `Ingrediente: <ingrediente>.\nScrivi una ricetta per volta.` crema ~16px, y~210–250.
- (label) `LA TUA RICETTA` — oro tenue/crema, ~11px uppercase, y~275.
- §03 y295–423 — **UN SOLO campo di testo** (textarea), bg `#163b3d`, radius ~16, bordo oro tenue, padding ~20; placeholder `Pasta al pomodoro\ncon basilico fresco` crema ~17px. Altezza ~128.
- §04 y423–463 — riga `Dopo l'invio puoi aggiungerne un'altra.` muted ~13px, SOTTO il campo.
- §05 y463–679 — spazio (la scena cucina sfuma nel petrolio). Spinge il bottone in basso.
- §06 y679–728 — **bottone** `Invia risposta` oro pieno, full-width (x24–336), radius ~12, testo INK bold ~18px centrato.
- §07 y728–780 — `Puoi inviare quando hai finito.` centrato, muted ~13px.

## Differenze con l'implementazione attuale (DA CORREGGERE)
1. NON 3 righe numerate + "＋ Aggiungi ricetta" → **un solo textarea**.
2. NON "Invia elenco" → **"Invia risposta"**.
3. kicker NON "RICETTE" → **"CUCINA / 40 L€ PER RICETTA"**.
4. lead due frasi: ingrediente **+** "Scrivi una ricetta per volta."
5. label `LA TUA RICETTA` tra lead e campo.
6. `Dopo l'invio…` SOTTO il campo (non dentro).
7. hint finale `Puoi inviare quando hai finito.`
8. **NESSUNA griglia di voto** su questa schermata (il voto è la 16-voto, schermata separata).
