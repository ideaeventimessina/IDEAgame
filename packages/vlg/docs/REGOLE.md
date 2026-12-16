# VLG · Verso La Gloria — Regole del gioco

Lega chiusa, gratuita, su invito. Da 4 a 30 allenatori.
Fantacalcio con calciatori e squadre reali della Serie A, dove la partita **non è simulata**:
i quattro calciatori che schieri diventano i quattro avatar che porti in campo in un 4v4 arcade
giocato in tempo reale contro un altro allenatore.

---

## 1. Il ciclo di vita della lega

```
  ISCRIZIONE ──▶ COUNTDOWN ASTA ──▶ ASTA PRINCIPALE ──▶ STAGIONE (ciclo giornaliero) ──▶ ...
                                                              │
                                                              └─▶ fine girone ──▶ nuovo ciclo
```

### 1.1 Il club è su invito

**VLG accetta solo ingressi su invito.** Non c'è registrazione libera: per creare
un allenatore serve un codice ricevuto da chi è già dentro.

- Il **primo** che arriva apre il club: è il fondatore. Non gli serve un invito,
  ma gli serve la **parola del fondatore** — che il server stampa nei propri log
  all'avvio, e che quindi conosce solo chi ha in mano il server. Senza, su un
  indirizzo pubblico il club se lo prenderebbe il primo passante.
- Ognuno può tenere **3 inviti in giro** alla volta. Se ne libera uno ogni volta che
  qualcuno entra col suo codice.
- Ogni codice **vale una volta sola**, e resta scritto chi ha fatto entrare chi.

**Se perdi la password.** Non la conosce nessuno: sul server c'è solo il risultato
di scrypt. Chi ha aperto il club ti genera un codice usa e getta, valido mezz'ora,
con cui te ne scegli una nuova; da quel momento tutti i telefoni dove eri entrato
devono rientrare. Nemmeno chi amministra vede mai una password.

**Il nome lo decide il server.** Una volta entrato, la tua identità viene dalla
sessione, non da quello che scrive il telefono: nessuno può prendere il tuo posto in
un'asta, in una partita o in classifica scrivendo il tuo nome.

### 1.1-bis Le leghe: come nascono e come si cancellano

Una lega **non si crea**: nasce da sola quando qualcuno entra in un'asta
scrivendo un nome che non esiste ancora. Chi arriva dopo con lo stesso nome
finisce nella stessa lega.

**Chiunque sia dentro il club può farne quante ne vuole.** L'invito serve a
entrare nel club, non lega nessuno a una lega in particolare: si può stare in
più leghe, o farne una nuova per una sfida a parte.

**Cancellarne una la può solo chi amministra il club**, dalla schermata *Soci*.
Porta via classifica, rose, crediti e asta, e non si torna indietro: per questo
serve un secondo tocco di conferma.

### 1.2 La lega

- Minimo 4 allenatori perché la lega possa partire, massimo 30.
- Ogni allenatore parte con **1000 crediti**.

### 1.3 L'appuntamento con l'asta

Chi crea la lega **fissa data e ora dell'asta**, e può spostarle quante volte vuole
finché non scatta l'ora. Tutti vedono lo stesso countdown.

**Prima di quel momento nessuno compra.** All'ora fissata il server chiede al provider
gli ultimi movimenti di mercato — una richiesta sola, il cui risultato vale per tutti
quelli seduti al tavolo — e poi l'asta si apre da sola.

Se il provider non risponde si gioca con l'ultimo listone scaricato: un'asta non salta
per colpa di un'API.

### 1.4 Asta principale

- Si assegnano calciatori reali della Serie A a rilanci, spendendo i 1000 crediti.
- Ogni calciatore appartiene a un solo allenatore in tutta la lega: chi lo prende, lo toglie agli altri.
- I crediti spesi non tornano; i crediti non spesi restano disponibili per il mercato quotidiano.

**Come si svolge**

- **Rosa da comporre**: 12 calciatori — 2 portieri, 4 difensori, 3 centrocampisti, 3 attaccanti.
- **Si chiama a turno**, in un ordine mescolato all'apertura: l'ordine di iscrizione
  non deve dare vantaggi.
- Chi chiama fa la **prima offerta al prezzo base**. Gli altri rilanciano; ogni
  rilancio riapre **8 secondi**. Chi tace per otto secondi ha perso il calciatore.
- Chi non chiama entro **30 secondi** si vede mettere all'asta d'ufficio il più
  economico fra quelli che gli servono: l'asta non si pianta mai.
- **Nessuno può restare senza rosa**: l'offerta massima è sempre i crediti meno un
  credito per ogni posto ancora libero.
- Se non resta collegato nessuno, **l'asta si mette in pausa** e riprende quando
  qualcuno rientra. Lo stato è salvato su disco: un riavvio del server non la perde.
- **Chi finisce i crediti prima della fine non resta con la rosa a metà**: alla
  chiusura gli vengono assegnati a sorte, gratis, i calciatori rimasti invenduti nei
  ruoli che gli mancano. Una rosa incompleta non potrebbe nemmeno schierare.

---

## 2. La giornata (tutti gli orari sono ora italiana)

**La giornata esiste solo a stagione aperta**, cioè dopo che la prima asta si è chiusa.
Prima di quel momento non ci sono rose da schierare, quindi orari, mercato e calcio
d'inizio non compaiono nemmeno: si entra e si giocano amichevoli quante se ne vuole,
contro un amico o contro il computer.

Ogni giorno, alla stessa ora, la lega si accende. Il countdown è sempre visibile in home.

| Orario | Fase | Cosa succede |
|---|---|---|
| **17:30 → 17:35** | **Designazione** | Vengono estratte le partite della giornata dal calendario. Ognuno scopre il proprio avversario. |
| **17:35 → 17:55** | **Mercato** | Chat aperta fra allenatori: proposte e offerte per scambiare calciatori e crediti. |
| **17:55 → 18:00** | **Formazione** | Si scelgono i 4 calciatori da mandare in campo. |
| **18:00** | **Calcio d'inizio** | Tutte le partite della giornata partono insieme, in tempo reale. Il codice della stanza lo calcolano i due telefoni dal calendario: nessuno deve mandare niente a nessuno. |
| a fine partita | **Verdetti** | Risultato registrato, premi assegnati, classifica aggiornata. |

Fuori da queste finestre il mercato è chiuso e la formazione è bloccata: è la pressione del
tempo a rendere la lega viva.

---

## 3. Il mercato (17:35 → 17:55)

- Ogni trattativa nasce in **chat** ed è visibile ai due allenatori coinvolti.
- Una proposta può mettere sul piatto, da entrambi i lati: **calciatori**, **crediti**, o entrambi.
- La proposta è valida solo dentro la finestra dei 20 minuti; allo scadere decade automaticamente.
- Uno scambio si chiude solo con l'accettazione esplicita della controparte: a quel punto
  calciatori e crediti passano di mano immediatamente e le rose si aggiornano.
- Un calciatore appena acquisito è schierabile già nella formazione dello stesso giorno.
- **Si scambia pari per pari**: stesso numero di calciatori da entrambe le parti, così
  le rose restano della misura giusta. I crediti si aggiungono per pareggiare il valore.
- Si spendono sia i crediti avanzati dall'asta sia quelli vinti sul campo.
- **Si compra anche dagli svincolati**: chi non è nella rosa di nessuno si prende al
  prezzo base, lasciando andare uno dei propri **dello stesso ruolo**. Così la rosa
  resta 2 portieri, 4 difensori, 3 centrocampisti e 3 attaccanti.
- All'apertura del mercato si scaricano **infortuni e squalifiche** aggiornati.

---

## 3-bis. Le amichevoli

Fuori dalla lega si gioca anche **senza rosa**: si sceglie fra tutti i calciatori
della Serie A e si schiera chi si vuole. Proprio perché non c'è nessun limite, quelle
partite **non portano punti in classifica**.

Chi invece scende in campo con la rosa vinta all'asta gioca per la stagione: punti,
crediti, classifica.

---

## 4. La partita: 4 contro 4

- **Formato**: **un portiere e tre di movimento** per lato, campo chiuso, ritmo arcade —
  lo spirito è quello del calcio di strada, non della simulazione 11 contro 11.
- **I tre di movimento li scegli come vuoi** fra i difensori, i centrocampisti e gli
  attaccanti della tua rosa: tre attaccanti sono una scelta legittima, e pagarla è
  parte del gioco. Il portiere invece è obbligatorio, ed è uno solo.
- **Si schiera solo chi hai comprato all'asta.** Il server lo verifica: un portiere,
  tre di movimento, nessun doppione.
- **La formazione si cambia quando si vuole**, senza finestre orarie: l'unico limite
  sono i dodici della tua rosa.
- **Non si schiera chi nella realtà non gioca.** Infortunati e squalificati restano
  tuoi, ma per quel giorno non sono convocabili. La formazione proposta dal gioco li
  evita da sola.
- **Chi comanda**: ogni allenatore controlla un calciatore alla volta; il controllo passa
  automaticamente al calciatore più vicino all'azione. Gli altri tre sono guidati dall'IA.
- **Gli attributi contano** e sono nove: velocità, potenza, precisione, passaggi,
  dribbling, contrasto, elevazione, affidabilità e parata. Derivano dai dati reali
  del calciatore comprato all'asta: comprare bene si sente in campo.
- **Si gioca anche di testa.** I passaggi lunghi si alzano da soli e diventano
  cross; chi vince la palla alta non è chi arriva primo ma chi **stacca più in
  alto**. Il portiere dentro l'area ha le mani e le fa sue.
- **Comandi** (mobile first): joystick virtuale a sinistra, azioni a destra
  (tiro / passaggio in attacco, contrasto / pressing in difesa), scatto.
- **Come si vede**: due motori grafici, si sceglie dalla home. **Stadio** è in 3D
  con luce e ombre vere, tribune e telecamera da diretta; **Essenziale** è la
  vista dall'alto, per i telefoni che non reggono il 3D. In tutti e due, **il gol
  si rivede al rallentatore** subito dopo la rete — e il replay si interrompe da
  solo appena il gioco riparte, così non si perde un istante di partita.
- **Autorità**: la partita gira su un server autoritativo. Il client predice le proprie mosse
  e viene riconciliato dal server, così il gioco resta reattivo anche con rete mobile.

---

## 4-bis. L'arbitro

C'è, e sta fuori dal campo: entra solo per fischiare, mostra il cartellino e
torna al suo posto.

- **Fallo solo sul contrasto premuto apposta.** Gli scontri fra due corpi che
  corrono non si puniscono: su un telefono sarebbe punire chi non li ha voluti.
  Quanto spesso entri pulito dipende dall'attributo **contrasto**.
- **Vantaggio**: se chi ha subito è ancora in piedi con la palla e sta andando
  verso la porta, non si ferma niente.
- **Punizione** dove è successo, avversari a due metri e mezzo. **Rigore** se il
  fallo è dentro l'area.
- **Giallo** all'entrata da dietro e lanciata; **rosso** al secondo giallo o al
  fallo che toglie un gol fatto.
- **Espulso**: la squadra resta in tre **per un minuto**, o fino al gol subito —
  la regola del calcio a 5, perché in un 4 contro 4 restare in dieci per sempre
  sarebbe una condanna. Non c'è panchina: allo scadere rientra lui.
- **I cartellini pesano in campionato**: rosso o tre gialli e salti la giornata
  dopo. **In amichevole non lasciano niente.**

Il dettaglio, con i numeri misurati, sta in [ARBITRO.md](ARBITRO.md).

## 4-ter. Una partita non resta mai ferma

Due regole sole, e servono a impedire la stessa cosa: che una gara si impianti.

- **Chi esce, perde.** Se cadi dalla linea hai **15 secondi** per rientrare, poi
  è 3-0 per chi è rimasto in campo. Erano due minuti, ed erano due minuti in cui
  l'altro guardava il vuoto senza poter fare niente.
- **Chi non tocca niente per 30 secondi, perde.** Se posi il telefono la partita
  non si ferma ma smette di succedere: il tuo calciatore resta immobile addosso
  al pallone e non segna più nessuno (misurato: 5,8 gol a partita fra due IA,
  0,3 con un umano fermo). Gli ultimi **10 secondi** sono un avviso grande a
  schermo col conto alla rovescia: nessuno perde senza essere stato avvertito.

Il conto dell'inattività **gira solo a gioco in corso**: durante l'esultanza di
un gol o l'attesa di una punizione è normale non toccare niente.

## 4-quater. Quello che resta

Rose, crediti, classifica, inviti e account **non vivono solo sulla macchina che
fa girare il gioco**: ogni scrittura ne manda una copia a un archivio esterno, e
all'avvio il server rimette a posto quello che manca. Serve perché ogni
pubblicazione dell'app ricostruisce quel disco da zero — e senza copia si
perderebbe la stagione a ogni aggiornamento.

Chi amministra può scaricare in qualunque momento **una copia di tutto** in un
file solo, e rimetterla.

## 5. Punti e premi

| Esito | Punti classifica | Crediti |
|---|---|---|
| Vittoria | **3** | **+50** |
| Pareggio | 1 | +15 |
| Sconfitta | 0 | 0 |

I crediti vinti finiscono subito nel portafoglio e sono spendibili al mercato del giorno dopo.

---

## 6. Classifica

Aggiornata alla fine di ogni partita. Ordinamento:

1. Punti
2. Differenza reti
3. Gol fatti
4. Scontro diretto
5. Crediti residui (spareggio finale)

Oltre alla classifica sono tracciati: giornate giocate, gol fatti e subiti, crediti residui,
serie di risultati recenti.

---

## 7. Il calendario

- Girone all'italiana: **tutti incontrano tutti**, andata e ritorno.
- Con N allenatori: N−1 giornate di andata e N−1 di ritorno (se N è dispari, ogni giornata
  un allenatore riposa a turno).
- L'accoppiamento del giorno viene estratto alle 17:30 dal calendario del ciclo in corso:
  l'ordine delle giornate è mescolato, ma la copertura è garantita — nessuno gioca due volte
  contro lo stesso avversario prima di aver incontrato tutti gli altri.
- **A ciclo completo** (andata + ritorno terminate) si genera un nuovo ciclo con un nuovo
  sorteggio, e la stagione prosegue. Punti e crediti non si azzerano.

---

## 8. Dati Serie A

- Rose, squadre e statistiche arrivano da **API-Football**, piano gratuito: 100 richieste
  al giorno, e un aggiornamento completo ne costa una cinquantina.
- Si aggiorna con `npm run importa`. La chiave sta in `API_FOOTBALL_KEY`.
- Le statistiche vengono convertite in **attributi di gioco** e in un **prezzo base d'asta**.
  Il confronto è sempre **dentro il ruolo**: un difensore si misura coi difensori.
- Se il provider non è raggiungibile, la lega continua sull'ultimo listone scaricato, e
  se non c'è nemmeno quello su quello scritto a mano: nessuna partita salta per un'API.

**Cosa i dati non dicono, e come lo si copre**

| Attributo | Da dove viene |
|---|---|
| passaggi | percentuale di passaggi riusciti e volume |
| precisione | tiri nello specchio e gol per tiro |
| dribbling | dribbling riusciti sui tentati |
| contrasto | contrasti e intercetti ogni 90 minuti |
| potenza | duelli vinti |
| parata | parate e gol subiti ogni 90 minuti |
| affidabilità | minuti giocati e voto medio |
| **elevazione** | **stimata**: altezza del calciatore più duelli vinti. I duelli aerei separati non ci sono |
| **velocità** | **stimata**: dribbling riusciti. Nessun provider gratuito misura la velocità. È l'attributo meno solido |

---

## 9. Da confermare con Andrea

Queste sono le mie scelte provvisorie: dimmi tu, e le cambio.

Tutte confermate da Andrea:

1. **Massimo 30 allenatori** nella lega, minimo 4.
2. **12 calciatori in rosa**: 2 portieri, 4 difensori, 3 centrocampisti, 3 attaccanti.
3. **Due tempi da 3 minuti**.
4. **Un portiere in campo** più tre di movimento.
5. **Forfait dopo 15 secondi** di assenza, o dopo **30 secondi senza toccare i comandi**: 3-0 a tavolino a chi è rimasto.
6. **Il pareggio esiste**: 1 punto e 15 crediti.
