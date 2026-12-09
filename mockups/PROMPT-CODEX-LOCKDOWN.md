<!-- Prompt da girare a Codex per generare i mockup del redesign di LOCKDOWN (IDEAgame). Non è codice: è il brief visivo. -->

# BRIEF PER CODEX — Redesign totale di “LOCKDOWN” (gioco dell’anno)

## 0. Cosa voglio da te (output)
Progettami il **redesign visivo completo** del party-game **LOCKDOWN** di IDEAeventi: deve sembrare **un gioco AAA immersivo**, non una web-app. Voglio **mockup ad alta fedeltà** di **ogni schermata**, un **art book** (personaggi, stanze, icone, valuta) e una **direzione 3D + motion design** precisa, perché poi lo ricostruiamo per davvero in **Three.js + React** (casa e personaggi in **3D reale**, non disegni piatti).

Consegnami, in cartelle ordinate:
1. **STYLE GUIDE** — palette (hex), tipografia, materiali/luci, griglia, tono.
2. **MAPPA CASA 3D** — la casa “in lockdown” come ambiente 3D esplorabile (spaccato/isometria + viste delle 10 stanze).
3. **CHARACTER SHEET** — gli 11 personaggi in 3D reale (full-body + ritratto/avatar), con l’iconografia del loro potere.
4. **ROOM IDENTITIES** — le 10 stanze, ciascuna con identità visiva e il “set” 3D.
5. **LOCK-EURO** — la valuta del gioco (moneta + banconota + animazione d’incasso).
6. **ICON SET** — set di icone illustrate di qualità (stanze, poteri, DPCM, multe, valuta, azioni).
7. **SCHERMATE TV (80”, 16:9)** — una per ogni fase di gioco (sotto).
8. **SCHERMATE TELEFONO (portrait, mobile)** — una per ogni fase/ruolo (sotto).
9. **MOTION SPEC** — transizioni e animazioni chiave (camera che entra nella stanza, incasso Lock-Euro, carta DPCM che si gira, reveal della spia, vittoria).

Formato: mockup **1:1 pixel-perfect** (TV 1920×1080, telefono 1080×2340), + fogli concept ad alta risoluzione. Per ogni schermata annota misure, font, colori e cosa si muove. Dove è 3D, dai **indicazioni da motore** (camera, materiali PBR, luci, idea di poly-count), non solo un’immagine piatta.

---

## 1. Cos’è LOCKDOWN (contesto reale, rispettalo)
È il **gioco da tavolo di Andrea Gentile digitalizzato** per le sue serate: un **Master** conduce dalla **TV 80”**, i giocatori giocano **dai loro telefoni**. Si gira di **stanza in stanza** dentro una **casa** in cui si è “chiusi”: in ogni stanza una **sfida** diversa. C’è un’**economia** in **Lock-Euro**, una **spia segreta** fra i giocatori, carte **“Colpi di scena” (DPCM)** e **Penalità (Multe)**.

> Tono: **festa irriverente italiana**, commedia nera leggera, estetica da **varietà/game-show di lusso** incrociato con **board-game premium**. **Evergreen**: NIENTE riferimenti a pandemia/Covid — “lockdown” qui è solo “siamo chiusi in casa a giocare”. Divertente, caldo, un po’ canaglia, mai cupo-depresso.

### Regole/flusso (per capire le schermate)
- **Fasi**: `setup` → `roles` (assegnazione personaggi + spia segreta) → per ogni stanza: `room_intro` → `challenge` → `result`, intervallati da `dpcm` (colpo di scena) e `accuse` (accusa alla spia) → `ended` (vittoria).
- **Chi vince**: i giocatori accumulano Lock-Euro; il **Master + Spia** vincono se la cassa del Master supera **1500**. Nessuno viene mai eliminato: a 0 sei “in rosso” ma continui.
- **Spia**: un giocatore è segretamente la spia; può **sabotare** (dirotta parte di un premio al Master); i giocatori possono **accusarla**.

### Gli 11 PERSONAGGI (nome · emoji di riferimento · potere) — vanno resi come PERSONAGGI VERI, non emoji
1. **CUOCO** 👨‍🍳 — in CUCINA sceglie l’ingrediente principale della sfida.
2. **PROSTITUTA** 💋 — fino a 2 volte può usare Wikipedia per 30s. *(reso con classe/ironia, non volgare)*
3. **MAESTRA** 👩‍🏫 — 1 risposta gratis; la 2ª costa 100 Lock-Euro.
4. **POLITICO** 🎩 — cambia a suo favore una regola scritta; 2ª modifica costa 1000.
5. **INFLUENCER** 📸 — nella prova UFFICIO è l’unica a poter usare il cellulare.
6. **ATTORE** 🎭 — in SALONE è l’unico che può fare versi e raddoppia il premio.
7. **CANTANTE** 🎤 — in BALCONE sceglie 2 delle 5 parole del mazzo musicale.
8. **FIGLIO DI PAPÀ** 🤑 — parte con 1000; +500 postando un selfie col personaggio.
9. **DOTTORE** 🩺 — può “sedare” un giocatore per un’intera prova.
10. **CINEFILO** 🍿 — fa “zapping” spostando gli avversari al tavolo.
11. **MASTER** 🃏 — il conduttore: cassa, regole, giudica la prova CINEMA.

> Ogni personaggio deve avere: **modello 3D full-body** (silhouette leggibile a colpo d’occhio), **ritratto/avatar circolare** per telefono e TV, un **colore-identità**, e un **badge-potere** illustrato. Devono sembrare **un cast**: coerenti nello stile, distinti nel carattere. Italiani, caricaturali ma di classe, memorabili (tipo poster di una serie).

### Le 10 STANZE (nome · emoji · tipo sfida · premio) — ognuna è un SET 3D riconoscibile
1. **CUCINA** 🍳 — scrivi ricette con un ingrediente (40/ricetta).
2. **10 SFUMATURE DI LOCK** 🔥 — quiz piccante a coppie (18+, 200). *(ammiccante ma elegante, luci rosse, mai esplicito)*
3. **BIBLIOTECA** 📚 — quiz letteratura a coppie (200).
4. **PALESTRA** 🏋️ — scommessa pari/dispari sui dadi.
5. **STUDIO** 🩻 — indovina l’oggetto dall’immagine (300).
6. **CINEMA** 🎬 — inventa una storia con le parole (300, giudica il Master).
7. **BALCONE** 🎶 — canta una canzone con una parola estratta (200).
8. **SALONE** 🕺 — mima il titolo del film (200/400 con l’Attore).
9. **GABINETTO** 🚽 — rispondi solo con bugie (200).
10. **UFFICIO** 💼 — quiz a squadre in catena, un solo telefono (300).

> Voglio **poter vedere la casa**: uno **spaccato 3D** (dollhouse/cutaway) con le 10 stanze, e quando si “entra” in una stanza la **camera ci vola dentro** mostrando il set. Ogni stanza = mood, luce e props propri (la Cucina calda, il Cinema buio con proiettore, il Balcone notturno con skyline, la Palestra con neon, ecc.).

### Valuta & carte
- **LOCK-EURO**: disegna moneta + banconota con un’identità forte (il “lucchetto” nel marchio). Serve una **animazione d’incasso** (le monete volano nel wallet) e un **wallet** sul telefono.
- **DPCM “Colpi di scena”** (40 carte) e **MULTE “Penalità”** (20 carte): disegna il **dorso** e il **fronte-tipo** delle carte, con reveal animato sulla TV.

---

## 2. SCHERMATE da mockup-are

### TV 80” (16:9, si guarda a 3+ metri, testo GRANDE, UNA schermata senza scroll)
1. **LOBBY / QR d’ingresso** — titolo LOCKDOWN enorme, la casa 3D sullo sfondo, **QR ben separato** (il problema attuale è che i QR si sovrappongono: qui il QR ha un suo spazio dedicato, pulito), lista giocatori che entrano con avatar.
2. **ROLES / assegnazione** — reveal cinematografico dei personaggi, la spia resta segreta.
3. **MAPPA CASA** — lo spaccato 3D con la stanza corrente evidenziata e il percorso.
4. **ROOM INTRO** — la camera entra nella stanza; nome stanza, premio, regola, timer.
5. **CHALLENGE in corso** — vista del set 3D + HUD della sfida (timer, punteggi, chi gioca), i telefoni comandano.
6. **RESULT / payout** — chi vince, Lock-Euro che volano, classifica aggiornata, cassa Master.
7. **DPCM** — carta colpo-di-scena che si gira al centro, effetto “annuncio”.
8. **ACCUSE / reveal SPIA** — tensione, dito puntato, smascheramento animato.
9. **CLASSIFICA / WALL** — leaderboard Lock-Euro con avatar, sempre leggibile.
10. **VITTORIA** — vincitore (giocatori o Master+Spia), trofeo/fine festa.

### TELEFONO (portrait, mobile-first, pollice-friendly, UNA schermata senza scroll)
1. **Join** — nome + selfie, entra.
2. **Il mio personaggio** — ritratto 3D, nome, **potere** spiegato, colore, wallet Lock-Euro.
3. **Schermata SPIA (solo per la spia)** — avviso segreto, pulsante sabotaggio.
4. **Attesa / “guarda la TV”** — stato elegante mentre il Master conduce.
5. **Sfida — input per tipo**: 
   - quiz/adult/ufficio → 4 pulsanti risposta grandi; 
   - cucina → scrittura ricette; 
   - salone → mimo (sei tu a mimare / indovinare); 
   - balcone → canta (turni); 
   - cinema → storia; 
   - gabinetto → bugie; 
   - studio → indovina oggetto; 
   - palestra → scommessa dadi (pari/dispari + puntata).
6. **Voto del pubblico** (prove a giudizio) — vota la migliore.
7. **Accusa la spia** — scegli chi accusare.
8. **Potere del personaggio** — il pulsante del superpotere (es. Dottore “seda”, Cantante sceglie parole).
9. **Wallet** — Lock-Euro con storico incassi/penalità.
10. **Risultato personale** — hai vinto/perso, saldo aggiornato, prossima stanza.

---

## 3. Direzione artistica & 3D (questo è il cuore)
- **Immersivo e reale**: casa e personaggi in **3D vero** (stilizzato premium, non fotorealistico pesante: pensa a un 3D “da film d’animazione” leggibile, non low-poly banale). Materiali PBR curati, luce calda da serata, ombre morbide.
- **Riferimenti da puntare** (combinali, non copiarli): la **casa-dollhouse** leggibile di *Overcooked*; la **leggibilità iconica** dei personaggi di *Among Us* ma con molta più classe e personalità; la **polvere da party-TV** di *Jackbox*; il **lusso da board-game** (plancia, fiche, carte) tipo Monopoly deluxe; il glamour irriverente di un **varietà italiano**.
- **Motion design ovunque**, con gusto: micro-interazioni, transizioni di camera fra stanze, monete che volano, carte che si girano, numeri che “contano”, reveal della spia. Mai statico, mai “fatto dall’AI”.
- **Icone & figure**: **illustrazioni vere di qualità**, con uno stile coerente. **BANDITE** le emoji usate come arte finale, le icone generiche/procedurali, le foto stock, i gradienti a caso, i simboli astratti al posto di contenuto vero.

## 4. Vincoli tecnici NON negoziabili (il redesign deve rispettarli)
- **Three.js + React** per il 3D (casa, personaggi, animazioni). Deve girare **fluido su un telefono medio** e su una **TV/monitor** via browser: budget di poly/texture ragionevole, LOD, niente che scalda il device.
- **“UNA schermata, senza scroll”**: ogni schermata, sia TV sia telefono, entra **tutta** in una schermata, niente scroll/overflow. Palco a dimensioni fisse scalato, testo auto-shrink.
- **Due formati**: TV **16:9 landscape**, telefono **portrait**. Progetta entrambi.
- **Lingua: italiano.** Testi come quelli reali sopra.
- **Leggibilità TV**: dai 3 metri si deve leggere tutto; contrasto alto, gerarchia chiara.
- **QR**: quando serve un QR (ingresso), ha **un suo spazio dedicato e isolato**, mai sovrapposto a logo/testi (è un problema attuale da risolvere nel redesign).
- **Accessibilità daltonici**: i colori-identità dei personaggi devono distinguersi anche per forma, non solo per tinta.

## 5. Cosa NON voglio
- Niente look “web-app generica” / dashboard. Dev’essere **un gioco**.
- Niente emoji/clipart/stock come arte finale.
- Niente schermate che scrollano.
- Niente 3D piatto-finto: se è 3D, dev’essere **vero 3D** con camera, luci e materiali.
- Niente riferimenti a pandemia/Covid.

## 6. Priorità di consegna (se devi iniziare da qualcosa)
1. **Style guide** + **1 personaggio** + **1 stanza (CUCINA)** completi, come “pilota” per bloccare lo stile.
2. **Mappa casa 3D** + **ROOM INTRO** + **CHALLENGE** della Cucina (TV + telefono).
3. Poi il resto dei personaggi, stanze e schermate.

> Obiettivo finale, in una riga: **Lockdown dev’essere il gioco dell’anno** — quando qualcuno vede la TV e prende in mano il telefono deve pensare “questo è un gioco vero, bellissimo”.
