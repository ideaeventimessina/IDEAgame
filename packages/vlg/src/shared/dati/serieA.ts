/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Rose della Serie A.
 *
 * ── DA SAPERE ────────────────────────────────────────────────────────────────
 * I nomi dei calciatori e dei club sono reali. L'accostamento calciatore-club
 * fotografa la Serie A 2024-25 e invecchia a ogni mercato: va verificato prima
 * di aprire una stagione. Quando sarà pronto l'importer dal provider dati questo
 * file resterà solo come riserva per giocare offline.
 *
 * Gli ATTRIBUTI non sono statistiche reali: sono valori di gioco. Invece di
 * scriverne cinque a mano per ogni calciatore — milleduecento numeri da sbagliare
 * e impossibili da tenere coerenti — qui si dichiara solo la FASCIA, da 1 a 5, e
 * gli attributi si ricavano dal ruolo più una variazione fissa presa dal nome.
 * Così due attaccanti di pari fascia non sono cloni, ma restano confrontabili.
 */

import type { Attributi, Schierato } from '../sim/types.ts'
import { semeDaStringa } from '../sim/rng.ts'

export type Ruolo = Schierato['ruolo']
/** 1 = comprimario, 5 = campione. */
export type Fascia = 1 | 2 | 3 | 4 | 5

interface Voce {
  nome: string
  ruolo: Ruolo
  fascia: Fascia
}

const p = (nome: string, fascia: Fascia): Voce => ({ nome, ruolo: 'P', fascia })
const d = (nome: string, fascia: Fascia): Voce => ({ nome, ruolo: 'D', fascia })
const c = (nome: string, fascia: Fascia): Voce => ({ nome, ruolo: 'C', fascia })
const a = (nome: string, fascia: Fascia): Voce => ({ nome, ruolo: 'A', fascia })

/** Chiave = nome reale del club. */
export const CLUB: Record<string, Voce[]> = {
  Atalanta: [
    p('Marco Carnesecchi', 4), p('Juan Musso', 2),
    d('Isak Hien', 3), d('Sead Kolasinac', 3), d('Berat Djimsiti', 3), d('Matteo Ruggeri', 3),
    c('Teun Koopmeiners', 5), c('Marten de Roon', 3), c('Ederson', 4),
    a('Ademola Lookman', 5), a('Mateo Retegui', 4), a('Charles De Ketelaere', 3),
  ],
  Bologna: [
    p('Lukasz Skorupski', 3), p('Federico Ravaglia', 1),
    d('Sam Beukema', 3), d('Jhon Lucumi', 3), d('Charalampos Lykogiannis', 2), d('Emil Holm', 2),
    c('Lewis Ferguson', 4), c('Remo Freuler', 3), c('Giovanni Fabbian', 2),
    a('Riccardo Orsolini', 4), a('Dan Ndoye', 3), a('Santiago Castro', 2),
  ],
  Cagliari: [
    p('Simone Scuffet', 2), p('Elia Caprile', 2),
    d('Sebastiano Luperto', 2), d('Yerry Mina', 2), d('Tommaso Augello', 2), d('Adam Obert', 1),
    c('Nicolas Viola', 2), c('Razvan Marin', 2), c('Michel Adopo', 1),
    a('Roberto Piccoli', 2), a('Gianluca Lapadula', 2), a('Zito Luvumbo', 2),
  ],
  Como: [
    p('Pepe Reina', 2), p('Emil Audero', 2),
    d('Alberto Dossena', 2), d('Marc-Oliver Kempf', 2), d('Alberto Moreno', 2), d('Ivan Smolcic', 1),
    c('Nico Paz', 4), c('Maximo Perrone', 2), c('Lucas Da Cunha', 2),
    a('Patrick Cutrone', 2), a('Andrea Belotti', 3), a('Assane Diao', 3),
  ],
  Empoli: [
    p('Devis Vasquez', 1), p('Jacopo Seghetti', 1),
    d('Ardian Ismajli', 2), d('Sebastiano Luperto', 1), d('Saba Goglichidze', 1), d('Junior Sambia', 1),
    c('Jacopo Fazzini', 3), c('Liberato Cacace', 2), c('Tino Anjorin', 2),
    a('Sebastiano Esposito', 2), a('Emmanuel Gyasi', 2), a('Lorenzo Colombo', 2),
  ],
  Fiorentina: [
    p('David De Gea', 4), p('Pietro Terracciano', 2),
    d('Dodo', 3), d('Pietro Comuzzo', 3), d('Luca Ranieri', 2), d('Robin Gosens', 3),
    c('Danilo Cataldo', 2), c('Rolando Mandragora', 3), c('Yacine Adli', 3),
    a('Moise Kean', 4), a('Albert Gudmundsson', 4), a('Riccardo Sottil', 2),
  ],
  Genoa: [
    p('Nicola Leali', 2), p('Pierluigi Gollini', 2),
    d('Mattia Bani', 2), d('Koni De Winter', 3), d('Aaron Martin', 2), d('Alessandro Vogliacco', 1),
    c('Morten Frendrup', 3), c('Milan Badelj', 2), c('Ruslan Malinovskyi', 3),
    a('Andrea Pinamonti', 3), a('Vitinha', 2), a('Junior Messias', 2),
  ],
  'Hellas Verona': [
    p('Lorenzo Montipo', 2), p('Simone Perilli', 1),
    d('Diego Coppola', 2), d('Pawel Dawidowicz', 2), d('Jackson Tchatchoua', 2), d('Domagoj Bradaric', 1),
    c('Suat Serdar', 2), c('Reda Belahyane', 2), c('Ondrej Duda', 2),
    a('Casper Tengstedt', 2), a('Amin Sarr', 2), a('Daniel Mosquera', 1),
  ],
  Inter: [
    p('Yann Sommer', 4), p('Josep Martinez', 2),
    d('Alessandro Bastoni', 5), d('Federico Dimarco', 4), d('Benjamin Pavard', 4), d('Denzel Dumfries', 4),
    c('Nicolo Barella', 5), c('Hakan Calhanoglu', 5), c('Davide Frattesi', 3),
    a('Lautaro Martinez', 5), a('Marcus Thuram', 5), a('Mehdi Taremi', 3),
  ],
  Juventus: [
    p('Michele Di Gregorio', 4), p('Mattia Perin', 2),
    d('Gleison Bremer', 5), d('Andrea Cambiaso', 4), d('Federico Gatti', 3), d('Pierre Kalulu', 3),
    c('Manuel Locatelli', 3), c('Khephren Thuram', 4), c('Weston McKennie', 3),
    a('Dusan Vlahovic', 4), a('Kenan Yildiz', 4), a('Nicolas Gonzalez', 3),
  ],
  Lazio: [
    p('Ivan Provedel', 3), p('Christos Mandas', 2),
    d('Alessio Romagnoli', 3), d('Mario Gila', 3), d('Nuno Tavares', 3), d('Adam Marusic', 2),
    c('Nicolo Rovella', 3), c('Matteo Guendouzi', 4), c('Toma Basic', 1),
    a('Mattia Zaccagni', 4), a('Valentin Castellanos', 3), a('Boulaye Dia', 3),
  ],
  Lecce: [
    p('Wladimiro Falcone', 3), p('Jasper Samooja', 1),
    d('Federico Baschirotto', 2), d('Kialonda Gaspar', 1), d('Antonino Gallo', 2), d('Danilo Veiga', 1),
    c('Ylber Ramadani', 2), c('Hamza Rafia', 2), c('Balthazar Pierret', 1),
    a('Nikola Krstovic', 3), a('Tete Morente', 2), a('Santiago Pierotti', 1),
  ],
  Milan: [
    p('Mike Maignan', 5), p('Marco Sportiello', 2),
    d('Theo Hernandez', 5), d('Fikayo Tomori', 4), d('Malick Thiaw', 3), d('Emerson Royal', 2),
    c('Tijjani Reijnders', 4), c('Youssouf Fofana', 3), c('Ruben Loftus-Cheek', 3),
    a('Rafael Leao', 5), a('Christian Pulisic', 5), a('Alvaro Morata', 3),
  ],
  Monza: [
    p('Stefano Turati', 2), p('Alessio Cragno', 1),
    d('Armando Izzo', 2), d('Pablo Mari', 2), d('Danilo D Ambrosio', 2), d('Georgios Kyriakopoulos', 1),
    c('Matteo Pessina', 3), c('Andrea Colpani', 3), c('Roberto Gagliardini', 2),
    a('Daniel Maldini', 3), a('Milan Djuric', 2), a('Dany Mota', 2),
  ],
  Napoli: [
    p('Alex Meret', 3), p('Elia Caprile', 2),
    d('Alessandro Buongiorno', 4), d('Giovanni Di Lorenzo', 4), d('Amir Rrahmani', 3), d('Mathias Olivera', 3),
    c('Stanislav Lobotka', 4), c('Scott McTominay', 4), c('Frank Anguissa', 4),
    a('Romelu Lukaku', 4), a('Khvicha Kvaratskhelia', 5), a('Matteo Politano', 3),
  ],
  Parma: [
    p('Zion Suzuki', 3), p('Edoardo Corvi', 1),
    d('Enrico Delprato', 2), d('Botond Balogh', 2), d('Woyo Coulibaly', 1), d('Emanuele Valeri', 1),
    c('Adrian Bernabe', 3), c('Hernani', 2), c('Mandela Keita', 2),
    a('Dennis Man', 3), a('Ange-Yoan Bonny', 2), a('Matteo Cancellieri', 2),
  ],
  Roma: [
    p('Mile Svilar', 3), p('Pierluigi Gollini', 1),
    d('Gianluca Mancini', 3), d('Evan Ndicka', 3), d('Angelino', 3), d('Zeki Celik', 2),
    c('Bryan Cristante', 3), c('Manu Kone', 3), c('Leandro Paredes', 3),
    a('Paulo Dybala', 4), a('Artem Dovbyk', 3), a('Stephan El Shaarawy', 3),
  ],
  Torino: [
    p('Vanja Milinkovic-Savic', 3), p('Alberto Paleari', 1),
    d('Alessandro Buongiorno', 2), d('Saul Coco', 2), d('Guillermo Maripan', 2), d('Valentino Lazaro', 2),
    c('Samuele Ricci', 3), c('Ivan Ilic', 2), c('Gvidas Gineitis', 1),
    a('Duvan Zapata', 3), a('Che Adams', 3), a('Nikola Vlasic', 3),
  ],
  Udinese: [
    p('Maduka Okoye', 2), p('Razvan Sava', 1),
    d('Thomas Kristensen', 2), d('Jaka Bijol', 3), d('Christian Kabasele', 2), d('Jordan Zemura', 2),
    c('Sandi Lovric', 2), c('Oier Zarraga', 2), c('Arthur Atta', 1),
    a('Lorenzo Lucca', 3), a('Florian Thauvin', 3), a('Keinan Davis', 2),
  ],
  Venezia: [
    p('Filip Stankovic', 2), p('Jesse Joronen', 1),
    d('Michael Svoboda', 1), d('Jay Idzes', 2), d('Marin Sverko', 1), d('Giorgio Altare', 1),
    c('Hans Nicolussi Caviglia', 2), c('Gaetano Oristanio', 2), c('Alfred Duncan', 2),
    a('Joel Pohjanpalo', 3), a('Christian Gytkjaer', 1), a('Daniel Fila', 1),
  ],
}

// ---------------------------------------------------------------- attributi

/** Variazione fissa presa dal nome: due pari fascia non sono cloni. */
function scarto(nome: string, canale: number, ampiezza: number): number {
  const h = semeDaStringa(`${nome}#${canale}`)
  return ((h % 1000) / 1000) * ampiezza * 2 - ampiezza
}

function arrotonda(v: number): number {
  return Math.max(5, Math.min(99, Math.round(v)))
}

/**
 * Dal ruolo e dalla fascia agli attributi di gioco.
 *
 * Ogni attributo ha una base per ruolo, cresce con la fascia e riceve uno scarto
 * fisso preso dal nome: due pari fascia non sono cloni. Quando l'importer sarà
 * attivo, questi valori verranno rimpiazzati da quelli ricavati dalle statistiche
 * vere e questa funzione resterà solo per il dataset di riserva.
 */
export function attributiDa(nome: string, ruolo: Ruolo, fascia: Fascia): Attributi {
  const f = fascia
  const s = (canale: number, ampiezza = 5) => scarto(nome, canale, ampiezza)

  switch (ruolo) {
    case 'P':
      return {
        velocita: arrotonda(48 + f * 2 + s(1, 4)),
        potenza: arrotonda(52 + f * 3 + s(2)),
        precisione: arrotonda(34 + f * 2 + s(3)),
        passaggi: arrotonda(44 + f * 4 + s(4)),
        dribbling: arrotonda(30 + f * 2 + s(5)),
        contrasto: arrotonda(38 + f * 2 + s(6)),
        elevazione: arrotonda(56 + f * 5 + s(7, 4)),
        affidabilita: arrotonda(50 + f * 7 + s(8, 4)),
        parata: arrotonda(58 + f * 6 + s(9, 3)),
      }
    case 'D':
      return {
        velocita: arrotonda(60 + f * 4 + s(1, 7)),
        potenza: arrotonda(60 + f * 5 + s(2)),
        precisione: arrotonda(40 + f * 4 + s(3, 7)),
        passaggi: arrotonda(52 + f * 5 + s(4)),
        dribbling: arrotonda(44 + f * 5 + s(5, 6)),
        contrasto: arrotonda(58 + f * 6 + s(6, 3)),
        elevazione: arrotonda(58 + f * 6 + s(7, 6)),
        affidabilita: arrotonda(48 + f * 7 + s(8)),
        parata: arrotonda(10 + s(9, 4)),
      }
    case 'C':
      return {
        velocita: arrotonda(58 + f * 4 + s(1, 7)),
        potenza: arrotonda(52 + f * 4 + s(2, 7)),
        precisione: arrotonda(52 + f * 5 + s(3)),
        passaggi: arrotonda(58 + f * 6 + s(4, 4)),
        dribbling: arrotonda(56 + f * 6 + s(5, 4)),
        contrasto: arrotonda(52 + f * 4 + s(6, 7)),
        elevazione: arrotonda(46 + f * 4 + s(7, 8)),
        affidabilita: arrotonda(48 + f * 7 + s(8)),
        parata: arrotonda(10 + s(9, 4)),
      }
    default:
      return {
        velocita: arrotonda(66 + f * 5 + s(1, 6)),
        potenza: arrotonda(56 + f * 5 + s(2, 7)),
        precisione: arrotonda(56 + f * 6 + s(3, 4)),
        passaggi: arrotonda(48 + f * 4 + s(4, 7)),
        dribbling: arrotonda(56 + f * 6 + s(5, 5)),
        contrasto: arrotonda(30 + f * 3 + s(6, 6)),
        elevazione: arrotonda(48 + f * 5 + s(7, 10)),
        affidabilita: arrotonda(46 + f * 7 + s(8)),
        parata: arrotonda(9 + s(9, 3)),
      }
  }
}

/**
 * Prezzo base d'asta.
 * Gli attaccanti costano più dei portieri a parità di fascia: è così nel
 * fantacalcio ed è così anche qui, dove un attaccante forte decide la partita.
 */
const PREZZO_FASCIA: Record<Fascia, number> = { 1: 3, 2: 8, 3: 18, 4: 34, 5: 58 }
const MOLTIPLICATORE_RUOLO: Record<Ruolo, number> = { P: 0.7, D: 0.9, C: 1.1, A: 1.3 }

export function prezzoBase(ruolo: Ruolo, fascia: Fascia): number {
  return Math.max(1, Math.round(PREZZO_FASCIA[fascia] * MOLTIPLICATORE_RUOLO[ruolo]))
}

// ---------------------------------------------------------------- listone

export interface Cartellino extends Schierato {
  fascia: Fascia
  prezzoBase: number
}

function costruisciListone(): Cartellino[] {
  const fuori: Cartellino[] = []
  const visti = new Set<string>()

  for (const [club, rosa] of Object.entries(CLUB)) {
    for (const v of rosa) {
      // Lo stesso nome può comparire in due rose se il mercato l'ha spostato:
      // vince la prima, così il listone non ha doppioni.
      const chiave = v.nome.toLowerCase()
      if (visti.has(chiave)) continue
      visti.add(chiave)

      fuori.push({
        id: `${v.ruolo}-${chiave.replace(/[^a-z]+/g, '-')}`,
        nome: v.nome,
        squadraReale: club,
        ruolo: v.ruolo,
        fascia: v.fascia,
        prezzoBase: prezzoBase(v.ruolo, v.fascia),
        attributi: attributiDa(v.nome, v.ruolo, v.fascia),
      })
    }
  }
  return fuori
}

/**
 * Il listone in uso.
 *
 * Parte da quello scritto a mano qui sopra, ma può essere sostituito a caldo da
 * quello scaricato dal provider: il server lo legge da disco all'avvio, il client
 * se lo fa dare dal server. Sono binding vivi, quindi chi ha già importato
 * `CALCIATORI` vede la sostituzione senza doversi ricaricare.
 */
export let CALCIATORI: Cartellino[] = costruisciListone()
export let PER_ID = new Map(CALCIATORI.map((x) => [x.id, x]))

/** Da dove arrivano i dati che stiamo usando: serve a dirlo a schermo. */
export interface OrigineListone {
  fonte: 'scritto-a-mano' | 'provider'
  aggiornato: string | null
  stagione: number | null
}

export let ORIGINE: OrigineListone = {
  fonte: 'scritto-a-mano',
  aggiornato: null,
  stagione: null,
}

export function sostituisciListone(voci: Cartellino[], origine: OrigineListone): void {
  if (voci.length === 0) return
  CALCIATORI = voci
  PER_ID = new Map(voci.map((x) => [x.id, x]))
  ORIGINE = origine
}

export function perRuolo(ruolo: Ruolo): Cartellino[] {
  return CALCIATORI.filter((x) => x.ruolo === ruolo)
}

/** Quante squadre da 12 si riescono a comporre con questo listone. */
export function capienzaLega(): number {
  const minimo = (r: Ruolo, quanti: number) => Math.floor(perRuolo(r).length / quanti)
  return Math.min(minimo('P', 2), minimo('D', 4), minimo('C', 3), minimo('A', 3))
}

/**
 * Formazione di comodo per provare il motore: i migliori disponibili per ruolo,
 * scorrendo di `indice` così due squadre di prova non sono identiche.
 */
export function formazioneDemo(indice: number): Schierato[] {
  const scegli = (ruolo: Ruolo) => {
    const lista = [...perRuolo(ruolo)].sort((x, y) => y.fascia - x.fascia)
    return lista[indice % lista.length]!
  }
  return [scegli('P'), scegli('D'), scegli('C'), scegli('A')]
}
