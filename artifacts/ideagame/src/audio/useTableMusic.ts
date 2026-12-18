/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Musica di sottofondo per i tavoli Casinò e per il Burraco (pagine fuori dall'AudioProvider
   della Home). Prima mancava del tutto. Riusa l'AudioManager: sblocca l'autoplay al primo
   tocco/click del monitor (gli 80" sono touch) e tiene un loop di scena.

   AUDIO REALE SOLO (niente suoni procedurali): sui tavoli/classifica in sala passiamo
   allowProceduralBed=false a playLoop. Se esiste un asset reale (upload/Suno) per lo slug
   del tavolo, suona quello; se NON esiste, SILENZIO — mai il bed sintetizzato a oscillatori
   (Andrea non vuole beep/toni procedurali sulla classifica dei giochi in sala).
   TODO(audio): caricare i loop Suno reali per gli slug dei tavoli (es. 'casino', 'burraco',
   'biliardo', 'settemezzo', 'blackjack', 'corsa-siciliana', 'ippodromo-sprint') così la sala
   non resta muta. Finché mancano, meglio il silenzio del finto. */
import { useEffect } from 'react';
import { AudioManager } from './AudioManager';

export function useTableMusic(slug: string, type = 'lobby_loop', enabled = true): void {
  // Ferma la musica quando si lascia la pagina del tavolo.
  useEffect(() => () => { AudioManager.stopLoop(true); }, []);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    // allowProceduralBed=false → audio reale o silenzio, mai il bed sintetizzato.
    const play = () => { if (gone) return; try { AudioManager.resumeContext(); } catch { /* */ } void AudioManager.playLoop(slug, type, false); };
    play(); // tenta subito (se l'audio è già sbloccato in questa scheda)
    // Sblocco autoplay: primo tocco/click/tasto sul monitor touch.
    const onGesture = () => play();
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    return () => { gone = true; window.removeEventListener('pointerdown', onGesture); window.removeEventListener('keydown', onGesture); };
  }, [slug, type, enabled]);
}
