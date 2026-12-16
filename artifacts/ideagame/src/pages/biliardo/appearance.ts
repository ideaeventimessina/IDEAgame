/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Aspetto delle palline e tema del tavolo per il biliardo 3D (flagship).
 *
 * I colori delle 15 palline sono portati 1:1 da `scripts/tavolo_3d.gd`
 * (COLORI_AMERICANA) e il tema di default è "Circolo di Nino" (panno verde,
 * sponda piu' scura, legno scuro, trim oro) — coerente con ART.md: circolo di
 * paese caldo e signorile, oro scolpito, niente neon da casinò.
 *
 * La numerazione (decal sulla sfera) è generata su canvas come texture
 * equirettangolare: niente foto, niente asset esterni. Per le strisciate
 * (9..15) una fascia colorata attraversa l'equatore su sfera bianca; per le
 * lisce (1..7) la sfera è piena del colore con due dischi bianchi numerati;
 * l'8 è nero; la bianca è senza numero.
 */

import * as THREE from "three";

/** Colori ufficiali delle 15 palline (0-based: indice 0 = palla n.1). */
export const BALL_COLORS: readonly string[] = [
  "#f2d926", // 1 giallo
  "#2659d9", // 2 blu
  "#d92626", // 3 rosso
  "#592699", // 4 viola
  "#e6801a", // 5 arancio
  "#1a8033", // 6 verde
  "#801a26", // 7 bordeaux
  "#141414", // 8 nera
  "#f2d926", // 9  giallo (riga)
  "#2659d9", // 10 blu (riga)
  "#d92626", // 11 rosso (riga)
  "#592699", // 12 viola (riga)
  "#e6801a", // 13 arancio (riga)
  "#1a8033", // 14 verde (riga)
  "#801a26", // 15 bordeaux (riga)
];

/** Tema "Circolo di Nino" (default, da tavolo_3d.gd / ART.md). */
export interface TableTheme {
  nome: string;
  panno: string; // feltro
  sponda: string; // cuscini/sponde
  legno: string; // cornice in legno
  trim: string; // intarsio/oro
  accento: string;
}

export const TEMA_CIRCOLO_DI_NINO: TableTheme = {
  nome: "Circolo di Nino",
  panno: "#2f7049",
  sponda: "#1f4f34",
  legno: "#2c1309",
  trim: "#c9975f",
  accento: "#d9b866",
};

/** Classifica una pallina per numero. */
function isStripe(numero: number): boolean {
  return numero >= 9 && numero <= 15;
}

/**
 * Genera la texture equirettangolare (512x256) di una pallina numerata.
 * `numero` 0 = bianca (nessun decal). 1..15 = palle oggetto.
 */
export function ballTexture(numero: number): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  if (numero === 0) {
    // bianca: avorio pieno, micro-sfumatura calda
    ctx.fillStyle = "#f6f1e3";
    ctx.fillRect(0, 0, W, H);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    t.needsUpdate = true;
    return t;
  }

  const col = BALL_COLORS[numero - 1] ?? "#888888";
  const stripe = isStripe(numero);

  if (stripe) {
    // sfera bianca con fascia colorata sull'equatore
    ctx.fillStyle = "#f6f1e3";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = col;
    // la fascia copre le righe centrali (poli bianchi)
    ctx.fillRect(0, H * 0.3, W, H * 0.4);
  } else {
    // liscia (o 8): colore pieno
    ctx.fillStyle = col;
    ctx.fillRect(0, 0, W, H);
  }

  // due dischi bianchi col numero, a 1/4 e 3/4 della circonferenza (fronte/retro)
  const drawNumberDisc = (cx: number) => {
    const cy = H / 2;
    const r = 44;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#f6f1e3";
    ctx.fill();
    ctx.fillStyle = "#1a1a1a";
    ctx.font = "bold 52px 'Outfit', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(numero), cx, cy + 3);
  };
  drawNumberDisc(W * 0.25);
  drawNumberDisc(W * 0.75);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}

/** Texture del feltro: tinta base + micro-rumore per non sembrare plastica. */
export function clothTexture(colorHex: string): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = colorHex;
  ctx.fillRect(0, 0, S, S);
  // rumore sottile deterministico (niente Math.random): griglia di puntini
  const base = new THREE.Color(colorHex);
  for (let y = 0; y < S; y += 3) {
    for (let x = 0; x < S; x += 3) {
      const n = ((x * 13 + y * 7) % 11) / 11 - 0.5;
      const l = 1 + n * 0.08;
      const r = Math.max(0, Math.min(255, base.r * 255 * l));
      const g = Math.max(0, Math.min(255, base.g * 255 * l));
      const b = Math.max(0, Math.min(255, base.b * 255 * l));
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 2);
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}

/**
 * Normal map della PELURIA del panno (nap): perturbazione fine e deterministica
 * così la luce accarezza il feltro come velluto vero, non plastica piatta.
 * Lineare (niente sRGB): è una mappa di normali, non un colore.
 */
export function clothNormalTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const nx = (((x * 29 + y * 13) % 17) / 17 - 0.5) * 0.9;
      const ny = (((x * 7 + y * 31) % 19) / 19 - 0.5) * 0.9;
      img.data[i] = 128 + nx * 127;
      img.data[i + 1] = 128 + ny * 127;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(18, 9);
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}
