/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Avvio del server VLG.
 *
 * L'ordine qui conta più di quanto sembri: **prima si rimette a posto il disco**
 * dall'archivio, e solo dopo si importa il resto. I moduli leggono i propri file
 * appena vengono importati, quindi importarli prima significherebbe leggere una
 * cartella vuota e ripartire da zero a ogni pubblicazione — che è esattamente il
 * guasto che l'archivio esiste per evitare.
 */

import { annunciaArchivio, copieFatte, ripristina } from './data/archivio.ts'
import { ripristinaDallaMemoria } from './data/memoria.ts'

const PORTA = Number(process.env.PORT ?? 8787)

const rimesso = await ripristina()
if (rimesso.errore) console.error("[archivio] ripristino non riuscito:", rimesso.errore)
annunciaArchivio(rimesso.rimessi)

/*
  E se l'archivio non c'era, o non aveva tutto, si pesca dalla memoria interna:
  l'istantanea versionata dentro il repository. Viene **dopo** l'archivio di
  proposito — l'archivio è vivo, l'istantanea è ferma all'ultima pubblicazione —
  e non sovrascrive niente di quello che ha già rimesso.
*/
const daCasa = ripristinaDallaMemoria()
if (daCasa.rimessi.length > 0) {
  console.log(
    `[memoria] ${daCasa.rimessi.length} file ripresi dall'istantanea del ${daCasa.fatta}: ` +
      daCasa.rimessi.join(', '),
  )
} else if (daCasa.fatta) {
  console.log(`[memoria] istantanea del ${daCasa.fatta} presente, niente da rimettere`)
}

const { creaServer } = await import('./app.ts')
const { server } = creaServer()

server.listen(PORTA, () => {
  console.log(`VLG in ascolto su http://localhost:${PORTA} (partite su /ws)`)
})

/*
  Prima di morire, si svuota la coda.

  Le copie verso l'archivio aspettano dieci secondi di calma per non svegliare
  il database a ogni rilancio d'asta. Quel ritardo apre una finestra: se il
  processo se ne va in mezzo, l'ultima manciata di secondi non è mai partita — e
  il momento in cui il processo se ne va è **esattamente** quello prima di una
  pubblicazione, cioè il momento in cui il disco viene buttato. Qui la finestra
  si chiude.
*/
let sto = false
for (const segnale of ['SIGTERM', 'SIGINT'] as const) {
  process.on(segnale, () => {
    if (sto) return
    sto = true
    console.log(`[archivio] ${segnale}: svuoto la coda prima di chiudere`)
    void copieFatte()
      .catch((e) => console.error('[archivio] ultima copia non riuscita:', e))
      .finally(() => process.exit(0))
  })
}
