// Snímky ke konverzacím a jména telefonů: napodobenina úložiště Supabase i obyčejná složka. A podle čeho se pozná zařízení.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { disk, supabase, trouble } from './supabase-mock.mjs';

let bad = 0;
const ok = (name, good, got) => { if (!good) bad += 1; console.log(good ? 'ok   ' : 'CHYBA', name, good ? '' : JSON.stringify(got)?.slice(0, 600)); };
for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[k];
const { createPictures } = await import('../lib/pictures.mjs');
const { deviceOf } = await import('../lib/device.mjs');
const A = 'a'.repeat(64); const B = 'b'.repeat(64);
const picture = (size = 60) => ({ type: 'image/jpeg', data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 200, 13, 10, 255]), Buffer.alloc(size - 10, 201)]).toString('base64') }); // i bajty, které v textu nejdou
const row = (id, day) => ({ id, created_at: `${day}T10:00:00.123456+00:00` });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check(where) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'snimky-'));
  const logs = [];
  const make = async (limit) => { const p = createPictures({ dataDir, limit, log: (x) => logs.push(x) }); await sleep(120); return p; };
  const p = await make();
  ok(`${where}: dokud nic není, žádný snímek se nenabízí`, !p.may(row(1, '2026-12-23')) && (await p.open(row(1, '2026-12-23'))) === null && p.trouble() === null);
  await p.save(row(7, '2026-12-22'), picture());
  const got = await p.open(row(7, '2026-12-22'));
  ok(`${where}: snímek se uloží a přečte beze změny`, got?.type === 'image/jpeg' && got.bytes.toString('base64') === picture().data, got);
  ok(`${where}: starší konverzace snímek mít nemůže, novější ano`, !p.may(row(1, '2026-12-21')) && p.may(row(8, '2026-12-23')));
  await p.name(A, 'Adam'); await Promise.all([p.name(B, 'Bára'), p.name(A, 'Adam K.')]);
  const again = await make();
  ok(`${where}: jména i první den přežijí restart`, again.who(A) === 'Adam K.' && again.who(B) === 'Bára' && again.who('c') === null && again.who('constructor') === null && again.may(row(7, '2026-12-22')) && !again.may(row(1, '2026-12-21')));
  await again.name(B, '');
  ok(`${where}: prázdné jméno se smaže`, again.who(B) === null && again.who(A) === 'Adam K.' && (await make()).who(B) === null);
  for (const [id, day] of [[8, '2026-12-22'], [9, '2026-12-23'], [10, '2026-12-23'], [11, '2026-12-23'], [12, '2026-12-24']]) await p.save(row(id, day), picture());
  await p.drop([row(9, '2026-12-23'), row(99, '2026-12-23')]);
  ok(`${where}: smaže se jen to, co má`, !(await p.open(row(9, '2026-12-23'))) && Boolean(await p.open(row(10, '2026-12-23'))));
  await p.purge('2026-12-23T00:00:00Z');
  ok(`${where}: po roce zmizí jen staré dny`, !(await p.open(row(7, '2026-12-22'))) && !(await p.open(row(8, '2026-12-22'))) && Boolean(await p.open(row(11, '2026-12-23'))) && !p.may(row(8, '2026-12-22')) && p.may(row(11, '2026-12-23')));
  // došlo místo: vejdou se 4 snímky po 60 bajtech (limit 250), pátý smaže nejstarší
  const small = await make(250);
  await small.save(row(13, '2026-12-24'), picture());
  await small.save(row(100, '2026-12-24'), picture());
  const left = []; for (const [id, day] of [[10, '2026-12-23'], [11, '2026-12-23'], [12, '2026-12-24'], [13, '2026-12-24'], [100, '2026-12-24']]) if (await small.open(row(id, day))) left.push(id);
  ok(`${where}: když dojde místo, smažou se nejstarší snímky a jména zůstanou`, left.join() === '11,12,13,100' && small.who(A) === 'Adam K.' && logs.some((x) => /došlo místo/.test(x)), [left, logs]);
}

await check('složka');
const { seen, server } = supabase(null, 4238);
Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:4238', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' });
await check('Supabase');
ok('Supabase: složka se založí sama, uzavřená, a nový klíč jde jen do hlavičky apikey', disk.bucket?.public === false && disk.bucket.id === 'snimky' && seen.length > 20 && seen.every((x) => x.apikey === 'sb_secret_test' && !x.auth), [disk.bucket, seen.at(-1)]);
disk.bearer = true;
const p = createPictures({ dataDir: '/nikde', log: () => {} });
await p.save(row(1, '2026-12-25'), picture());
ok('Supabase: kdyby úložiště chtělo klíč i v Authorization, pošle se tam taky', Boolean(await p.open(row(1, '2026-12-25'))) && seen.at(-1).auth === 'Bearer sb_secret_test', seen.at(-1));
trouble.fail = true;
const lost = await p.save(row(2, '2026-12-25'), picture()).then(() => false, () => true);
const refused = await p.name(A, 'Někdo jiný').then(() => false, () => true);
const kept = await p.drop([row(1, '2026-12-25')]).then(() => false, () => true);
ok('výpadek: řekne si o něm, jméno nechá staré a netvrdí, že něco smazal', lost && refused && kept && /503/.test(p.trouble()) && p.who(A) === 'Adam K.', [p.trouble(), p.who(A)]);
trouble.fail = false;
await p.save(row(2, '2026-12-25'), picture());
ok('…a po něm jede dál', p.trouble() === null && Boolean(await p.open(row(2, '2026-12-25'))) && Boolean(await p.open(row(1, '2026-12-25'))));
// smazání neznámého jména zbytečně nezapisuje; smazání před načtením (nebo po výpadku při startu) počká na load a jméno smaže
const putsBefore = seen.filter((x) => x.method === 'POST' && x.path.endsWith('/jmena.json')).length;
await p.name('c'.repeat(64), '');
const putsAfter = seen.filter((x) => x.method === 'POST' && x.path.endsWith('/jmena.json')).length;
ok('Supabase: mazání neexistujícího jména neukládá jmena.json znovu', putsAfter === putsBefore, [putsBefore, putsAfter]);
trouble.fail = true;
const p2 = createPictures({ dataDir: '/nikde', log: () => {} });
await sleep(50);
trouble.fail = false;
const wasNull = p2.who(A) === null;
await p2.name(A, '');
ok('Supabase: po výpadku při startu smazání jména načte jmena.json a jméno vymaže', wasNull && p2.who(A) === null && !/Adam/.test(disk.all.get('jmena.json')?.bytes.toString() || ''), [wasNull, disk.all.get('jmena.json')?.bytes.toString()]);
server.close();

// ---------- zařízení ----------
const darwin = (v) => `Zkratky/3700 CFNetwork/3860.100.1 Darwin/${v}`;
const size = (w, h) => ({ w: 800, h: Math.round((h / w) * 800) });
const cases = [
  [darwin('25.6.0'), size(1206, 2622), 'asi iPhone 16 Pro, 17 nebo 17 Pro, iOS 26.6'], [darwin('24.5.0'), size(1179, 2556), 'asi iPhone 15, 16 nebo 14 Pro, iOS 18.5'],
  [darwin('26.1.0'), size(1260, 2736), 'asi iPhone Air, iOS 27.1'], [darwin('25.0.0'), size(1170, 2532), 'asi iPhone 11, 12, 13, 14 nebo 16e, iOS 26.0'],
  [darwin('24.0.0'), size(750, 1334), 'asi iPhone SE nebo 8, iOS 18.0'], [darwin('25.1.0'), { w: 800, h: 600 }, 'iPhone nebo iPad, iOS 26.1'], ['node', null, 'iPhone nebo iPad'], ['', null, 'iPhone nebo iPad'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', null, 'web, iPhone'], ['Mozilla/5.0 (Windows NT 10.0)', null, 'web, Windows'], ['Mozilla/5.0 (X11; Linux)', null, 'web'],
];
const wrong = cases.map(([ua, screen, want]) => [want, deviceOf(ua, screen)]).filter(([want, was]) => want !== was);
ok('zařízení se pozná podle tvaru obrazovky a verze systému', !wrong.length, wrong);

console.log(bad ? `\n${bad} CHYB` : '\nSnímky v pořádku');
process.exit(bad ? 1 : 0);
