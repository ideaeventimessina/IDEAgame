/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/**
 * Genera con Suno una traccia d'atmosfera PER OGNI stanza di Lockdown (10 stanze),
 * così ogni stanza ha la sua musica di sottofondo e non il loop generico.
 * Strumentali loopabili, nessuna voce (la voce è della spiegazione).
 *
 * USO (la chiave arriva da con-secrets.sh → SUNO_API_KEY):
 *   ./scripts/con-secrets.sh node scripts/genera-musica-lockdown-stanze.mjs
 *   ./scripts/con-secrets.sh node scripts/genera-musica-lockdown-stanze.mjs cucina balcone   # solo alcune
 *
 * Output: artifacts/ideagame/public/audio/jonny-world/lockdown/rooms/<id>.mp3
 * NB: consuma crediti Suno veri.
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..');
const OUT_DIR = join(REPO, 'artifacts/ideagame/public/audio/jonny-world/lockdown/rooms');

const KEY = process.env.SUNO_API_KEY;
const BASE = (process.env.SUNO_BASE || 'https://api.sunoapi.org').replace(/\/+$/, '');
const MODEL = process.env.SUNO_MODEL || 'V4';
if (!KEY) { console.error('❌ SUNO_API_KEY mancante'); process.exit(1); }

const ROOMS = [
  { id: 'cucina',          title: 'Lockdown Cucina',     style: 'warm playful italian trattoria kitchen groove, light accordion, pizzicato strings, bustling cheerful, loopable, no vocals' },
  { id: 'dieci_sfumature', title: 'Lockdown Sfumature',  style: 'slow sultry after-dark boudoir groove, smoky saxophone, deep soft bass, candlelit sensual, tasteful, loopable, no vocals' },
  { id: 'biblioteca',      title: 'Lockdown Biblioteca', style: 'elegant quiet library chamber music, soft pizzicato strings, gentle harpsichord, curious scholarly hush, loopable, no vocals' },
  { id: 'palestra',        title: 'Lockdown Palestra',   style: 'high energy workout betting groove, driving electronic pulse, punchy drums, adrenaline hype, loopable, no vocals' },
  { id: 'studio',          title: 'Lockdown Studio',     style: 'curious detective investigation groove, muted guitar, marimba, clever suspenseful, loopable, no vocals' },
  { id: 'cinema',          title: 'Lockdown Cinema',     style: 'sweeping cinematic film-score underscore, lush strings, soft brass, dramatic storytelling, loopable, no vocals' },
  { id: 'balcone',         title: 'Lockdown Balcone',    style: 'romantic rooftop night serenade, warm nylon guitar, soft strings, starlit tender, loopable, no vocals' },
  { id: 'salone',          title: 'Lockdown Salone',     style: 'elegant grand ballroom waltz, sweeping strings, graceful piano, lavish theatrical, loopable, no vocals' },
  { id: 'gabinetto',       title: 'Lockdown Gabinetto',  style: 'cheeky sneaky comedic groove, muted trumpet, walking upright bass, playful mischievous, loopable, no vocals' },
  { id: 'ufficio',         title: 'Lockdown Ufficio',    style: 'urgent corporate quiz underscore, ticking pulse, driving synth bass, tense productive, loopable, no vocals' },
];

const H = () => ({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function submit(room) {
  const body = {
    prompt: room.style, style: room.style, title: room.title,
    customMode: true, instrumental: true, model: MODEL,
    callBackUrl: process.env.SUNO_CALLBACK || 'https://ideagame.it/api/suno-callback',
  };
  const r = await fetch(`${BASE}/api/v1/generate`, { method: 'POST', headers: H(), body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  const taskId = j?.data?.taskId || j?.data?.task_id || j?.taskId;
  if (!r.ok || !taskId) throw new Error(`submit HTTP ${r.status}: ${JSON.stringify(j).slice(0, 160)}`);
  return taskId;
}

async function poll(taskId) {
  const pr = await fetch(`${BASE}/api/v1/generate/record-info?taskId=${encodeURIComponent(taskId)}`, { headers: H() });
  const pj = await pr.json().catch(() => ({}));
  const st = pj?.data?.status || pj?.status;
  const items = pj?.data?.response?.sunoData || pj?.data?.data || pj?.data?.items || [];
  const audioUrl = items?.[0]?.audioUrl || items?.[0]?.audio_url;
  return { st: String(st || ''), audioUrl };
}

async function download(url, dest) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, buf);
  return buf.length;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const todo = (only.length ? ROOMS.filter((r) => only.includes(r.id)) : ROOMS)
    .filter((r) => !existsSync(join(OUT_DIR, `${r.id}.mp3`)));
  console.log(`🎼 Genero ${todo.length} tracce atmosfera su ${BASE}\n`);

  // submit tutti
  const jobs = {};
  for (const room of todo) {
    try { jobs[room.id] = { taskId: await submit(room), done: false }; console.log(`submit ${room.id} → ${jobs[room.id].taskId}`); }
    catch (e) { console.log(`❌ submit ${room.id}: ${e.message}`); }
  }

  // poll tutti
  const t0 = Date.now();
  while (Object.values(jobs).some((j) => !j.done)) {
    await sleep(6000);
    for (const [id, j] of Object.entries(jobs)) {
      if (j.done) continue;
      try {
        const { st, audioUrl } = await poll(j.taskId);
        if (/SUCCESS|complete|SUCCEEDED/i.test(st) && audioUrl) {
          const bytes = await download(audioUrl, join(OUT_DIR, `${id}.mp3`));
          console.log(`✅ ${id}  (${(bytes / 1024 / 1024).toFixed(1)} MB)  [${Math.round((Date.now() - t0) / 1000)}s]`);
          j.done = true;
        } else if (/FAIL|ERROR/i.test(st)) { console.log(`❌ ${id}: ${st}`); j.done = true; }
      } catch (e) { console.log(`   poll ${id} err: ${e.message}`); }
    }
    if (Date.now() - t0 > 480000) { console.log('⏱️ timeout globale'); break; }
  }
  console.log('=== FATTO musiche stanze ===');
}

main().catch((e) => { console.error(e); process.exit(1); });
