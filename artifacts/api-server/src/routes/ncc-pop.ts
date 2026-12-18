/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/*
 * NOMI COSE CITTÀ POP — bridge delle stanze multi-telefono, portato FEDELE dal
 * server.js originale di Andrea (gioco caricato così com'era). Monta sotto
 * /api/ncc-pop/*: il client statico (public/nomicose/) parla con queste rotte.
 *
 * Stanze in memoria (SSE), chiave del conduttore, presenza, rate-limit — identici
 * all'originale. Il GIUDICE AI resta SPENTO (come sul Replit senza Secret): le
 * parole le controlla il vocabolario lato client. /giudica e /accesso rispondono
 * "non configurato" → il client ripiega sul vocabolario, come previsto.
 */

import { Router, type IRouter, type Request, type Response } from "express";
import crypto from "node:crypto";

const router: IRouter = Router();

/* ————— helper ————— */
const ISTANZA = crypto.randomBytes(4).toString("hex");
function json(res: Response, code: number, obj: unknown): void {
  res.status(code).json(obj);
}
function ipOf(req: Request): string {
  return (req.ip || req.socket.remoteAddress || "x").toString();
}
// rate-limit per chiave (finestra scorrevole semplice, come l'originale)
const hits = new Map<string, { n: number; t: number }>();
function limited(key: string, max: number, win: number): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || now - h.t > win) {
    hits.set(key, { n: 1, t: now });
    return false;
  }
  h.n++;
  return h.n > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, h] of hits) if (now - h.t > 120000) hits.delete(k);
}, 60000).unref();

/* ————— stanze ————— */
interface Peer {
  presence: Record<string, unknown>;
  updatedAt: number;
  res: Response | null;
  seen: number;
  k: string;
}
const rooms = new Map<string, Map<string, Peer>>(); // nome → Map(id → Peer)
const owners = new Map<string, { k: string; id: string; seen: number }>();
const NAME = /^[a-z0-9][a-z0-9_.-]{2,40}$/;
const ID = /^[a-z0-9]{6,24}$/;
const KEY = /^[a-z0-9]{16,64}$/;
const OWNER_MS = 30 * 60000;
const MAX_POSTI = 16;
const MAX_STANZE = 500;
const MAX_FLUSSI = Number(process.env.MAX_FLUSSI) || 50;
const VITA_FLUSSO = Number(process.env.VITA_FLUSSO) || 90000;
let flussi = 0;

const chiave = (v: unknown): string => (typeof v === "string" && KEY.test(v) ? v : "");
function ownerOf(name: string) {
  const o = owners.get(name);
  if (o && Date.now() - o.seen > OWNER_MS) {
    owners.delete(name);
    return null;
  }
  return o || null;
}
function roomOf(name: string, create: boolean): Map<string, Peer> | null {
  let r = rooms.get(name);
  if (!r && create) {
    if (rooms.size >= MAX_STANZE) return null;
    r = new Map();
    rooms.set(name, r);
  }
  return r || null;
}
function prune(name: string): boolean {
  const r = rooms.get(name);
  if (!r) return false;
  const now = Date.now();
  let changed = false;
  r.forEach((p, id) => {
    if (!p.res && now - (p.seen || 0) > 8000) {
      r.delete(id);
      changed = true;
    }
  });
  if (!r.size) rooms.delete(name);
  return changed;
}
function listOf(name: string) {
  const r = rooms.get(name);
  const list: { peer: string; presence: unknown; updatedAt: number }[] = [];
  if (r) r.forEach((p, id) => list.push({ peer: id, presence: p.presence, updatedAt: p.updatedAt }));
  return list;
}
function broadcast(name: string): void {
  prune(name);
  const r = rooms.get(name);
  if (!r) return;
  const msg = "data: " + JSON.stringify(listOf(name)) + "\n\n";
  r.forEach((p) => {
    if (p.res) {
      try {
        p.res.write(msg);
      } catch {
        /* chiuso */
      }
    }
  });
}
setInterval(() => {
  [...rooms.keys()].forEach((n) => {
    if (prune(n)) broadcast(n);
  });
  owners.forEach((o, n) => {
    const r = rooms.get(n);
    if (r && r.has(o.id)) o.seen = Date.now();
    else ownerOf(n);
  });
}, 3000).unref();
setInterval(() => {
  rooms.forEach((r) =>
    r.forEach((p) => {
      if (p.res) {
        try {
          p.res.write(": ping\n\n");
        } catch {
          /* chiuso */
        }
      }
    }),
  );
}, 20000).unref();

/* ————— stato / giudice (SPENTO) ————— */
router.get("/ncc-pop/stato", (_req, res) => {
  json(res, 200, {
    gioco: "ncc",
    giudice: false,
    chiave: false,
    password: false,
    stanze: true,
    istanza: ISTANZA,
    partite: rooms.size,
    telefoni: [...rooms.values()].reduce((n, r) => n + r.size, 0),
    flussi,
  });
});
router.post("/ncc-pop/giudica", (_req, res) => {
  // Giudice AI spento (come l'originale senza Secret): il client usa il vocabolario.
  json(res, 503, { errore: "giudice non configurato" });
});
router.post("/ncc-pop/accesso", (_req, res) => {
  json(res, 503, { ok: false });
});

/* ————— stanze: apri / stato / presenza / eventi(SSE) ————— */
router.post("/ncc-pop/stanza/:name/apri", (req, res) => {
  const name = req.params.name;
  if (!NAME.test(name)) return json(res, 400, { errore: "stanza non valida" });
  if (limited("a:" + ipOf(req), 120, 60000)) return json(res, 429, { errore: "troppe richieste" });
  const body = (req.body ?? {}) as { id?: unknown; k?: unknown };
  const id = String(body.id || "");
  const k = chiave(body.k);
  if (!ID.test(id) || !k) return json(res, 400, { errore: "richiesta non valida" });
  prune(name);
  const o = ownerOf(name);
  if (o ? o.k !== k : rooms.has(name)) return json(res, 409, { errore: "codice occupato" });
  if (!o && owners.size >= MAX_STANZE) return json(res, 503, { errore: "troppe partite aperte" });
  owners.set(name, { k, id, seen: Date.now() });
  json(res, 200, { ok: true });
});

router.get("/ncc-pop/stanza/:name/stato", (req, res) => {
  const name = req.params.name;
  const id = String(req.query.id || "");
  if (!NAME.test(name) || !ID.test(id)) return json(res, 400, { errore: "stanza non valida" });
  if (limited("s:" + ipOf(req), 60000, 60000)) return json(res, 429, { errore: "troppe richieste" });
  const r = rooms.get(name);
  const p = r && r.get(id);
  if (p) p.seen = Date.now();
  if (prune(name)) broadcast(name);
  json(res, 200, listOf(name));
});

router.post("/ncc-pop/stanza/:name/presenza", (req, res) => {
  const name = req.params.name;
  if (!NAME.test(name)) return json(res, 400, { errore: "stanza non valida" });
  if (limited("p:" + ipOf(req), 6000, 60000)) return json(res, 429, { errore: "troppe richieste" });
  const body = (req.body ?? {}) as { id?: unknown; k?: unknown; presenza?: unknown };
  const id = String(body.id || "");
  if (
    !ID.test(id) ||
    !body.presenza ||
    typeof body.presenza !== "object" ||
    Array.isArray(body.presenza)
  ) {
    return json(res, 400, { errore: "richiesta non valida" });
  }
  const presenza = body.presenza as Record<string, unknown>;
  const k = chiave(body.k);
  let o = ownerOf(name);
  if (presenza.role === "host") {
    if (o && o.k !== k) return json(res, 403, { errore: "la partita ha già chi conduce" });
    if (!o && k) {
      o = { k, id, seen: Date.now() };
      owners.set(name, o);
    }
    if (o) {
      o.id = id;
      o.seen = Date.now();
    }
  }
  const r = roomOf(name, true);
  if (!r || (r.size >= MAX_POSTI && !r.has(id) && !(o && o.k === k))) {
    return json(res, 503, { errore: "stanza piena" });
  }
  const p: Peer = r.get(id) || { presence: {}, updatedAt: 0, res: null, seen: 0, k };
  if (p.k && p.k !== k) return json(res, 403, { errore: "telefono non riconosciuto" });
  p.presence = presenza;
  p.updatedAt = p.seen = Date.now();
  r.set(id, p);
  broadcast(name);
  json(res, 200, { ok: true });
});

router.get("/ncc-pop/stanza/:name/eventi", (req, res) => {
  const name = req.params.name;
  const id = String(req.query.id || "");
  if (!NAME.test(name) || !ID.test(id)) return json(res, 400, { errore: "stanza non valida" });
  if (limited("e:" + ipOf(req), 1200, 60000)) return json(res, 429, { errore: "troppe richieste" });
  if (flussi >= MAX_FLUSSI) return json(res, 503, { errore: "usa le richieste a intervalli" });
  const k = chiave(req.query.k);
  const o = ownerOf(name);
  const r = roomOf(name, true);
  if (!r || (r.size >= MAX_POSTI && !r.has(id) && !(o && o.k === k))) {
    return json(res, 503, { errore: "stanza piena" });
  }
  const old = r.get(id);
  if (old && old.k && old.k !== k) return json(res, 403, { errore: "telefono non riconosciuto" });
  if (old && old.res) {
    try {
      old.res.end();
    } catch {
      /* già chiuso */
    }
  }
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  res.write("retry: 2000\n\n");
  flussi++;
  let contato = true;
  const libera = () => {
    if (contato) {
      contato = false;
      flussi--;
      clearTimeout(fine);
    }
  };
  const fine = setTimeout(() => {
    libera();
    peer.res = null;
    peer.seen = Date.now();
    res.end();
  }, VITA_FLUSSO);
  res.on("close", libera);
  const peer: Peer = {
    presence: old ? old.presence : {},
    updatedAt: old ? old.updatedAt : Date.now(),
    res,
    seen: Date.now(),
    k: k || (old && old.k) || "",
  };
  r.set(id, peer);
  req.on("close", () => {
    const cur = rooms.get(name);
    if (cur && cur.get(id) === peer && peer.res === res) {
      cur.delete(id);
      if (!cur.size) rooms.delete(name);
      broadcast(name);
    }
  });
  broadcast(name);
});

export default router;
