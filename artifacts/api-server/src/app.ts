/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import express, { type Express } from "express";
import cors from "cors";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { missionControlLoad, missionControlErrorReporter } from "./lib/mc-server";
import { corsPerRichiesta } from "./lib/corsOrigini";
import { csrfOrigine } from "./middlewares/csrf";

const app: Express = express();

app.use(missionControlLoad({ project: "ideagame" }));

// Trust the reverse proxy (Replit's shared proxy sets X-Forwarded-For)
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);
app.use(cors(corsPerRichiesta));
// Il ponte ideax riceve risultati con immagini in base64: a quella rotta serve un body grande (prima del limite globale).
app.use("/api/ponte/ideax", express.json({ limit: "60mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

const PgStore = connectPgSimple(session);
const sessionSecret = process.env["SESSION_SECRET"];
if (!sessionSecret) throw new Error("SESSION_SECRET is required");

app.use(
  session({
    store: new PgStore({
      conString: process.env["DATABASE_URL"],
      // La tabella la crea ensureAuthTables all'avvio (lib/auth-tables.ts): il
      // table.sql di connect-pg-simple non esiste dentro il bundle esbuild.
      createTableIfMissing: false,
      tableName: "user_sessions",
      // Pulizia delle sessioni scadute una volta al giorno (default: ogni 15 min).
      // Ogni pulizia è una DELETE che risveglia il database anche senza traffico.
      pruneSessionInterval: 60 * 60 * 24,
    }),
    name: "ideagame.sid",
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env["NODE_ENV"] === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  }),
);

// CSRF: le richieste che cambiano stato col cookie di sessione devono venire
// dall'app stessa (controllo Origin/Referer, vedi middlewares/csrf.ts).
app.use("/api", csrfOrigine);
app.use("/api", router);

// Error handler globale — PER ULTIMO: manda l'eccezione vera alla control room
// (Mission Control, stesso token della telemetria già attiva) e risponde 500 pulito.
app.use(missionControlErrorReporter());

export default app;
