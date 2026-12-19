/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { ANIMAZIONI_AXEL, MOLLE, figureAxelDaPrecaricare, type NomeAnimazioneAxel } from '@/lib/axelAnimazioni';

/**
 * AXEL VIVO — versione "home" (solo figura animata + respiro).
 *
 * È la stessa mascotte di sempre (Jonny = Axel), con le 10 pose ufficiali
 * disegnate da Andrea: non si ridisegna, si ANIMA. A differenza della versione
 * dello Specchio qui NON c'è né il cartiglio (fumetto) né le clip video — sulla
 * home serve solo che Axel sia vivo al centro del planetario.
 *
 * Due movimenti su due elementi annidati che si SOMMANO: il respiro perpetuo
 * (4,2 s, continuo) e il gesto a fotogrammi (molla per fotogramma). Le figure
 * si precaricano una volta sola per non far sfarfallare il primo giro.
 */

let precaricate: HTMLImageElement[] | null = null;
function precarica() {
  if (precaricate || typeof Image === 'undefined') return;
  precaricate = figureAxelDaPrecaricare().map((src) => {
    const img = new Image();
    img.src = src;
    return img;
  });
}

interface Props {
  animazione?: NomeAnimazioneAxel;
  className?: string;
  style?: CSSProperties;
}

export default function AxelAvatar({ animazione = 'attende', className, style }: Props) {
  const [indice, setIndice] = useState(0);
  const sequenza = ANIMAZIONI_AXEL[animazione];
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(precarica, []);
  // Si riparte dal primo fotogramma a ogni cambio di animazione.
  useEffect(() => { setIndice(0); }, [animazione]);
  useEffect(() => {
    const f = sequenza[indice % sequenza.length];
    timerRef.current = setTimeout(() => setIndice((i) => (i + 1) % sequenza.length), f.ms);
    return () => clearTimeout(timerRef.current);
  }, [indice, sequenza]);

  const f = sequenza[indice % sequenza.length];

  return (
    <div className={className} style={{ position: 'relative', ...style }} data-testid="axel-home" data-animazione={animazione}>
      {/* Il respiro, che non si ferma mai: continuo, si somma al gesto. */}
      <motion.div
        style={{ height: '100%', width: '100%', transformOrigin: 'bottom center' }}
        animate={{ scaleY: [1, 1.015, 1], y: ['0%', '-0.45%', '0%'] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        {/* Un solo <img> che cambia sorgente: un cartone stacca, non dissolve.
            La molla la decide il fotogramma. */}
        <motion.img
          src={f.figura}
          alt="Axel"
          draggable={false}
          animate={{
            rotate: f.ruota ?? 0,
            y: `${-(f.su ?? 0) * 100}%`,
            x: `${(f.lato ?? 0) * 100}%`,
            scaleY: f.scala ?? 1,
          }}
          transition={{ type: 'spring', ...MOLLE[f.molla ?? 'normale'] }}
          style={{
            height: '100%',
            width: '100%',
            objectFit: 'contain',
            objectPosition: 'bottom center',
            transformOrigin: 'bottom center',
            filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.55))',
          }}
        />
      </motion.div>
    </div>
  );
}
