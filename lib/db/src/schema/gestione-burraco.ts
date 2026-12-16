/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* ─── Modalità Gestione — BURRACO ─────────────────────────────────────────────
   Serate di burraco a coppie fisse con tavoli a rotazione. Completamente separato
   dai party game: tabelle e rotte proprie. Punteggi in tempo reale + QR per tavolo.

   Modello di dominio ricco (importato dallo standalone SQLite "Gianfranco · Maestro
   del Burraco", qui tradotto su Postgres/Drizzle):
   - iscrizioni giocatori con email + token di conferma (conferma = azione a parte);
   - proposta del giocatore ≠ convalida della regia (due passaggi distinti);
   - esiti VERSIONATI con correzioni motivate (storico, non sovrascrittura);
   - VP (punti vittoria) AUTOMATICI calcolati dal motore, con override manuale del
     regista che, se impostato, prevale sul calcolato (si tracciano entrambi);
   - stati non-disputato, pubblicazione + coda invii (stub, nessuna email spedita).

   I TRIGGER SQLite dello standalone (coppia_max_due, esito_attuale_unico, le CHECK
   sugli esiti) sono tradotti qui in constraint/index Postgres + controlli applicativi
   nella rotta (SQLite consente trigger che Postgres esprime come vincoli dichiarativi).
──────────────────────────────────────────────────────────────────────────── */

import { pgTable, uuid, text, integer, boolean, jsonb, timestamp, unique, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const burracoSessionsTable = pgTable("burraco_sessions", {
  id:          uuid("id").primaryKey().defaultRandom(),
  tenantId:    uuid("tenant_id"),
  name:        text("name").notNull().default("Serata Burraco"),
  masterCode:  text("master_code").notNull().unique(),   // segreto: regia + TV
  joinCode:    text("join_code").notNull().unique(),      // pubblico: consultazione
  status:      text("status").notNull().default("lobby"), // lobby | playing | ended
  // Formato: 'singola' (1 turno, VP facoltativi) oppure 'torneo' (più turni, VP sempre attivi).
  formato:     text("formato").notNull().default("torneo"),
  // VP attivi? Nel torneo sono sempre attivi; nella singola la regia decide.
  usaVp:       boolean("usa_vp").notNull().default(true),
  currentRound: integer("current_round").notNull().default(0),
  // config jsonb: { totalRounds, prizes, roundStartedAt, paused, vpRegole, pubblicazione, ... }
  config:      jsonb("config").notNull().default({}),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
  updatedAt:   timestamp("updated_at").notNull().defaultNow(),
  expiresAt:   timestamp("expires_at").notNull(),
});

export const burracoPairsTable = pgTable("burraco_pairs", {
  id:          uuid("id").primaryKey().defaultRandom(),
  sessionId:   uuid("session_id").notNull(),
  name:        text("name").notNull().default(""),        // nome coppia (opzionale)
  player1:     text("player1").notNull().default(""),
  player2:     text("player2").notNull().default(""),
  totalScore:  integer("total_score").notNull().default(0),  // somma punti di gioco
  totalVp:     integer("total_vp").notNull().default(0),      // somma VP (effettivi) — additivo
  createdAt:   timestamp("created_at").notNull().defaultNow(),
});

// Abbinamento coppia↔tavolo per una singola manche (2 coppie a tavolo).
export const burracoAssignmentsTable = pgTable("burraco_assignments", {
  id:          uuid("id").primaryKey().defaultRandom(),
  sessionId:   uuid("session_id").notNull(),
  roundNumber: integer("round_number").notNull(),
  tableNumber: integer("table_number").notNull(),
  tableCode:   text("table_code").notNull(),              // codice/QR del tavolo per questa manche
  pairAId:     uuid("pair_a_id"),
  pairBId:     uuid("pair_b_id"),                          // null = coppia in riposo (bye)
  scoreA:      integer("score_a"),
  scoreB:      integer("score_b"),
  submitted:   boolean("submitted").notNull().default(false),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  unique("burraco_assign_session_round_table").on(t.sessionId, t.roundNumber, t.tableNumber),
]);

/* ── Iscrizioni giocatori ──────────────────────────────────────────────────────
   Nome + email con token di conferma. L'email NON è una credenziale finché non è
   confermata (emailConfermataAt). Stessa email (case-insensitive, già normalizzata
   a minuscolo in ingresso) = stessa iscrizione dentro la serata → UNIQUE(session,email).
   L'invio dell'email è side-effectful: qui si PREDISPONE solo il token; la spedizione
   è uno stub (vedi rotta), non parte nessuna email. */
export const burracoIscrizioniTable = pgTable("burraco_iscrizioni", {
  id:                 uuid("id").primaryKey().defaultRandom(),
  sessionId:          uuid("session_id").notNull(),
  nome:               text("nome").notNull(),
  email:              text("email").notNull(),            // normalizzata (minuscolo, trim)
  emailConfermataAt:  timestamp("email_confermata_at"),   // null = in attesa di conferma
  confermaTokenHash:  text("conferma_token_hash"),        // sha256 del token monouso (mai il token in chiaro)
  confermaTokenScadeAt: timestamp("conferma_token_scade_at"),
  pairId:             uuid("pair_id"),                    // coppia di appartenenza (al massimo 2 per coppia: check applicativo)
  createdAt:          timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  unique("burraco_iscr_session_email").on(t.sessionId, t.email),
]);

/* ── Proposte dei giocatori ────────────────────────────────────────────────────
   La proposta NON fa punteggio: è solo ciò che il giocatore dichiara dal tavolo.
   Una per giocatore e per manche; un nuovo invio la aggiorna. Solo la convalida
   della regia (esito 'convalidato') muove la classifica. */
export const burracoProposteTable = pgTable("burraco_proposte", {
  id:            uuid("id").primaryKey().defaultRandom(),
  assignmentId:  uuid("assignment_id").notNull(),
  iscrizioneId:  uuid("iscrizione_id").notNull(),
  puntiA:        integer("punti_a").notNull(),
  puntiB:        integer("punti_b").notNull(),
  createdAt:     timestamp("created_at").notNull().defaultNow(),
  updatedAt:     timestamp("updated_at").notNull().defaultNow(),
}, (t) => [
  unique("burraco_prop_assign_iscr").on(t.assignmentId, t.iscrizioneId),
]);

/* ── Esiti ufficiali, VERSIONATI ───────────────────────────────────────────────
   Un solo esito 'attuale' per manche: è l'unico che fa classifica. Le correzioni
   NON sovrascrivono: creano una nuova versione (attuale=true) e marcano la vecchia
   (attuale=false), così lo storico resta leggibile. Ogni correzione porta un motivo.

   VP: vpCalcolato* = quanto ha calcolato il motore dalle regole di lega;
       vpOverride*  = override manuale del regista (null = nessun override);
       vpEffettivo* = quello che conta davvero = override ?? calcolato.
   Si conservano tutti e tre così la regia vede sempre "il motore diceva X, io ho messo Y".

   Vincoli tradotti dai TRIGGER/CHECK SQLite dello standalone:
   - esito_attuale_unico      → uniqueIndex parziale su (assignment) WHERE attuale;
   - CHECK stato whitelist;
   - CHECK non_disputato senza punti OPPURE convalidato con punti presenti;
   - CHECK convalidato senza motivo OPPURE motivo presente (correzioni/non disputati). */
export const burracoEsitiTable = pgTable("burraco_esiti", {
  id:             uuid("id").primaryKey().defaultRandom(),
  assignmentId:   uuid("assignment_id").notNull(),
  versione:       integer("versione").notNull(),
  attuale:        boolean("attuale").notNull().default(true),
  stato:          text("stato").notNull(),               // 'convalidato' | 'non_disputato'
  puntiA:         integer("punti_a"),
  puntiB:         integer("punti_b"),
  vpCalcolatoA:   integer("vp_calcolato_a"),
  vpCalcolatoB:   integer("vp_calcolato_b"),
  vpOverrideA:    integer("vp_override_a"),               // null = nessun override manuale
  vpOverrideB:    integer("vp_override_b"),
  vpEffettivoA:   integer("vp_effettivo_a"),              // = override ?? calcolato
  vpEffettivoB:   integer("vp_effettivo_b"),
  vpMotivoOverride: text("vp_motivo_override"),           // perché la regia ha forzato i VP
  motivo:         text("motivo"),                         // obbligatorio per correzioni e non disputati
  autore:         text("autore"),                         // chi ha convalidato (master)
  createdAt:      timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  unique("burraco_esito_assign_versione").on(t.assignmentId, t.versione),
  uniqueIndex("burraco_esito_attuale_unico").on(t.assignmentId).where(sql`${t.attuale}`),
  check("burraco_esito_stato_ck", sql`${t.stato} IN ('convalidato','non_disputato')`),
  check("burraco_esito_punti_ck", sql`${t.stato} = 'non_disputato' OR (${t.puntiA} IS NOT NULL AND ${t.puntiB} IS NOT NULL)`),
  check("burraco_esito_motivo_ck", sql`${t.stato} = 'convalidato' OR (${t.motivo} IS NOT NULL AND length(trim(${t.motivo})) > 0)`),
]);

/* ── Coda invii (pubblicazione risultati) ──────────────────────────────────────
   La pubblicazione crea l'istantanea definitiva (in session.config.pubblicazione) e
   accoda un invio per ogni iscritto con email confermata. Chiave unica per serata +
   destinatario: una sola email per indirizzo, niente doppioni. La SPEDIZIONE è uno
   stub: le righe restano 'in_coda', non parte nessuna email (vedi rotta). */
export const burracoInviiTable = pgTable("burraco_invii", {
  id:            uuid("id").primaryKey().defaultRandom(),
  sessionId:     uuid("session_id").notNull(),
  iscrizioneId:  uuid("iscrizione_id").notNull(),
  email:         text("email").notNull(),
  stato:         text("stato").notNull().default("in_coda"), // in_coda | inviato | da_riprovare
  tentativi:     integer("tentativi").notNull().default(0),
  ultimoErrore:  text("ultimo_errore"),
  updatedAt:     timestamp("updated_at").notNull().defaultNow(),
}, (t) => [
  unique("burraco_invio_session_iscr").on(t.sessionId, t.iscrizioneId),
  unique("burraco_invio_session_email").on(t.sessionId, t.email),
  check("burraco_invio_stato_ck", sql`${t.stato} IN ('in_coda','inviato','da_riprovare')`),
]);

export type BurracoSession    = typeof burracoSessionsTable.$inferSelect;
export type BurracoPair        = typeof burracoPairsTable.$inferSelect;
export type BurracoAssignment  = typeof burracoAssignmentsTable.$inferSelect;
export type BurracoIscrizione  = typeof burracoIscrizioniTable.$inferSelect;
export type BurracoProposta    = typeof burracoProposteTable.$inferSelect;
export type BurracoEsito       = typeof burracoEsitiTable.$inferSelect;
export type BurracoInvio       = typeof burracoInviiTable.$inferSelect;
