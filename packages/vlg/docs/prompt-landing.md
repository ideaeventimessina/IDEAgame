# Prompt per far generare la porta d'ingresso

Da incollare in ChatGPT così com'è. Quello che torna indietro va girato a Claude,
che lo innesta nel progetto.

Perché è così lungo: un prompt generico produce una landing generica — quella con
il gradiente viola, il mockup di iPhone storto e il pulsante "Get Started". Qui
dentro ci sono i vincoli veri del progetto (token, classi, contratto del
componente), ed è l'unica cosa che fa la differenza fra un pezzo di codice che
si innesta e uno da riscrivere da capo.

---

```
Sei un designer di interfacce che scrive anche il codice. Devi ridisegnare UNA
schermata di un'app che esiste già, e il codice che produci deve entrare nel
progetto senza riscritture.

## Il prodotto

VLG — "Verso La Gloria". Un fantacalcio privato fra amici dove le partite NON
sono simulate: i quattro calciatori che schieri diventano i quattro avatar che
porti in campo in un 4 contro 4 arcade, in tempo reale, contro un altro
allenatore, dal telefono. Calciatori e squadre veri della Serie A.

Il club è chiuso e su invito. Si entra solo con un codice ricevuto da chi è già
dentro. La frase che lo dice è già scritta e va tenuta:
"Il club privato VLG accetta solo ingressi su invito."

## La schermata da rifare

È la porta: la prima cosa che si vede, e per parecchi sarà anche l'unica prima
di decidere se il gioco merita. Deve dare l'idea di una soglia, non di un
modulo. Il resto dell'app è sobrio — grammatica visiva delle Impostazioni iOS in
scuro — e quella sobrietà va conservata da metà schermo in giù. L'atmosfera sta
sopra.

Riferimento di tono: una notte di stadio. Buio, luce che sale dal basso, verde
del campo. NON: gradiente viola-rosa, glassmorphism, mockup di telefono, "Get
Started", illustrazioni 3D generiche, stock photo.

## Vincoli tecnici, non negoziabili

- React 18 + TypeScript. Un solo componente funzione, esportato come
  `export function Accesso(props: Props)`.
- **Zero dipendenze nuove.** Niente framer-motion, niente Tailwind, niente
  librerie di icone, niente font esterni (Google Fonts inclusi: l'app deve
  funzionare senza rete). Solo React, CSS e SVG inline.
- **Zero immagini**: nessun file .png/.jpg/.svg da caricare. Tutto quello che si
  vede è CSS o SVG scritto dentro il componente.
- CSS in un file separato, classi con nomi **in italiano** (come il resto del
  progetto), stessa convenzione: minuscolo, parole separate da trattino.
- Mobile first: il riferimento è 375×812 (iPhone in piedi). Deve reggere anche
  su desktop largo senza rompersi né stiracchiarsi.
- Tap target minimo 44px. Contrasto testo/fondo almeno 4.5:1.
- Rispetta `@media (prefers-reduced-motion: reduce)`: le animazioni si spengono.
- Niente `position: fixed` sui campi (le tastiere mobili li spostano).
- Commenti in italiano, e solo dove spiegano un **perché** non ovvio. Non
  commentare quello che il codice già dice.

## Token già esistenti — usa questi, non inventarne

```css
--fondo: #000000;
--superficie: #1c1c1e;
--superficie-alta: #2c2c2e;
--separatore: rgba(84, 84, 88, 0.6);
--testo: #ffffff;
--testo-2: rgba(235, 235, 245, 0.62);
--testo-3: rgba(235, 235, 245, 0.32);
--accento: #30d158;   /* il verde del campo: è l'UNICO accento dell'app */
--rosso: #ff453a;
--raggio: 12px;  --raggio-gruppo: 16px;  --raggio-grande: 22px;
--spazio-1: 4px; --spazio-2: 8px; --spazio-3: 12px; --spazio-4: 16px;
--spazio-5: 20px; --spazio-6: 28px; --spazio-7: 40px;
```

Classi già esistenti che DEVI riusare per la parte modulo (non ridisegnarle,
sono coerenti con tutta l'app):
`schermata`, `gruppo`, `sezione`, `riga`, `riga senza-pastiglia`,
`principale-riga`, `titolo-riga`, `spunta`, `etichetta-campo`, `campo-inline`,
`campo-inline codice`, `azione`, `azione grande`, `azione testo`, `nota`,
`nota centrata`, `nota errore`.

Le classi NUOVE che introduci sono solo quelle dell'atmosfera in alto.

## Cosa deve fare, esattamente

Il componente ha tre modi. Il modo cambia solo cosa si vede, la struttura resta.

1. **entra** — nome + password. Pulsante "Entra".
2. **nuovo** — nome + codice + password. Pulsante "Entra nel club".
3. **recupero** — nome + codice + nuova password. Pulsante "Cambia password".

Più un caso speciale: **club vuoto** (`porta.serveChiave === true`). Allora
sparisce la scelta fra "entra" e "nuovo" — l'unica cosa possibile è aprire il
club — il campo codice si chiama "Parola", il pulsante dice "Apri il club", e
compare la spiegazione: la parola del fondatore è stampata nei log del server.

Contratto da rispettare alla lettera (queste funzioni esistono già, importale):

```ts
interface Props {
  onEntrato: (nome: string, amministratore: boolean) => void
}

// da '../ui/sessione.ts'
servePorta(): Promise<{ serveInvito: boolean; serveChiave: boolean }>
registrati(nome: string, password: string, codice: string): Promise<Accesso>
accedi(nome: string, password: string): Promise<Accesso>
recupera(nome: string, codice: string, password: string): Promise<Accesso>
// Accesso = { token: string; nome: string; amministratore: boolean }
// In caso di errore lanciano Error con un messaggio già in italiano, pronto da
// mostrare: non riscriverlo, mostralo com'è.

// da '../ui/Logo.tsx'
<Logo dimensione={104} />   // stemma a scudetto in SVG, verde, con una stella
```

Regole di comportamento:
- il pulsante è disabilitato finché: nome ≥ 2 caratteri, password ≥ 4, e — se il
  modo lo richiede — codice ≥ 5 caratteri;
- Invio nel campo password manda il modulo;
- mentre invia, il pulsante dice "Un attimo…" ed è disabilitato;
- l'errore compare sotto il pulsante, in rosso, e non sposta il resto;
- il campo codice è `autoCapitalize="characters"`, `spellCheck={false}`,
  `maxLength={8}`, placeholder `ABC-234`, e converte in maiuscolo mentre si
  scrive;
- cambiando modo il campo codice si svuota;
- "Ho dimenticato la password" porta al modo recupero, e da lì "Torna indietro";
  non compaiono quando il club è vuoto.

## Cose da non fare, e sono importanti

- **Niente loghi di squadre vere.** Sono marchi registrati. Se vuoi evocare la
  Serie A usa solo i colori sociali, mai gli stemmi.
- **Niente nomi di calciatori inventati.** Se serve un nome d'esempio, non
  metterlo: usa un segnaposto neutro.
- Niente claim pubblicitari aggiunti da te ("Il fantacalcio del futuro", "Vivi
  l'emozione…"). Il testo è quello che c'è.
- Niente numeri o statistiche inventate per riempire la pagina.

## Cosa mi devi consegnare

Due blocchi di codice, nient'altro fra l'uno e l'altro se non una riga di
spiegazione a testa:

1. `Accesso.tsx` completo, pronto da salvare.
2. Il CSS da aggiungere in fondo a `stili.css`, che usa solo i token qui sopra.

E in fondo, separato, un paragrafo corto: **cosa hai cambiato e perché**, in
italiano, tre o quattro frasi. Non un elenco di aggettivi — le decisioni.
```

---

## Quando ChatGPT ti risponde

Girami tutto e basta: ci penso io a innestarlo, a controllare che i tipi
tornino, che le prove passino e che sul telefono non si rompa niente. Se ha
inventato dipendenze o cambiato il contratto del componente, lo sistemo senza
buttare via il suo lavoro.
