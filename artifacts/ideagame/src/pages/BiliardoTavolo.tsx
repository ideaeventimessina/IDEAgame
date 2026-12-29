/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * ANTEPRIMA tavolo 3D del biliardo flagship (rotta /biliardo-tavolo).
 *
 * Primo milestone VERIFICABILE: un tavolo 3D GIOCABILE che usa la FISICA reale
 * (`@workspace/pool-physics`) e le REGOLE reali 8-ball classico
 * (`@workspace/biliardo-rules`), con la MOVIOLA 360° sull'imbucata.
 *
 * Flusso: LOBBY (vista angolata fotoreale come sfondo + scelta modalità) →
 * GIOCO (vista a picco con la scena fisica). Macchina a stati del gioco:
 * 'aim' (mira: linea + stecca + fantasma) -> 'strike' (spinta della stecca al
 * rilascio) -> 'anim' (replay del tiro registrato a velocità reale) ->
 * 'moviola' (se "colpo migliore", corta e saltabile con un tap) -> 'aim'. Una
 * sola schermata, niente scroll: canvas a tutto schermo + HUD in overlay. La
 * grafica fine la giudica e rifinisce Andrea; qui c'è lo scheletro tecnico
 * corretto e giocabile.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  type Ball,
  copiaBall,
  pockets,
  BALL_R,
} from "../../../../packages/pool-physics/src/index.ts";
import {
  type GameState,
  type GameEvent,
  type Group,
  type ShotOutcome,
  EIGHT_ID,
  SOLID_IDS,
  createClassicGame,
  applyShot as applyRegole,
  remainingOfGroup,
} from "../../../../packages/biliardo-rules/src/index.ts";
import {
  createScene3D,
  applyFrame,
  resetRolling,
  BALL_R_W,
  type Scene3D,
} from "./biliardo/scene.ts";
import {
  CUE_ID,
  CUE_SPOT,
  creaRack,
  eseguiTiro,
  anteprima,
  scegliMoviola,
  type TiroRisultato,
  type MoviolaPlan,
} from "./biliardo/engine.ts";
import { Moviola } from "./biliardo/moviola.ts";

type Vista = "lobby" | "gioco";
type Modalita = "classic" | "casino";
type Fase = "aim" | "strike" | "anim" | "moviola";

interface HudState {
  turno: 0 | 1;
  gruppo0: string;
  gruppo1: string;
  rimaste0: number[];
  rimaste1: number[];
  falli: string[];
  messaggio: string;
  finita: boolean;
}

function gruppoLabel(g: GameState["groups"][number]): string {
  if (g === "solids") return "Lisce";
  if (g === "stripes") return "Strisciate";
  return "—";
}

const FOUL_IT: Record<string, string> = {
  scratch: "bianca in buca",
  "cue-off-table": "bianca fuori",
  "no-contact": "nessun contatto",
  "wrong-first-ball": "prima palla sbagliata",
  "no-rail": "nessuna sponda dopo il contatto",
  "illegal-break": "spacco non valido",
};

// durata della spinta della stecca al rilascio (secondi)
const STRIKE_DUR = 0.13;
// Velocità del replay del tiro: >1 = più scattante (arcade, "8 Ball Pool").
// La simulazione resta a 1/60 reale; qui si accelera solo la riproduzione.
const ANIM_SPEED = 1.4;
// inclinazione della stecca (calcio alzato) così non attraversa le altre palle
// e si LEGGE dall'alto: più marcata (richiesta "stecca più evidente").
const CUE_ELEV = 0.52; // ~30°

export default function BiliardoTavolo() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lobbyRef = useRef<HTMLDivElement | null>(null);

  // ── stato di gioco mutabile (fuori da React, per il loop rAF) ─────────────
  const s3dRef = useRef<Scene3D | null>(null);
  const ballsRef = useRef<Ball[]>(creaRack());
  const gameRef = useRef<GameState>(createClassicGame());
  const faseRef = useRef<Fase>("aim");
  const tiroRef = useRef<TiroRisultato | null>(null);
  const animTRef = useRef(0);
  const moviolaRef = useRef<Moviola | null>(null);
  const moviolaPlanRef = useRef<MoviolaPlan | null>(null);
  const wantSkipRef = useRef(false); // richiesta di saltare la moviola (tap)
  const modalitaRef = useRef<Modalita>("classic");
  const strikeTRef = useRef(0); // avanzamento della spinta stecca
  const ultimiEventiRef = useRef<GameEvent[]>([]);

  // ── controlli di mira (ref per il loop + state per l'HUD) ─────────────────
  const angleRef = useRef(0); // verso il rack
  const powerRef = useRef(0.6);
  const englishRef = useRef({ dx: 0, dy: 0 });
  const temperaturaRef = useRef(1.0); // panno SEMPRE CALDO = sempre veloce
  const aimDirtyRef = useRef(true);
  const draggingRef = useRef(false);
  const avversarioRef = useRef<"cpu" | "umano">("cpu"); // standalone: di default vs CPU
  const cpuPensaRef = useRef(false);

  const [avversario, setAvversario] = useState<"cpu" | "umano">("cpu");
  const [vista, setVista] = useState<Vista>("lobby");
  const [power, setPower] = useState(0.6);
  const [carica, setCarica] = useState(false); // sto trascinando per caricare → mostra potenziometro
  const [english, setEnglish] = useState({ dx: 0, dy: 0 });
  const [fase, setFase] = useState<Fase>("aim");
  const [hud, setHud] = useState<HudState>(() => leggiHud(gameRef.current));

  function leggiHudLocal() {
    setHud(leggiHud(gameRef.current));
  }

  // ── LOBBY: sfondo = render premium del tavolo (approvato Andrea 2026-12-29).
  //    Immagine cinematografica cover+center al posto della scena 3D live. ──────
  useEffect(() => {
    if (vista !== "lobby") return;
    const container = lobbyRef.current;
    if (!container) return;
    container.style.backgroundImage = `url(${import.meta.env.BASE_URL}biliardo/lobby-hero.jpg)`;
    container.style.backgroundSize = "cover";
    container.style.backgroundPosition = "center";
    container.style.backgroundRepeat = "no-repeat";
  }, [vista]);

  // avvia una partita nella modalità scelta e passa alla vista di gioco
  function avvia(modalita: Modalita) {
    modalitaRef.current = modalita;
    avversarioRef.current = avversario;
    cpuPensaRef.current = false;
    ballsRef.current = creaRack();
    gameRef.current = createClassicGame();
    ultimiEventiRef.current = [];
    faseRef.current = "aim";
    angleRef.current = 0;
    powerRef.current = 0.6;
    setPower(0.6);
    setEnglish({ dx: 0, dy: 0 });
    setFase("aim");
    setHud(leggiHud(gameRef.current));
    setVista("gioco");
  }

  // ── montaggio scena 3D di GIOCO + loop (solo in vista "gioco") ──────────────
  useEffect(() => {
    if (vista !== "gioco") return;
    const container = containerRef.current;
    if (!container) return;

    const s3d = createScene3D(container);
    s3dRef.current = s3d;

    // disegna lo stato iniziale
    resetRolling(s3d);
    applyFrame(s3d, { balls: ballsRef.current });

    const resize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      s3d.setSize(w, h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // ── GESTO TOUCH stile 8 Ball Pool ───────────────────────────────────────
    // Trascini DALLA bilia bianca verso dove vuoi mandarla: la direzione del
    // trascinamento è la mira, la distanza è la potenza. Rilasci → tira.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BALL_R_W);
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const MAXDRAG_W = 3.2; // unità-mondo di trascinamento = potenza piena
    const pointToWorld = (e: PointerEvent): THREE.Vector3 | null => {
      const r = s3d.renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      ray.setFromCamera(ndc, s3d.camera);
      return ray.ray.intersectPlane(plane, hit) ? hit : null;
    };
    const updateFromPoint = (p: THREE.Vector3) => {
      const cue = ballsRef.current.find((b) => b.id === CUE_ID);
      if (!cue) return;
      const cw = s3d.toWorld(cue.x, cue.y, BALL_R_W);
      const dx = p.x - cw.x;
      const dz = p.z - cw.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) return;
      // PULL-BACK (richiesta): si CARICA tirando la stecca INDIETRO. Il trascinamento
      // è dietro la bianca; la palla parte nella direzione OPPOSTA al trascinamento.
      angleRef.current = Math.atan2(-dz, -dx);
      const pw = Math.max(0.05, Math.min(1, len / MAXDRAG_W));
      powerRef.current = pw;
      setPower(pw);
      aimDirtyRef.current = true;
    };
    const onDown = (e: PointerEvent) => {
      // durante la moviola un tap la SALTA (richiesta: saltabile con un tap)
      if (faseRef.current === "moviola") {
        wantSkipRef.current = true;
        return;
      }
      if (faseRef.current !== "aim" || gameRef.current.phase === "over") return;
      // turno della CPU: l'umano non comanda
      if (avversarioRef.current === "cpu" && gameRef.current.currentPlayer === 1) return;
      const p = pointToWorld(e);
      if (!p) return;
      draggingRef.current = true;
      setCarica(true);
      try { s3d.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* ok */ }
      updateFromPoint(p);
    };
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current || faseRef.current !== "aim") return;
      const p = pointToWorld(e);
      if (p) updateFromPoint(p);
    };
    const onUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setCarica(false);
      if (faseRef.current === "aim" && powerRef.current >= 0.06) tira();
    };
    const el = s3d.renderer.domElement;
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    el.style.touchAction = "none";

    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      // trappola del primo frame headless: clamp del dt
      const dt = Math.min(0.05, clock.getDelta());

      if (faseRef.current === "aim") {
        aggiornaMira(s3d);
        // turno CPU (standalone vs CPU): pensa un attimo, poi tira
        if (
          avversarioRef.current === "cpu" &&
          gameRef.current.currentPlayer === 1 &&
          gameRef.current.phase !== "over" &&
          !cpuPensaRef.current
        ) {
          cpuPensaRef.current = true;
          window.setTimeout(() => {
            if (faseRef.current === "aim" && gameRef.current.currentPlayer === 1 && gameRef.current.phase !== "over") {
              tiroCpu();
            }
            cpuPensaRef.current = false;
          }, 800);
        }
      } else if (faseRef.current === "strike") {
        avanzaStecca(s3d, dt);
      } else if (faseRef.current === "anim") {
        avanzaAnimazione(dt);
      } else if (faseRef.current === "moviola") {
        const mv = moviolaRef.current;
        if (wantSkipRef.current || (mv && mv.update(dt))) {
          finisciMoviola(s3d);
        }
      }

      s3d.render();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      s3d.dispose();
      s3dRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista]);

  // ── posa la stecca dietro la bianca, arretrata di `pull` lungo la mira ──────
  function posizionaStecca(s3d: Scene3D, pull: number) {
    const cue = ballsRef.current.find((b) => b.id === CUE_ID);
    if (!cue) return;
    const angle = angleRef.current;
    const cw = s3d.toWorld(cue.x, cue.y, BALL_R_W);
    s3d.cueStick.visible = true;
    // il puntale resta all'altezza della bianca; il calcio si alza (inclinazione)
    // così l'asta NON attraversa le altre palle ma passa SOPRA (richiesta).
    s3d.cueStick.position.set(
      cw.x - Math.cos(angle) * pull * Math.cos(CUE_ELEV),
      cw.y,
      cw.z - Math.sin(angle) * pull * Math.cos(CUE_ELEV),
    );
    // il gruppo stecca punta lungo +X locale verso il calcio: ruota attorno a Y…
    s3d.cueStick.rotation.set(0, -angle + Math.PI, 0);
    // …poi si inclina attorno all'asse orizzontale locale (Z): alza il calcio
    // tenendo il puntale (origine del gruppo) sulla bianca.
    s3d.cueStick.rotateZ(CUE_ELEV);
  }

  // ── mira: linea + stecca + fantasma ────────────────────────────────────────
  function aggiornaMira(s3d: Scene3D) {
    const cue = ballsRef.current.find((b) => b.id === CUE_ID);
    if (!cue || cue.imbucata) {
      s3d.aimLine.visible = false;
      s3d.cueLine.visible = false;
      s3d.cueStick.visible = false;
      s3d.ghostBall.visible = false;
      return;
    }
    const angle = angleRef.current;

    // stecca: dietro la bianca, arretrata dalla potenza (pull a riposo)
    posizionaStecca(s3d, restoPull());

    if (!aimDirtyRef.current) return;
    aimDirtyRef.current = false;

    const prev = anteprima(ballsRef.current, {
      angle,
      power: powerRef.current,
      effetto: englishRef.current,
      temperatura01: temperaturaRef.current,
    });
    // BIANCA → linea TRATTEGGIATA (dove andrà il pallino, deflessione compresa)
    const ptsBianca = prev.bianca.map((p) => s3d.toWorld(p.x, p.y, BALL_R_W));
    if (ptsBianca.length >= 2) {
      s3d.cueLine.geometry.setFromPoints(ptsBianca);
      s3d.cueLine.computeLineDistances(); // obbligatorio per il tratteggio
      s3d.cueLine.visible = true;
    } else {
      s3d.cueLine.visible = false;
    }
    // COLPITA → linea CONTINUA (dove andrà la palla che sto per colpire)
    const ptsColpita = prev.colpita.map((p) => s3d.toWorld(p.x, p.y, BALL_R_W));
    if (ptsColpita.length >= 2) {
      s3d.aimLine.geometry.setFromPoints(ptsColpita);
      s3d.aimLine.visible = true;
    } else {
      s3d.aimLine.visible = false;
    }
    // fantasma dove la bianca colpisce
    if (prev.colpita.length > 0) {
      const g = s3d.toWorld(prev.bianca[prev.bianca.length - 1].x, prev.bianca[prev.bianca.length - 1].y, BALL_R_W);
      s3d.ghostBall.position.copy(g);
      s3d.ghostBall.visible = true;
    } else {
      s3d.ghostBall.visible = false;
    }
  }

  // pull della stecca a riposo (in mira): più potenza = più arretrata
  function restoPull(): number {
    return 0.25 + powerRef.current * 0.6;
  }

  // ── spinta della stecca al rilascio: accompagna il colpo verso la bianca ───
  function avanzaStecca(s3d: Scene3D, dt: number) {
    strikeTRef.current += dt;
    const k = Math.min(1, strikeTRef.current / STRIKE_DUR);
    // accelera (ease-in) verso il contatto: dal pull a riposo a un leggero
    // sconfinamento oltre la bianca (−0.06) = "colpo" secco e leggibile.
    const e = k * k;
    const pull = restoPull() + (-0.06 - restoPull()) * e;
    posizionaStecca(s3d, pull);
    if (k >= 1) {
      lanciaSimulazione(s3d);
    }
  }

  // ── animazione del tiro registrato ─────────────────────────────────────────
  function avanzaAnimazione(dt: number) {
    const s3d = s3dRef.current;
    const tiro = tiroRef.current;
    if (!s3d || !tiro) return;
    animTRef.current += dt * 60 * ANIM_SPEED; // base 60fps, accelerato per snappiness
    const frames = tiro.frames;
    const ultimo = frames.length - 1;
    const idx = Math.floor(animTRef.current);
    if (idx >= ultimo) {
      applyFrame(s3d, frames[ultimo]);
      finalizzaTiro(s3d, tiro);
      return;
    }
    // INTERPOLAZIONE tra frame idx e idx+1: il moto è fluido a qualsiasi refresh
    // e a qualsiasi velocità della palla (prima scattava, "non fluido").
    const f = animTRef.current - idx;
    const a = frames[idx].balls;
    const b = frames[idx + 1].balls;
    const interp = a.map((ba, i) => {
      const bb = b[i] ?? ba;
      return {
        id: ba.id,
        imbucata: ba.imbucata,
        x: ba.x + (bb.x - ba.x) * f,
        y: ba.y + (bb.y - ba.y) * f,
      };
    });
    applyFrame(s3d, { balls: interp });
  }

  // ── a fine animazione: applica le regole, decide la moviola ────────────────
  function finalizzaTiro(s3d: Scene3D, tiro: TiroRisultato) {
    // stato finale autorevole
    const finali = tiro.finalBalls.map(copiaBall);
    // respot bianca se scratch (palla in mano semplificata: torna allo spot)
    if (tiro.outcome.cuePocketed) {
      const cue = finali.find((b) => b.id === CUE_ID);
      if (cue) {
        cue.imbucata = false;
        cue.x = CUE_SPOT.x;
        cue.y = CUE_SPOT.y;
        cue.vx = 0;
        cue.vy = 0;
      }
    }
    ballsRef.current = finali;

    // regole 8-ball classico (call-shot sull'8 disattivato in anteprima)
    const res = applyRegole(gameRef.current, tiro.outcome, {
      requireCallOnEight: false,
    });
    gameRef.current = res.state;
    ultimiEventiRef.current = res.events;
    leggiHudLocal();

    // moviola sul colpo migliore (camera cinematografica in piedi: up +Y).
    // In "casino veloce" basta imbucare (più spettacolo, arcade); in "8-ball
    // vero" serve un colpo davvero notevole (soglia più alta, meno invadente).
    const sogliaMoviola = modalitaRef.current === "casino" ? 1 : 2.2;
    const plan = scegliMoviola(tiro.frames, tiro.outcome, powerRef.current);
    if (plan && plan.score >= sogliaMoviola) {
      s3d.applyCinemaCamera(); // MOVIOLA: FOV ampio 3D (cornice rail/castings visibile)
      moviolaPlanRef.current = plan;
      wantSkipRef.current = false;
      moviolaRef.current = new Moviola(
        s3d,
        tiro.frames,
        plan.ballId,
        plan.pocketFrame,
        plan.pocketIndex,
      );
      faseRef.current = "moviola";
      setFase("moviola");
    } else {
      tornaAllaMira(s3d);
    }
  }

  function finisciMoviola(s3d: Scene3D) {
    moviolaRef.current = null;
    moviolaPlanRef.current = null;
    wantSkipRef.current = false;
    // ridisegna lo stato finale reale (la protagonista resta in buca)
    applyFrame(s3d, { balls: ballsRef.current });
    tornaAllaMira(s3d);
  }

  function tornaAllaMira(s3d: Scene3D) {
    // GIOCO 2D: camera a picco con FOV stretto (near-ortho) → tavolo piatto.
    s3d.applyGameCamera();
    applyFrame(s3d, { balls: ballsRef.current });
    aimDirtyRef.current = true;
    faseRef.current = "aim";
    setFase("aim");
  }

  // ── azioni UI ──────────────────────────────────────────────────────────────
  // rilascio del gesto: avvia la SPINTA della stecca (poi parte la simulazione)
  function tira() {
    const s3d = s3dRef.current;
    if (!s3d || faseRef.current !== "aim") return;
    if (gameRef.current.phase === "over") return;
    s3d.aimLine.visible = false;
    s3d.ghostBall.visible = false;
    strikeTRef.current = 0;
    faseRef.current = "strike";
    setFase("strike");
  }

  // la stecca ha finito la spinta: esegui il tiro deterministico e anima
  function lanciaSimulazione(s3d: Scene3D) {
    const tiro = eseguiTiro(ballsRef.current, {
      angle: angleRef.current,
      power: powerRef.current,
      effetto: englishRef.current,
      temperatura01: temperaturaRef.current,
    });
    tiroRef.current = tiro;
    animTRef.current = 0;
    resetRolling(s3d);
    s3d.cueStick.visible = false;
    faseRef.current = "anim";
    setFase("anim");
  }

  function nuovaPartita() {
    const s3d = s3dRef.current;
    ballsRef.current = creaRack();
    gameRef.current = createClassicGame();
    ultimiEventiRef.current = [];
    if (s3d) {
      resetRolling(s3d);
      applyFrame(s3d, { balls: ballsRef.current });
      tornaAllaMira(s3d);
    }
    leggiHudLocal();
  }

  // ── CPU (standalone vs CPU, niente QR) ──────────────────────────────────────
  // Sceglie il tiro SIMULANDO candidati con lo stesso motore deterministico
  // (ghost-ball per ogni bersaglio × ogni buca) e prendendo il punteggio migliore.
  function bersagliCpu(): number[] {
    const g = gameRef.current;
    const vivi = ballsRef.current.filter((b) => !b.imbucata && b.id !== CUE_ID);
    const idsVivi = new Set(vivi.map((b) => b.id));
    if (g.phase === "assigned") {
      const mio = g.groups[g.currentPlayer];
      if (mio) {
        const rem = remainingOfGroup(mio, g.pocketed).filter((id) => idsVivi.has(id));
        if (rem.length) return rem;
        if (idsVivi.has(EIGHT_ID)) return [EIGHT_ID]; // gruppo pulito → l'8
      }
    }
    const nonOtto = vivi.filter((b) => b.id !== EIGHT_ID).map((b) => b.id);
    return nonOtto.length ? nonOtto : [EIGHT_ID];
  }

  function valutaOutcome(o: ShotOutcome, mioGruppo: Group | null, puntoOtto: boolean): number {
    let s = 0;
    if (o.cuePocketed) s -= 14; // scratch
    for (const id of o.pocketed ?? []) {
      if (id === EIGHT_ID) { s += puntoOtto && !o.cuePocketed ? 60 : -40; continue; }
      const liscia = SOLID_IDS.includes(id);
      const mia = mioGruppo === null ? true : mioGruppo === "solids" ? liscia : !liscia;
      s += mia ? 12 : -7;
    }
    const fc = o.firstContact;
    if (fc === null) s -= 20; // nessun contatto = fallo
    else if (puntoOtto) { if (fc !== EIGHT_ID) s -= 15; }
    else if (mioGruppo !== null) {
      const liscia = SOLID_IDS.includes(fc);
      const mia = mioGruppo === "solids" ? liscia : !liscia;
      if (!mia && fc !== EIGHT_ID) s -= 15;
    }
    return s;
  }

  function tiroCpu() {
    const s3d = s3dRef.current;
    if (!s3d || faseRef.current !== "aim" || gameRef.current.phase === "over") return;
    const balls = ballsRef.current;
    const cue = balls.find((b) => b.id === CUE_ID && !b.imbucata);
    if (!cue) return;
    const g = gameRef.current;
    const mioGruppo: Group | null = g.phase === "assigned" ? g.groups[g.currentPlayer] : null;
    const bersagli = bersagliCpu();
    const puntoOtto = bersagli.length === 1 && bersagli[0] === EIGHT_ID;
    const buche = pockets();
    const R2 = BALL_R * 2;

    type Cand = { angle: number; power: number; score: number };
    const cand: Cand[] = [];
    for (const tid of bersagli) {
      const t = balls.find((b) => b.id === tid && !b.imbucata);
      if (!t) continue;
      for (const p of buche) {
        const tpx = p.x - t.x, tpy = p.y - t.y;
        const tpl = Math.hypot(tpx, tpy) || 1;
        const ux = tpx / tpl, uy = tpy / tpl;
        // ghost = centro bianca al contatto: T sul lato opposto alla buca
        const gx = t.x - ux * R2, gy = t.y - uy * R2;
        const ang = Math.atan2(gy - cue.y, gx - cue.x);
        const dCue = Math.hypot(gx - cue.x, gy - cue.y) || 1;
        const dot = ((gx - cue.x) / dCue) * ux + ((gy - cue.y) / dCue) * uy;
        if (dot < 0.1) continue; // taglio troppo estremo o palla dietro la buca
        for (const pw of [0.55, 0.72, 0.9]) {
          const tiro = eseguiTiro(balls, { angle: ang, power: pw, effetto: { dx: 0, dy: 0 }, temperatura01: temperaturaRef.current });
          cand.push({ angle: ang, power: pw, score: valutaOutcome(tiro.outcome, mioGruppo, puntoOtto) + dot * 2 });
        }
      }
    }

    let scelto: Cand;
    if (cand.length === 0) {
      const t = bersagli.map((id) => balls.find((b) => b.id === id && !b.imbucata)).find(Boolean) as Ball | undefined;
      const ang = t ? Math.atan2(t.y - cue.y, t.x - cue.x) : angleRef.current;
      scelto = { angle: ang, power: 0.7, score: 0 };
    } else {
      cand.sort((a, b) => b.score - a.score);
      const top = cand.slice(0, Math.min(3, cand.length)); // un po' di imperfezione
      scelto = top[Math.floor(Math.random() * top.length)];
    }
    angleRef.current = scelto.angle + (Math.random() - 0.5) * 0.02; // leggera imprecisione
    powerRef.current = scelto.power;
    englishRef.current = { dx: 0, dy: 0 };
    setPower(scelto.power);
    aimDirtyRef.current = true;
    tira();
  }

  // ── sincronizza i ref con i controlli React ─────────────────────────────────
  useEffect(() => { powerRef.current = power; aimDirtyRef.current = true; }, [power]);
  useEffect(() => { englishRef.current = english; aimDirtyRef.current = true; }, [english]);

  // ── LOBBY / schermata d'avvio ────────────────────────────────────────────────
  if (vista === "lobby") {
    return (
      <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#0b0b12", fontFamily: "'Outfit', system-ui, sans-serif", color: "#EAF0FF" }}>
        <div ref={lobbyRef} style={{ position: "absolute", inset: 0, zIndex: 1 }} />
        {/* velatura per leggere i bottoni sopra la scena */}
        <div style={{ position: "absolute", inset: 0, zIndex: 2, background: "radial-gradient(ellipse at 50% 38%, rgba(5,5,15,0.1), rgba(5,5,15,0.78))", pointerEvents: "none" }} />
        <div style={{ position: "absolute", inset: 0, zIndex: 3, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "clamp(16px,4vw,40px)", textAlign: "center" }}>
          <div style={{ fontSize: "clamp(12px,1.6vw,15px)", letterSpacing: 3, textTransform: "uppercase", color: "#d9b866", opacity: 0.85 }}>Circolo di Nino</div>
          <div style={{ fontWeight: 900, fontSize: "clamp(34px,7vw,74px)", lineHeight: 1.02, marginTop: 6, textShadow: "0 4px 24px rgba(0,0,0,0.6)" }}>Biliardo</div>
          <div style={{ fontSize: "clamp(13px,1.8vw,17px)", opacity: 0.75, marginTop: 8, maxWidth: 440 }}>Scegli come giocare. Trascini dalla biglia bianca per mirare, rilasci per tirare.</div>

          {/* avversario: standalone gioca contro la CPU (niente QR), oppure 2 giocatori a turni */}
          <div style={{ display: "inline-flex", gap: 6, marginTop: "clamp(16px,2.6vw,26px)", padding: 5, borderRadius: 999, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.14)" }}>
            {([["cpu", "🤖 Contro la CPU"], ["umano", "👥 2 giocatori"]] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setAvversario(v)}
                style={{
                  padding: "8px 16px", borderRadius: 999, border: "none", cursor: "pointer",
                  font: "inherit", fontWeight: 800, fontSize: "clamp(12px,1.5vw,15px)",
                  color: avversario === v ? "#11131f" : "#EAF0FF",
                  background: avversario === v ? "#d9b866" : "transparent",
                }}
              >{label}</button>
            ))}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "clamp(12px,2vw,20px)", justifyContent: "center", marginTop: "clamp(18px,3vw,30px)" }}>
            <BottoneModalita
              titolo="8-Ball vero"
              sotto="Regole classiche · lisce e strisciate"
              primario
              onClick={() => avvia("classic")}
            />
            <BottoneModalita
              titolo="Casino veloce"
              sotto="Arcade · ogni imbuca fa spettacolo"
              onClick={() => avvia("casino")}
            />
          </div>
        </div>
        <a href="/gestione/casino" style={{ position: "absolute", top: "clamp(10px,2vw,18px)", left: "clamp(10px,2vw,18px)", zIndex: 9, fontSize: 12, fontWeight: 700, color: "rgba(234,240,255,0.6)", textDecoration: "none" }}>← casinò</a>
      </div>
    );
  }

  // ── render GIOCO (HUD) ───────────────────────────────────────────────────────
  const eventiTxt = ultimiEventiRef.current
    .map((e) => descriviEvento(e))
    .filter(Boolean)
    .join(" · ");
  const titoloModalita = modalitaRef.current === "casino" ? "CASINÒ VELOCE · Circolo di Nino" : "8-BALL · Circolo di Nino";

  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#0b0b12", fontFamily: "'Outfit', system-ui, sans-serif", color: "#EAF0FF" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0, zIndex: 1 }} />

      {/* HUD in alto: turno, gruppi, falli */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 5, display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "clamp(10px,2vw,20px)", pointerEvents: "none" }}>
        <PanelloGiocatore attivo={hud.turno === 0} nome="Giocatore 1" gruppo={hud.gruppo0} rimaste={hud.rimaste0} />
        <div style={{ textAlign: "center", background: "rgba(10,10,25,0.5)", border: "1.5px solid rgba(201,151,95,0.4)", borderRadius: 14, padding: "8px 16px", backdropFilter: "blur(8px)" }}>
          <div style={{ fontWeight: 900, fontSize: "clamp(14px,2vw,20px)", color: "#d9b866" }}>{titoloModalita}</div>
          <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>{hud.messaggio}</div>
          {hud.falli.length > 0 && (
            <div style={{ fontSize: 12, color: "#ff9a9a", marginTop: 3 }}>Fallo: {hud.falli.map((f) => FOUL_IT[f] ?? f).join(", ")}</div>
          )}
        </div>
        <PanelloGiocatore attivo={hud.turno === 1} nome={avversario === "cpu" ? "CPU" : "Giocatore 2"} gruppo={hud.gruppo1} rimaste={hud.rimaste1} />
      </div>

      {/* Eventi dell'ultimo tiro */}
      {eventiTxt && (
        <div style={{ position: "absolute", top: "clamp(70px,10vw,96px)", left: "50%", transform: "translateX(-50%)", zIndex: 5, fontSize: 12, opacity: 0.8, background: "rgba(10,10,25,0.45)", padding: "4px 12px", borderRadius: 10, pointerEvents: "none", maxWidth: "70vw", textAlign: "center" }}>
          {eventiTxt}
        </div>
      )}

      {/* Istruzione touch al centro-basso (sparisce durante il tiro) */}
      {fase === "aim" && !hud.finita && (
        <div style={{ position: "absolute", bottom: "clamp(12px,3vw,26px)", left: "50%", transform: "translateX(-50%)", zIndex: 5, fontSize: 13, fontWeight: 700, letterSpacing: 0.3, color: "rgba(234,240,255,0.7)", background: "rgba(10,10,25,0.4)", padding: "7px 16px", borderRadius: 99, backdropFilter: "blur(6px)", pointerEvents: "none" }}>
          Tira INDIETRO la stecca per caricare · rilascia per tirare
        </div>
      )}

      {/* POTENZIOMETRO: barra verticale che si riempie mentre carichi (richiesta) */}
      {carica && fase === "aim" && (
        <div style={{ position: "absolute", top: "50%", right: "clamp(12px,3vw,30px)", transform: "translateY(-50%)", zIndex: 7, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, pointerEvents: "none" }}>
          <div style={{ fontSize: 13, fontWeight: 900, color: power > 0.8 ? "#ff6b6b" : power > 0.5 ? "#ffd166" : "#8ef0a8", textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>{(power * 100) | 0}%</div>
          <div style={{ position: "relative", width: 18, height: "clamp(150px,30vh,260px)", borderRadius: 11, background: "rgba(10,10,25,0.55)", border: "1.5px solid rgba(255,255,255,0.22)", overflow: "hidden", boxShadow: "0 4px 18px rgba(0,0,0,0.45)" }}>
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${(power * 100) | 0}%`, background: "linear-gradient(to top, #38d66b 0%, #ffd166 60%, #ff5a5a 100%)", transition: "height 0.03s linear" }} />
          </div>
          <div style={{ fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase", color: "rgba(234,240,255,0.7)" }}>Forza</div>
        </div>
      )}

      {/* Moviola: suggerimento per saltarla con un tap */}
      {fase === "moviola" && (
        <div style={{ position: "absolute", bottom: "clamp(12px,3vw,26px)", left: "50%", transform: "translateX(-50%)", zIndex: 7, fontSize: 13, fontWeight: 800, letterSpacing: 0.5, color: "#1a1206", background: "rgba(217,184,102,0.92)", padding: "7px 18px", borderRadius: 99, boxShadow: "0 4px 18px rgba(0,0,0,0.4)", pointerEvents: "none" }}>
          Tocca per saltare la moviola
        </div>
      )}

      {/* Comandi MINIMI sul bordo: effetto (sx) + panno/nuovo rack (dx) */}
      <div style={{ position: "absolute", bottom: "clamp(10px,2vw,18px)", left: "clamp(10px,2vw,18px)", zIndex: 6 }}>
        <PadEffetto value={english} onChange={setEnglish} />
      </div>
      <div style={{ position: "absolute", bottom: "clamp(10px,2vw,18px)", right: "clamp(10px,2vw,18px)", zIndex: 6, display: "flex", gap: 10 }}>
        <button onClick={() => setVista("lobby")} style={{ background: "rgba(10,10,25,0.5)", border: "1.5px solid rgba(201,151,95,0.3)", borderRadius: 12, padding: "9px 16px", color: "#EAF0FF", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
          Menù
        </button>
        <button onClick={nuovaPartita} style={{ background: "rgba(10,10,25,0.5)", border: "1.5px solid rgba(201,151,95,0.3)", borderRadius: 12, padding: "9px 16px", color: "#EAF0FF", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
          Nuovo rack
        </button>
      </div>

      {hud.finita && (
        <div style={{ position: "absolute", inset: 0, zIndex: 8, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(5,5,15,0.6)", pointerEvents: "none" }}>
          <div style={{ textAlign: "center", pointerEvents: "auto" }}>
            <div style={{ fontSize: "clamp(28px,5vw,56px)", fontWeight: 900, color: "#d9b866" }}>{hud.messaggio}</div>
            <button onClick={nuovaPartita} style={{ marginTop: 18, background: "linear-gradient(180deg,#e7c477,#c9975f)", color: "#1a1206", fontWeight: 900, fontSize: 20, border: "none", borderRadius: 16, padding: "14px 30px", cursor: "pointer" }}>Rivincita</button>
          </div>
        </div>
      )}

      <a href="/gestione/casino" style={{ position: "absolute", top: "clamp(10px,2vw,18px)", left: "clamp(10px,2vw,18px)", zIndex: 9, fontSize: 12, fontWeight: 700, color: "rgba(234,240,255,0.55)", textDecoration: "none", pointerEvents: "auto" }}>← casinò</a>
    </div>
  );
}

// ── componenti HUD ────────────────────────────────────────────────────────────
function BottoneModalita({ titolo, sotto, primario, onClick }: { titolo: string; sotto: string; primario?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        cursor: "pointer",
        textAlign: "left",
        minWidth: 190,
        padding: "16px 22px",
        borderRadius: 18,
        border: primario ? "none" : "1.6px solid rgba(201,151,95,0.45)",
        background: primario ? "linear-gradient(180deg,#e7c477,#c9975f)" : "rgba(10,10,25,0.5)",
        color: primario ? "#1a1206" : "#EAF0FF",
        backdropFilter: "blur(8px)",
        boxShadow: primario ? "0 8px 28px rgba(201,151,95,0.4)" : "0 6px 20px rgba(0,0,0,0.35)",
      }}
    >
      <div style={{ fontWeight: 900, fontSize: 21 }}>{titolo}</div>
      <div style={{ fontSize: 12.5, opacity: primario ? 0.8 : 0.7, marginTop: 3 }}>{sotto}</div>
    </button>
  );
}

function PanelloGiocatore({ attivo, nome, gruppo, rimaste }: { attivo: boolean; nome: string; gruppo: string; rimaste: number[] }) {
  return (
    <div style={{ background: attivo ? "rgba(201,151,95,0.22)" : "rgba(10,10,25,0.45)", border: `1.5px solid ${attivo ? "#d9b866" : "rgba(255,255,255,0.12)"}`, borderRadius: 14, padding: "8px 14px", backdropFilter: "blur(8px)", minWidth: 150 }}>
      <div style={{ fontWeight: 800, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
        {attivo && <span style={{ width: 9, height: 9, borderRadius: 99, background: "#d9b866", boxShadow: "0 0 10px #d9b866" }} />}
        {nome}
      </div>
      <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>{gruppo}</div>
      <div style={{ fontSize: 12, opacity: 0.6, marginTop: 2 }}>Rimaste: {rimaste.length}</div>
    </div>
  );
}

function PadEffetto({ value, onChange }: { value: { dx: number; dy: number }; onChange: (v: { dx: number; dy: number }) => void }) {
  const size = 84;
  const ref = useRef<HTMLDivElement | null>(null);
  const set = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const dy = ((e.clientY - r.top) / r.height) * 2 - 1;
    onChange({ dx: Math.max(-1, Math.min(1, dx)), dy: Math.max(-1, Math.min(1, -dy)) });
  };
  return (
    <div style={{ background: "rgba(10,10,25,0.55)", border: "1.5px solid rgba(201,151,95,0.3)", borderRadius: 14, padding: 10, backdropFilter: "blur(8px)", textAlign: "center" }}>
      <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 4 }}>Effetto</div>
      <div ref={ref} onClick={set} style={{ width: size, height: size, borderRadius: "50%", background: "radial-gradient(circle,#f6f1e3,#cfc7b4)", position: "relative", cursor: "crosshair", margin: "0 auto" }}>
        <div style={{ position: "absolute", left: `${((value.dx + 1) / 2) * 100}%`, top: `${((-value.dy + 1) / 2) * 100}%`, transform: "translate(-50%,-50%)", width: 12, height: 12, borderRadius: 99, background: "#c9262b", boxShadow: "0 0 6px rgba(0,0,0,0.5)" }} />
      </div>
    </div>
  );
}

// ── helper HUD ──────────────────────────────────────────────────────────────
function leggiHud(g: GameState): HudState {
  const grp0 = g.groups[0];
  const grp1 = g.groups[1];
  const rim0 = grp0 ? remainingOfGroup(grp0, g.pocketed) : [];
  const rim1 = grp1 ? remainingOfGroup(grp1, g.pocketed) : [];
  let messaggio = "";
  let finita = false;
  if (g.phase === "break") messaggio = "Spacca!";
  else if (g.phase === "open") messaggio = "Tavolo aperto";
  else if (g.phase === "assigned") messaggio = g.ballInHand ? "Palla in mano" : "Tiro in corso";
  if (g.winner !== null) {
    messaggio = `Vince Giocatore ${g.winner + 1}!`;
    finita = true;
  }
  return {
    turno: g.currentPlayer,
    gruppo0: gruppoLabel(grp0),
    gruppo1: gruppoLabel(grp1),
    rimaste0: rim0,
    rimaste1: rim1,
    falli: g.lastFouls,
    messaggio,
    finita,
  };
}

function descriviEvento(e: GameEvent): string {
  switch (e.type) {
    case "pocket":
      return e.ball === EIGHT_ID ? "8 imbucata" : `palla ${e.ball} giù`;
    case "group-assigned":
      return `G${e.player + 1} ${e.group === "solids" ? "lisce" : "strisciate"}`;
    case "foul":
      return "fallo";
    case "ball-in-hand":
      return "palla in mano";
    case "continue":
      return "continua";
    case "turn-passed":
      return "cambio turno";
    case "win":
      return "vittoria";
    default:
      return "";
  }
}
