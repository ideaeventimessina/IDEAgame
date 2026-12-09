// Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M
// Harness FULL su serata ESISTENTE: entra con il CODICE della serata creata da Andrea,
// porta a termine Adult/bottiglia + avvia Karaoke + Lockdown. Uso: node full-join-harness.mjs <CODICE>
const API = "https://ideagame.it/api";
const post = (p, b) => fetch(API + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b || {}) }).then(async r => ({ s: r.status, b: await r.json().catch(() => null) }));
const get = p => fetch(API + p).then(async r => ({ s: r.status, b: await r.json().catch(() => null) }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rp = s => (s?.session || s)?.roundPayload || {};
let PASS = 0, FAIL = 0; const F = [];
const ok = (c, m) => { if (c) { PASS++; console.log("   ✅", m); } else { FAIL++; F.push(m); console.log("   ❌", m); } };
const CODE = (process.argv[2] || process.env.QA_CODE || "").toUpperCase().trim();
const N = 12;

(async () => {
  if (!CODE) { console.log("❌ manca il CODICE: node full-join-harness.mjs <CODICE>"); return; }
  console.log(`████ QA FULL su serata ${CODE} (${N} bot) ████`);
  const look = await get(`/home/sessions/by-code/${CODE}`);
  if (look.s !== 200) { console.log(`❌ codice non risolto (${look.s}): ${JSON.stringify(look.b)?.slice(0,160)}`); return; }
  const sid = look.b.session?.id;
  const tier = look.b.session?.gameConfig?.tier;
  ok(!!sid, `serata trovata (sid ${sid?.slice(0,8)}…)`);
  ok(tier === "full", `tier = ${tier} ${tier !== "full" ? "(NON full → bottiglia/karaoke/lockdown non partiranno)" : ""}`);
  const games = look.b.session?.selectedGames || look.b.session?.gameConfig?.selectedGames;
  console.log("   giochi serata:", JSON.stringify(games));

  const players = [];
  for (let i = 0; i < N; i++) { const p = await post(`/home/sessions/${sid}/join`, { nickname: "QA" + (i + 1) }); const id = p.b?.id || p.b?.player?.id; if (id) players.push(id); }
  ok(players.length === N, `bot entrati: ${players.length}/${N}`);

  // ── ADULT / BOTTIGLIA (2 giri, verifica che la punta scelga chi dice) ──
  console.log("\n── ADULT / BOTTIGLIA ──");
  let r = await post(`/home/sessions/${sid}/select-game`, { gameSlug: "adult-only" });
  await sleep(600);
  let stt = (await get(`/home/sessions/${sid}`)).b;
  ok(rp(stt).mode === "home-adult", `adult attivo (mode=${rp(stt).mode}, phase=${rp(stt).phase}) ${r.b?.error ?? ""}`);
  for (const pid of players) await post(`/home/sessions/${sid}/adult/consent`, { playerId: pid, consent: "participate" });
  await post(`/home/sessions/${sid}/adult/confirm-18`, { playerId: players[0], is18: true }).catch(() => {});
  for (const pid of players) await post(`/home/sessions/${sid}/adult/confirm-18`, { playerId: pid, is18: true });
  await post(`/home/sessions/${sid}/adult/set-level`, { level: 2 });
  await sleep(400);
  for (let giro = 1; giro <= 2; giro++) {
    const spin = await post(`/home/sessions/${sid}/adult/spin`, {});
    const selId = spin.b?.selectedPlayerId ?? rp((await get(`/home/sessions/${sid}`)).b).selectedPlayerId;
    ok(!spin.b?.error, `giro ${giro}: spin ok (punta su ${spin.b?.selectedPlayerNickname ?? selId ?? "?"})`);
    await post(`/home/sessions/${sid}/adult/reveal-spin`, {});
    await sleep(800);
    stt = (await get(`/home/sessions/${sid}`)).b; let ph = rp(stt).phase;
    // la punta deve coincidere col giocatore memorizzato nello stato (bug storico)
    if (selId) ok(rp(stt).selectedPlayerId === selId || !rp(stt).selectedPlayerId, `giro ${giro}: punta coerente (${rp(stt).selectedPlayerId?.slice(0,6)})`);
    if (ph === "choice") { await post(`/home/sessions/${sid}/adult/choose`, { choice: giro % 2 ? "dare" : "truth" }); await sleep(500); stt = (await get(`/home/sessions/${sid}`)).b; ph = rp(stt).phase; }
    ok(ph === "challenge" || ph === "result" || ph === "spinning", `giro ${giro}: sfida mostrata (phase=${ph})`);
    if (ph === "challenge") { const c = await post(`/home/sessions/${sid}/adult/complete`, {}); ok(!c.b?.error, `giro ${giro}: sfida completata`); }
    await sleep(500);
  }

  // ── KARAOKE ──
  console.log("\n── KARAOKE BATTLE ──");
  r = await post(`/home/sessions/${sid}/select-game`, { gameSlug: "karaoke-battle" });
  await sleep(700); stt = (await get(`/home/sessions/${sid}`)).b;
  ok(!r.b?.error && String(rp(stt).mode || "").startsWith("home-karaoke"), `karaoke avviato (mode=${rp(stt).mode}) ${r.b?.error ?? ""}`);

  // ── LOCKDOWN ──
  console.log("\n── LOCKDOWN ──");
  r = await post(`/home/sessions/${sid}/select-game`, { gameSlug: "lockdown" });
  await sleep(700); stt = (await get(`/home/sessions/${sid}`)).b;
  ok(!r.b?.error && rp(stt).mode === "home-lockdown", `lockdown avviato (mode=${rp(stt).mode}) ${r.b?.error ?? ""}`);

  console.log(`\n████ FULL: ${PASS} PASS · ${FAIL} FAIL ████`);
  if (F.length) console.log("DA GUARDARE:\n - " + F.join("\n - "));
})().catch(e => console.error("ERR", e.message));
