/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * ANTEPRIMA tavolo 3D del biliardo flagship (rotta /biliardo-tavolo).
 *
 * Primo milestone VERIFICABILE: un tavolo 3D GIOCABILE che usa la FISICA reale
 * (`@workspace/pool-physics`) e le REGOLE reali 8-ball classico
 * (`@workspace/biliardo-rules`), con la MOVIOLA 360° sull'imbucata.
 *
 * Macchina a stati: 'aim' (mira: linea + stecca + fantasma) -> 'anim' (replay
 * del tiro registrato a velocità reale) -> 'moviola' (se "colpo migliore") ->
 * 'aim'. Una sola schermata, niente scroll: canvas a tutto schermo + HUD in
 * overlay. La grafica fine la giudica e rifinisce Andrea; qui c'è lo scheletro
 * tecnico corretto e giocabile.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  type Ball,
  copiaBall,
} from "../../../../packages/pool-physics/src/index.ts";
import {
  type GameState,
  type GameEvent,
  EIGHT_ID,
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

type Fase = "aim" | "anim" | "moviola";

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

export default function BiliardoTavolo() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  // ── stato di gioco mutabile (fuori da React, per il loop rAF) ─────────────
  const s3dRef = useRef<Scene3D | null>(null);
  const ballsRef = useRef<Ball[]>(creaRack());
  const gameRef = useRef<GameState>(createClassicGame());
  const faseRef = useRef<Fase>("aim");
  const tiroRef = useRef<TiroRisultato | null>(null);
  const animTRef = useRef(0);
  const moviolaRef = useRef<Moviola | null>(null);
  const moviolaPlanRef = useRef<MoviolaPlan | null>(null);

  // ── controlli di mira (ref per il loop + state per l'HUD) ─────────────────
  const angleRef = useRef(0); // verso il rack
  const powerRef = useRef(0.6);
  const englishRef = useRef({ dx: 0, dy: 0 });
  const temperaturaRef = useRef(0.5);
  const aimDirtyRef = useRef(true);

  const [power, setPower] = useState(0.6);
  const [english, setEnglish] = useState({ dx: 0, dy: 0 });
  const [temperatura, setTemperatura] = useState(0.5);
  const [fase, setFase] = useState<Fase>("aim");
  const [hud, setHud] = useState<HudState>(() => leggiHud(gameRef.current));

  function leggiHudLocal() {
    setHud(leggiHud(gameRef.current));
  }

  // ── montaggio scena 3D + loop ──────────────────────────────────────────────
  useEffect(() => {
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

    // ── mira col puntatore sul piano del tavolo ─────────────────────────────
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BALL_R_W);
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const onPointer = (e: PointerEvent) => {
      if (faseRef.current !== "aim") return;
      const r = s3d.renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      ray.setFromCamera(ndc, s3d.camera);
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const cue = ballsRef.current.find((b) => b.id === CUE_ID);
      if (!cue) return;
      const cw = s3d.toWorld(cue.x, cue.y, BALL_R_W);
      const dx = hit.x - cw.x;
      const dz = hit.z - cw.z;
      if (dx * dx + dz * dz < 1e-6) return;
      angleRef.current = Math.atan2(dz, dx);
      aimDirtyRef.current = true;
    };
    s3d.renderer.domElement.addEventListener("pointermove", onPointer);
    s3d.renderer.domElement.addEventListener("pointerdown", onPointer);

    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      // trappola del primo frame headless: clamp del dt
      const dt = Math.min(0.05, clock.getDelta());

      if (faseRef.current === "aim") {
        aggiornaMira(s3d);
      } else if (faseRef.current === "anim") {
        avanzaAnimazione(dt);
      } else if (faseRef.current === "moviola") {
        const mv = moviolaRef.current;
        if (mv && mv.update(dt)) {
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
      s3d.renderer.domElement.removeEventListener("pointermove", onPointer);
      s3d.renderer.domElement.removeEventListener("pointerdown", onPointer);
      s3d.dispose();
      s3dRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── mira: linea + stecca + fantasma ────────────────────────────────────────
  function aggiornaMira(s3d: Scene3D) {
    const cue = ballsRef.current.find((b) => b.id === CUE_ID);
    if (!cue || cue.imbucata) {
      s3d.aimLine.visible = false;
      s3d.cueStick.visible = false;
      s3d.ghostBall.visible = false;
      return;
    }
    const angle = angleRef.current;

    // stecca: dietro la bianca, arretrata dalla potenza
    const cw = s3d.toWorld(cue.x, cue.y, BALL_R_W);
    const pull = 0.25 + powerRef.current * 0.6;
    s3d.cueStick.visible = true;
    s3d.cueStick.position.set(
      cw.x - Math.cos(angle) * pull,
      cw.y,
      cw.z - Math.sin(angle) * pull,
    );
    // il gruppo stecca punta lungo +X locale verso il calcio: ruota attorno a Y
    s3d.cueStick.rotation.set(0, -angle + Math.PI, 0);

    if (!aimDirtyRef.current) return;
    aimDirtyRef.current = false;

    const prev = anteprima(ballsRef.current, {
      angle,
      power: powerRef.current,
      effetto: englishRef.current,
      temperatura01: temperaturaRef.current,
    });
    const pts = prev.bianca.map((p) => s3d.toWorld(p.x, p.y, BALL_R_W));
    if (pts.length >= 2) {
      s3d.aimLine.geometry.setFromPoints(pts);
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

  // ── animazione del tiro registrato ─────────────────────────────────────────
  function avanzaAnimazione(dt: number) {
    const s3d = s3dRef.current;
    const tiro = tiroRef.current;
    if (!s3d || !tiro) return;
    animTRef.current += dt * 60; // frames a 60fps = tempo reale
    const idx = Math.floor(animTRef.current);
    if (idx >= tiro.frames.length - 1) {
      applyFrame(s3d, tiro.frames[tiro.frames.length - 1]);
      finalizzaTiro(s3d, tiro);
      return;
    }
    applyFrame(s3d, tiro.frames[idx]);
  }

  // ── a fine animazione: applica le regole, decide la moviola ────────────────
  function finalizzaTiro(s3d: Scene3D, tiro: TiroRisultato) {
    // stato finale autorevole
    let finali = tiro.finalBalls.map(copiaBall);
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

    // moviola sul colpo migliore
    const plan = scegliMoviola(tiro.frames, tiro.outcome, powerRef.current);
    if (plan && plan.score >= 1) {
      moviolaPlanRef.current = plan;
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

  const ultimiEventiRef = useRef<GameEvent[]>([]);

  function finisciMoviola(s3d: Scene3D) {
    moviolaRef.current = null;
    moviolaPlanRef.current = null;
    // ridisegna lo stato finale reale (la protagonista resta in buca)
    applyFrame(s3d, { balls: ballsRef.current });
    tornaAllaMira(s3d);
  }

  function tornaAllaMira(s3d: Scene3D) {
    // ripristina la posa di gioco
    const pose = s3d.gameCameraPose();
    s3d.camera.position.copy(pose.pos);
    s3d.camera.lookAt(pose.target);
    applyFrame(s3d, { balls: ballsRef.current });
    aimDirtyRef.current = true;
    faseRef.current = "aim";
    setFase("aim");
  }

  // ── azioni UI ──────────────────────────────────────────────────────────────
  function tira() {
    const s3d = s3dRef.current;
    if (!s3d || faseRef.current !== "aim") return;
    if (gameRef.current.phase === "over") return;
    const tiro = eseguiTiro(ballsRef.current, {
      angle: angleRef.current,
      power: powerRef.current,
      effetto: englishRef.current,
      temperatura01: temperaturaRef.current,
    });
    tiroRef.current = tiro;
    animTRef.current = 0;
    resetRolling(s3d);
    s3d.aimLine.visible = false;
    s3d.cueStick.visible = false;
    s3d.ghostBall.visible = false;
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

  // ── sincronizza i ref con i controlli React ─────────────────────────────────
  useEffect(() => { powerRef.current = power; aimDirtyRef.current = true; }, [power]);
  useEffect(() => { englishRef.current = english; aimDirtyRef.current = true; }, [english]);
  useEffect(() => { temperaturaRef.current = temperatura; aimDirtyRef.current = true; }, [temperatura]);

  // ── render HUD ───────────────────────────────────────────────────────────────
  const eventiTxt = ultimiEventiRef.current
    .map((e) => descriviEvento(e))
    .filter(Boolean)
    .join(" · ");

  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "#0b0b12", fontFamily: "'Outfit', system-ui, sans-serif", color: "#EAF0FF" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0, zIndex: 1 }} />

      {/* HUD in alto: turno, gruppi, falli */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 5, display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "clamp(10px,2vw,20px)", pointerEvents: "none" }}>
        <PanelloGiocatore attivo={hud.turno === 0} nome="Giocatore 1" gruppo={hud.gruppo0} rimaste={hud.rimaste0} />
        <div style={{ textAlign: "center", background: "rgba(10,10,25,0.5)", border: "1.5px solid rgba(201,151,95,0.4)", borderRadius: 14, padding: "8px 16px", backdropFilter: "blur(8px)" }}>
          <div style={{ fontWeight: 900, fontSize: "clamp(14px,2vw,20px)", color: "#d9b866" }}>8-BALL · Circolo di Nino</div>
          <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>{hud.messaggio}</div>
          {hud.falli.length > 0 && (
            <div style={{ fontSize: 12, color: "#ff9a9a", marginTop: 3 }}>Fallo: {hud.falli.map((f) => FOUL_IT[f] ?? f).join(", ")}</div>
          )}
        </div>
        <PanelloGiocatore attivo={hud.turno === 1} nome="Giocatore 2" gruppo={hud.gruppo1} rimaste={hud.rimaste1} />
      </div>

      {/* Eventi dell'ultimo tiro */}
      {eventiTxt && (
        <div style={{ position: "absolute", top: "clamp(70px,10vw,96px)", left: "50%", transform: "translateX(-50%)", zIndex: 5, fontSize: 12, opacity: 0.8, background: "rgba(10,10,25,0.45)", padding: "4px 12px", borderRadius: 10, pointerEvents: "none", maxWidth: "70vw", textAlign: "center" }}>
          {eventiTxt}
        </div>
      )}

      {/* Controlli in basso: potenza, effetto, panno, TIRA */}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 5, display: "flex", gap: "clamp(10px,2vw,24px)", alignItems: "flex-end", justifyContent: "center", padding: "clamp(10px,2vw,20px)", flexWrap: "wrap" }}>
        <div style={{ background: "rgba(10,10,25,0.55)", border: "1.5px solid rgba(201,151,95,0.3)", borderRadius: 14, padding: "10px 16px", backdropFilter: "blur(8px)", minWidth: 180 }}>
          <label style={{ fontSize: 12, opacity: 0.8 }}>Potenza {(power * 100) | 0}%</label>
          <input type="range" min={0.05} max={1} step={0.01} value={power} onChange={(e) => setPower(Number(e.target.value))} style={{ width: "100%" }} />
          <label style={{ fontSize: 12, opacity: 0.8 }}>Panno {temperatura < 0.4 ? "lento" : temperatura > 0.6 ? "veloce" : "medio"}</label>
          <input type="range" min={0} max={1} step={0.01} value={temperatura} onChange={(e) => setTemperatura(Number(e.target.value))} style={{ width: "100%" }} />
        </div>

        <PadEffetto value={english} onChange={setEnglish} />

        <button
          onClick={tira}
          disabled={fase !== "aim" || hud.finita}
          style={{ background: fase === "aim" && !hud.finita ? "linear-gradient(180deg,#e7c477,#c9975f)" : "rgba(120,120,140,0.3)", color: "#1a1206", fontWeight: 900, fontSize: "clamp(16px,2.4vw,22px)", border: "none", borderRadius: 16, padding: "16px 34px", cursor: fase === "aim" && !hud.finita ? "pointer" : "default", boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}
        >
          {fase === "aim" ? "TIRA" : fase === "anim" ? "…" : "MOVIOLA"}
        </button>

        <button onClick={nuovaPartita} style={{ background: "rgba(10,10,25,0.55)", border: "1.5px solid rgba(201,151,95,0.3)", borderRadius: 14, padding: "12px 18px", color: "#EAF0FF", fontWeight: 700, cursor: "pointer" }}>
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
