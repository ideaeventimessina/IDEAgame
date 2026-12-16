/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Sport Arena — classifiche degli hub sportivi. Rotte pubbliche (si gioca dal
   telefono senza login): montate PRIMA di loadUser nel router principale.
   Un contatore di vittorie per (gioco, nome), su Postgres via Drizzle. */

import { Router, type IRouter } from "express";
import { eq, desc, sql } from "drizzle-orm";
import { db, sportArenaVittorieTable } from "@workspace/db";
import {
  GIOCHI_VALIDI,
  giocoValido,
  normalizzaNome,
  ordina,
  sommaGenerale,
  LIMITE_CLASSIFICA,
} from "../lib/sport-arena-classifica";

const router: IRouter = Router();

async function righeGioco(gioco: string) {
  const rows = await db
    .select({ nome: sportArenaVittorieTable.nome, vittorie: sportArenaVittorieTable.vittorie })
    .from(sportArenaVittorieTable)
    .where(eq(sportArenaVittorieTable.gioco, gioco))
    .orderBy(desc(sportArenaVittorieTable.vittorie))
    .limit(LIMITE_CLASSIFICA);
  return rows;
}

/* Registra una partita. Solo le vittorie contano per la classifica: l'upsert
   atomico incrementa (o crea) il contatore del giocatore su quel gioco. */
router.post("/sport-arena/punteggio", async (req, res): Promise<void> => {
  const { nome, gioco, vinto } = req.body ?? {};
  const nomePulito = normalizzaNome(nome);
  if (!nomePulito) {
    res.status(400).json({ ok: false, errore: "Nome mancante." });
    return;
  }
  if (!giocoValido(gioco)) {
    res.status(400).json({ ok: false, errore: "Gioco non valido." });
    return;
  }
  if (!vinto) {
    res.json({ ok: true }); // partita persa/pareggiata: niente da registrare
    return;
  }
  await db
    .insert(sportArenaVittorieTable)
    .values({ gioco, nome: nomePulito, vittorie: 1 })
    .onConflictDoUpdate({
      target: [sportArenaVittorieTable.gioco, sportArenaVittorieTable.nome],
      set: {
        vittorie: sql`${sportArenaVittorieTable.vittorie} + 1`,
        updatedAt: new Date(),
      },
    });
  res.json({ ok: true });
});

/* Classifica di un singolo gioco (top 20). */
router.get("/sport-arena/classifica/:gioco", async (req, res): Promise<void> => {
  const gioco = String(req.params["gioco"]);
  if (!giocoValido(gioco)) {
    res.status(404).json({ classifica: [] });
    return;
  }
  res.json({ classifica: ordina(await righeGioco(gioco)) });
});

/* Classifica generale: somma delle vittorie su tutti i giochi. */
router.get("/sport-arena/classifica-generale", async (_req, res): Promise<void> => {
  const perGioco = await Promise.all(GIOCHI_VALIDI.map((g) => righeGioco(g)));
  res.json({ classifica: sommaGenerale(perGioco) });
});

export default router;
