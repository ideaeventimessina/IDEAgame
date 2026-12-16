/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Comando di aggiornamento del listone, a mano.
 *
 *   npm run importa
 *
 * Fa la stessa cosa che il server fa da solo all'apertura di un'asta: chiede il
 * mercato al provider, converte le statistiche in attributi e scrive
 * data/listone.json. Serve per portarsi avanti, o per controllare che la chiave
 * funzioni senza aspettare un'asta.
 *
 * La chiave sta in API_FOOTBALL_KEY (su Replit: pannello Secrets).
 */

import { aggiornaListone } from './aggiornamento.ts'

const esito = await aggiornaListone(true)

switch (esito.stato) {
  case 'aggiornato':
    console.log(`\nFatto: ${esito.quanti} calciatori. Riavvia il server per usarli.`)
    break
  case 'senza-chiave':
    console.error(
      '\nManca API_FOOTBALL_KEY.\n' +
        'Su Replit mettila nel pannello Secrets; in locale esportala prima di lanciare il comando.',
    )
    process.exit(1)
    break
  case 'gia-fresco':
    console.log('\nIl listone è già aggiornato di fresco.')
    break
  case 'fallito':
    console.error(`\nNon ce l'ho fatta: ${esito.motivo}`)
    process.exit(1)
}
