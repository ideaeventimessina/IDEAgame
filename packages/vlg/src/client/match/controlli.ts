/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Comandi della partita: joystick virtuale + due tasti, pensati per il pollice.
 *
 * Il joystick nasce dove appoggi il dito nella metà sinistra dello schermo,
 * così non devi centrare un bersaglio mentre giochi.
 * Lo scatto non ha un tasto: parte da solo quando spingi il joystick a fondo corsa.
 *
 * Su desktop funzionano anche WASD/frecce, J, K e L.
 */

import type { Input } from '@shared/sim/types.ts'

const RAGGIO_JOYSTICK = 58
const SOGLIA_SPRINT = 0.86

export interface ElementiControlli {
  zona: HTMLElement
  base: HTMLElement
  pomello: HTMLElement
  bottoneA: HTMLElement
  bottoneB: HTMLElement
  /** Il tasto acrobatico: scivolata a terra, testa o rovesciata per aria. */
  bottoneC: HTMLElement
}

export class Controlli {
  private moveX = 0
  private moveY = 0
  private azioneA = false
  private azioneB = false
  private azioneC = false
  private sprintTastiera = false
  private seq = 0

  private puntatoreJoystick: number | null = null
  private origine = { x: 0, y: 0 }
  private tasti = new Set<string>()
  private pulizia: Array<() => void> = []

  constructor(private el: ElementiControlli) {
    this.collega()
  }

  private collega(): void {
    const { zona, bottoneA, bottoneB, bottoneC } = this.el

    const giu = (e: PointerEvent) => {
      const rect = zona.getBoundingClientRect()
      // Solo la metà sinistra muove: la destra è dei tasti.
      if (e.clientX - rect.left > rect.width * 0.55) return
      this.puntatoreJoystick = e.pointerId
      this.origine = { x: e.clientX, y: e.clientY }
      this.mostraJoystick(true)
      this.aggiornaJoystick(e.clientX, e.clientY)
      zona.setPointerCapture(e.pointerId)
      e.preventDefault()
    }
    const muovi = (e: PointerEvent) => {
      if (e.pointerId !== this.puntatoreJoystick) return
      this.aggiornaJoystick(e.clientX, e.clientY)
      e.preventDefault()
    }
    const su = (e: PointerEvent) => {
      if (e.pointerId !== this.puntatoreJoystick) return
      this.puntatoreJoystick = null
      this.moveX = 0
      this.moveY = 0
      this.mostraJoystick(false)
    }

    zona.addEventListener('pointerdown', giu)
    zona.addEventListener('pointermove', muovi)
    zona.addEventListener('pointerup', su)
    zona.addEventListener('pointercancel', su)
    this.pulizia.push(() => {
      zona.removeEventListener('pointerdown', giu)
      zona.removeEventListener('pointermove', muovi)
      zona.removeEventListener('pointerup', su)
      zona.removeEventListener('pointercancel', su)
    })

    this.collegaBottone(bottoneA, (v) => (this.azioneA = v))
    this.collegaBottone(bottoneB, (v) => (this.azioneB = v))
    this.collegaBottone(bottoneC, (v) => (this.azioneC = v))

    const giuTasto = (e: KeyboardEvent) => {
      this.tasti.add(e.key.toLowerCase())
      if (e.key === 'Shift') this.sprintTastiera = true
      if ([' ', 'j', 'k', 'l', 'w', 'a', 's', 'd'].includes(e.key.toLowerCase())) e.preventDefault()
    }
    const suTasto = (e: KeyboardEvent) => {
      this.tasti.delete(e.key.toLowerCase())
      if (e.key === 'Shift') this.sprintTastiera = false
    }
    window.addEventListener('keydown', giuTasto)
    window.addEventListener('keyup', suTasto)
    this.pulizia.push(() => {
      window.removeEventListener('keydown', giuTasto)
      window.removeEventListener('keyup', suTasto)
    })
  }

  private collegaBottone(el: HTMLElement, set: (v: boolean) => void): void {
    const giu = (e: PointerEvent) => {
      set(true)
      el.classList.add('premuto')
      el.setPointerCapture(e.pointerId)
      e.preventDefault()
      e.stopPropagation()
    }
    const su = (e: PointerEvent) => {
      set(false)
      el.classList.remove('premuto')
      e.preventDefault()
      e.stopPropagation()
    }
    el.addEventListener('pointerdown', giu)
    el.addEventListener('pointerup', su)
    el.addEventListener('pointercancel', su)
    el.addEventListener('pointerleave', su)
    this.pulizia.push(() => {
      el.removeEventListener('pointerdown', giu)
      el.removeEventListener('pointerup', su)
      el.removeEventListener('pointercancel', su)
      el.removeEventListener('pointerleave', su)
    })
  }

  private mostraJoystick(visibile: boolean): void {
    this.el.base.style.opacity = visibile ? '1' : '0'
    if (visibile) {
      this.el.base.style.left = `${this.origine.x}px`
      this.el.base.style.top = `${this.origine.y}px`
    } else {
      this.el.pomello.style.transform = 'translate(-50%, -50%)'
    }
  }

  private aggiornaJoystick(x: number, y: number): void {
    let dx = x - this.origine.x
    let dy = y - this.origine.y
    const d = Math.hypot(dx, dy)
    if (d > RAGGIO_JOYSTICK) {
      dx = (dx / d) * RAGGIO_JOYSTICK
      dy = (dy / d) * RAGGIO_JOYSTICK
    }
    this.moveX = dx / RAGGIO_JOYSTICK
    this.moveY = dy / RAGGIO_JOYSTICK
    this.el.pomello.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
  }

  /**
   * Nel mondo di gioco x è la lunghezza del campo e y la larghezza; su schermo
   * verticale il campo è ruotato, quindi anche il joystick va ruotato di 90°.
   *
   * `specchio` vale per chi gioca la squadra 1: la sua vista è ribaltata perché
   * attacchi sempre verso l'alto, e il joystick deve seguire la vista, non il mondo.
   */
  leggi(schermoVerticale: boolean, specchio = false): Input {
    let mx = this.moveX
    let my = this.moveY

    // Tastiera (desktop): si somma al joystick, in pratica lo sostituisce.
    const t = this.tasti
    const kx = (t.has('d') || t.has('arrowright') ? 1 : 0) - (t.has('a') || t.has('arrowleft') ? 1 : 0)
    const ky = (t.has('s') || t.has('arrowdown') ? 1 : 0) - (t.has('w') || t.has('arrowup') ? 1 : 0)
    if (kx !== 0 || ky !== 0) {
      const l = Math.hypot(kx, ky)
      mx = kx / l
      my = ky / l
    }

    const intensita = Math.min(1, Math.hypot(mx, my))
    // Da schermo a mondo: se ruotato, su schermo "in alto" = campo "+x".
    const verso = specchio ? -1 : 1
    const mondoX = (schermoVerticale ? -my : mx) * verso
    const mondoY = (schermoVerticale ? mx : my) * verso

    return {
      seq: this.seq++,
      moveX: mondoX,
      moveY: mondoY,
      azioneA: this.azioneA || t.has('j') || t.has(' '),
      azioneB: this.azioneB || t.has('k'),
      azioneC: this.azioneC || t.has('l'),
      sprint: this.sprintTastiera || intensita > SOGLIA_SPRINT,
    }
  }

  distruggi(): void {
    for (const f of this.pulizia) f()
    this.pulizia = []
  }
}
