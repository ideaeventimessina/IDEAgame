<!-- Contratto visivo — NUOVA HOME di IDEAgame ("home-orbita") -->

# ART.md — Home Orbita · "La casa dei giochi di IDEAeventi"

Contratto visivo per la nuova home (`/home-orbita`). Tutto ciò che si costruisce deve
poter essere giustificato da una riga di questo file. Questa è la direzione d'arte delle
**fondamenta**: la grafica finale NON è "finita" finché non passa il loop di critica
dell'ingegnere capo (visual-craft + `ad-andrea-piacerebbe`).

## Ancora (la frase che comanda)
**"Un planetario di giochi, e al centro c'è Jonny."**
Aprendo la home, nei primi 2 secondi la persona deve pensare:
**«Questo è un PARCO di giochi vivo, non un menù — e Jonny è il padrone di casa che mi
accoglie.»** Spettacolo caldo, movimento continuo, senso di abbondanza (tanti giochi) ma
ordinato in 3 famiglie leggibili.

## Cosa NON deve essere
- NON un menù a griglia di card statiche (è il contrario del "parco vivo").
- NON i colori di Lockdown (petrolio + oro) né del Casinò (verde + oro): la home ha
  **palette propria**, altrimenti sembra una sottosezione di un gioco.
- NON un buco nero generico con palline: i nodi sono **loghi/giochi riconoscibili**, non
  puntini anonimi (regola `ad-andrea-piacerebbe`: niente simboli criptici al posto del
  contenuto vero).

## Palette propria — "Notte Cosmica Aurora"
Distinta da Lockdown e Casinò per via del **multi-hue aurora su indaco profondo**.
- Fondale: indaco notte `#070A1A` → `#0B0A1F` (gradiente radiale, più chiaro dietro Jonny).
- Polvere di stelle: bianco `#EAF0FF` a bassissima opacità, in lento drift.
- Aurora (bagliori d'ambiente): menta `#5EEAD4`, periwinkle `#8B9CFF`, rosa aurora `#FF8FB1`.
- **Oro riservato a Jonny**: solo l'alone del centro è caldo (`#F5C877`), così l'occhio
  cade sempre prima su di lui. Nessun altro elemento usa l'oro.

### Colore per famiglia (le 3 orbite)
- **APP** → periwinkle/viola `#8B9CFF` — "intimo, in mano".
- **TV** → menta/ciano `#5EEAD4` — "palco, spettacolo".
- **TOUCHSCREEN** → ambra/corallo `#FFB37A` — "tavolo caldo, fisico".

## Composizione
- **Centro**: Jonny (asset `jonny-world-hero.png` / `jonny-master-nobg.png`) dentro un
  alone d'oro pulsante, leggermente sopra il centro geometrico. È l'unico elemento caldo.
- **3 fasce orbitali** concentriche e **inclinate** (non piatte): un anello per famiglia,
  raggio crescente (APP interno, TV medio, TOUCH esterno). Ogni anello è una linea
  luminosa sottile del colore della famiglia.
- **Nodi-gioco** sugli anelli: disco col colore-accento del gioco + etichetta leggibile.
  In futuro il disco diventa il **logo vero** del gioco (segnaposto per ora).
- **Loghi IDEAeventi in motion**: alcune insegne "IDEAeventi / IDEAgame" fluttuano lente
  sul fondale (parallasse), a ricordare "parco software per le serate".
- **3 etichette-sezione** in HTML sopra la scena (APP · TV · TOUCHSCREEN) con la tagline.

## Movimento (motion design)
- Le 3 orbite ruotano a velocità diverse (interna più veloce), senso alternato → senso di
  sistema vivo. Rotazione lenta, mai nauseante (giri da decine di secondi).
- Jonny: respiro/bob continuo + alone che pulsa piano.
- Hover/tap su un nodo: il nodo si avvicina e si illumina, l'etichetta si ingrandisce.
- Parallasse del fondale al movimento del puntatore (desktop) / giroscopio (mobile, futuro).
- Rispetto di `prefers-reduced-motion`: se attivo, le orbite si fermano in posa composta.

## Regola FERREA del progetto
**UNA schermata, no scroll** su TV + regìa + telefono. La scena riempie il viewport
(`100vw/100dvh`), nessun overflow. Su telefono le orbite si stringono e le etichette-sezione
vanno in colonna, ma resta tutto in una schermata.

## Fondamenta vs pixel finali (scope di oggi)
Questa versione posa: scena 3D che gira, Jonny al centro, 3 orbite colorate con nodi
segnaposto, 3 sezioni, palette propria, motion di base, reduced-motion. **Mancano** (loop
successivi dell'ingegnere capo): loghi-gioco reali al posto dei dischi, navigazione reale
al tap, rig/animazione ricca di Jonny, tipografia di marca, audio d'ambiente, QA su
TV/regìa/telefono con screenshot.
