# Piano "10 su 10" — ogni gioco, ogni asse

Obiettivo: portare **ogni voce** (Tecnica · Estetica · Funzionale · Giocabilità) di
**ogni gioco** della piattaforma al massimo. Base: i collaudi giocati del 26/12/2026.

**Cosa vuol dire 10 su ogni asse**
- **Tecnica 10** — carica veloce, zero errori JS, flusso host→telefono→gioco solido, stato sincronizzato.
- **Estetica 10** — livello app di mercato: coerente col tema del gioco, niente placeholder/blob/modelli rotti, una schermata senza scroll.
- **Funzionale 10** — il gioco parte e arriva alla fine senza intoppi, feedback chiaro a ogni azione.
- **Giocabilità 10** — un nuovo giocatore capisce subito obiettivo e comandi e si diverte.

Legenda stato attuale: 🟩 ok · ✅ già fatto · 🟥 bug reale · 🟧 artefatto banco (401, da riverificare prod) · 🔒 gating previsto.

---

## FASE 0 — Fondamenta trasversali (alzano il "Funzionale" di quasi tutti)

Queste non sono di un gioco solo: sistemano più voti insieme.

1. **Banco autenticato per i test.** Oggi il banco locale risponde 401 su molti endpoint → falsa Lockdown, Coppie, Sette e Mezzo. Serve mintare una sessione staff/token sul banco e ripetere i collaudi, così i voti "Funzionale" di quei giochi si misurano davvero (e non su un 401 dell'ambiente).
2. **UX join — cambia partita.** `/home/join` ri-aggancia la vecchia sessione invece di offrire il form codice. Aggiungere "Esci / Cambia partita" (pulsante + reset localStorage mirato). Alza la Tecnica/Funzionale di TUTTI i party game.
3. **Audio TV.** Resta un tap "Attiva audio" (policy browser), ma un solo gesto deve sbloccare tutto l'audio della serata; SaraMusica/Sfida Ballo dipendono da questo.
4. **Regola "una schermata, no scroll"** applicata ovunque: audit viewport su ogni gioco (il caso peggiore è il Biliardo casinò, vedi sotto).
5. **Marchio unico.** IDEAeventi (testo) + Jonny vinyl su OGNI ingresso: togliere la vecchia mascotte bambino da `/home/join` e il logo "IDEA GAMES" da `/login`. Unifica l'Estetica della Home e degli ingressi.
6. **Pannello "come si gioca" standard** (obiettivo + comandi) per ogni gioco — già fatto sulla Sport Arena, da estendere a biliardo, tavoli casinò e party. Alza la Giocabilità ovunque.

---

## FASE 1 — Bug bloccanti 🟥 (da insufficiente a giocabile)

### Parola alle Spalle — oggi 1/5/1/1
- **Funzionale/Tecnica**: fixare il **crash su "Avanti"** (map su array undefined, round "1/0"): guardia sui dati del round + gestione "0 round / payload non caricato" + generare davvero i round. → sblocca il gioco.
- **Giocabilità**: dopo il fix, verificare il flusso "parola sulla schiena" (chi indovina vede, chi gioca no) e aggiungere il pannello obiettivo+comandi.
- Per il 10: round sempre pieni, timer chiaro, feedback "indovinato/sbagliato".

### Equitazione (Sport Arena) — oggi 3/1/3/3
- **Estetica**: sostituire i **cavalli-blob senza testa** con un modello vero (cavallo + cavaliere) in stile arcade pulito (Switch Sports), coerente con gli altri Arena.
- Per il 10: animazione galoppo/salto credibile, ombre di contatto, pista leggibile.

### Nuoto (Sport Arena) — oggi 3/2/3/2
- **Estetica/Giocabilità**: **raddrizzare la camera** (nuotatore centrato, non schiacciato a destra), togliere il bagliore accecante e il buio a sinistra; inquadratura che fa capire dove sei e la corsia.
- Per il 10: vasca leggibile, barra ritmo chiara, avversari visibili.

### Basket (Sport Arena) — oggi 3/2/3/2.5
- **Estetica**: togliere il **blob scuro fisso** a centro campo; rendere la **palla sempre visibile** (dimensione/colore/contrasto).
- Per il 10: canestro e tabellone leggibili, feedback del tiro.

### Roulette (casinò) — oggi 2/3/1/1 → ✅ parziale
- ✅ Fatto: QR per posto libero + ingresso `?rjoin` (niente spinner infinito). **Da verificare a schermo.**
- Restante per il 10: **codice tavolo visibile** + affordance "gira la ruota" evidente + regole in pagina.

### Corsa Siciliana — regìa (casinò) — oggi 4/5/3/4
- **Funzionale**: la vista `?sicregia=` è **schermo nero + spinner** (DOM presente, non dipinge). Stesso sintomo del giocatore casinò bloccato su "Carico il tavolo" → **causa comune da trovare** (un `scale`/transform o stile che azzera il palco). Un fix può sistemare entrambi.
- Per il 10: regìa dipinge, pesca carta + QR + assegna dealer funzionanti; cavalli non si sovrappongono alle etichette dei semi.

### Biliardo Club (casinò) — oggi 4/3/2/2
- **Estetica**: **inquadratura monitor** rotta (tavolo in basso-dx, vuoto nero, bilie tagliate) → centrare/scalare al viewport (regola una-schermata).
- **Funzionale/Giocabilità**: oggi serve login + 2 giocatori con selfie, niente CPU. Aggiungere **fallback CPU** (come Ippodromo Sprint) e un avvio a tavolo scarico. Usare il motore del flagship (fisica + stecca + moviola) già sistemato.

### Home / Portale — oggi 4/4/4/—
- **Estetica**: generare le **3 icone mancanti** (Roulette/Blackjack/Sette e Mezzo, oggi `src=""` → emoji); unificare il **marchio** (vedi Fase 0 punto 5).
- Per il 10: catalogo tutto illustrato, accesso/login dentro la nuova home, badge Gratis/Premium coerenti.

---

## FASE 2 — Da "buono" a "10" (rifinitura per gioco)

### Nomi Cose Città — 5/5/5/5 🟩
Già top in locale. Per blindare il 10: verifica su mobile vero (tastiera) e con più telefoni; mantenere l'identità pop-art.

### Quizzone — 5/4/5/5
- **Estetica → 10**: schermata risposte più "da show" (meno standard): tipografia, transizioni, Jonny che reagisce giusto/sbagliato.

### Serata Live — 5/5/5/4
- **Giocabilità → 10**: rendere evidente che è un "contenitore" (una riga che spiega "scegli e lancia i giochi"); onboarding del conduttore.

### SaraMusica — 5/4/5/4
- **Estetica → 10**: cornice "palco musicale" attorno alla clip; **Giocabilità → 10**: forzare il prompt "attiva audio TV" prima del primo round (altrimenti si gioca al buio).

### Sfida Ballo — 4/4/4/3
- **Estetica/Giocabilità → 10**: aggiungere l'**overlay "Guitar Hero"** (passi/frecce) sopra il video — oggi c'è solo la barra punteggio, il novizio non sa cosa imitare. Fallback senza sensore (tap a ritmo).

### Gioco Coppie — 3/5/3/2
- **Funzionale → 10**: riverificare il **flip carta** su backend autenticato (il 401 è del banco); garantire persistenza del move e sync TV↔telefono.
- **Giocabilità → 10**: turno e power-up chiari, feedback su coppia trovata.

### Lockdown — 3/5/2/2
- **Funzionale → 10**: "Apri la prima stanza" torna 401 in locale → verificare su backend autenticato con **cast ≥4**; flusso costante di istruzioni per ruolo/fase (Master/Spia) già impostato, da completare dove muto.
- Estetica già top (petrolio+oro): mantenere.

### Karaoke — 4/5/2/1 🔒
- È dietro il **paywall Live** (gating previsto). Per dare un voto pieno di Funzionale/Giocabilità serve provarlo con accesso Live: schermo intero del video YouTube + punteggi che appaiono (come da tua indicazione), chat in stile nuovo.

### Adult Only — 3/5/2/1 🔒
- Gating Live/Full + 18+. Da provare con accesso: audio-guida stanze con la tua voce v4, bottiglia col logo corretto (non Burraco), livelli.

### Biliardo flagship — 5/5/4/4 ✅
- **Funzionale → 10**: aggiungere il **pannello regole in-partita** (perché un tiro è fallo, quale gruppo colpire). **Giocabilità → 10**: tutorial del primo colpo; moviola 360° da riprovare dal vivo.

### VLG — 4/4/4/4
- **Giocabilità → 10**: **joystick disegnato fisso** (oggi solo testo); barra combo persistente. **Estetica → 10**: continuare verso il livello REMATCH (modelli/animazioni, platea che esulta).

### Padel — 4/4/3/4
- **Funzionale → 10**: allineare l'**intro al formato degli altri 5** (frase-obiettivo + 2 card comandi).

### Calcio / Ostacoli — 4/4/4/4
- **→ 10**: nit (HUD intro nitido, pista notturna meno buia ai lati); folla più fitta su Calcio.

### Ippodromo Sprint — 5/5/5/5 🟩
Riferimento di qualità per gli altri tavoli. Mantenere.

### Blackjack — 4/3.5/4/4
- **Estetica → 10**: tavolo più ricco (feltro/carte), non distribuire a posti vuoti; **Funzionale → 10**: regole in pagina.

### Sette e Mezzo — 3.5/4/3/3
- **Funzionale → 10**: "Fai le puntate" senza feedback → verificare col **token dealer** vero (401 banco); mostrare il **codice tavolo** (oggi solo QR).

---

## Ordine consigliato di lavoro
1. **Fase 0** punti 1–2 (banco autenticato + UX join): sbloccano test onesti e alzano molti "Funzionale".
2. **Fase 1** bug 🟥 nell'ordine: Parola (crash) → Roulette (verifica) → Corsa regìa (schermo nero, causa comune) → Equitazione/Nuoto/Basket (Arena) → Biliardo casinò (inquadratura+CPU) → Home (icone+marchio).
3. **Fase 2** rifiniture, con il tuo giudizio visivo a ogni passo.

Ogni fix si collauda a schermo e, dove ha senso, con partite simulate sul banco. I party game "Full/Live" (Karaoke, Adult, Lockdown pieno) vanno verificati con accesso autenticato prima di dichiararli 10.
