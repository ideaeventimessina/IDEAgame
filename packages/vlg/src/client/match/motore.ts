/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Il motore grafico: due implementazioni, una sola interfaccia.
 *
 * - **stadio** — WebGL, calciatori tridimensionali, luce vera, ombre proiettate,
 *   tribune. È quello che si vuole vedere.
 * - **essenziale** — canvas 2D, vista dall'alto obliqua. Gira ovunque, anche
 *   dove WebGL non c'è o non regge, e resta la rete di sicurezza.
 *
 * Entrambi ricevono la stessa `Posa` dalla regia e non sanno niente della
 * simulazione. Il 3D si carica a parte (`import()`): chi gioca in essenziale
 * non si scarica mezzo megabyte di Three.js per niente.
 */

import type { Effetto, Posa } from './regia.ts'

export type Qualita = 'stadio' | 'essenziale'

export interface OpzioniRender {
  /** Squadra dell'allenatore che sta guardando: si attacca sempre verso l'alto. */
  miaSquadra: 0 | 1
  nomiSempre?: boolean
}

export interface MotoreGrafico {
  ridimensiona(): void
  /** I fatti da mostrare in questo fotogramma: polvere, coriandoli, scosse. */
  effetti(elenco: readonly Effetto[]): void
  disegna(posa: Posa, opz: OpzioniRender): void
  distruggi(): void
}

const CHIAVE = 'vlg.qualita'

/**
 * Il 3D richiede WebGL2: sui telefoni vecchi non c'è, e non si insiste.
 *
 * La risposta si tiene da parte, e il contesto di prova si butta subito.
 * Chiedere un contesto WebGL costa un contesto vero: il browser ne concede una
 * quindicina in tutto, e questa funzione la chiama la home a ogni secondo per
 * decidere se mostrare l'interruttore. Senza cache e senza `loseContext`, dopo
 * un minuto di home il 3D non parte più — e ripiega in silenzio sul 2D, che è
 * il modo peggiore di rompersi: sembra che il 3D non funzioni, e invece è
 * finito il credito.
 */
let webgl2: boolean | null = null
export function stadioPossibile(): boolean {
  if (webgl2 !== null) return webgl2
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    webgl2 = gl !== null
  } catch {
    webgl2 = false
  }
  return webgl2
}

export function qualitaScelta(): Qualita {
  try {
    const salvata = localStorage.getItem(CHIAVE)
    if (salvata === 'stadio' || salvata === 'essenziale') return salvata
  } catch {
    /* modalità privata */
  }
  return stadioPossibile() ? 'stadio' : 'essenziale'
}

export function salvaQualita(q: Qualita): void {
  try {
    localStorage.setItem(CHIAVE, q)
  } catch {
    /* pazienza */
  }
}

/**
 * Costruisce il motore chiesto. Se il 3D non parte — driver capricciosi,
 * contesto negato, memoria finita — si ripiega sull'essenziale invece di
 * lasciare lo schermo nero: la partita è già cominciata, non si può bloccare.
 */
export async function creaMotore(
  canvas: HTMLCanvasElement,
  qualita: Qualita,
): Promise<{ motore: MotoreGrafico; qualita: Qualita }> {
  if (qualita === 'stadio' && stadioPossibile()) {
    try {
      const { RendererStadio } = await import('./renderer3d.ts')
      return { motore: new RendererStadio(canvas), qualita: 'stadio' }
    } catch (e) {
      console.warn('Stadio non disponibile, si gioca in essenziale', e)
    }
  }
  const { Renderer } = await import('./renderer.ts')
  return { motore: new Renderer(canvas), qualita: 'essenziale' }
}
