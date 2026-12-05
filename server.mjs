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
const { createAccounts } = await import('./lib/accounts.mjs');
const { createBilling } = await import('./lib/billing.mjs');

const PORT = Number(process.env.PORT) || 4174;
const PUBLIC = path.join(here, 'public');
const DATA = path.join(here, 'data');
const MAX_BODY = 25 * 1024 * 1024;

const ai = await createAI();
// chyba v nastavení účtů nebo plateb nesmí shodit celý server: appka pak jede v ukázkovém režimu a řekne proč
const accounts = await createAccounts().catch((e) => ({ enabled: false, reason: `Supabase: ${e.message}` }));
const billing = await createBilling(accounts).catch((e) => ({ enabled: false, reason: `Stripe: ${e.message}` }));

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

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readBody(req) {
  const raw = await readRaw(req);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch { throw Object.assign(new Error('bad_json'), { status: 400 }); }
}

// Za proxy (Railway, Render, Fly) je skutečná IP v X-Forwarded-For. Věříme jí jen s TRUST_PROXY=1.
function clientIp(req) {
  const fwd = process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || null;
}

// Kam se vrátit z platby: APP_URL, jinak adresa, ze které request přišel.
function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/?$/, '/');
  const proto = process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-proto'] || 'http').split(',')[0] : 'http';
  return `${proto}://${req.headers.host}/`;
}

function aiErrorBody(err) {
  const e = err instanceof AIError ? err : new AIError('internal', 'Něco se pokazilo.');
  return { code: e.code, message: e.message };
}

// ---------- API ----------
// Kdo volá: přihlášený uživatel (v ostrém režimu povinné pro AI).
async function requireUser(req, res) {
  const user = await accounts.userFrom(req);
  if (!user) { sendJSON(res, 401, { code: 'auth_required', message: 'Přihlas se.' }); return null; }
  return user;
}

const LIMIT_MSG = {
  limit: 'Dnešní analýza zdarma je pryč.',
  ip_cap: 'Z téhle sítě už dnes bylo moc analýz zdarma. Zkus to zítra, nebo si vezmi Plus.',
  plus_cap: 'Na dnešek je toho dost i pro Plus. Zítra zase.',
};

async function api(req, res, url) {
  const p = url.pathname;

  if (p === '/api/status' && req.method === 'GET') {
    const lan = lanAddress();
    return sendJSON(res, 200, {
      ok: true, ai: ai.available, model: ai.model, reason: ai.reason || null,
      lan: lan && !accounts.enabled ? `http://${lan}:${PORT}` : null,
      cloud: accounts.enabled ? { ...accounts.publicConfig, billing: billing.enabled } : null,
      setup: { accounts: accounts.enabled ? 'ok' : accounts.reason, billing: billing.enabled ? 'ok' : billing.reason },
    });
  }

  // Stripe webhook: potřebuje přesné bajty těla, proto před JSON parsováním.
  if (p === '/api/stripe/webhook' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 404, { code: 'not_found' });
    const raw = await readRaw(req);
    try {
      const type = await billing.webhook(raw, req.headers['stripe-signature']);
      log(`stripe: ${type}`);
      return sendJSON(res, 200, { received: true });
    } catch (err) {
      log(`stripe webhook chyba: ${err.message}`);
      return sendJSON(res, err.status || 500, { code: err.message });
    }
  }

  if (accounts.enabled && p === '/api/me' && req.method === 'GET') {
    const user = await requireUser(req, res);
    if (!user) return;
    return sendJSON(res, 200, { ...(await accounts.state(user.id)), email: user.email || null, provider: user.app_metadata?.provider || 'email' });
  }

  if (accounts.enabled && p === '/api/invite/join' && req.method === 'POST') {
    const user = await requireUser(req, res);
    if (!user) return;
    const body = await readBody(req);
    const code = String(body.code || '').toUpperCase();
    if (!validCode(code)) return sendJSON(res, 400, { code: 'bad_code' });
    const r = await accounts.joinInvite(user.id, code);
    if (r.ok) log('pozvánka přijata');
    return sendJSON(res, 200, r);
  }

  if (p === '/api/checkout' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off', message: 'Platby nejsou zapnuté.' });
    const user = await requireUser(req, res);
    if (!user) return;
    const body = await readBody(req);
    return sendJSON(res, 200, { url: await billing.checkout(user, body.tier, appUrl(req)) });
  }

  if (p === '/api/portal' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off', message: 'Platby nejsou zapnuté.' });
    const user = await requireUser(req, res);
    if (!user) return;
    return sendJSON(res, 200, { url: await billing.portal(user, appUrl(req)) });
  }

  if (p === '/api/analyze' && req.method === 'POST') {
    if (!ai.available) return sendJSON(res, 503, { code: 'ai_unavailable', message: ai.reason });
    let user = null;
    if (accounts.enabled) { user = await requireUser(req, res); if (!user) return; }
    const body = await readBody(req);
    if (!Array.isArray(body.images) || !body.images.length) return sendJSON(res, 400, { code: 'bad_request', message: 'Chybí screenshot.' });

    // v ostrém režimu se analýza odečte předem a při chybě vrátí
    const ip = clientIp(req);
    let credit = null;
    if (user) {
      credit = await accounts.consume(user.id, ip);
      if (!credit.ok) return sendJSON(res, 402, { code: credit.reason, message: LIMIT_MSG[credit.reason] || LIMIT_MSG.limit });
    }
    let charged = !!credit;
    const refund = async () => {
      if (!charged) return;
      charged = false;
      await accounts.refund(user.id, credit.kind, ip).catch((e) => log(`refund chyba: ${e.message}`));
    };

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
      if (result.readable === false) await refund(); // nečitelný screenshot se nepočítá
      send('result', credit ? { ...result, credit: { full: !!credit.full && charged, kind: charged ? credit.kind : null } } : result);
      log(`analyze ok ${Date.now() - started} ms, ${body.images.length} img, režim ${body.mode}`);
    } catch (err) {
      await refund();
      const e = aiErrorBody(err);
      if (e.code !== 'aborted') log(`analyze chyba: ${e.code} ${e.message}`);
      send('error', e);
    } finally {
      clearInterval(ping);
      res.end();
    }
    return;
  }

  if ((p === '/api/replies' || p === '/api/rewrite') && req.method === 'POST') {
    if (!ai.available) return sendJSON(res, 503, { code: 'ai_unavailable', message: ai.reason });
    if (accounts.enabled) {
      const user = await requireUser(req, res);
      if (!user) return;
      if (!(await accounts.bumpExtra(user.id))) return sendJSON(res, 429, { code: 'rate_limit', message: 'Na dnešek je toho dost. Zítra zase.' });
    }
    const body = await readBody(req);
    try {
      if (p === '/api/replies') return sendJSON(res, 200, { replies: await ai.replies(body) });
      return sendJSON(res, 200, { text: await ai.rewrite(body) });
    } catch (err) { return sendJSON(res, 502, aiErrorBody(err)); }
  }

  // Pozvánky bez účtů (lokální režim): počítadlo v ./data
  const inv = !accounts.enabled && p.match(/^\/api\/invite\/([A-Za-z0-9]+)(\/join)?$/);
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
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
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
    if (status >= 500) log(`chyba ${req.method} ${url.pathname}: ${err.message}`);
    if (!res.headersSent) sendJSON(res, status, { code: status >= 500 ? 'internal' : err.message, message: status >= 500 ? 'Na serveru se něco pokazilo.' : undefined });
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
  if (lan && !accounts.enabled) console.log(`  mobil:    http://${lan}:${PORT}  (stejná wifi)`);
  console.log(`  účty:     ${accounts.enabled ? 'Supabase (ostrý režim)' : `jen v zařízení. ${accounts.reason}`}`);
  console.log(`  platby:   ${billing.enabled ? 'Stripe' : `testovací. ${billing.reason}`}`);
  console.log(`  mozek:    ${ai.available ? `Claude (${ai.model}), čte screenshoty doopravdy` : `ukázkový režim. ${ai.reason}`}`);
  console.log('');
});
