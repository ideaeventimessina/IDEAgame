/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * MOVIOLA 360° — il momento "wow" richiesto da Andrea.
 *
 * Rigioca la traiettoria registrata (deterministica) con una PerspectiveCamera
 * che: (1) INSEGUE la pallina protagonista lungo il suo percorso rallentando
 * il tempo, poi (2) ORBITA a 360° attorno alla buca mentre la pallina ci cade
 * dentro come evento 3D vero (non un tween piatto), infine (3) RITORNA dolce
 * alla posa di gioco.
 *
 * Nessuna seconda simulazione: si consuma `frames[]` già registrato dal motore
 * (stesso identico stato del gioco). Guidata da `update(dt)` nel loop rAF; dt
 * va passato già clampato dal chiamante (trappola del primo frame headless).
 */

import * as THREE from "three";
import { POCKET_R } from "../../../../../packages/pool-physics/src/index.ts";
import type { Frame } from "../../../../../packages/pool-physics/src/index.ts";
import {
  BALL_R_W,
  WORLD_SCALE,
  applyFrame,
  type Scene3D,
} from "./scene.ts";

type Fase = "chase" | "orbit" | "return" | "done";

const POCKET_R_W = POCKET_R * WORLD_SCALE;

export class Moviola {
  private fase: Fase = "chase";
  private t = 0; // tempo trascorso nella fase corrente
  private playhead = 0; // frame frazionario durante il chase

  private readonly chaseDur: number;
  private readonly orbitDur = 0.9;
  private readonly returnDur = 0.4;

  private readonly pocketPos: THREE.Vector3;
  private readonly protaLastPos: THREE.Vector3; // ultima posizione visibile
  private readonly gamePose: { pos: THREE.Vector3; target: THREE.Vector3 };
  private readonly camTarget = new THREE.Vector3();

  constructor(
    private readonly s3d: Scene3D,
    private readonly frames: Frame[],
    private readonly ballId: number,
    private readonly pocketFrame: number,
    pocketIndex: number,
  ) {
    const realT = this.pocketFrame / 60;
    // inseguimento corto (≈2-3s totali con orbita + ritorno): tetto 1.2s,
    // pavimento 0.5s, così la moviola resta un lampo e non annoia.
    this.chaseDur = Math.min(1.2, Math.max(0.5, realT / 0.7));
    this.pocketPos = s3d.pocketsWorld[pocketIndex].clone();

    const prevIdx = Math.max(0, this.pocketFrame - 1);
    const pb = this.frames[prevIdx]?.balls.find((b) => b.id === ballId);
    this.protaLastPos = pb
      ? s3d.toWorld(pb.x, pb.y, BALL_R_W)
      : this.pocketPos.clone();

    this.gamePose = s3d.gameCameraPose();
    this.camTarget.copy(this.protaLastPos);
  }

  /** Direzione di marcia della protagonista attorno al frame `i`. */
  private dirAt(i: number): THREE.Vector3 {
    const a = this.frames[Math.max(0, i - 2)]?.balls.find((b) => b.id === this.ballId);
    const b = this.frames[Math.min(this.frames.length - 1, i)]?.balls.find((bb) => bb.id === this.ballId);
    if (!a || !b) return new THREE.Vector3(1, 0, 0);
    const pa = this.s3d.toWorld(a.x, a.y, 0);
    const pb = this.s3d.toWorld(b.x, b.y, 0);
    const d = new THREE.Vector3(pb.x - pa.x, 0, pb.z - pa.z);
    if (d.lengthSq() < 1e-8) return new THREE.Vector3(1, 0, 0);
    return d.normalize();
  }

  private protaWorldAt(i: number): THREE.Vector3 {
    const fi = Math.min(this.frames.length - 1, Math.max(0, Math.floor(i)));
    const frac = i - fi;
    const f0 = this.frames[fi]?.balls.find((b) => b.id === this.ballId);
    const f1 = this.frames[Math.min(this.frames.length - 1, fi + 1)]?.balls.find(
      (b) => b.id === this.ballId,
    );
    if (!f0) return this.protaLastPos.clone();
    const p0 = this.s3d.toWorld(f0.x, f0.y, BALL_R_W);
    if (!f1 || f1.imbucata) return p0;
    const p1 = this.s3d.toWorld(f1.x, f1.y, BALL_R_W);
    return p0.lerp(p1, frac);
  }

  /** Avanza la moviola. Ritorna true quando ha finito (ripristinare il gioco). */
  update(dt: number): boolean {
    this.t += dt;
    const cam = this.s3d.camera;

    if (this.fase === "chase") {
      const k = Math.min(1, this.t / this.chaseDur);
      this.playhead = k * this.pocketFrame;
      const fi = Math.min(this.frames.length - 1, Math.floor(this.playhead));
      applyFrame(this.s3d, this.frames[fi]);

      const prota = this.protaWorldAt(this.playhead);
      const dir = this.dirAt(fi);
      // camera dietro e sopra la pallina, guarda avanti verso la buca
      const desired = prota
        .clone()
        .addScaledVector(dir, -1.25)
        .add(new THREE.Vector3(0, 0.95, 0));
      cam.position.lerp(desired, Math.min(1, dt * 6));
      const look = prota.clone().addScaledVector(dir, 0.6);
      this.camTarget.lerp(look, Math.min(1, dt * 6));
      cam.lookAt(this.camTarget);

      if (k >= 1) {
        this.fase = "orbit";
        this.t = 0;
      }
      return false;
    }

    if (this.fase === "orbit") {
      const k = Math.min(1, this.t / this.orbitDur);
      // tutti gli altri fermi al frame precedente l'imbuco
      const prevIdx = Math.max(0, this.pocketFrame - 1);
      applyFrame(this.s3d, this.frames[prevIdx]);

      // la protagonista cade: dalla bocca al fondo buca nei primi ~45%
      const sink = Math.min(1, k / 0.45);
      const prota = this.s3d.ballMeshes.get(this.ballId);
      if (prota) {
        prota.visible = true;
        const from = this.protaLastPos;
        const to = new THREE.Vector3(
          this.pocketPos.x,
          -POCKET_R_W * 1.6,
          this.pocketPos.z,
        );
        prota.position.lerpVectors(from, to, sink);
      }

      // orbita 360° attorno alla buca, raggio che si stringe, leggero tuffo
      const ang = k * Math.PI * 2 - Math.PI / 2;
      const radius = 1.5 - 0.5 * k;
      const elev = 1.1 - 0.5 * k;
      cam.position.set(
        this.pocketPos.x + Math.cos(ang) * radius,
        elev,
        this.pocketPos.z + Math.sin(ang) * radius,
      );
      cam.lookAt(this.pocketPos.x, -POCKET_R_W * 0.4, this.pocketPos.z);

      if (k >= 1) {
        this.fase = "return";
        this.t = 0;
        // ripristina lo stato finale reale prima del ritorno
      }
      return false;
    }

    if (this.fase === "return") {
      const k = Math.min(1, this.t / this.returnDur);
      const e = k * k * (3 - 2 * k); // smoothstep
      cam.position.lerpVectors(cam.position.clone(), this.gamePose.pos, e);
      this.camTarget.lerpVectors(this.camTarget.clone(), this.gamePose.target, e);
      cam.lookAt(this.camTarget);
      if (k >= 1) {
        cam.position.copy(this.gamePose.pos);
        cam.lookAt(this.gamePose.target);
        this.fase = "done";
      }
      return false;
    }

    return true; // done
  }
}
