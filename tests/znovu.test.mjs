// Opakované podržení bez nového snímku (lib/znovu.mjs + skutečný server + zkratka z tools/zkratka.py).
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildShortcut, stepsOf, hold } from './iphone.mjs';
import { database, supabase } from './supabase-mock.mjs';
import { chatScreen } from './obrazovka.mjs';
import { shortly } from './tvar.mjs';
import { phoneClock, againTimes, isAgainBody, createShotStore } from '../lib/znovu.mjs';
import { phoneTime } from '../lib/stats.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'blynkr-znovu-'));
const CLAUDE = 4271, STRIPE = 4272, SUPA = 4273, SRV1 = 4274, SRV2 = 4275, SRV0 = 4276;
const PW = 'dlouhe-heslo-znovu-1';

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 700)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------- 1. Čisté funkce a sklad (lib/znovu.mjs) ----------
{
  ok('phoneClock: běžná hlavička i podržení bez snímku (prázdné druhé číslo)', JSON.stringify(phoneClock('34521123 34521158 34521200 +01:00')) === '{"sent":34521200,"offset":60}'
    && JSON.stringify(phoneClock('34521123  34521158 +01:00')) === '{"sent":34521158,"offset":60}'
    && phoneTime('34521123  34521158 +01:00') === null
    && JSON.stringify(phoneClock('86399900  50 -05:00')) === '{"sent":50,"offset":-300}'
    && JSON.stringify(phoneClock('0  0 Z')) === '{"sent":0,"offset":0}'
    && JSON.stringify(phoneClock('1000  1050 +05:30')) === '{"sent":1050,"offset":330}');

  ok('phoneClock: neplatné hlavičky vrátí null', [
    null, '', '10 20 +01:00', '10  70000 +01:00', '86400000  10 +01:00', '10  20 +25:00', '10  20 CET', '١٠  ٢٠ +01:00',
  ].every((x) => phoneClock(x) === null));

  // Základní výpočet okna v +01:00 + doba vyřizování 1,5 s
  const arr1 = Date.UTC(2026, 3, 10, 12, 0, 0); // 13:00:00 v +01:00
  const t1 = againTimes({ sent: 13 * 3600_000, offset: 60 }, arr1, arr1 + 1500, 3);
  ok('againTimes: od teď do teď + seconds včetně posunu o dobu odpovědi', t1 === '<10130001> <10130002> <10130003> <10130004>', t1);

  // Jiné časové pásmo (-05:00): v UTC už je 11. 4. 02:30, v New Yorku 10. 4. 21:30
  const arrNy = Date.UTC(2026, 3, 11, 2, 30, 0);
  const tNy = againTimes({ sent: 21 * 3600_000 + 30 * 60_000, offset: -300 }, arrNy, arrNy + 200, 2);
  ok('againTimes: jiné časové pásmo (-05:00) bere správný den', tNy === '<10213000> <10213001> <10213002>', tNy);

  // Telefon o 3 hodiny napřed přes půlnoc i konec měsíce: server 31. 3. 22:30, telefon 1. 4. 01:30
  const arrFast = Date.UTC(2026, 2, 31, 21, 30, 0); // 31. 3. 22:30 v +01:00
  const tFast = againTimes({ sent: 1 * 3600_000 + 30 * 60_000, offset: 60 }, arrFast, arrFast, 2);
  ok('againTimes: telefon o 3 hodiny napřed přes konec měsíce', tFast === '<01013000> <01013001> <01013002>', tFast);

  // Telefon o 3 hodiny pozadu přes půlnoc i konec měsíce: server 1. 4. 01:30, telefon 31. 3. 22:30
  const arrSlow = Date.UTC(2026, 3, 1, 0, 30, 0); // 1. 4. 01:30 v +01:00
  const tSlow = againTimes({ sent: 22 * 3600_000 + 30 * 60_000, offset: 60 }, arrSlow, arrSlow, 2);
  ok('againTimes: telefon o 3 hodiny pozadu přes konec měsíce', tSlow === '<31223000> <31223001> <31223002>', tSlow);

  // Přechod přes půlnoc na konci ledna (31. 1. 23:59:59 → 1. 2. 00:00:00)
  const arrMid = Date.UTC(2026, 0, 31, 22, 59, 59); // 31. 1. 23:59:59 v +01:00
  const tMid = againTimes({ sent: 86_399_000, offset: 60 }, arrMid, arrMid, 2);
  ok('againTimes: přechod přes půlnoc (31. 1. → 1. 2.)', tMid === '<31235959> <01000000> <01000001>', tMid);

  // Server už za půlnocí (00:00:00.050), telefon o 100 ms pozadu (23:59:59.950 předchozího dne)
  const arrSlip = Date.UTC(2026, 2, 1, 0, 0, 0, 50); // 1. 3. 00:00:00.050 UTC (2026 není přestupný → 28. 2.)
  const tSlip = againTimes({ sent: 86_399_950, offset: 0 }, arrSlip, arrSlip, 1);
  ok('againTimes: server těsně po půlnoci, telefon těsně před ní (28. 2. → 1. 3.)', tSlip === '<28235959> <01000000>', tSlip);

  ok('againTimes: 0 s nebo neplatný vstup vrátí null', againTimes({ sent: 1000, offset: 0 }, arr1, arr1, 0) === null && againTimes(null, arr1, arr1, 7) === null);

  ok('isAgainBody: pozná jen „znovu“ do 64 bajtů', isAgainBody(Buffer.from('znovu')) && isAgainBody(Buffer.from('znovu\n'))
    && !isAgainBody(Buffer.from('jiny')) && !isAgainBody(Buffer.alloc(0)) && !isAgainBody(Buffer.from(' '.repeat(60) + 'znovu')));

  // Sklad: 30 s a nejvýš 300 zkratek
  const store = createShotStore({ ttl: 30_000, max: 300 });
  const t0 = 1_000_000;
  store.put('a', Buffer.from('img-a'), 'image/jpeg', t0);
  ok('sklad: do 30 s vrátí snímek, po 30 s zmizí', store.get('a', t0 + 30_000)?.raw.toString() === 'img-a' && store.get('a', t0 + 30_001) === null);
  for (let i = 0; i < 305; i += 1) store.put(`p${i}`, Buffer.from(`x${i}`), 'image/jpeg', t0 + i);
  ok('sklad: drží nejvýš 300 zkratek a nejstarší zahodí', store.size === 300 && store.get('p0', t0 + 400) === null && store.get('p4', t0 + 400) === null && store.get('p5', t0 + 400)?.raw.toString() === 'x5', store.size);
}

// ---------- 2. Napodobeniny Claude, Stripe a Supabase ----------
const calls = [];
const claude = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const body = JSON.parse(raw);
  const props = body.output_config.format.schema.properties;
  const task = props.names ? 'read' : props.za_uzivatele ? 'text' : props.kdo ? 'mine' : 'reply';
  const parts = body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
  const img = parts.find((p) => p.type === 'image');
  const rawImg = img ? Buffer.from(img.source.data, 'base64').toString('latin1') : '';
  const plan = JSON.parse(Buffer.from(rawImg.match(/PLAN:([A-Za-z0-9+/=]+);/)?.[1] || 'e30=', 'base64').toString('utf8'));
  calls.push({ task, at: Date.now(), hasImage: Boolean(img), model: body.model });
  if (plan.delay && task !== 'read') await sleep(plan.delay);
  if (task === 'text' && body.messages.some((m) => String(m.content).includes('POMALY_TEXT'))) await sleep(350);
  const lastLines = (plan.last || [{ side: 'vlevo', from: 'them', text: 'jdem ven?' }]).map((m) => `${m.side === 'vpravo' ? 'P' : 'L'}: ${m.text}`).join('\n');
  const out = task === 'read'
    ? { kind: 'chat', app: 'instagram', messages: plan.last || [{ side: 'vlevo', from: 'them', text: 'jdem ven?' }], names: [], private: false, title: '' }
    : task === 'text'
      ? { za_uzivatele: 'nic', reply: 'treti napad z textu' }
      : task === 'mine'
        ? { kdo: 'ja', reply: 'druhe kolo' }
        : plan.unreadable
          ? shortly({ kind: 'jine', problem: 'Na obrazovce je plocha.' })
          : shortly({ vztah: 'kamarad', ...plan, last: lastLines });
  const msg = { id: 'msg_z', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 45 } };
  if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(msg)); }
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const ev = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`);
  ev('message_start', { message: { ...msg, content: [], stop_reason: null } });
  ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: msg.content[0].text } });
  ev('content_block_stop', { index: 0 });
  ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: msg.usage });
  ev('message_stop', {});
  res.end();
}).listen(CLAUDE);

const stripe = http.createServer(async (req, res) => {
  for await (const _ of req) { /* nic */ }
  const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/v1/prices/')) return send({ id: 'price_test', object: 'price', unit_amount: 19900, currency: 'czk', recurring: { interval: 'month', interval_count: 1 } });
  if (req.url.startsWith('/v1/billing_portal/configurations')) return send({ object: 'list', data: [{ id: 'bpc_1' }] });
  return send({});
}).listen(STRIPE);

const db = await database(`${APP}/supabase/schema.sql`);
const { server: supa } = supabase(db, SUPA);

const baseEnv = {
  ANTHROPIC_API_KEY: 'sk-test-nic',
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`,
  CODEPSAT_MODEL: 'claude-haiku-5-5',
  CODEPSAT_WARM: '0',
  CODEPSAT_THINK: '',
  CODEPSAT_SIRKA: '800', // ať zůstane komentář PLAN v JPEG
  CODEPSAT_FREE: '50',
  CODEPSAT_PER_IP: '0',
  CODEPSAT_NEW_PER_IP: '0',
  CODEPSAT_HOUR_CAP: '0',
  CODEPSAT_API_PER_IP: '0',
  CODEPSAT_SECRET: 'tajne-na-znovu',
  CODEPSAT_ADMIN_PASSWORD: PW,
  STRIPE_SECRET_KEY: 'sk_test_nic',
  STRIPE_PRICE: 'price_test',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  STRIPE_API_BASE: `http://127.0.0.1:${STRIPE}`,
  SUPABASE_URL: `http://127.0.0.1:${SUPA}`,
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
};

async function start(port, extra = {}) {
  const srv = spawn('node', ['server.mjs'], { cwd: APP, env: { ...process.env, ...baseEnv, PORT: String(port), ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', (c) => { out += c; });
  srv.stderr.on('data', (c) => { out += c; });
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`http://127.0.0.1:${port}/api/status`)).ok) break; } catch { /* startuje */ } await sleep(100); }
  return { srv, log: () => out };
}

const withPlan = (jpg, plan) => {
  const txt = Buffer.from(`PLAN:${Buffer.from(JSON.stringify(plan)).toString('base64')};`);
  const com = Buffer.alloc(4); com[0] = 0xff; com[1] = 0xfe; com.writeUInt16BE(txt.length + 2, 2);
  return Buffer.concat([jpg.subarray(0, 2), com, txt, jpg.subarray(2)]);
};
const via = (port, host, headers, body) => new Promise((resolve, reject) => {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''));
  const req = http.request({
    host: '127.0.0.1', port, path: '/api/reply', method: 'POST',
    headers: { ...headers, host, 'content-length': buf.length },
  }, (res) => {
    let d = '';
    res.on('data', (c) => { d += c; });
    res.on('end', () => resolve(d));
  });
  req.on('error', reject);
  req.end(buf);
});

const steps = stepsOf(buildShortcut());
const asked = (from) => calls.slice(from).filter((x) => x.task !== 'read');
const L = (text) => [{ side: 'vlevo', from: 'them', text }];
const shotA = withPlan(chatScreen(['jdes zitra na pivo?', '>jo mozna'], { name: 'marek n' }), { last: L('jdes zitra na pivo?'), reply: 'tak v osm', jina: 'nebo az v devet' });
const shotB = withPlan(chatScreen(['posles mi ten klic?', '>hned to bude'], { name: 'petra z' }), { last: L('posles mi ten klic?'), reply: 'jasne, necham ho u dveri', jina: 'vezmu ho zitra' });
const shotSlow = withPlan(chatScreen(['POMALY_TEXT dneska vecer?'], { name: 'honza k' }), { last: L('POMALY_TEXT dneska vecer?'), reply: 'prvni pomaly', jina: 'druhy pomaly' });
const sentBodies = [];
const sendTo = (port) => async (url, { headers, body }) => {
  sentBodies.push({ port, body: Buffer.isBuffer(body) ? `<buf:${body.length}>` : String(body), cas: headers['X-Codepsat-Cas'] });
  return via(port, url.host, headers, body);
};

// ---------- 3. Hlavní běh proti skutečnému serveru ----------
const s1 = await start(SRV1);
const freeUsedOf = async (card) => {
  const id = String(card || '').split('#').at(-1);
  return (await db.query('select free_used from public.codepsat_phones where id = $1', [sha(id)])).rows[0]?.free_used ?? 0;
};

// Druhé podržení do 5 s = žádný takescreenshot, jiná odpověď, žádné volání AI navíc a zdarma; třetí z textu; po 60 s = snímek
{
  const files = new Map();
  let delta = 0;
  const press = (shot) => hold({ steps, files, shot, send: sendTo(SRV1), ios: { now: () => Date.now() + delta, zone: '+01:00' } });

  const c0 = calls.length;
  const o1 = await press(shotA);
  ok('1. podržení: vyfotí obrazovku, dostane první odpověď a uloží okno blynkr-znovu.txt', o1.clipboard === 'tak v osm'
    && o1.done.includes('takescreenshot') && /^<\d{8}>( <\d{8}>){7}$/.test(files.get('blynkr-znovu.txt') || '')
    && asked(c0).length === 1, [o1.clipboard, files.get('blynkr-znovu.txt'), asked(c0)]);

  // Do 5 s: stejný chat, bez snímku, jiná odpověď, 0 volání AI navíc (ani přepis navíc)
  delta = 4000;
  const c1 = calls.length;
  const r0 = calls.filter((x) => x.task === 'read').length;
  const b0 = sentBodies.length;
  const o2 = await press(shotB); // kdyby fotil, poslal by shotB
  await sleep(150);
  ok('2. podržení do 5 s: žádný takescreenshot, tělo „znovu“, jiná odpověď a žádné volání AI navíc (zdarma)', !o2.done.includes('takescreenshot')
    && sentBodies[b0].body === 'znovu' && o2.clipboard === 'nebo az v devet' && /^(Jiná odpověď|Víš to líp)/.test(o2.notes[0]?.[0] || '')
    && asked(c1).length === 0 && calls.filter((x) => x.task === 'read').length <= r0 + 1
    && phoneTime(sentBodies[b0].cas) === null && Boolean(phoneClock(sentBodies[b0].cas)), [o2, sentBodies[b0], asked(c1)]);

  // Po 60 s: okno vypršelo → fotí nový snímek (a protože na serveru uběhlo pod 20 s a přišel jiný chat B, započítá se znovu_jinde)
  delta = 65_000;
  const c2 = calls.length;
  const b1 = sentBodies.length;
  const o3 = await press(shotB);
  ok('po 60 s: okno vypršelo, znovu fotí a odpoví k novému chatu', o3.done.includes('takescreenshot')
    && sentBodies[b1].body.startsWith('<buf:') && o3.clipboard === 'jasne, necham ho u dveri'
    && asked(c2).length === 1, [o3, sentBodies[b1], asked(c2)]);

  // Ještě jedno podržení bez snímku (Chat B) a pak stejný chat B po vypršení okna → znovu_jinde se nezvedne
  delta = 68_000;
  const o4 = await press(shotA);
  delta = 140_000;
  const o5 = await press(shotB);
  ok('stejný chat po okně: bez snímku 2. nápad, po okně zase fotí', !o4.done.includes('takescreenshot') && o4.clipboard === 'vezmu ho zitra'
    && o5.done.includes('takescreenshot'), [o4.clipboard, o5.clipboard]);
}

// Kontrola /admin → Provoz: znovu = 2, znovu_jinde = 1, stopky jen z běžných snímků (ne z „znovu“)
{
  const login = await fetch(`http://127.0.0.1:${SRV1}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PW }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const adm = await (await fetch(`http://127.0.0.1:${SRV1}/api/admin?days=7`, { headers: { cookie } })).json();
  const adminJs = fs.readFileSync(path.join(APP, 'public/admin.js'), 'utf8');
  ok('/admin → Provoz: přesný počet znovu, znovu_jinde a stopky bez podržení bez snímku', adm.znovu === 2 && adm.znovu_jinde === 1 && adm.stopky === 3, [adm.znovu, adm.znovu_jinde, adm.stopky]);
  ok('public/admin.js ukazuje řádek Podržení bez nového snímku', /Podržení bez nového snímku/.test(adminJs) && /data\.znovu/.test(adminJs) && /data\.znovu_jinde/.test(adminJs));
}

// Dvojité podržení (inflight) při „znovu“: dvě souběžná podržení 3. nápadu dají stejnou odpověď a odečtou jen jednu
{
  const files = new Map();
  let delta = 0;
  const press = (shot) => hold({ steps, files, shot, send: sendTo(SRV1), ios: { now: () => Date.now() + delta, zone: '+01:00' } });
  await press(shotSlow); // 1. (uloží snímek + next)
  delta = 2000;
  await press(shotSlow); // 2. (znovu → predem)
  const beforeUsed = await freeUsedOf(files.get('blynkr.txt'));
  const c0 = calls.length;
  delta = 4000;
  const [p1, p2] = await Promise.all([press(shotSlow), sleep(100).then(() => press(shotSlow))]);
  const afterUsed = await freeUsedOf(files.get('blynkr.txt'));
  ok('dvojité podržení (inflight) při „znovu“: obě dostanou totéž, jedno volání AI a jedna odpověď', p1.clipboard === 'treti napad z textu' && p2.clipboard === 'treti napad z textu'
    && !p1.done.includes('takescreenshot') && !p2.done.includes('takescreenshot')
    && asked(c0).length === 1 && afterUsed - beforeUsed === 1, [p1.clipboard, p2.clipboard, asked(c0).length, beforeUsed, afterUsed]);
}

// Telefon v jiném pásmu (-05:00), s hodinami o 3 hodiny vedle (+3 h a -3 h) a kolem půlnoci
{
  // -05:00 a hodiny +3 h napřed
  const files1 = new Map();
  let delta1 = 3 * 3600_000;
  const pNy = (shot) => hold({ steps, files: files1, shot, send: sendTo(SRV1), ios: { now: () => Date.now() + delta1, zone: '-05:00' } });
  const r1 = await pNy(shotA);
  delta1 += 3000;
  const c0 = calls.length;
  const r2 = await pNy(shotB);
  ok('telefon v jiném pásmu (-05:00) s hodinami o +3 h vedle: druhé podržení nefotí a vrátí jinou odpověď', r1.clipboard === 'tak v osm'
    && !r2.done.includes('takescreenshot') && r2.clipboard === 'nebo az v devet' && asked(c0).length === 0, [r1.clipboard, r2.clipboard, r2.done.includes('takescreenshot'), files1.get('blynkr-znovu.txt')]);

  // +09:00 a hodiny -3 h pozadu
  const files2 = new Map();
  let delta2 = -3 * 3600_000;
  const pJp = (shot) => hold({ steps, files: files2, shot, send: sendTo(SRV1), ios: { now: () => Date.now() + delta2, zone: '+09:00' } });
  const j1 = await pJp(shotA);
  delta2 += 3000;
  const c1 = calls.length;
  const j2 = await pJp(shotB);
  ok('telefon v jiném pásmu (+09:00) s hodinami o -3 h vedle: druhé podržení nefotí a vrátí jinou odpověď', j1.clipboard === 'tak v osm'
    && !j2.done.includes('takescreenshot') && j2.clipboard === 'nebo az v devet' && asked(c1).length === 0, [j1.clipboard, j2.clipboard, j2.done.includes('takescreenshot')]);

  // Kolem půlnoci: vybereme pásmo a malý posun (do ±1 h), aby měl telefon právě 23:59:58 a druhé podržení padlo na 00:00:02 dalšího dne
  const nowUtc = Date.now();
  const utcMin = Math.floor((nowUtc % 86_400_000) / 60_000);
  let offH = Math.round((1440 - utcMin) / 60);
  if (offH > 12) offH -= 24;
  if (offH < -11) offH += 24;
  const zone = `${offH >= 0 ? '+' : '-'}${String(Math.abs(offH)).padStart(2, '0')}:00`;
  const localTod = ((nowUtc + offH * 3600_000) % 86_400_000 + 86_400_000) % 86_400_000;
  let to235958 = 86_398_000 - localTod;
  if (to235958 > 43_200_000) to235958 -= 86_400_000;
  if (to235958 < -43_200_000) to235958 += 86_400_000;
  const filesMid = new Map();
  let deltaMid = to235958;
  const pMid = (shot) => hold({ steps, files: filesMid, shot, send: sendTo(SRV1), ios: { now: () => Date.now() + deltaMid, zone } });
  const m1 = await pMid(shotA);
  const winMid = filesMid.get('blynkr-znovu.txt') || '';
  deltaMid += 4000; // přes půlnoc → 00:00:02 dalšího dne
  const c2 = calls.length;
  const m2 = await pMid(shotB);
  ok('kolem půlnoci (23:59:58 → 00:00:02): okno přejde na další den a druhé podržení nefotí', m1.clipboard === 'tak v osm'
    && /23595[89]> <\d\d000000>/.test(winMid) && !m2.done.includes('takescreenshot') && m2.clipboard === 'nebo az v devet'
    && asked(c2).length === 0, [winMid, m2.clipboard, m2.done.includes('takescreenshot')]);
}

// Zkratka verze 4 a prohlížeč pole again nedostanou (verze 5 s platnou hlavičkou ano)
{
  const cas = '34521000 34521040 34521090 +01:00';
  const post = async (headers) => JSON.parse(await via(SRV1, 'rizzai-production.up.railway.app', { 'content-type': 'image/jpeg', ...headers }, shotA));
  const v4 = await post({ 'x-codepsat-verze': '4', 'x-codepsat-cas': cas });
  const web = await post({ 'x-codepsat-verze': '5', origin: 'https://blynkr.test', 'x-codepsat-cas': cas });
  const noCas = await post({ 'x-codepsat-verze': '5' });
  const v5 = await post({ 'x-codepsat-verze': '5', 'x-codepsat-cas': cas });
  ok('verze 4, prohlížeč (Origin) ani verze 5 bez hlavičky času pole again nedostanou; verze 5 s časem ano', Boolean(v4.reply) && !('again' in v4)
    && Boolean(web.reply) && !('again' in web)
    && Boolean(noCas.reply) && !('again' in noCas)
    && Boolean(v5.reply) && /^<\d{8}>/.test(v5.again || ''), [v4.again, web.again, noCas.again, v5.again]);

  // Nečitelný snímek (neúspěšná odpověď) se do skladu neuloží a again nepošle
  const shotUnreadable = withPlan(chatScreen(['plocha'], { name: 'plocha' }), { unreadable: true });
  const unrd = JSON.parse(await via(SRV1, 'rizzai-production.up.railway.app', { 'content-type': 'image/jpeg', 'x-codepsat-verze': '5', 'x-codepsat-cas': cas }, shotUnreadable));
  const afterUnrd = JSON.parse(await via(SRV1, 'rizzai-production.up.railway.app', { 'x-codepsat-verze': '5', 'x-codepsat-id': unrd.id, 'x-codepsat-cas': '34521000  34521090 +01:00' }, 'znovu'));
  ok('nečitelný snímek nepošle again ani se neuloží do skladu', unrd.error === 'unreadable' && !('again' in unrd)
    && !('reply' in afterUnrd) && afterUnrd.title === 'Ještě jednou' && afterUnrd.again === '-', [unrd, afterUnrd]);
}

// Po restartu serveru: zpráva „Ještě jednou“, „Podrž tlačítko znovu.“, again: "-", bez odečtení odpovědi, a další podržení zase fotí
{
  const files = new Map();
  let delta = 0;
  const pressOn = (port, shot) => hold({ steps, files, shot, send: sendTo(port), ios: { now: () => Date.now() + delta, zone: '+01:00' } });
  const before = await pressOn(SRV1, shotA);
  const usedBefore = await freeUsedOf(files.get('blynkr.txt'));
  s1.srv.kill();
  const s2 = await start(SRV2);
  delta = 2000;
  const b0 = sentBodies.length;
  const c0 = calls.length;
  const afterRestart = await pressOn(SRV2, shotB);
  const usedAfter = await freeUsedOf(files.get('blynkr.txt'));
  ok('po restartu serveru: vrátí bez reply „Ještě jednou“ / „Podrž tlačítko znovu.“, uloží again: "-" a neodečte odpověď', sentBodies[b0].body === 'znovu'
    && !afterRestart.done.includes('takescreenshot') && afterRestart.clipboard === null && afterRestart.vibrated === 0
    && JSON.stringify(afterRestart.notes) === JSON.stringify([['Ještě jednou', 'Podrž tlačítko znovu.', 'PNG']])
    && files.get('blynkr-znovu.txt') === '-' && usedAfter === usedBefore && asked(c0).length === 0, [afterRestart, files.get('blynkr-znovu.txt'), usedBefore, usedAfter]);

  const b1 = sentBodies.length;
  const nextHold = await pressOn(SRV2, shotB);
  ok('…a hned další podržení po again: "-" zase vyfotí obrazovku a odpoví', nextHold.done.includes('takescreenshot')
    && sentBodies[b1].body.startsWith('<buf:') && nextHold.clipboard === 'jasne, necham ho u dveri', [nextHold, sentBodies[b1]]);
  s2.srv.kill();
}

// CODEPSAT_ZNOVU=0: pole again se neposílá vůbec a každé podržení fotí
{
  const s0 = await start(SRV0, { CODEPSAT_ZNOVU: '0' });
  const files = new Map();
  const press0 = (shot) => hold({ steps, files, shot, send: sendTo(SRV0), ios: { now: () => Date.now(), zone: '+01:00' } });
  const r1 = await press0(shotA);
  const r2 = await press0(shotB);
  ok('CODEPSAT_ZNOVU=0: pole again se neposílá, blynkr-znovu.txt nevznikne a druhé podržení hned fotí', r1.clipboard === 'tak v osm'
    && !files.has('blynkr-znovu.txt') && r2.done.includes('takescreenshot') && r2.clipboard === 'jasne, necham ho u dveri', [r1.clipboard, r2.clipboard, [...files]]);
  s0.srv.kill();
}

claude.close();
stripe.close();
supa.close();
fs.rmSync(SCRATCH, { recursive: true, force: true });
console.log(bad ? `\n${bad} CHYB` : '\nZnovu v pořádku');
process.exit(bad ? 1 : 0);
