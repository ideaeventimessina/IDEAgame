/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* "Buona la prima" — classifica del gioco per fotografi di matrimonio. Rotte
   pubbliche (si gioca dal telefono senza login): montate PRIMA di loadUser nel
   router principale, come Sport Arena. Riscrittura nello stile del monorepo
   (Express + Drizzle) delle rotte dello standalone (server.js): stesse regole,
   stesse validazioni, stesse risposte JSON ({ errore } sugli errori).

   Le scritture (giocatore, punteggio) restano protette dal CSRF per-Origin
   globale e da un rate-limit per IP; la chiave segreta del giocatore è salvata
   SOLO come impronta SHA-256, mai in chiaro. */

import { Router, type IRouter, type RequestHandler } from "express";
import crypto from "node:crypto";
import { and, eq, ne, inArray, sql } from "drizzle-orm";
import {
  db,
  buonaLaPrimaGiocatoriTable,
  buonaLaPrimaPunteggiTable,
  BUONA_LA_PRIMA_LIVELLI,
} from "@workspace/db";
import { buonaLaPrimaWriteLimiter } from "../middlewares/rateLimit";

const giocatori = buonaLaPrimaGiocatoriTable;
const punteggi = buonaLaPrimaPunteggiTable;
const LIVELLI = BUONA_LA_PRIMA_LIVELLI as readonly string[];

const NOME_PRESO = "Questo nome ce l'ha già qualcun altro.";
const NOME_OK = /^[\p{L}\p{N} _.'-]{3,24}$/u;

/* Errore con stato HTTP: catturato dal wrapper `rotta`, che risponde { errore }. */
class Rifiutata extends Error {
  readonly status: number;
  constructor(status: number, messaggio: string) {
    super(messaggio);
    this.status = status;
  }
}

const impronta = (chiave: unknown): string =>
  crypto.createHash("sha256").update(String(chiave)).digest("hex");

const intero = (v: unknown, min: number, max: number): boolean =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/* Id valido = intero positivo entro il range di SERIAL; altrimenti 0 (nessuno). */
function comeId(v: unknown): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 2147483647 ? n : 0;
}

/* Normalizza e valida il nome: 3–24 caratteri, lettere/numeri/spazi/._'- */
function pulisciNome(raw: unknown): string {
  const nome = String(raw ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!NOME_OK.test(nome)) {
    throw new Rifiutata(400, "Il nome va da 3 a 24 caratteri: lettere, numeri, spazi.");
  }
  return nome;
}

/* Violazione dell'indice unico sul nome (anche due richieste nello stesso
   istante): la decide il database, noi la traduciamo in 409. */
function traduciConflitto(err: unknown): never {
  if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "23505") {
    throw new Rifiutata(409, NOME_PRESO);
  }
  throw err as Error;
}

async function nomePreso(nome: string, proprioId = 0): Promise<boolean> {
  const righe = await db
    .select({ uno: sql`1` })
    .from(giocatori)
    .where(and(sql`lower(${giocatori.nome}) = lower(${nome})`, ne(giocatori.id, proprioId)))
    .limit(1);
  return righe.length > 0;
}

/* Riconosce un giocatore dal suo id + chiave segreta (confrontata per impronta). */
async function autentica(body: { id?: unknown; chiave?: unknown }) {
  const righe = await db.select().from(giocatori).where(eq(giocatori.id, comeId(body.id))).limit(1);
  const g = righe[0];
  if (!g || g.chiave !== impronta(body.chiave)) {
    throw new Rifiutata(401, "Giocatore non riconosciuto.");
  }
  return g;
}

/* Crea un giocatore: parte dal nome voluto, se occupato ci appende un numero a
   caso (fino a 20 tentativi), poi salva l'impronta di una chiave segreta nuova.
   Ritorna id/nome/chiave (la chiave in chiaro, una volta sola, come l'originale). */
async function registra(body: { nome?: unknown }) {
  const voluto = pulisciNome(body.nome);
  let nome = voluto;
  for (let i = 0; i < 20 && (await nomePreso(nome)); i++) {
    nome = `${voluto.slice(0, 19)} ${crypto.randomInt(100, 9999)}`;
  }
  const chiave = crypto.randomBytes(24).toString("hex");
  try {
    const righe = await db
      .insert(giocatori)
      .values({ nome, chiave: impronta(chiave) })
      .returning({ id: giocatori.id });
    return { id: righe[0]!.id, chiave, nome };
  } catch (err) {
    traduciConflitto(err);
  }
}

/* Recupera/rinomina un giocatore esistente (serve la chiave segreta). */
async function rinomina(body: { id?: unknown; chiave?: unknown; nome?: unknown }) {
  const me = await autentica(body);
  const nome = pulisciNome(body.nome);
  if (await nomePreso(nome, me.id)) throw new Rifiutata(409, NOME_PRESO);
  try {
    await db.update(giocatori).set({ nome }).where(eq(giocatori.id, me.id));
  } catch (err) {
    traduciConflitto(err);
  }
  return { id: me.id, nome };
}

/* Rifiuta subito le richieste troppo grandi (come il cap di 2000 byte dello
   standalone), senza aspettare il parsing completo del corpo. */
const limiteDimensione: RequestHandler = (req, res, next) => {
  if (Number(req.headers["content-length"] ?? 0) > 2000) {
    res.status(413).json({ errore: "Richiesta troppo grande." });
    return;
  }
  next();
};

/* Wrapper: esegue il gestore, ne manda il risultato come JSON (200) e converte
   le Rifiutate in { errore } con lo stato giusto; ogni altro errore diventa 500. */
function rotta(fn: (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) => Promise<unknown>): RequestHandler {
  return (req, res) => {
    void (async () => {
      try {
        const dati = await fn(req, res);
        if (!res.headersSent) res.json(dati);
      } catch (err) {
        if (err instanceof Rifiutata) {
          res.status(err.status).json({ errore: err.message });
          return;
        }
        console.error("[buona-la-prima]", err);
        res.status(500).json({ errore: "Qualcosa è andato storto." });
      }
    })();
  };
}

const router: IRouter = Router();

/* Crea un giocatore nuovo, oppure (se arrivano id + chiave) ne recupera/rinomina
   uno esistente. Il nome è unico senza distinzione di maiuscole. */
router.post(
  "/buona-la-prima/giocatore",
  buonaLaPrimaWriteLimiter,
  limiteDimensione,
  rotta(async (req) => {
    const body = (req.body ?? {}) as { id?: unknown; chiave?: unknown; nome?: unknown };
    if (body.id !== undefined && body.id !== null && body.id !== "") {
      return rinomina(body);
    }
    return registra(body);
  }),
);

/* Invia un punteggio. Tiene la prova MIGLIORE per livello: a parità di punti
   vince il professionista, poi chi ha sprecato meno scatti (upsert atomico con
   condizione sul conflitto). Punti/scatti/livello validati lato server. */
router.post(
  "/buona-la-prima/punteggio",
  buonaLaPrimaWriteLimiter,
  limiteDimensione,
  rotta(async (req) => {
    const body = (req.body ?? {}) as {
      id?: unknown;
      chiave?: unknown;
      livello?: unknown;
      punti?: unknown;
      scatti?: unknown;
      pro?: unknown;
    };
    const me = await autentica(body);
    const livello = body.livello;
    if (
      typeof livello !== "string" ||
      !LIVELLI.includes(livello) ||
      !intero(body.punti, 0, 100) ||
      !intero(body.scatti, 0, 40)
    ) {
      throw new Rifiutata(400, "Punteggio non valido.");
    }
    const punti = body.punti as number;
    const scatti = body.scatti as number;
    const pro = body.pro ? 1 : 0;
    await db
      .insert(punteggi)
      .values({ giocatore: me.id, livello, punti, scatti, pro })
      .onConflictDoUpdate({
        target: [punteggi.giocatore, punteggi.livello],
        set: { punti, scatti, pro, quando: new Date() },
        /* excluded = la prova appena arrivata; la colonna "nuda" = quella salvata */
        setWhere: sql`excluded.punti > ${punteggi.punti}
          OR (excluded.punti = ${punteggi.punti} AND excluded.pro > ${punteggi.pro})
          OR (excluded.punti = ${punteggi.punti} AND excluded.pro = ${punteggi.pro} AND excluded.scatti < ${punteggi.scatti})`,
      });
    return { ok: true };
  }),
);

/* Classifica: migliore prova per livello (o somma di tutti i livelli con
   ?livello=tutti). A parità vince il professionista, poi meno scatti, poi chi
   ci è arrivato prima. I punteggi a ZERO non compaiono. ?id=<n> aggiunge la
   propria riga in "io". */
router.get(
  "/buona-la-prima/classifica",
  rotta(async (req) => {
    const livello = String(req.query["livello"] ?? "tutti");
    if (livello !== "tutti" && !LIVELLI.includes(livello)) {
      throw new Rifiutata(400, "Livello sconosciuto.");
    }
    const voluti = livello === "tutti" ? [...LIVELLI] : [livello];
    const righe = await db
      .select({
        id: giocatori.id,
        nome: giocatori.nome,
        punti: sql<number>`sum(${punteggi.punti})::int`,
        pro: sql<number>`sum(${punteggi.pro})::int`,
        scatti: sql<number>`sum(${punteggi.scatti})::int`,
        prove: sql<number>`count(*)::int`,
        ultima: sql<string>`max(${punteggi.quando})`,
      })
      .from(punteggi)
      .innerJoin(giocatori, eq(giocatori.id, punteggi.giocatore))
      .where(inArray(punteggi.livello, voluti))
      .groupBy(giocatori.id, giocatori.nome);

    const lista = righe
      .filter((r) => r.punti > 0)
      .sort(
        (a, b) =>
          b.punti - a.punti ||
          b.pro - a.pro ||
          a.scatti - b.scatti ||
          new Date(a.ultima).getTime() - new Date(b.ultima).getTime(),
      )
      .map((r, i) => ({
        posto: i + 1,
        id: r.id,
        nome: r.nome,
        punti: r.punti,
        scatti: r.scatti,
        pro: r.pro === r.prove,
      }));

    const io = comeId(req.query["id"]);
    return { totale: lista.length, primi: lista.slice(0, 50), io: lista.find((r) => r.id === io) ?? null };
  }),
);

export default router;
