/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { Router, type IRouter } from "express";
import { loadUser } from "../middlewares/auth";
import { loginLimiter, passwordResetLimiter } from "../middlewares/rateLimit";
import healthRouter from "./health";
import missionControlRouter from "./mission-control";
import authRouter from "./auth";
import tenantsRouter from "./tenants";
import usersRouter from "./users";
import gamesRouter from "./games";
import eventsRouter from "./events";
import eventsByCodeRouter from "./events-by-code";
import ponteIdeaeventiRouter from "./ponte-ideaeventi";
import ponteCasinoRouter from "./ponte-casino";
import ponteIdeaxRouter from "./ponte-ideax.js";
import ponteJarvisRouter from "./ponte-jarvis.js";
import teamsRouter from "./teams";
import playersRouter from "./players";
import scoresRouter from "./scores";
import scoreboardRouter from "./scoreboard";
import mediaRouter from "./media";
import questionsRouter from "./questions";
import translationsRouter from "./translations";
import kpisRouter from "./kpis";
import devicesRouter from "./devices";
import gameSessionsRouter from "./game-sessions";
import roundsRouter from "./rounds";
import cardSetsRouter from "./card-sets";
import coppieRouter from "./coppie";
import quizPacksRouter from "./quiz-packs";
import quizCategoriesRouter from "./quiz-categories";
import quizzoneRouter from "./quizzone";
import systemSettingsRouter from "./system-settings";
import auditLogRouter from "./audit-log";
import aiUsageRouter from "./ai-usage";
import percorsoRouter from "./percorso";
import eveningRouter from "./evening";
import adultOnlyRouter from "./adult-only";
import balloRouter from "./ballo";
import wordBackRouter from "./wordback";
import karaokeRouter from "./karaoke";
import freestyleRouter from "./freestyle";
import saraMusicaRouter from "./saramusica";
import audioRouter from "./audio";
import voiceRouter from "./voice";
import billingRouter from "./billing";
import jonnyRouter from "./jonny";
import jonnyPosesRouter from "./jonny-poses";
import panicRouter from "./panic";
import networkRouter from "./network";
import homeRouter from "./home";
import homeRisateRouter from "./home-risate";
import homeLockdownRouter from "./home-lockdown";
import homeKaraokeRouter from "./home-karaoke";
import storageRouter from "./storage";
import contentPacksRouter from "./content-packs";
import gameMediaSlotsRouter from "./game-media-slots";
import liveSessionsRouter from "./live-sessions";
import gestioneBurracoRouter from "./gestione-burraco";
import gestioneCasinoRouter from "./gestione-casino";
import sportArenaRouter from "./sport-arena";
import buonaLaPrimaRouter from "./buona-la-prima";
import nccPopRouter from "./ncc-pop";

const router: IRouter = Router();

// Public routes (no auth) — must come before loadUser
router.use(networkRouter);
// Sport Arena: partite libere dal telefono, senza login. Pubblico per scelta,
// prima di loadUser. (Le scritture restano protette dal CSRF per-Origin globale.)
router.use(sportArenaRouter);
// "Buona la prima" (gioco per fotografi di matrimonio): classifica pubblica,
// partite dal telefono senza login, prima di loadUser. Scritture protette dal
// CSRF per-Origin globale e da un rate-limit per IP.
router.use(buonaLaPrimaRouter);
// Nomi Cose Città POP (gioco originale di Andrea caricato as-is): bridge delle
// stanze multi-telefono. Pubblico (le stanze usano la chiave del conduttore,
// non la sessione). Il client statico vive in public/nomicose/.
router.use(nccPopRouter);
// Machine-to-machine, autenticato con token condiviso (X-Mission-Token),
// non con la sessione utente: deve restare fuori da loadUser/requireRole.
router.use(missionControlRouter);
router.use(billingRouter); // pubblico: il checkout parte anche senza login

router.use(loadUser);
router.use(healthRouter);
// Apply rate limiting to login route
router.use("/auth/login", loginLimiter);
router.use("/auth/password", passwordResetLimiter);
router.use(authRouter);
router.use(tenantsRouter);
router.use(usersRouter);
router.use(gamesRouter);
// events/by-code must come BEFORE events/:id to avoid param collision
router.use(eventsByCodeRouter);
router.use(eventsRouter);
router.use(teamsRouter);
router.use(playersRouter);
router.use(scoresRouter);
router.use(scoreboardRouter);
router.use(mediaRouter);
router.use(questionsRouter);
router.use(translationsRouter);
router.use(kpisRouter);
router.use(devicesRouter);
router.use(gameSessionsRouter);
router.use(roundsRouter);
router.use(cardSetsRouter);
router.use(coppieRouter);
router.use(quizPacksRouter);
router.use(quizCategoriesRouter);
router.use(quizzoneRouter);
router.use(systemSettingsRouter);
router.use(auditLogRouter);
router.use(aiUsageRouter);
router.use(percorsoRouter);
router.use(eveningRouter);
router.use(adultOnlyRouter);
router.use(balloRouter);
router.use(wordBackRouter);
router.use(karaokeRouter);
router.use(freestyleRouter);
router.use(saraMusicaRouter);
router.use(audioRouter);
router.use(voiceRouter);
router.use(jonnyRouter);
router.use(jonnyPosesRouter);
router.use(panicRouter);
router.use(homeRouter);
router.use(homeRisateRouter);
router.use(homeLockdownRouter);
router.use(homeKaraokeRouter);
router.use(gestioneBurracoRouter);
router.use(gestioneCasinoRouter);
router.use(storageRouter);
router.use(contentPacksRouter);
router.use(gameMediaSlotsRouter);
// live-sessions/by-code/:code must come BEFORE live-sessions/:id to avoid param collision
router.use(liveSessionsRouter);

/* IL PONTE COL GESTIONALE IDEAEVENTI — 7/9/2026. Si identifica con una
   chiave condivisa, non con una sessione: chi chiama è un programma. */
router.use(ponteIdeaeventiRouter);

/* IL PONTE CON "IDEAphoto Suite" — CASINÒ. IDEAgame è CLIENT: chiama la Suite
   (feste/collega/riscatta) con CASINO_PONTE_KEY tenuta sul server. */
router.use(ponteCasinoRouter);

/* IL PONTE CON ideax — il motore di casa (PC di Andrea). IDEAgame mette i lavori
   (immagini, musica, voce) in coda; ideax passa a prenderli. Chiave IDEAX_KEY. */
router.use(ponteIdeaxRouter);

/* IL PONTE CON JARVIS — 20/11/2026. Roulette veloce per l'assistente di Andrea:
   chiave condivisa JARVIS_PONTE_KEY (X-Ponte-Key), nessuna sessione utente. */
router.use(ponteJarvisRouter);

export default router;
