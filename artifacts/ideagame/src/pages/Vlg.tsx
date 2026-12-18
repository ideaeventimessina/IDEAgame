/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/*
  VLG — Verso La Gloria, dentro IDEAgame.

  Gioco di calcio 4v4 portato dal repo "ideaeventimessina/vlg". Qui vive la
  MODALITÀ OSPITE: niente account, niente asta, niente rete. Si sceglie lo
  scontro e si gioca subito contro la CPU, con il motore 3D vero (stadio, luci,
  ombre, calciatori tridimensionali) e la rete di sicurezza 2D se il WebGL non
  regge. Tutta la simulazione è lato client: la partita gira offline.

  Lega/asta/mercato/rete e server del repo originale NON sono stati portati:
  servono un backend e un account, fuori dallo scopo dell'ospite. Qui si porta
  solo ciò che basta a scendere in campo. Una schermata, niente scroll.
*/

import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { coloriDi } from './vlg/club';
import { Partita } from './vlg/Partita';
import type { Attributi, Schierato } from './vlg/sim/types';
import './vlg/vlg.css';

/* ── Formazioni ospite ────────────────────────────────────────────────────────
   Quattro schierati per squadra (il posto 0 è il portiere). Niente dati del
   provider: nomi inventati ma stabili e attributi onesti, pensati per una
   partita equilibrata uomo-contro-CPU. La `squadraReale` serve solo a vestire
   la squadra coi colori sociali veri (coloriDi), non è un dato di classifica. */

function attr(a: Partial<Attributi>): Attributi {
  return {
    velocita: 70, potenza: 70, precisione: 70, passaggi: 70, dribbling: 70,
    contrasto: 70, elevazione: 70, affidabilita: 72, parata: 40,
    ...a,
  };
}

function formazione(club: string, nomi: [string, string, string, string]): Schierato[] {
  const base: Array<{ ruolo: Schierato['ruolo']; a: Partial<Attributi> }> = [
    { ruolo: 'P', a: { parata: 82, elevazione: 78, affidabilita: 80, velocita: 58, potenza: 74 } },
    { ruolo: 'D', a: { contrasto: 84, potenza: 80, elevazione: 78, velocita: 68, precisione: 60 } },
    { ruolo: 'C', a: { passaggi: 84, dribbling: 80, velocita: 76, precisione: 76, contrasto: 66 } },
    { ruolo: 'A', a: { precisione: 86, potenza: 82, velocita: 84, dribbling: 82, contrasto: 54 } },
  ];
  return base.map((b, i) => ({
    id: `${club}-${i}`,
    nome: nomi[i],
    squadraReale: club,
    ruolo: b.ruolo,
    attributi: attr(b.a),
  }));
}

interface Scontro {
  casa: { club: string; nomi: [string, string, string, string] };
  ospite: { club: string; nomi: [string, string, string, string] };
}

const SCONTRO: Scontro = {
  casa: { club: 'Inter', nomi: ['Bianchi', 'Ferrari', 'Conti', 'Marino'] },
  ospite: { club: 'Milan', nomi: ['Greco', 'Villa', 'De Luca', 'Fontana'] },
};

type Schermo = 'home' | 'partita';

export default function Vlg() {
  const [, navigate] = useLocation();
  const [schermo, setSchermo] = useState<Schermo>('home');
  const [seme, setSeme] = useState(() => Math.floor(Math.random() * 1e9));

  // Una schermata, niente scroll: blocca il body finché la pagina è montata.
  useEffect(() => {
    const prima = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prima; };
  }, []);

  const casa = SCONTRO.casa;
  const ospite = SCONTRO.ospite;
  const colCasa = coloriDi(casa.club);
  const colOspite = coloriDi(ospite.club);

  if (schermo === 'partita') {
    return (
      <div className="vlg-stage">
        <Partita
          formazioneCasa={formazione(casa.club, casa.nomi)}
          formazioneOspite={formazione(ospite.club, ospite.nomi)}
          nomeCasa={colCasa.sigla}
          nomeOspite={colOspite.sigla}
          controllo={['umano', 'cpu']}
          seme={seme}
          onFine={() => { /* il pannello finale della partita offre "esci" */ }}
          onEsci={() => { setSeme(Math.floor(Math.random() * 1e9)); setSchermo('home'); }}
        />
      </div>
    );
  }

  return (
    <div className="vlg-home">
      <button className="vlg-torna" type="button" onClick={() => navigate('/home-orbita')}>
        &#8249; Esci
      </button>

      <h1 className="vlg-marchio">VLG</h1>
      <p className="vlg-sottotitolo">
        Verso La Gloria &middot; calcio 4 contro 4, giocato davvero. Tu contro la CPU,
        subito in campo.
      </p>

      <div className="vlg-scontro">
        <span
          className="vlg-kit"
          style={{ background: colCasa.primo, color: colCasa.scritta }}
        >
          {colCasa.sigla}
        </span>
        <span className="vlg-vs">vs</span>
        <span
          className="vlg-kit"
          style={{ background: colOspite.primo, color: colOspite.scritta }}
        >
          {colOspite.sigla}
        </span>
      </div>

      <div className="vlg-azioni">
        <button className="vlg-cta primaria" type="button" onClick={() => setSchermo('partita')}>
          Gioca la partita
        </button>
        <button
          className="vlg-cta secondaria"
          type="button"
          onClick={() => { setSeme(Math.floor(Math.random() * 1e9)); setSchermo('partita'); }}
        >
          Allenamento rapido
        </button>
      </div>

      <p className="vlg-nota">
        Joystick a sinistra &middot; Tira / Passa / Scivola a destra &middot; su PC: WASD, J, K, L
      </p>
    </div>
  );
}
