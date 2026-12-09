# ART.md — DNA visivo di "Notte veneziana" (mockup club, IDEAgame adulti)

## 1. La parola

**Cosa deve provare chi apre nei primi 2 secondi:** `complicità`

**La frase di controllo:** è sensuale come il ballo in maschera di *Eyes Wide Shut* o un invito di carta
spessa per una festa privata a Venezia, non sensuale come un sito di incontri con foto e cuoricini rosa.

## 2. Riferimenti

| # | Cosa | Cosa rubiamo esattamente |
|---|------|--------------------------|
| 1 | Eyes Wide Shut, la sala del ballo in maschera | nero quasi totale, volti sostituiti da maschere, un solo rosso |
| 2 | Inviti del Ballo del Doge (carta avorio, inchiostro nero) | serif alto e contrastato, maiuscoletto spaziato, cornici sottili |
| 3 | Specchi veneziani molati (Murano) | cornice a più filetti, riflesso obliquo che attraversa il vetro |

**Anti-riferimenti:** app di dating (cuori, swipe, rosa/viola), casinò online (oro saturo, luci a pioggia),
qualunque cosa con foto di corpi.

## 3. Luce

- **Sorgente principale:** candela alto-sinistra, 30°, calda 2700K
- **Riempimento:** quasi nullo, rosso scurissimo riflesso dal velluto
- **Ombra standard:** `0 2px 4px oklch(0.05 0.02 25 / .6), 0 40px 80px -20px oklch(0.06 0.04 25 / .75)`
  (cade in basso a destra, colore vino scuro, mai grigio)
- **Nero più scuro:** `oklch(0.11 0.012 20)` — **bianco più chiaro:** `oklch(0.96 0.018 85)` (avorio)

## 4. Colore

| Ruolo | Valore | Uso |
|---|---|---|
| Fondo 0 | `oklch(0.11 0.012 20)` | pagina, velluto |
| Fondo 1 | `oklch(0.155 0.016 22)` | schermi dei telefoni |
| Fondo 2 | `oklch(0.21 0.02 25)` | carte, opzioni |
| Testo primario | `oklch(0.95 0.018 85)` | avorio |
| Testo secondario | `oklch(0.72 0.025 75)` | avorio spento |
| Bordo | `oklch(0.34 0.035 50)` | filetti, bordi carte |
| Materia (oro antico) | `oklch(0.72 0.06 80)` | SOLO ornamenti e cornici, mai testo d'azione |
| **Accento: rosso lacca** | `oklch(0.56 0.19 27)` | il filo fra le due maschere, il "sì", max 5% |

## 5. Tipografia

- **Display:** Cormorant Garamond (300/500 corsivo) — sopra 28px
- **Testo:** Figtree 400/500

| Ruolo | Dimensione | Peso | Interlinea | Spaziatura |
|---|---|---|---|---|
| Display pagina | 88px | 300 | 0.92 | -0.025em |
| Titolo schermo | 34px | 500 corsivo | 1.0 | -0.01em |
| Corpo | 16px | 400 | 1.55 | 0 |
| Micro | 11px | 500 maiuscoletto | 1.3 | +0.18em |

Rapporto 88/11 = 8×.

## 6. Spazio e ritmo

- Unità 8px. Testo max 62 caratteri. Respiro fra sezioni 120px desktop / 72px mobile.
- Denso: dentro i telefoni. Vuoto: attorno, il velluto respira.
- Raggi: 4px chip, 14px carte, 44px telefono, 50% avatar.

## 7. Movimento

- Curva `cubic-bezier(0.16, 1, 0.3, 1)`; micro 160ms, transizione 380ms, cinematica 1600ms
- Si muovono: le due maschere del teaser (si avvicinano lente), il riflesso dello specchio, il "doppio sì"
- Non si muove mai: il testo
- `prefers-reduced-motion`: sì

## 8. Materia

- Grana 3.5% su tutta la pagina (feTurbulence)
- Velluto: gradiente radiale bordeaux appena percepibile dietro i telefoni
- **Il dettaglio impossibile:** il riflesso obliquo che scorre sul vetro dello specchio e la maschera che
  segue il mouse in leggera prospettiva

## 10. Voce dei testi

- Persona: tu. Registro: sussurrato, complice, mai volgare. Titoli di 3-6 parole.
- Bandite: "rivoluzionario", "esperienza unica", "match perfetto".

## Registro delle decisioni

| Data | Decisione | Perché |
|---|---|---|
| 2026-10-07 | Nessuna foto reale nei mockup: avatar = maschere | coerente con la scelta di non generare immagini di corpi degli ospiti |
| 2026-10-07 | Rosso lacca unico accento, oro solo come materia | evita l'effetto casinò |
