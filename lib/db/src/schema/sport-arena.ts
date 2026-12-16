/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { pgTable, text, integer, timestamp, uuid, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/* Sport Arena — classifiche degli hub sportivi (padel, calcio, basket, nuoto,
   equitazione, ostacoli). Un contatore di vittorie per (gioco, nome giocatore).
   Tabella autonoma: niente eventi/squadre del motore serata, sono partite libere
   giocate dal telefono senza login. */
export const sportArenaVittorieTable = pgTable(
  "sport_arena_vittorie",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gioco: text("gioco").notNull(),
    nome: text("nome").notNull(),
    vittorie: integer("vittorie").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    /* L'incremento è un upsert atomico su questa coppia: due vittorie quasi
       simultanee sullo stesso giocatore non si sovrascrivono a vicenda. */
    giocoNomeUnico: unique("sport_arena_vittorie_gioco_nome").on(t.gioco, t.nome),
  }),
);

export const insertSportArenaVittoriaSchema = createInsertSchema(sportArenaVittorieTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertSportArenaVittoria = z.infer<typeof insertSportArenaVittoriaSchema>;
export type SportArenaVittoria = typeof sportArenaVittorieTable.$inferSelect;
