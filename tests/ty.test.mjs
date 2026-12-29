// Hra „Ty, nebo blynkr?“ (/ty): druhé odpovědi, podepsané uložení, odkaz, výsledky a stropy. Claude je napodobenina, všechny věty jsou vymyšlené.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGames, answersFrom, answersOf, nameFrom, validGame, samplesOfGame, TY, tyRequest } from '../lib/ty.mjs';
import { ZPRAVY } from '../public/ty-zpravy.js';

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLAUDE = 4296; const PORT = 4297; const OFF = 4298;
let bad = 0;
const ok = (name, good, got) => { if (!good) bad += 1; console.log(good ? 'ok   ' : 'CHYBA', name, good ? '' : JSON.stringify(got)?.slice(0, 700)); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------- hra ----------
const o = ['jj kdy', 'jo mami', 's nicim, jsem nudnej', 'Dobrý den, v sobotu nemůžu.', 'ne']; const a = ['mozna kam', 'neboj jim', 'to se nech prekvapit', 'Dobrý den, bohužel mi to nevyjde.', 'jo'];
{
  ok('hra: pět zpráv a každá jiná', ZPRAVY.length === 5 && new Set(ZPRAVY.map((z) => z.id)).size === 5 && same(TY.schema.required, ['jaky', ...ZPRAVY.map((z) => z.id)]));
  ok('hra: bere jen všech pět odpovědí, zkrátí je a srovná mezery', answersFrom(o.slice(0, 4)) === null && answersFrom(['a', '', 'c', 'd', 'e']) === null && answersFrom('x') === null && answersFrom([' a\n b ', 'b', 'c', 'd', 'e'.repeat(300)])[0] === 'a b' && answersFrom(['a', 'b', 'c', 'd', 'e'.repeat(300)])[4].length === 120);
  const data = Object.fromEntries(ZPRAVY.map((z, i) => [z.id, a[i]]));
  ok('hra: opsaná nebo chybějící odpověď neprojde', same(answersOf(data, o), a) && answersOf({ ...data, k: 'JJ kdy!' }, o) === null && answersOf({ ...data, m: '' }, o) === null && answersOf(null, o) === null);
  ok('hra: AI dostane zprávy i s tím, kdo je píše', tyRequest(o).includes('k) Kámoš, 18:04: „cus jdes dneska ven“ → odepsal(a): „jj kdy“'));
  ok('hra: jméno bez značek a adres, háčky a emoji zůstanou', nameFrom(' <b>Bětka</b> 🐸 ') === 'bBětkab 🐸' && nameFrom('http://zlo.cz/x?y') === 'httpzlo.czxy' && [...nameFrom('a'.repeat(50))].length === 16 && nameFrom('<>') === '');
  const disk = new Map(); const files = { put: async (n, b) => { disk.set(n, b); }, get: async (n) => disk.get(n) || null, remove: async (l) => l.forEach((n) => disk.delete(n)), list: async (d) => [...new Set([...disk.keys()].filter((n) => n.startsWith(`${d}/`)).map((n) => n.split('/').slice(0, d.split('/').length + 1).join('/')))].map((name) => ({ name })) };
  const g = createGames({ files, secret: 'tajne', log() {}, crypto }); const g2 = createGames({ files, secret: 'tajne', log() {}, crypto });
  const deal = g.deal(o, a);
  ok('hra: bez uložení po ní na serveru nic nezůstane', disk.size === 0 && deal.sw.length === 5);
  const bez = await Promise.all([g.save({ ...deal, a: ['x', 'y', 'z', 'w', 'v'], jmeno: 'Kuba' }), g.save({ ...deal, sw: deal.sw.map((x) => !x), jmeno: 'Kuba' }), g.save({ ...deal, podpis: 'x', jmeno: 'Kuba' }), g.save({ ...deal, jmeno: '<>' }), g.save({})]);
  ok('hra: podvržený text, jiné pořadí, cizí podpis ani prázdné jméno se neuloží', bez.every((x) => x === null) && disk.size === 0, bez);
  const made = await g.save({ ...deal, jmeno: 'Kuba' });
  ok('hra: uloží se pod krátkým číslem a najde ji i jiný běh serveru', validGame(made.id) && made.id.length === 9 && (await g2.open(made.id)).jmeno === 'Kuba' && (await g2.open('aaaaaa0a2')) === null && (await g2.open('../../etc')) === null, made);
  await Promise.all(Array.from({ length: 6 }, (_, i) => g.result(made.id, [1, 0, i % 2, 1, 0])));
  ok('hra: výsledky šesti lidí naráz se nepřepíšou', same([(await g.open(made.id)).hralo, (await g.open(made.id)).trefy], [6, [6, 0, 3, 6, 0]]) && JSON.parse(disk.values().next().value).hralo === 6, await g.open(made.id));
  ok('hra: nesmyslný výsledek se nepočítá', (await g.result(made.id, [1])) === null && (await g.result('zzzzzz0a2', [1, 1, 1, 1, 1])) === null);
  await g.purge(Date.now() + 40 * 86400e3); const jeste = disk.size; await g.purge(Date.now() + 47 * 86400e3);
  ok('hra: po měsíci a půl se smaže, dřív ne', jeste === 1 && disk.size === 0, [jeste, disk.size]);
  ok('hra: odpovědi jdou vzít jako vzory', same(samplesOfGame(o)[3], { na: ZPRAVY[3].text, t: o[3], k: 'prace', kde: 'odpoved' }));
}

// ---------- celý server ----------
const seen = []; let next = {}; let fail = null;
const claude = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; });
  req.on('end', async () => {
    const body = JSON.parse(b); const props = body.output_config?.format?.schema?.properties || {};
    const typ = props.jaky ? 'hra' : props.messages ? 'prepis' : props.tah ? 'odpoved' : props.appka ? 'profil' : 'jine';
    const said = body.messages.flatMap((m) => (typeof m.content === 'string' ? [m.content] : m.content.filter((c) => c.type === 'text').map((c) => c.text))).join('\n');
    seen.push({ typ, said, model: body.model });
    if (fail) { res.writeHead(fail, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'nejde' } })); }
    const x = typeof next.odpoved === 'function' ? next.odpoved(said) : next.odpoved;
    const text = JSON.stringify(typ === 'hra' ? { jaky: 'krátce', ...Object.fromEntries(ZPRAVY.map((z, i) => [z.id, (next.hra || a)[i]])) }
      : typ === 'prepis' ? { kind: 'chat', app: 'tinder', title: 'Klára', messages: [], names: [], private: false, ...next.prepis }
        : typ === 'profil' ? { kdo: 'Klára', appka: 'Tinder', veci: [], ...next.profil } : typ === 'odpoved' ? { co: 'rande', last: '', lang: 'cs', draft: '', o: 'nová shoda, nic k ní', tah: 'prvni', a: 'ahoj', b: 'cau', c: 'a', problem: '', ...x } : { style: 's', navrhy: '', gender: 'nejasne', reakce: {} });
    const message = { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, y) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...y })}\n\n`);
    ev('message_start', { message }); ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (let i = 0; i < text.length; i += 40) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } });
    ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { input_tokens: 10, output_tokens: 20 } }); ev('message_stop', {}); res.end();
  });
}).listen(CLAUDE);
const servers = []; const dirs = []; let logs = '';
async function start(port, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ty-')); dirs.push(dir);
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: APP, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), CODEPSAT_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test-nic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`, CODEPSAT_WARM: '0', CODEPSAT_MODEL: 'claude-sonnet-5-6', CODEPSAT_SECRET: 'tajne-na-test', CODEPSAT_FREE: '50', CODEPSAT_KLID: '99999999', ...env } });
  servers.push(srv); srv.stdout.on('data', (c) => { logs += c; }); srv.stderr.on('data', (c) => { logs += c; });
  for (let i = 0; i < 80; i += 1) { try { await fetch(`http://127.0.0.1:${port}/api/status`); return dir; } catch { await wait(80); } }
  throw new Error(`server ${port} nenaběhl: ${logs.slice(-600)}`);
}
const end = (code) => { for (const s of servers) s.kill(); claude.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); process.exit(code); };
process.on('uncaughtException', (e) => { console.log('PÁD TESTU', e.message, logs.slice(-900)); end(1); });
process.on('unhandledRejection', (e) => { console.log('PÁD TESTU', e?.message, logs.slice(-900)); end(1); });
await Promise.all([start(PORT, { CODEPSAT_TY_PER_IP: '4' }), start(OFF, { CODEPSAT_TY: '0' })]);
const url = (p, port = PORT) => `http://127.0.0.1:${port}${p}`;
const post = async (p, body, port) => { const r = await fetch(url(p, port), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
// hra přes server
const hra = await post('/api/ty', { odpovedi: o });
ok('hra: AI odepíše na všech pět', hra.status === 200 && same(hra.a, a) && hra.podpis && seen.filter((s) => s.typ === 'hra').length === 1, hra);
const ven = await post('/api/ty/ulozit', { ...hra, jmeno: 'Bětka "><script>' });
const stranka = await (await fetch(url(`/ty/${ven.id}`))).text();
ok('hra: odkaz má v náhledu jméno a do stránky se nic cizího nedostane', ven.url.endsWith(`/ty/${ven.id}`) && /<title>Bětka script, nebo blynkr\?<\/title>/.test(stranka) && !/<script>/.test(stranka) && /content="\{&quot;id&quot;/.test(stranka), stranka.slice(0, 900));
ok('hra: stránka bez hry i s neznámým číslem funguje', /name="hra" content=""/.test(await (await fetch(url('/ty'))).text()) && /name="hra" content="neni"/.test(await (await fetch(url('/ty/abcdef0a2'))).text()));
const v1 = await post(`/api/ty/${ven.id}/konec`, { trefy: [1, 1, 0, 0, 1] });
ok('hra: výsledek se přičte', v1.hralo === 1 && same(v1.trefy, [1, 1, 0, 0, 1]) && (await (await fetch(url(`/api/ty/${ven.id}`))).json()).hralo === 1);
ok('hra: podvržená odpověď se neuloží a bez pěti odpovědí se nezačne', (await post('/api/ty/ulozit', { ...hra, a: o, jmeno: 'x' })).status === 400 && (await post('/api/ty', { odpovedi: ['a'] })).status === 400);
fail = 529; const nejde = await post('/api/ty', { odpovedi: o }); fail = null;
ok('hra: když AI nejde, řekne to', nejde.status === 503 && nejde.code === 'chyba', nejde);
next.hra = [...o]; const opsane = await post('/api/ty', { odpovedi: o }); delete next.hra;
ok('hra: opsané odpovědi zkusí jednou znovu a pak to vzdá', opsane.status === 503 && seen.filter((s) => s.typ === 'hra').length >= 4, opsane);
await post('/api/ty', { odpovedi: o });
ok('hra: strop z jedné sítě', (await post('/api/ty', { odpovedi: o })).status === 429);
ok('hra: jde vypnout', (await post('/api/ty', { odpovedi: o }, OFF)).status === 503);
ok('v logu není nic z toho, co kdo napsal', !/nudnej|prekvapit|Bětka/.test(logs), logs.match(/.*(nudnej|prekvapit|Bětka).*/)?.[0]);

console.log(bad ? `\nneshod ${bad}` : '\nVšechno sedí');
end(bad ? 1 : 0);
