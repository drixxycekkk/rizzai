// codepsat: zkratka v iPhonu pošle screenshot chatu a dostane jednu odpověď napsanou stylem uživatele.
// Server servíruje web (./public), odpovídá zkratce na /api/reply a hlídá odpovědi zdarma a předplatné.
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
const { imageFrom, imageType } = await import('./lib/image.mjs');
const { newPhoneId, validPhoneId, phoneKey, createTokens } = await import('./lib/ids.mjs');
const { createPhones } = await import('./lib/phones.mjs');
const { createBilling } = await import('./lib/billing.mjs');

const PORT = Number(process.env.PORT) || 4174;
const PUBLIC = path.join(here, 'public');
const MAX_BODY = 12 * 1024 * 1024; // obrázek v base64 je o třetinu větší
const MAX_IMAGE = 5 * 1024 * 1024; // větší obrázek Claude API nevezme
const TIMEOUT = 25000;

const clean = (v) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
// Strop proti zneužití. Odpovědi zdarma: na jednu IP adresu a celkem za den. S předplatným: na jednu zkratku za den.
const PER_IP = num(process.env.CODEPSAT_PER_IP, 200);
const DAILY_CAP = num(process.env.CODEPSAT_DAILY_CAP, 5000);
const PLUS_DAILY = num(process.env.CODEPSAT_PLUS_DAILY, 300);
// Kolik odpovědí má každá zkratka zdarma, než ji tlačítko pošle na předplatné. Platí jen se zapnutým placením.
const FREE = num(process.env.CODEPSAT_FREE, 5);

const ai = await createAI();
const phones = await createPhones({ dataDir: clean(process.env.CODEPSAT_DATA_DIR) || path.join(here, 'data') });
const billing = await createBilling({ phones });
const tokens = createTokens(clean(process.env.CODEPSAT_SECRET));
// odkaz na zkratku sdílenou z iCloudu (https://www.icloud.com/shortcuts/…)
const SHORTCUT_URL = /^https:\/\/\S+$/.test(clean(process.env.SHORTCUT_ICLOUD_URL)) ? clean(process.env.SHORTCUT_ICLOUD_URL) : null;
// veřejná adresa webu (třeba https://codepsat.cz); bez ní se vezme z požadavku
const APP_URL = /^https?:\/\/\S+$/.test(clean(process.env.APP_URL)) ? clean(process.env.APP_URL).replace(/\/+$/, '') : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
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

// ---------- HTTP pomocníci ----------
function sendJSON(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readRaw(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJSON(req) {
  const raw = await readRaw(req, 16 * 1024);
  try { return JSON.parse(raw.toString('utf8') || '{}'); } catch { return null; }
}

// Za proxy (Railway, Render, Fly) je skutečná IP v X-Forwarded-For. Věříme jí jen s TRUST_PROXY=1.
function clientIp(req) {
  const fwd = process.env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

/** Adresa webu pro odkazy (předplatné, návrat z platby). */
function appUrl(req) {
  if (APP_URL) return APP_URL;
  const proxied = process.env.TRUST_PROXY === '1';
  const first = (h) => String(req.headers[h] || '').split(',')[0].trim();
  const proto = (proxied && first('x-forwarded-proto')) || 'http';
  const host = (proxied && first('x-forwarded-host')) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function log(msg) {
  const t = new Date().toLocaleTimeString('cs-CZ', { hour12: false });
  console.log(`[${t}] ${msg}`);
}

// ---------- Denní strop ----------
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
const usage = { day: today(), total: 0, byIp: new Map(), byPhone: new Map() };
const busy = new Map(); // kolik odpovědí se pro danou IP právě píše

function resetIfNewDay() {
  const d = today();
  if (d !== usage.day) { usage.day = d; usage.total = 0; usage.byIp.clear(); usage.byPhone.clear(); }
}

/** Smí tahle odpověď ještě projít? Vrací kód chyby, nebo null. */
function capFor(ip, phone, plus) {
  resetIfNewDay();
  if (plus) return PLUS_DAILY > 0 && (usage.byPhone.get(phone) || 0) >= PLUS_DAILY ? 'phone_cap' : null;
  if (DAILY_CAP > 0 && usage.total >= DAILY_CAP) return 'day_cap';
  if (PER_IP > 0 && (usage.byIp.get(ip) || 0) >= PER_IP) return 'ip_cap';
  return null;
}

function countReply(ip, phone, plus) {
  resetIfNewDay();
  if (plus) { usage.byPhone.set(phone, (usage.byPhone.get(phone) || 0) + 1); return; }
  usage.total += 1;
  usage.byIp.set(ip, (usage.byIp.get(ip) || 0) + 1);
}

// ---------- Odpověď pro zkratku ----------
// Vždy 200 a JSON. Zkratka ukáže oznámení s nadpisem "title".
// Když je všechno v pořádku, je text v "reply" a zkratka ho zkopíruje.
// Když ne, "reply" chybí a v "message" je věta pro uživatele. Když přijde i "url", zkratka ho otevře.
// "id" je nové číslo zkratky; zkratka si ho uloží a příště ho pošle v hlavičce X-Codepsat-Id.
const TITLE = {
  paywall: 'Odpovědi zdarma došly',
  unreadable: 'Na obrazovce není chat',
  refusal: 'Tohle nechám být',
  busy_ip: 'Ještě píšu',
  ip_cap: 'Dnes už to nepůjde',
  day_cap: 'Dnes už to nepůjde',
  phone_cap: 'Dnes už to nepůjde',
  default: 'Odpověď se nepovedla',
};
const MSG = {
  paywall: 'Pokračovat můžeš s předplatným. Otevírám ho na webu.',
  image: 'Zkratka neposlala snímek obrazovky. Přidej si ji znovu.',
  format: 'Tenhle obrázek neumím přečíst.',
  too_large: 'Snímek je moc velký.',
  unreadable: 'Otevři konverzaci a podrž tlačítko znovu.',
  ip_cap: 'Z téhle sítě už je toho dnes moc. Zkus to zítra.',
  day_cap: 'Dnes už je toho moc. Zkus to zítra.',
  phone_cap: 'Dnes už toho bylo opravdu hodně. Zkus to zítra.',
  busy_ip: 'Chvilku počkej, dopisuju předchozí odpověď.',
  ai_off: 'Odpovědi teď nejdou vytvořit. Zkus to za chvíli.',
  busy: 'Moc lidí najednou. Zkus to za chvilku.',
  slow: 'Trvalo to moc dlouho. Zkus to znovu.',
  refusal: 'Na tenhle chat odpověď nenapíšu.',
  failed: 'Něco se pokazilo. Zkus to znovu.',
};

/** Nadpis oznámení s odpovědí. left = kolik odpovědí zdarma zbývá (null = předplatné nebo bez placení). */
function okTitle(left) {
  if (left === null || left === undefined) return 'Zkopírováno, stačí vložit';
  if (left <= 0) return 'Zkopírováno · to byla poslední zdarma';
  if (left === 1) return 'Zkopírováno · zbývá 1 zdarma';
  if (left <= 4) return `Zkopírováno · zbývají ${left} zdarma`;
  return `Zkopírováno · zbývá ${left} zdarma`;
}

async function reply(req, res) {
  const started = Date.now();
  const raw = await readRaw(req); // screenshot zůstává jen v paměti, nikam se neukládá

  // Číslo zkratky. Když ho zkratka ještě nemá (první použití), dostane nové a uloží si ho.
  const sent = String(req.headers['x-codepsat-id'] || '').trim();
  const fresh = validPhoneId(sent) ? null : newPhoneId();
  const phone = phoneKey(fresh || sent);
  const extra = fresh ? { id: fresh } : {};
  const fail = (code, text, more) => sendJSON(res, 200, {
    ...extra, ...more, title: TITLE[code] || TITLE.default, message: text || MSG[code] || MSG.failed, error: code,
  });

  if (!ai.available) return fail('ai_off');
  const image = await imageFrom(raw, req.headers['content-type']);
  if (!image) return fail('image');
  const type = imageType(image);
  if (!type) return fail('format');
  if (image.length > MAX_IMAGE) return fail('too_large');

  const ip = clientIp(req);
  if ((busy.get(ip) || 0) >= 2) return fail('busy_ip');

  // Odpovědi zdarma a předplatné (jen se zapnutým placením). Odpověď se odečte hned a vrátí se, když se nepovede.
  let plan = { plus: false, left: null, taken: false };
  if (billing.enabled) {
    let t;
    try { t = await phones.take(phone, FREE); } catch (e) { log(`úložiště: ${e.message}`); return fail('failed'); }
    if (!t?.ok) {
      log('odpověď: odpovědi zdarma došly');
      return fail('paywall', null, { url: `${appUrl(req)}/predplatne#t=${tokens.make(phone)}` });
    }
    plan = { plus: Boolean(t.plus), left: t.plus ? null : t.left, taken: true };
  }
  const giveBack = async () => {
    if (plan.taken) await phones.refund(phone, plan.plus).catch((e) => log(`úložiště: ${e.message}`));
  };

  const capped = capFor(ip, phone, plan.plus);
  if (capped) { await giveBack(); log(`odpověď: ${capped}`); return fail(capped); }

  busy.set(ip, (busy.get(ip) || 0) + 1);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, TIMEOUT);
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });
  try {
    const r = await ai.reply({ image: { type, data: image.toString('base64') } }, { signal: controller.signal });
    if (!r.readable || !r.reply) {
      await giveBack();
      log(`odpověď: na snímku není chat (${Date.now() - started} ms)`);
      return fail('unreadable', r.problem ? `${r.problem.replace(/[.!\s]+$/, '')}. ${MSG.unreadable}` : null);
    }
    countReply(ip, phone, plan.plus);
    const who = plan.plus ? ', předplatné' : plan.left !== null ? `, zdarma zbývá ${plan.left}` : '';
    log(`odpověď ok ${Date.now() - started} ms, ${Math.round(image.length / 1024)} kB, tokeny ${r.usage?.input_tokens ?? '?'}/${r.usage?.output_tokens ?? '?'}${who}`);
    return sendJSON(res, 200, { ...extra, title: okTitle(plan.left), reply: r.reply });
  } catch (err) {
    await giveBack();
    const e = err instanceof AIError ? err : new AIError('internal', err?.message);
    if (res.destroyed) return; // zkratka to mezitím vzdala
    log(`odpověď chyba: ${timedOut ? 'timeout' : `${e.code} ${e.message}`}`);
    return fail(timedOut ? 'slow' : e.code === 'rate_limit' ? 'busy' : e.code === 'refusal' ? 'refusal' : 'failed');
  } finally {
    clearTimeout(timer);
    const n = (busy.get(ip) || 1) - 1;
    if (n > 0) busy.set(ip, n); else busy.delete(ip);
  }
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname;
  if (p === '/api/status' && req.method === 'GET') {
    const lan = lanAddress();
    return sendJSON(res, 200, {
      ok: true, ai: ai.available, model: ai.model, reason: ai.reason || null,
      shortcutUrl: SHORTCUT_URL,
      billing: billing.enabled, free: billing.enabled ? FREE : null,
      lan: lan && !process.env.RAILWAY_ENVIRONMENT ? `http://${lan}:${PORT}` : null,
    });
  }
  if (p === '/api/reply' && req.method === 'POST') return reply(req, res);

  // cena předplatného pro web (bere se ze Stripu)
  if (p === '/api/plan' && req.method === 'GET') {
    const base = { available: false, free: billing.enabled ? FREE : null, portalUrl: billing.portalUrl || null };
    if (!billing.enabled) return sendJSON(res, 200, base);
    try {
      const plan = await billing.plan();
      return sendJSON(res, 200, { ...base, available: true, label: plan.label });
    } catch (e) {
      log(`Stripe (cena): ${e.message}`);
      return sendJSON(res, 200, base);
    }
  }

  // odkaz na platbu: stránka předplatného pošle lístek z odkazu, který otevřela zkratka
  if (p === '/api/checkout' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const body = await readJSON(req);
    const phone = tokens.read(body?.t);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    try {
      return sendJSON(res, 200, { url: await billing.checkout(phone, body.t, appUrl(req)) });
    } catch (e) {
      log(`Stripe (platba): ${e.message}`);
      return sendJSON(res, 502, { code: 'stripe' });
    }
  }

  if (p === '/api/stripe/webhook' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 404, { code: 'not_found' });
    const raw = await readRaw(req);
    try {
      log(`Stripe: ${await billing.webhook(raw, req.headers['stripe-signature'])}`);
      return sendJSON(res, 200, { received: true });
    } catch (e) {
      if (e.status === 400) return sendJSON(res, 400, { code: 'bad_signature' });
      log(`Stripe webhook: ${e.message}`);
      return sendJSON(res, 500, { code: 'internal' }); // Stripe to zkusí znovu
    }
  }
  return sendJSON(res, 404, { code: 'not_found' });
}

// ---------- Statické soubory ----------
async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }

  const statOf = async (f) => { try { return await fsp.stat(f); } catch { return null; } };
  let target = file;
  const stat = await statOf(file);
  if (stat?.isDirectory()) target = path.join(file, 'index.html');
  else if (!stat) {
    if (path.extname(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nenalezeno'); }
    const page = `${file}.html`; // /predplatne → predplatne.html
    target = (await statOf(page))?.isFile() ? page : path.join(PUBLIC, 'index.html'); // staré odkazy vedou na úvod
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
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    const data = await fsp.readFile(target);
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Nenalezeno');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return await serveStatic(req, res, url);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) log(`chyba ${req.method} ${url.pathname}: ${err.message}`);
    if (!res.headersSent) sendJSON(res, status, { code: status >= 500 ? 'internal' : err.message });
    else res.end();
  }
});

function lanAddress() {
  return Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address || null;
}

server.listen(PORT, () => {
  const lan = lanAddress();
  const store = phones.kind === 'supabase' ? 'Supabase' : 'soubor data/phones.json (jen na zkoušku)';
  console.log('');
  console.log('  codepsat běží');
  console.log(`  počítač:   http://localhost:${PORT}`);
  if (lan) console.log(`  mobil:     http://${lan}:${PORT}  (stejná wifi)`);
  console.log(`  mozek:     ${ai.available ? `Claude (${ai.model}, úsilí ${process.env.CODEPSAT_EFFORT || 'low'})` : `vypnutý. ${ai.reason}`}`);
  console.log(`  placení:   ${billing.enabled ? `zapnuté, ${FREE} ${odpovedi(FREE)} zdarma, pak předplatné (Stripe)` : `vypnuté, všechno zdarma (${billing.reason})`}`);
  if (billing.enabled) console.log(`  úložiště:  ${store}`);
  console.log(`  strop:     zdarma ${PER_IP || 'bez limitu'} na IP a ${DAILY_CAP || 'bez limitu'} celkem za den, s předplatným ${PLUS_DAILY || 'bez limitu'} na zkratku`);
  console.log(`  zkratka:   ${SHORTCUT_URL || 'odkaz chybí (SHORTCUT_ICLOUD_URL)'}`);
  if (billing.enabled && !tokens.persistent) console.log('  pozor:     chybí CODEPSAT_SECRET, odkazy na předplatné přestanou platit po restartu');
  if (billing.enabled && phones.kind === 'file' && process.env.RAILWAY_ENVIRONMENT) console.log('  pozor:     bez Supabase se počty odpovědí po každém nasazení vynulují');
  console.log('');
});
