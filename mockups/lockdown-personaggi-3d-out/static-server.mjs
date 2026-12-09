// Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M
// Server statico minimale per il provino (serve questa cartella). Nessuna dipendenza.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 5179);
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
  '.json':'application/json', '.glb':'model/gltf-binary', '.mp3':'audio/mpeg', '.wav':'audio/wav',
  '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.css':'text/css' };
createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/' || p === '') p = '/provino-master/viewer-talk.html';
    const full = normalize(join(DIR, p));
    if (!full.startsWith(DIR)) { res.writeHead(403).end('no'); return; }
    const st = await stat(full);
    if (st.isDirectory()) { res.writeHead(403).end('dir'); return; }
    const buf = await readFile(full);
    res.writeHead(200, { 'content-type': TYPES[extname(full).toLowerCase()] || 'application/octet-stream',
      'access-control-allow-origin': '*', 'cache-control': 'no-store' });
    res.end(buf);
  } catch { res.writeHead(404).end('404'); }
}).listen(PORT, () => console.log('static su http://localhost:' + PORT));
