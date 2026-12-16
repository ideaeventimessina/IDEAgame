/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import type {
  EsitoVoce,
  PunteggioGiocatore,
  StatoVoce,
  VoceGiocatore,
} from "./types";
import { PUNTI } from "./dati";
import { norm } from "./dizionario";

interface SlotLavoro {
  voce: VoceGiocatore;
  norm: string;
  risposta: boolean; // ha scritto qualcosa
  ripetuta: boolean; // parola già usata dallo stesso giocatore nel giro
}

const puntiPerStato: Record<StatoVoce, number> = {
  unica: PUNTI.UNICA,
  doppia: PUNTI.DOPPIA,
  ripetuta: PUNTI.RIPETUTA,
  no: PUNTI.NO,
  vuota: PUNTI.VUOTA,
};

/**
 * Calcola il punteggio di un giro (una lettera) a partire dalle voci di tutti
 * i giocatori. Regole fedeli allo standalone:
 *  - +10 risposta giusta e unica fra i giocatori (per categoria);
 *  - +5 giusta ma data anche da un altro (doppia);
 *  - -1 parola ripetuta dallo stesso giocatore nel giro (anche con altro senso);
 *  - 0 sbagliata o mancante;
 *  - +20 al giocatore più veloce fra chi ha almeno una risposta giusta
 *    (a parità, a tutti i più veloci).
 *
 * Il tempo del giro somma, per categoria: il tempo reale se la risposta è
 * giusta, il tempo pieno (penale) se è mancante, sbagliata o ripetuta.
 *
 * @param voci            tutte le voci del giro (ogni giocatore, ogni categoria)
 * @param tempoPienoMs    tempo pieno del livello, usato come penale
 */
export function calcolaPunteggioGiro(
  voci: readonly VoceGiocatore[],
  tempoPienoMs: number,
): PunteggioGiocatore[] {
  // ── raggruppa per giocatore, preservando l'ordine di comparsa ──
  const ordineGiocatori: string[] = [];
  const perGiocatore = new Map<string, SlotLavoro[]>();

  for (const voce of voci) {
    if (!perGiocatore.has(voce.giocatore)) {
      perGiocatore.set(voce.giocatore, []);
      ordineGiocatori.push(voce.giocatore);
    }
    const n = norm(voce.parola);
    const slots = perGiocatore.get(voce.giocatore)!;
    // ripetizione: la stessa parola (normalizzata) già comparsa per QUESTO
    // giocatore in questo giro, qualunque categoria.
    const ripetuta = n !== "" && slots.some((s) => s.norm === n);
    slots.push({ voce, norm: n, risposta: n !== "", ripetuta });
  }

  // ── conteggio parole valide per categoria (per distinguere unica/doppia) ──
  // chiave: categoria + "\u0000" + norm → numero di giocatori che l'hanno data valida
  const conteggioValide = new Map<string, number>();
  for (const slots of perGiocatore.values()) {
    for (const s of slots) {
      if (s.risposta && !s.ripetuta && s.voce.valida) {
        const k = s.voce.categoria + "\u0000" + s.norm;
        conteggioValide.set(k, (conteggioValide.get(k) ?? 0) + 1);
      }
    }
  }

  // ── esiti, punti e tempi per giocatore ──
  const risultati: PunteggioGiocatore[] = [];
  const haGiustaDi = new Map<string, boolean>();
  for (const giocatore of ordineGiocatori) {
    const slots = perGiocatore.get(giocatore)!;
    const esiti: EsitoVoce[] = [];
    let puntiBase = 0;
    let tempoTotale = 0;
    let haGiusta = false;

    for (const s of slots) {
      let stato: StatoVoce;
      if (!s.risposta) stato = "vuota";
      else if (s.ripetuta) stato = "ripetuta";
      else if (!s.voce.valida) stato = "no";
      else {
        const k = s.voce.categoria + "\u0000" + s.norm;
        stato = (conteggioValide.get(k) ?? 0) > 1 ? "doppia" : "unica";
      }

      const punti = puntiPerStato[stato];
      puntiBase += punti;
      if (stato === "unica" || stato === "doppia") {
        haGiusta = true;
        tempoTotale += Math.max(0, Math.min(s.voce.tempoMs, tempoPienoMs));
      } else {
        tempoTotale += tempoPienoMs; // penale piena
      }

      esiti.push({ categoria: s.voce.categoria, parola: s.voce.parola, stato, punti });
    }

    haGiustaDi.set(giocatore, haGiusta);
    risultati.push({ giocatore, esiti, puntiBase, tempoTotale, bonusVelocita: false, puntiGiro: puntiBase });
  }

  // ── bonus velocità: +20 ai più veloci fra chi ha almeno una giusta ──
  const candidati = risultati.filter((r) => haGiustaDi.get(r.giocatore) === true);
  if (candidati.length > 0) {
    const minTempo = Math.min(...candidati.map((r) => r.tempoTotale));
    for (const r of candidati) {
      if (r.tempoTotale === minTempo) {
        r.bonusVelocita = true;
        r.puntiGiro = r.puntiBase + PUNTI.BONUS_VELOCITA;
      }
    }
  }

  return risultati;
}
