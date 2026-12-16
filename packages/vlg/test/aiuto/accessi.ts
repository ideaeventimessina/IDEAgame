/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Aiuto per i test: crea gli allenatori e restituisce i loro token.
 *
 * Da quando il club è su invito, nessun collegamento fa niente senza essersi
 * prima presentato. I test devono passare dalla stessa porta di tutti.
 */

import {
  chiaveFondatore,
  creaInvito,
  registra,
  svuotaPerProva,
} from '../../src/server/auth/utenti.ts'
import { rmSync } from 'node:fs'

export const PASSWORD = 'prova1234'

/**
 * Registra questi allenatori in catena: il primo apre il club con la parola del
 * fondatore, e da lì in poi ognuno invita il successivo. Ritorna nome → token.
 */
export function creaAccessi(nomi: string[]): Map<string, string> {
  svuotaPerProva()
  try {
    rmSync('data/utenti.json')
  } catch {
    /* non c'era */
  }

  const token = new Map<string, string>()
  let invito = ''

  for (const [i, nome] of nomi.entries()) {
    const esito = registra(nome, PASSWORD, i === 0 ? chiaveFondatore() : invito)
    if (!esito.ok) throw new Error(`non ho potuto registrare ${nome}: ${esito.motivo}`)
    token.set(nome, esito.token)

    // Un invito pronto per il prossimo della fila.
    if (i < nomi.length - 1) {
      const prossimo = creaInvito(nome)
      if (!prossimo.ok) throw new Error(`niente invito da ${nome}: ${prossimo.motivo}`)
      invito = prossimo.codice
    }
  }

  return token
}

export function pulisciAccessi(): void {
  svuotaPerProva()
  try {
    rmSync('data/utenti.json')
  } catch {
    /* non c'era */
  }
}
