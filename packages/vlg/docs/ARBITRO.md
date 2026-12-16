# L'arbitro

*Regole confermate da Andrea e in funzione dal 10 agosto 2026. I numeri qui sotto
sono misurati, non stimati: la taratura è raccontata in fondo.*

Prima non esistevano falli. Il contrasto o prendeva la palla o stendeva
l'avversario, e in nessuno dei due casi succedeva niente: si continuava.
Funziona finché si gioca fra due persone che si fidano; non regge appena la lega
conta qualcosa, perché la strategia migliore diventa **entrare sempre**, sempre,
su chiunque. È una scelta dominante, e le scelte dominanti uccidono un gioco.

---

## 1. Quando c'è fallo

**Solo il contrasto può essere fallo.** Non lo scontro fra due corpi che corrono,
non la spinta: solo il tasto premuto apposta. Su un telefono, con un joystick
virtuale, punire i contatti involontari significa punire chi non li ha voluti.

Il motore già sa tutto quello che serve, perché quando risolve un contrasto sa
se la palla è stata presa:

| Cosa è successo | Verdetto |
|---|---|
| Prende la palla | niente, gioco |
| Manca la palla e non tocca nessuno | niente, gioco |
| **Manca la palla e tocca l'uomo** | **fallo** |

Quanto spesso si sbaglia dipende dall'attributo **contrasto**: un difensore da
90 entra pulito quasi sempre, uno da 40 fa legna. Oggi quell'attributo decide
solo se rubi palla; così decide anche *come*, ed è la prima volta che un numero
della rosa si sente in due modi diversi.

**Aggravanti.** Il fallo è *duro* — e quindi giallo — quando l'entrata è **da
dietro** (l'attaccato guardava dall'altra parte) **e** a piena velocità (sopra il
90% della corsa massima). Ne serve una sola invece — ed è rosso diretto — quando
il fallo toglie un gol fatto: chi era **lanciato verso la porta senza nessuno
davanti** e viene fermato.

## 2. Cosa succede dopo

- **Vantaggio.** Se chi ha subito è ancora in piedi con la palla **e sta andando
  verso la porta**, non si ferma niente. In una partita da tre minuti fermare il
  gioco è la punizione più cara che esista. (Alla prima stesura bastava che
  avesse la palla: siccome un contrasto fallito gliela lascia quasi sempre, il
  gioco non si fermava mai e le punizioni erano zero.)
- **Punizione.** Palla dove è successo, avversari a due metri e mezzo, poco più
  di un secondo di fermo e si riparte. Nessun muro da posizionare: sarebbe un
  minigioco dentro un gioco che dura tre minuti.
- **Rigore.** Fallo dentro l'area: palla sul dischetto, il rigorista — quello con
  la mira migliore fra quelli in campo — solo davanti al portiere, tutti gli altri
  fuori area e dietro la palla. Quanto sia raro, e perché, sta nell'ultimo capitolo.

## 3. Cartellini

| Cosa | Conseguenza |
|---|---|
| Fallo normale | niente |
| Fallo duro: da dietro **e** a tutta velocità | **giallo** |
| Secondo giallo | **rosso** |
| Fallo che toglie un gol fatto | **rosso diretto** |

**L'espulsione in un 4 contro 4 è enorme**: resti in tre contro quattro, cioè
perdi un quarto della squadra. Per questo vale la **regola del calcio a 5
accorciata**: si sta in inferiorità **un minuto**, oppure fino al primo gol
subito. Non c'è panchina, quindi allo scadere rientra lo stesso calciatore.

## 4. Cosa resta dopo la partita

I cartellini non finiscono al fischio finale:

- **rosso** → quel calciatore non è schierabile nella giornata successiva;
- **tre gialli** → un turno di squalifica, poi il conto riparte.

Il registro vive **dentro la lega**, non nell'elenco degli indisponibili del
provider: un cartellino preso qui non squalifica nessuno nelle altre leghe. E
soprattutto **le amichevoli non lasciano niente** — chi gioca per divertirsi non
si porta dietro le squalifiche.

## 5. L'arbitro si vede

Sta **fuori dal campo**, sulla linea laterale, e per la simulazione non esiste:
niente collisione, non tocca la palla, non lo si può prendere in mezzo. Entra
solo per fischiare — corre sul punto del fallo, alza il cartellino se c'è, e
torna al suo posto. Il gioco riprende prima che lui sia rientrato, ed è giusto
così: non deve aspettare nessuno.

Nella grafica **essenziale** l'arbitro non corre: in una vista dall'alto dove i
calciatori sono alti mezzo centimetro un pupazzo in più non si capirebbe. Si
vede il cartellino, che è la cosa che conta.

E in tutti e due i casi si legge **perché**: *"Giallo a Bastoni: da dietro"*. Un
fallo che non si capisce sembra un bug.

## 6. Come si incastra con quello che c'è già

- Tutto vive nella **simulazione condivisa**, quindi i due telefoni calcolano lo
  stesso identico verdetto: nessuna nuova autorità, nessuna nuova occasione di
  disallineamento.
- La casualità passa dal **seme** come tutto il resto: niente `Math.random`.
- Ci sono due fasi nuove (`punizione`, `rigore`) accanto a quelle di prima, e un
  tipo di evento nuovo (`fallo`) che porta con sé il cartellino e il punto.
- Il protocollo di rete **non è cambiato**: gli eventi viaggiavano già così.

## 7. Il rischio, detto chiaro

Il pericolo non è tecnico, è di sensazione: **un fallo fischiato contro sembra
sempre ingiusto**, e su un telefono, dove il pollice non è preciso, sembra
ingiusto il doppio. Le contromisure sono tre, e vanno tenute tutte:

1. si può essere puniti **solo per un tasto premuto apposta**;
2. il vantaggio evita di fermare le azioni che stavano andando bene;
3. il motivo è scritto a schermo ogni volta.

Se dopo qualche partita l'arbitro dà più fastidio che gusto, la cosa giusta è
**togliere le punizioni e tenere solo i cartellini**: entrare male costa
comunque, ma il gioco non si interrompe mai.

---

## 8. Come è stato tarato, e cosa ne è venuto fuori

Le regole scritte a mano sembravano tutte ragionevoli. La prima misura su dodici
partite ha dato **52 falli e 32 espulsioni a partita**: una rissa. Tre cose non
tornavano, e nessuna si sarebbe vista guardando una partita sola.

1. **Un contrasto fallito diventava fallo il 40% delle volte.** In un 4 contro 4
   si contrasta di continuo: adesso è fra lo 0,7% e il 4%, a seconda
   dell'attributo *contrasto*.
2. **Il giallo scattava per ogni entrata "a tutta velocità"**, cioè sopra il 78%
   della corsa massima — ma in un arcade si corre sempre a tutta. Adesso serve
   che l'entrata sia da dietro **e** lanciata.
3. **La punizione era un tiro libero.** Barriera a tre metri e un secondo e
   mezzo di fermo, su un campo da 32 metri, portavano il punteggio da 7,7 a 9,5
   gol a partita: l'arbitro stava scrivendo i risultati. Adesso due metri e
   mezzo e poco più di un secondo.

Dove sta adesso, misurato su quattordici partite intere:

| | per partita |
|---|---|
| gol | 7,4 (era 7,7 prima che l'arbitro esistesse) |
| falli | 3,5 |
| punizioni | 2,1 |
| gialli | 0,6 |
| espulsioni | 0,07 — una ogni quattordici partite |
| rigori | **0** |

**Sui rigori serve dire una cosa onesta.** La regola c'è e funziona — è provata:
fallo in area, palla sul dischetto, rigorista solo davanti al portiere. Ma
misurando *dove* cadono i falli è saltato fuori che **l'IA non ne commette
nemmeno uno dentro l'area**: cadono tutti fra i 10 e i 21 metri dalla propria
porta, perché con la palla al piede in area non ci si arriva quasi mai — si tira
da fuori. Quindi il rigore, per adesso, lo si vedrà solo quando è un umano a
portare palla dentro l'area e un altro umano a stenderlo. È un limite del gioco,
non della regola.
