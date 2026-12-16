/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il service worker di VLG.
 *
 * **Non mette niente in cache, ed è una scelta.** Un service worker che
 * conserva i file è il modo più veloce per ritrovarsi una pagina vecchia
 * incollata addosso: ho appena passato mezza giornata a togliere di mezzo
 * quel problema, e non ho nessuna intenzione di reintrodurlo dalla porta di
 * servizio. Qui si lascia passare tutto alla rete, come se non ci fosse.
 *
 * Allora perché esiste? Perché su iPhone **le notifiche funzionano solo se
 * l'app è installata sulla schermata iniziale**, e un'app installabile deve
 * avere un service worker registrato. Questo è quel requisito, e per ora nient'altro.
 *
 * Quando arriveranno le notifiche vere — mercato aperto, un amico sta
 * giocando — il pezzo che le riceve va qui dentro: è l'unico posto che resta
 * sveglio quando l'app è chiusa.
 */

self.addEventListener('install', () => {
  // Si prende il posto subito, senza aspettare che le vecchie schede chiudano.
  self.skipWaiting()
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(self.clients.claim())
})

/**
 * Le notifiche in arrivo.
 *
 * Il corpo lo manda il server: titolo, testo e dove portare chi tocca. Se
 * arriva qualcosa di illeggibile non si lancia niente — meglio una notifica
 * persa che una notifica vuota.
 */
self.addEventListener('push', (evento) => {
  let dati = {}
  try {
    dati = evento.data ? evento.data.json() : {}
  } catch {
    return
  }
  if (!dati.titolo) return

  evento.waitUntil(
    self.registration.showNotification(dati.titolo, {
      body: dati.testo ?? '',
      icon: '/icona-192.png',
      badge: '/icona-192.png',
      tag: dati.tipo ?? 'vlg',
      data: { dove: dati.dove ?? '/' },
    }),
  )
})

/** Toccando la notifica si torna nell'app, riusando la finestra già aperta. */
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const dove = (evento.notification.data && evento.notification.data.dove) || '/'
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((finestre) => {
      for (const f of finestre) {
        if ('focus' in f) {
          f.navigate?.(dove)
          return f.focus()
        }
      }
      return self.clients.openWindow(dove)
    }),
  )
})
