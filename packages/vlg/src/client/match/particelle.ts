/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Particelle di contorno: polvere sui contrasti, scia sui tiri, coriandoli sul gol.
 *
 * Vivono solo lato client e non toccano la simulazione: il server non deve
 * sapere nulla della polvere, altrimenti la partita non sarebbe più deterministica.
 */

export interface Particella {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  vita: number
  vitaMax: number
  raggio: number
  colore: string
  gravita: number
}

const MASSIME = 160

export class Particelle {
  private lista: Particella[] = []

  get elenco(): readonly Particella[] {
    return this.lista
  }

  private aggiungi(p: Particella): void {
    if (this.lista.length >= MASSIME) this.lista.shift()
    this.lista.push(p)
  }

  /** Sbuffo di polvere: contrasti, scivolate, palla che rimbalza forte. */
  polvere(x: number, y: number, quante = 8, colore = 'rgba(226,240,226,0.8)'): void {
    for (let i = 0; i < quante; i++) {
      const a = (Math.PI * 2 * i) / quante + Math.random() * 0.6
      const v = 1.4 + Math.random() * 2.2
      this.aggiungi({
        x,
        y,
        z: 0.05,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vz: 1 + Math.random() * 1.6,
        vita: 0.45 + Math.random() * 0.25,
        vitaMax: 0.7,
        raggio: 0.1 + Math.random() * 0.12,
        colore,
        gravita: 6,
      })
    }
  }

  /** Scintille del tiro, sparate all'indietro rispetto alla direzione della palla. */
  tiro(x: number, y: number, dirX: number, dirY: number): void {
    for (let i = 0; i < 7; i++) {
      const disp = (Math.random() - 0.5) * 1.6
      this.aggiungi({
        x,
        y,
        z: 0.08,
        vx: -dirX * (2 + Math.random() * 3) + disp,
        vy: -dirY * (2 + Math.random() * 3) + disp,
        vz: 0.6 + Math.random(),
        vita: 0.3 + Math.random() * 0.2,
        vitaMax: 0.5,
        raggio: 0.07 + Math.random() * 0.08,
        colore: 'rgba(255,244,214,0.9)',
        gravita: 8,
      })
    }
  }

  /** Coriandoli del gol, nei colori della squadra che ha segnato. */
  coriandoli(x: number, y: number, colore: string): void {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 1 + Math.random() * 5
      this.aggiungi({
        x: x + (Math.random() - 0.5) * 4,
        y: y + (Math.random() - 0.5) * 4,
        z: 0.3 + Math.random() * 1.2,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vz: 4 + Math.random() * 5,
        vita: 1.1 + Math.random() * 0.9,
        vitaMax: 2,
        raggio: 0.1 + Math.random() * 0.14,
        colore: Math.random() < 0.5 ? colore : '#ffffff',
        gravita: 9,
      })
    }
  }

  aggiorna(dt: number): void {
    for (let i = this.lista.length - 1; i >= 0; i--) {
      const p = this.lista[i]!
      p.vita -= dt
      if (p.vita <= 0) {
        this.lista.splice(i, 1)
        continue
      }
      p.vz -= p.gravita * dt
      p.z += p.vz * dt
      if (p.z < 0) {
        p.z = 0
        p.vz *= -0.35
        p.vx *= 0.6
        p.vy *= 0.6
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 1 - 2.2 * dt
      p.vy *= 1 - 2.2 * dt
    }
  }

  svuota(): void {
    this.lista.length = 0
  }
}
