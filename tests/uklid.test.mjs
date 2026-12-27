// Úklid zkušebních zkratek z čísel na /admin: koho vezme, co nechá být, záloha a vrácení. Zvlášť nad soubory a nad napodobeninou Supabase.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { database, disk, supabase, trouble } from './supabase-mock.mjs';

let bad = 0;
const ok = (name, good, got) => { if (!good) bad += 1; console.log(good ? 'ok   ' : 'CHYBA', name, good ? '' : JSON.stringify(got)?.slice(0, 900)); };
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEYS = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'];
for (const k of KEYS) delete process.env[k];
const { createPhones } = await import('../lib/phones.mjs');
const { createPictures } = await import('../lib/pictures.mjs');
const { createCleanup } = await import('../lib/uklid.mjs');
const { createData } = await import('../lib/data.mjs');

const id = (c) => c.repeat(64);
const [T1, T2, R1, R2, R3, R4, N0] = ['1', '2', 'a', 'b', 'c', 'd', 'e'].map(id);
const at = (t) => new Date(t).toISOString();
const DEVICE = 'zařízení: iPhone 16 Pro\n';
const picture = { type: 'image/jpeg', data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), Buffer.alloc(60, 7)]).toString('base64') };

/** Dvě zkušební zkratky, čtyři skutečné a jedna, která nikdy neodpověděla. */
async function fill({ phones, pictures }) {
  const phone = (key, created, used, replies, more = {}) => phones.set(key, { created_at: at(created), last_used_at: at(used), replies, free_used: Math.min(5, replies), learn: true, ...more });
  await phone(T1, '2026-12-19T08:00:00Z', '2026-12-19T09:00:00Z', 6, { style: { popis: 'píše krátce', zpravy: [{ k: 'kamarad', t: 'jo' }] }, tone: 'short' });
  await phone(R1, '2026-12-19T10:00:00Z', '2026-12-26T18:00:00Z', 10);
  await phone(T2, '2026-12-20T08:00:00Z', '2026-12-23T10:00:00Z', 5, { invited_by: R1 });
  await phone(R2, '2026-12-23T09:00:00Z', '2026-12-23T22:30:00Z', 4, { invited_by: T1 });
  await phone(R3, '2026-12-21T09:00:00Z', '2026-12-22T09:00:00Z', 7, { plus_until: at(Date.now() + 86400e3) });
  await phone(R4, '2026-12-24T09:00:00Z', '2026-12-25T09:00:00Z', 2, { learn: false });
  await phone(N0, '2026-12-19T08:00:00Z', '2026-12-19T09:00:00Z', 0);
  const chat = async (key, when, text, more) => phones.chats.add({ phone: key, created_at: at(when), app: 'whatsapp', kind: 'chat', whom: 'kamarad', chat: text, reply: 'jo', outcome: 'sent', prompt: 'v1', ...more });
  await chat(R1, '2026-12-19T10:10:00Z', 'protějšek: jdes ven'); await chat(R1, '2026-12-19T10:20:00Z', 'protějšek: a kam'); await chat(R1, '2026-12-19T10:30:00Z', 'protějšek: dobre');
  await chat(T1, '2026-12-19T08:10:00Z', 'protějšek: zkouska jedna', { info: { situace: 'otázka', navrh: 1 } }); await chat(T1, '2026-12-19T08:20:00Z', 'protějšek: zkouska dva', { sent: 'jo', outcome: 'own' });
  const shot = await chat(T2, '2026-12-23T10:00:00Z', 'protějšek: zkouska tri');
  await pictures.save(shot, picture);
  await chat(R2, '2026-12-23T21:00:00Z', `${DEVICE}protějšek: uz jsi doma`); await chat(R2, '2026-12-23T22:30:00Z', 'protějšek: tak pis');
  const last = await chat(R1, '2026-12-26T18:00:00Z', `${DEVICE}protějšek: dorazil jsi`, { prompt: 'v2', outcome: 'edited' });
  await pictures.save(last, picture);
  await phones.stats.add('2026-12-19', { odpoved: 12, ms: 24000, n_x: 12, v_kamarad: 12, ts6_in: 1200, web: 5, zkouska: 9, chyba: 1 });
  await phones.stats.add('2026-12-20', { odpoved: 4, ms: 8000 });
  await phones.stats.add('2026-12-23', { odpoved: 3, ms: 3000, snimky: 3 });
  await phones.stats.add('2026-12-25', { odpoved: 2, ms: 2000 });
  return { shot, last };
}
const counters = async (phones) => Object.fromEntries((await phones.stats.summary(4000, 5)).dny.map(({ d, k, n }) => [`${d} ${k}`, Number(n)]).sort());
/** Všechno o jedné zkratce bez čísel řádků, ty se po vrácení změní. */
const whole = async (phones, key) => {
  const row = await phones.get(key);
  const chats = (await phones.chats.recent(key, 1000)).map(({ id: _, ...c }) => ({ ...c, created_at: at(c.created_at) })).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const times = Object.fromEntries(['created_at', 'last_used_at', 'plus_until'].filter((k) => row?.[k]).map((k) => [k, at(row[k])]));
  return JSON.stringify([row && { ...row, ...times }, chats]);
};

async function check(where, renew) {
  await renew();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uklid-'));
  const logs = [];
  const log = (x) => logs.push(x);
  const phones = await createPhones({ dataDir });
  const pictures = createPictures({ dataDir, log });
  const data = createData({ phones, pictures, secret: 'x'.repeat(32) });
  const cleanup = createCleanup({ phones, pictures, tag: data.tag, log });
  const { shot, last } = await fill({ phones, pictures });
  const everyone = [T1, T2, R1, R2, R3, R4, N0];
  const before = {}; for (const k of everyone) before[k] = await whole(phones, k);
  const numbers = await counters(phones);

  const o = await cleanup.overview();
  ok(`${where}: zkušební jsou jen dvě bez zařízení, které od 24. 12. nikdo nepoužil`, o.test.n === 2 && o.test.replies === 11 && o.test.from === '2026-12-19' && o.test.to === '2026-12-23' && o.done === null, o);
  ok(`${where}: v seznamu lidí jsou čtyři skuteční od naposledy použité, i ten bez učení a ten, kdo platí`, o.people.map((x) => x.person).join() === [R1, R4, R2, R3].map(data.tag).join() && o.people[0].id === last.id && o.people[1].id === null && o.people[0].device === 'iPhone 16 Pro' && o.people[1].device === null && o.people[3].pays && !o.people[0].pays && o.people[0].replies === 10, o.people);
  ok(`${where}: ven nejde otisk zkratky ani text`, !/(.)\1{40}|zkouska|jdes ven/.test(JSON.stringify(o)));

  const no = await cleanup.clean(3);
  ok(`${where}: když počet nesedí s tím, co člověk viděl, nic se nesmaže`, no.changed && no.n === 2 && await whole(phones, T1) === before[T1] && (await pictures.backup.list()).length === 0, no);

  const [one, two] = await Promise.all([cleanup.clean(2), cleanup.clean(2)]);
  ok(`${where}: úklid smaže obě a dvojí klepnutí nic neudělá dvakrát`, one.n === 2 && one.replies === 11 && one.failed === 0 && two.changed && two.n === 0, [one, two]);
  ok(`${where}: zkušební zkratky i jejich konverzace jsou pryč`, (await phones.get(T1)) === null && (await phones.get(T2)) === null && (await phones.chats.recent(T1, 9)).length === 0 && (await phones.chats.recent(T2, 9)).length === 0);
  const same = []; for (const k of [R1, R3, R4, N0]) if (await whole(phones, k) !== before[k]) same.push(k[0]);
  ok(`${where}: na skutečné lidi se nesáhlo`, !same.length && await whole(phones, R2) === before[R2].replace(`"invited_by":"${T1}"`, '"invited_by":null'), same);
  ok(`${where}: zmizel jen snímek ke zkoušce`, (await pictures.open(shot)) === null && Boolean(await pictures.open(last)));
  const now = await counters(phones);
  const want = { '2026-12-19 odpoved': 6, '2026-12-19 ms': 12000, '2026-12-19 n_x': 6, '2026-12-19 v_kamarad': 6, '2026-12-19 ts6_in': 600, '2026-12-19 web': 5, '2026-12-19 zkouska': 9, '2026-12-19 chyba': 1, '2026-12-20 odpoved': 0, '2026-12-20 ms': 0, '2026-12-23 odpoved': 2, '2026-12-23 ms': 2000, '2026-12-23 snimky': 3, '2026-12-25 odpoved': 2, '2026-12-25 ms': 2000 };
  ok(`${where}: z každého dne se odečtou jen zkušební odpovědi, rychlost a cena se zmenší s nimi, návštěvy ne`, Object.entries(want).every(([k, n]) => (now[k] || 0) === n), now);
  const o2 = await cleanup.overview();
  ok(`${where}: přehled pak říká, že je uklizeno, a nabídne vrácení`, o2.test.n === 0 && o2.people.length === 4 && o2.done?.n === 2 && o2.done.name === one.name, o2);
  ok(`${where}: záznam v logu je bez otisků`, logs.some((x) => /uklizeno 2 zkušebních/.test(x)) && !logs.some((x) => /(.)\1{40}/.test(x)), logs);

  ok(`${where}: vrátit jde jen to, co je v záloze`, (await cleanup.restore('../jmena')) === null && (await cleanup.restore('uklid-2020-01-01T00-00-00')) === null && (await cleanup.restore(undefined)) === null);
  const back = await cleanup.restore(one.name);
  const wrong = []; for (const k of everyone) if (await whole(phones, k) !== before[k]) wrong.push([k[0], await whole(phones, k), before[k]]);
  ok(`${where}: vrácení vrátí obě zkratky i s konverzacemi, nastavením a pozvánkami`, back?.n === 2 && !wrong.length, [back, wrong]);
  const again = await counters(phones);
  ok(`${where}: …a čísla jsou přesně jako předtím`, Object.entries(numbers).every(([k, n]) => again[k] === n) && Object.keys(again).length === Object.keys(numbers).length, again);
  ok(`${where}: …podruhé už to vrátit nejde`, (await cleanup.restore(one.name)) === null && (await cleanup.overview()).done === null && (await cleanup.overview()).test.n === 2);

  await pictures.backup.save('uklid-2020-01-01T00-00-00', { telefony: [] });
  await pictures.purge('2020-01-01T00:00:00Z');
  ok(`${where}: záloha se po měsíci smaže sama, čerstvá zůstane`, (await pictures.backup.list()).join() === one.name, await pictures.backup.list());

  const v = await data.versions();
  ok(`${where}: jak sedí která verze AI`, v.length === 2 && v[0].version === 'v2' && v[0].known === 1 && v[0].sent === 0 && v[1].known === 8 && v[1].sent === 7, v);
  return { phones, pictures, cleanup, before, numbers };
}

await check('soubory', () => {});

const db = await database(path.join(APP, 'supabase/schema.sql'));
const { server } = supabase(db, 4239);
Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:4239', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
const empty = async () => { await db.exec('delete from public.codepsat_phones; delete from public.codepsat_dny;'); disk.all.clear(); disk.bucket = null; };
const x = await check('Supabase', empty);

// ---- když něco nejde ----
trouble.only = /storage/; trouble.fail = true;
const lost = await x.cleanup.clean(2).then(() => null, (e) => e.message);
trouble.only = null; trouble.fail = false;
ok('výpadek úložiště: bez zálohy se nic nesmaže', /503/.test(lost || '') && await whole(x.phones, T1) === x.before[T1] && await whole(x.phones, T2) === x.before[T2], lost);
trouble.only = new RegExp(`codepsat_phones\\?id=eq\\.${T2}`); trouble.fail = true;
const part = await x.cleanup.clean(2);
trouble.only = null; trouble.fail = false;
const numbers = await counters(x.phones);
ok('když se jedna nesmaže, zůstane celá a odečtou se jen odpovědi té druhé', part.n === 1 && part.failed === 1 && (await x.phones.get(T1)) === null && await whole(x.phones, T2) === x.before[T2] && numbers['2026-12-19 odpoved'] === 6 && numbers['2026-12-20 odpoved'] === 4, [part, numbers]);
ok('…a vrátit jde jen ta smazaná', (await x.cleanup.restore(part.name))?.n === 1 && await whole(x.phones, T1) === x.before[T1] && (await counters(x.phones))['2026-12-19 odpoved'] === 12);

// ---- přes web ----
await empty();
{
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uklid-web-'));
  await fill({ phones: x.phones, pictures: createPictures({ dataDir, log: () => {} }) });
  const PW = 'dlouhe-heslo-na-test';
  const PORT = 4240;
  const srv = spawn('node', ['server.mjs'], { cwd: APP, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, CODEPSAT_DATA_DIR: dataDir, ANTHROPIC_API_KEY: 'sk-test', CODEPSAT_WARM: '0', CODEPSAT_SECRET: 's'.repeat(40), CODEPSAT_ADMIN_PASSWORD: PW }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; srv.stdout.on('data', (c) => { out += c; }); srv.stderr.on('data', (c) => { out += c; });
  const base = `http://127.0.0.1:${PORT}/api/admin`;
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/status`)).ok) break; } catch { /* startuje */ } await new Promise((r) => setTimeout(r, 100)); }
  const post = (p, body, cookie) => fetch(`${base}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const closed = await Promise.all([fetch(`${base}/lide`), post('uklid', { n: 2 }), post('uklid/zpet', { name: 'uklid-2026-12-27T00-00-00' })]);
  ok('web: bez přihlášení nejde lidi vidět, uklidit ani vrátit', closed.every((r) => r.status === 401) && (await x.phones.get(T1)) !== null, closed.map((r) => r.status));
  const cookie = (await post('login', { password: PW })).headers.get('set-cookie')?.split(';')[0];
  const see = async () => (await fetch(`${base}/lide`, { headers: { cookie } })).json();
  const all = async () => (await fetch(`${base}?days=90`, { headers: { cookie } })).json();
  const l = await see(); const a = await all();
  ok('web: lidé, zkušební zkratky i verze AI', l.people?.length === 4 && l.test.n === 2 && l.versions.length === 2 && a.people.celkem === 6 && a.replies === 21, [l, a.people, a.replies, out.slice(-300)]);
  const off = await post('uklid', { n: 7 }, cookie);
  ok('web: nesedící počet vrátí 409', off.status === 409 && (await off.json()).n === 2, off.status);
  const did = await post('uklid', { n: 2 }, cookie); const r = await did.json();
  const b = await all();
  ok('web: po úklidu sedí i velká čísla', did.status === 200 && r.n === 2 && b.people.celkem === 4 && b.replies === 10 && b.path.find((p) => p.id === 'prvni').n === 4 && b.speed === Math.round(16000 / 10), [r, b.people, b.replies, b.speed]);
  const undo = await post('uklid/zpet', { name: r.name }, cookie); const c = await all();
  ok('web: vrácení', undo.status === 200 && c.people.celkem === 6 && c.replies === 21 && (await post('uklid/zpet', { name: r.name }, cookie)).status === 404, [undo.status, c.people]);
  srv.kill();
}
server.close();
console.log(bad ? `\nneshod ${bad}` : '\nvšechno sedí');
process.exit(bad ? 1 : 0);
