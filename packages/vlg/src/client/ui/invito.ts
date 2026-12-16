/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * L'invito da mandare all'amico.
 *
 * Chi lo riceve non conosce il gioco: il messaggio deve dirgli in tre righe cosa
 * è, cosa deve fare e cosa succede quando ha finito. Niente di più, altrimenti
 * non lo legge.
 */

export function testoInvito(codice: string, indirizzo = location.origin): string {
  return [
    'Ti va una partita? Si chiama VLG: 4 contro 4, si gioca davvero dal telefono, tu contro di me.',
    '',
    `1. Apri ${indirizzo}`,
    '2. Tocca "Sfida un amico" e scrivi il tuo nome',
    `3. Metti il codice ${codice}`,
    '',
    'Appena entri partiamo: due tempi da tre minuti. Ti sto aspettando in campo.',
  ].join('\n')
}

/** Link che apre WhatsApp con il messaggio già scritto e fa scegliere il contatto. */
export function linkWhatsApp(codice: string): string {
  return `https://wa.me/?text=${encodeURIComponent(testoInvito(codice))}`
}

/**
 * Copia negli appunti.
 *
 * L'API moderna esiste solo su https (o localhost): sulla rete di casa, che gira
 * in chiaro, non c'è. Perciò si tiene il vecchio trucco della textarea nascosta.
 */
export async function copiaNegliAppunti(testo: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(testo)
      return true
    }
  } catch {
    // Si prova comunque la strada vecchia.
  }

  try {
    const area = document.createElement('textarea')
    area.value = testo
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    area.setSelectionRange(0, testo.length)
    const riuscito = document.execCommand('copy')
    document.body.removeChild(area)
    return riuscito
  } catch {
    return false
  }
}
