/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { pgTable, text, timestamp, uuid, integer, jsonb, index, uniqueIndex, date, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tenantsTable } from "./tenants";
import { usersTable } from "./users";

/* ──────────────────────────────────────────────────────────────────────────
   Crediti, consumo token IA, sblocco giochi e fatture — a livello di TENANT.

   Modello deciso da Andrea:
   - Il cliente RICARICA crediti (via Stripe/PayPal) → genera una FATTURA.
   - Sbloccare un gioco costa 2,00 € a SERATA (200 centesimi) → addebito dal saldo.
   - Il consumo di token IA (oggi OpenAI, loggato in `ai_usage_log`) viene
     riaddebitato a 3× il nostro costo → addebito dal saldo.
   - Il SUPERADMIN può REGALARE crediti (movimento "regalo") e fare rettifiche.

   REGOLE DENARO (non negoziabili):
   - Tutti gli importi sono in CENTESIMI DI EURO, INTERI, mai float.
   - Ogni variazione del saldo passa SEMPRE da un `credit_movement` che registra
     anche il `balanceAfterCents` risultante: il libro mastro è la verità, il
     saldo in `tenant_wallet` è una cache che deve sempre coincidere con l'ultimo
     movimento. Non si tocca mai `balance_cents` senza scrivere il movimento.
   ────────────────────────────────────────────────────────────────────────── */

/* Portafoglio del tenant: saldo corrente (cache dell'ultimo movimento). */
export const tenantWalletTable = pgTable("tenant_wallet", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenantsTable.id, { onDelete: "cascade" }),
  balanceCents: integer("balance_cents").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

/* Tipi di movimento del portafoglio. Il segno dell'importo è implicito nel tipo
   ma va comunque scritto corretto in `amount_cents` (+ accredito, − addebito). */
export const creditMovementKind = pgEnum("credit_movement_kind", [
  "ricarica",      // acquisto crediti (Stripe/PayPal)           → +
  "regalo",        // il superadmin regala crediti                → +
  "rimborso",      // storno/rimborso di una ricarica             → +
  "rettifica",     // correzione manuale del superadmin           → ± (segno libero)
  "consumo_ia",    // consumo token IA riaddebitato a 3× il costo → −
  "sblocco_gioco", // sblocco di un gioco per una serata (2 €)    → −
]);

/* Libro mastro: ogni singola variazione del saldo, immutabile, con il saldo
   risultante. È l'audit del denaro; non si modifica né si cancella una riga. */
export const creditMovementTable = pgTable("credit_movement", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  kind: creditMovementKind("kind").notNull(),
  // con segno: + accredito, − addebito. In centesimi di euro, interi.
  amountCents: integer("amount_cents").notNull(),
  // saldo del portafoglio DOPO aver applicato questo movimento.
  balanceAfterCents: integer("balance_after_cents").notNull(),
  description: text("description").notNull().default(""),
  // riferimenti liberi: { gameSlug, serataDate, aiUsageLogId, invoiceId, paymentRef, costUsd }
  ref: jsonb("ref").$type<Record<string, unknown>>().notNull().default({}),
  // chi ha fatto il movimento manuale (superadmin) su un regalo/rettifica/rimborso.
  grantedByUserId: uuid("granted_by_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("credit_movement_tenant_idx").on(t.tenantId, t.createdAt),
  kindIdx: index("credit_movement_kind_idx").on(t.kind, t.createdAt),
}));

/* Sblocco di un gioco per una SERATA (un giorno). Finché esiste un unlock valido
   per (tenant, gioco, data), quel gioco è giocabile in quella serata. Unico per
   serata: non si paga due volte lo stesso gioco nella stessa serata. */
export const gameUnlockTable = pgTable("game_unlock", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  gameSlug: text("game_slug").notNull(),
  serataDate: date("serata_date").notNull(),
  costCents: integer("cost_cents").notNull().default(200),
  movementId: uuid("movement_id").references(() => creditMovementTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("game_unlock_tenant_game_serata_uq").on(t.tenantId, t.gameSlug, t.serataDate),
  tenantIdx: index("game_unlock_tenant_idx").on(t.tenantId, t.serataDate),
}));

/* Fattura per una ricarica di crediti. Numero progressivo leggibile (es. 2026-0001). */
export const invoiceTable = pgTable("invoice", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  number: text("number").notNull().unique(),
  amountCents: integer("amount_cents").notNull(),
  kind: text("kind").notNull().default("ricarica"),
  paymentProvider: text("payment_provider"), // "stripe" | "paypal"
  paymentRef: text("payment_ref"),           // id transazione del provider
  movementId: uuid("movement_id").references(() => creditMovementTable.id, { onDelete: "set null" }),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("invoice_tenant_idx").on(t.tenantId, t.issuedAt),
}));

export const insertTenantWalletSchema = createInsertSchema(tenantWalletTable).omit({ updatedAt: true });
export const insertCreditMovementSchema = createInsertSchema(creditMovementTable).omit({ id: true, createdAt: true });
export const insertGameUnlockSchema = createInsertSchema(gameUnlockTable).omit({ id: true, createdAt: true });
export const insertInvoiceSchema = createInsertSchema(invoiceTable).omit({ id: true, createdAt: true });

export type TenantWallet = typeof tenantWalletTable.$inferSelect;
export type CreditMovement = typeof creditMovementTable.$inferSelect;
export type InsertCreditMovement = z.infer<typeof insertCreditMovementSchema>;
export type GameUnlock = typeof gameUnlockTable.$inferSelect;
export type Invoice = typeof invoiceTable.$inferSelect;
