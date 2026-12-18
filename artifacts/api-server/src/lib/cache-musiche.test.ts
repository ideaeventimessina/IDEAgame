/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

import { test } from "node:test";
import assert from "node:assert/strict";
import { musicheInCache, ricordaMusiche, svuotaCacheMusiche, DURATA_CACHE_MUSICHE_MS } from "./cache-musiche.ts";

test("la cache vale 5 minuti, poi si rilegge dal database", () => {
  svuotaCacheMusiche();
  assert.equal(musicheInCache(1000), null);
  ricordaMusiche({ lobby: "/uploads/a.mp3" }, 1000);
  assert.deepEqual(musicheInCache(1000 + DURATA_CACHE_MUSICHE_MS - 1), { lobby: "/uploads/a.mp3" });
  assert.equal(musicheInCache(1000 + DURATA_CACHE_MUSICHE_MS), null);
});

test("salvare le impostazioni svuota subito la cache", () => {
  ricordaMusiche({ lobby: "/uploads/a.mp3" }, 1000);
  svuotaCacheMusiche();
  assert.equal(musicheInCache(1001), null);
});
