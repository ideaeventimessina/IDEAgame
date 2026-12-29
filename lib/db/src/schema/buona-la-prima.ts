/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── "Buona la prima" — classifica del gioco per fotografi di matrimonio ──────
   Rispecchia lo schema.sql dello standalone (due tabelle): i giocatori con la
   SOLA impronta della loro chiave segreta (mai in chiaro) e una riga per
   (giocatore, livello) che tiene la prova MIGLIORE. Partite libere dal telefono,
   senza login: niente eventi/squadre del motore serata. Tabelle autonome,
   prefissate per non collidere con il resto dello schema. */

import { pgTable, text, integer, serial, timestamp, uniqueIndex, primaryKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/* Livelli del gioco (le tre parti della giornata di matrimonio). */
export const BUONA_LA_PRIMA_LIVELLI = ["chiesa", "riso", "ballo"] as const;

export const buonaLaPrimaGiocatoriTable = pgTable(
  "buona_la_prima_giocatori",
  {
    id: serial("id").primaryKey(),
    nome: text("nome").notNull(),
    /* impronta (SHA-256) della chiave segreta del giocatore: mai in chiaro */
    chiave: text("chiave").notNull(),
    creato: timestamp("creato", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    /* due persone non possono chiamarsi allo stesso modo, maiuscole comprese */
    nomeUnico: uniqueIndex("buona_la_prima_giocatori_nome").on(sql`lower(${t.nome})`),
  }),
);

export const buonaLaPrimaPunteggiTable = pgTable(
  "buona_la_prima_punteggi",
  {
    giocatore: integer("giocatore")
      .notNull()
      .references(() => buonaLaPrimaGiocatoriTable.id, { onDelete: "cascade" }),
    livello: text("livello").notNull(),
    punti: integer("punti").notNull(),
    scatti: integer("scatti").notNull(),
    /* 1 = prova fatta da "professionista"; a parità di punti è lui a vincere */
    pro: integer("pro").notNull().default(0),
    quando: timestamp("quando", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    /* una riga per giocatore e livello: resta solo la prova migliore */
    pk: primaryKey({ columns: [t.giocatore, t.livello] }),
    livelloCk: check("buona_la_prima_punteggi_livello_ck", sql`${t.livello} IN ('chiesa','riso','ballo')`),
    puntiCk: check("buona_la_prima_punteggi_punti_ck", sql`${t.punti} BETWEEN 0 AND 100`),
    scattiCk: check("buona_la_prima_punteggi_scatti_ck", sql`${t.scatti} BETWEEN 0 AND 40`),
  }),
);

export const insertBuonaLaPrimaGiocatoreSchema = createInsertSchema(buonaLaPrimaGiocatoriTable).omit({
  id: true,
  creato: true,
});
export type InsertBuonaLaPrimaGiocatore = z.infer<typeof insertBuonaLaPrimaGiocatoreSchema>;
export type BuonaLaPrimaGiocatore = typeof buonaLaPrimaGiocatoriTable.$inferSelect;

export const insertBuonaLaPrimaPunteggioSchema = createInsertSchema(buonaLaPrimaPunteggiTable).omit({
  quando: true,
});
export type InsertBuonaLaPrimaPunteggio = z.infer<typeof insertBuonaLaPrimaPunteggioSchema>;
export type BuonaLaPrimaPunteggio = typeof buonaLaPrimaPunteggiTable.$inferSelect;
