// codepsat: lokální server. Servíruje PWA z ./public a API pro čtení screenshotů a pozvánky.
// Spuštění: npm start  (port 4174, jde změnit přes PORT)

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '.env'));

const { createAI, AIError } = await import('./lib/ai.mjs');

const PORT = Number(process.env.PORT) || 4174;
const PUBLIC = path.join(here, 'public');
const DATA = path.join(here, 'data');
const MAX_BODY = 25 * 1024 * 1024;

const ai = await createAI();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

// ---------- .env ----------
function loadEnv(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (value && process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

// ---------- Pozvánky (malé úložiště v ./data) ----------
const INVITES_FILE = path.join(DATA, 'invites.json');
let invites = {};
try { invites = JSON.parse(fs.readFileSync(INVITES_FILE, 'utf8')); } catch { invites = {}; }
async function saveInvites() {
  await fsp.mkdir(DATA, { recursive: true });
  await fsp.writeFile(INVITES_FILE, JSON.stringify(invites, null, 2));
}
const validCode = (c) => /^[A-Z0-9]{5,8}$/.test(c);

// ---------- HTTP pomocníci ----------
function sendJSON(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(Object.assign(new Error('bad_json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function aiErrorBody(err) {
  const e = err instanceof AIError ? err : new AIError('internal', 'Něco se pokazilo.');
  return { code: e.code, message: e.message };
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname;

  if (p === '/api/status' && req.method === 'GET') {
    const lan = lanAddress();
    return sendJSON(res, 200, { ok: true, ai: ai.available, model: ai.model, reason: ai.reason || null, lan: lan ? `http://${lan}:${PORT}` : null });
  }

  if (p === '/api/analyze' && req.method === 'POST') {
    if (!ai.available) return sendJSON(res, 503, { code: 'ai_unavailable', message: ai.reason });
    const body = await readBody(req);
    if (!Array.isArray(body.images) || !body.images.length) return sendJSON(res, 400, { code: 'bad_request', message: 'Chybí screenshot.' });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (event, data) => { if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    const ping = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, 10000);

    const started = Date.now();
    try {
      send('progress', { stage: 0 });
      const result = await ai.analyze(body, { signal: controller.signal, onProgress: (stage) => send('progress', { stage }) });
      send('result', result);
      log(`analyze ok ${Date.now() - started} ms, ${body.images.length} img, režim ${body.mode}`);
    } catch (err) {
      const e = aiErrorBody(err);
      if (e.code !== 'aborted') log(`analyze chyba: ${e.code} ${e.message}`);
      send('error', e);
    } finally {
      clearInterval(ping);
      res.end();
    }
    return;
  }

  if (p === '/api/replies' && req.method === 'POST') {
    if (!ai.available) return sendJSON(res, 503, { code: 'ai_unavailable', message: ai.reason });
    const body = await readBody(req);
    try { return sendJSON(res, 200, { replies: await ai.replies(body) }); }
    catch (err) { return sendJSON(res, 502, aiErrorBody(err)); }
  }

  if (p === '/api/rewrite' && req.method === 'POST') {
    if (!ai.available) return sendJSON(res, 503, { code: 'ai_unavailable', message: ai.reason });
    const body = await readBody(req);
    try { return sendJSON(res, 200, { text: await ai.rewrite(body) }); }
    catch (err) { return sendJSON(res, 502, aiErrorBody(err)); }
  }

  const inv = p.match(/^\/api\/invite\/([A-Za-z0-9]+)(\/join)?$/);
  if (inv) {
    const code = inv[1].toUpperCase();
    if (!validCode(code)) return sendJSON(res, 400, { code: 'bad_code' });
    const rec = invites[code] || { joined: [] };
    if (inv[2] && req.method === 'POST') {
      const body = await readBody(req).catch(() => ({}));
      const who = String(body.device || '').slice(0, 40) || `anon-${Date.now()}`;
      if (!rec.joined.includes(who)) rec.joined.push(who);
      invites[code] = rec;
      await saveInvites();
      log(`pozvánka ${code}: ${rec.joined.length} kámoš(i)`);
    }
    return sendJSON(res, 200, { code, joined: rec.joined.length });
  }

  return sendJSON(res, 404, { code: 'not_found' });
}

// ---------- Statické soubory ----------
async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }

  let stat = null;
  try { stat = await fsp.stat(file); } catch { stat = null; }

  let target = file;
  if (!stat || stat.isDirectory()) {
    if (stat?.isDirectory()) target = path.join(file, 'index.html');
    else if (!path.extname(rel)) target = path.join(PUBLIC, 'index.html'); // SPA odkazy, třeba /i/ABC12
    else { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nenalezeno'); }
  }

  try {
    const st = await fsp.stat(target);
    const ext = path.extname(target).toLowerCase();
    // vždy se zeptat serveru (ať jsou úpravy hned vidět), nezměněné soubory jdou jako 304
    const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.png' || ext === '.svg' ? 'public, max-age=3600' : 'no-cache',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    const data = await fsp.readFile(target);
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Nenalezeno');
  }
}

function log(msg) {
  const t = new Date().toLocaleTimeString('cs-CZ', { hour12: false });
  console.log(`[${t}] ${msg}`);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return await serveStatic(req, res, url);
  } catch (err) {
    const status = err.status || 500;
    if (!res.headersSent) sendJSON(res, status, { code: err.message || 'internal' });
    else res.end();
  }
});

function lanAddress() {
  return Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address || null;
}

server.listen(PORT, () => {
  const lan = lanAddress();
  console.log('');
  console.log('  codepsat běží');
  console.log(`  počítač:  http://localhost:${PORT}`);
  if (lan) console.log(`  mobil:    http://${lan}:${PORT}  (stejná wifi)`);
  console.log(`  mozek:    ${ai.available ? `Claude (${ai.model}), čte screenshoty doopravdy` : `ukázkový režim. ${ai.reason}`}`);
  console.log('');
});
