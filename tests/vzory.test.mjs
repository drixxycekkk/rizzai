// Vlastní vzory a paměť na profil. Claude i Stripe jsou napodobeniny, všechny věty jsou vymyšlené.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeSample, addSample, dropSample, hasSample, sampleFrom, samplesText, samplesView, MOST } from '../lib/vzory.mjs';
import { traces, lookOf, sameLook, fromLook } from '../lib/zapisnik.mjs';
import { requestParts } from '../lib/prompt.mjs';
import { samplesOfGame } from '../lib/ty.mjs';
import { ZPRAVY } from '../public/ty-zpravy.js';
import { chatScreen } from './obrazovka.mjs';

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLAUDE = 4291; const STRIPE = 4292; const PORT = 4293;
let bad = 0;
const ok = (name, good, got) => { if (!good) bad += 1; console.log(good ? 'ok   ' : 'CHYBA', name, good ? '' : JSON.stringify(got)?.slice(0, 700)); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// ---------- vzory ----------
{
  const row = { id: 7, chat: 's kým: Tereza\nprotějšek: jdes dneska ven?', whom: 'kamarad', reply: 'to zni dobre', outcome: 'again', info: { jmena: ['Tereza', 'Honza'] } };
  const made = sampleFrom(row, '  jo kdy,\nvem i Honzu ');
  ok('vzor z uloženého chatu: na co odpovídá, komu a bez jmen', same(made, { na: 'jdes dneska ven?', t: 'jo kdy, vem i [jméno]', k: 'kamarad', kde: 'odpoved' }), made);
  ok('vzor: prázdný chat je první zpráva, po vlastní další', sampleFrom({ chat: '', whom: 'rande' }, 'cauko').kde === 'prvni' && sampleFrom({ chat: 'já: varim pivo' }, 'prijd').kde === 'dalsi' && sampleFrom({ chat: 'já: varim pivo' }, 'prijd').na === '');
  let s = addSample({ text: 'styl' }, makeSample(made));
  s = addSample(s, makeSample({ na: 'jdes dneska ven', t: 'jj kdy', k: 'kamarad' }));
  ok('vzor: na stejnou zprávu platí jen ten poslední a zbytek stylu zůstane', s.vzory.length === 1 && s.vzory[0].t === 'jj kdy' && s.text === 'styl', s);
  s = addSample(s, makeSample({ t: 'cauko, co dobryho', k: 'rande', kde: 'prvni' }));
  ok('vzor: prázdný text nic nepřidá, neznámý vztah zmizí', addSample(s, makeSample({ t: '   ' })) === s && makeSample({ t: 'a', k: '__proto__' }).k === null);
  ok('vzor: jde smazat', !hasSample(dropSample(s, s.vzory[0].id), s.vzory[0].id) && dropSample(s, 'nic').vzory.length === 2);
  let many = {}; for (let i = 0; i < MOST + 5; i += 1) many = addSample(many, makeSample({ na: `${'abcdefghijklmnopqrstuvwxyzěščřž'[i].repeat(12)} ${i}`, t: `odpověď ${i}` }));
  ok('vzor: nejvýš dvacet čtyři, nejstarší vypadnou', many.vzory.length === MOST && many.vzory.at(-1).t === `odpověď ${MOST + 4}`, many.vzory.length);
  const t = samplesText(s);
  ok('zadání: vzory mají přednost a je u nich, na co a komu', /Mají přednost před vším ostatním/.test(t) && t.includes('- kamarádi: „jdes dneska ven“ → „jj kdy“') && t.includes('- rande, první zpráva: „cauko, co dobryho“'), t);
  ok('zadání: do práce jdou jen vzory z práce', samplesText(s, true) === '' && samplesText(addSample(s, makeSample({ na: 'pošlete mi to?', t: 'Dobrý den, ano.', k: 'prace' })), true).split('\n- ').length === 2);
  ok('zadání: vzory dostane AI i u nového člověka bez naučeného stylu', requestParts({ style: { vzory: s.vzory } }).before.includes('jj kdy') && requestParts({ style: null }).before === '');
  const rows = [
    { ...row, id: 9, outcome: null }, { ...row, id: 8, outcome: 'sent' }, row, { id: 6, chat: 'protějšek: jak bylo?', reply: 'dobry', outcome: 'own', sent: 'hrozny' }, { id: 5, chat: '', kind: 'chat', reply: 'ahoj' }, { id: 4, chat: 'protějšek: x', kind: 'email', reply: 'y' }, { id: 3, chat: 'já: tak co', reply: 'z' },
  ];
  const v = samplesView(s, rows);
  ok('nastavení: ukáže poslední návrhy, které nesedly, každou zprávu jednou a bez e-mailů', same(v.navrhy.map((n) => n.id), [9, 6, 5, 3]) && v.navrhy[1].poslal === 'hrozny' && v.navrhy[2].prvni && v.navrhy[3].moje === 'tak co', v.navrhy);
  ok('nastavení: vlastní vzory od nejnovějšího', same(v.moje.map((m) => [m.text, m.prvni]), [['cauko, co dobryho', true], ['jj kdy', false]]));
}

// ---------- náhodná shoda slov není prozrazená poznámka ----------
{
  const w = [{ id: 'w', kde: [{ app: 'whatsapp', kdo: 'Radim', konec: '' }], veci: [{ co: 'přijede pro stan v 19:00' }, { co: 'skáče padákem' }] }, { id: 'e', kde: [{ app: 'whatsapp', kdo: 'Eliška', konec: '' }], veci: [{ co: 'má premiéru, hraje strom' }, { co: 'má jednu větu, pořád ji zapomíná' }] }];
  const nevinne = ['a kdyz napisu, stane se neco?', 'jak se ti padalo z velblouda?', 'nejhorsi rande?', 'kolik zivotu ti zbyva?', 'uz treti den?'];
  ok('jedno podobné slovo nestačí', nevinne.every((t) => !traces(t, w, [])), nevinne.filter((t) => traces(t, w, [])));
  ok('…ale jisté slovo ano, i skloňované', ['jak dopadl strom?', 'a co ta premiera', 'uz ti vratim ten stan'].every((t) => traces(t, w, [])) && traces('kolik ta lama snedla?', [{ kde: [], veci: [{ co: 'krmí lamu' }] }], []) && !traces('jak je v praci?', [{ kde: [], veci: [{ co: 'prala prádlo' }] }], []));
  ok('…a u druhého nápadu, když je první podezřelý, stačí i jedno podobné', !traces('jak se ti padalo?', w, []) && traces('jak se ti padalo?', w, [], { strict: true }) && !traces('jak se mas?', w, [], { strict: true }));
  ok('co je vidět na profilu, stopa není', !traces('a ty na tom stromu bydlis?', w, [], { scene: 'Jana, Tinder: bydlí na stromě' }));
  ok('…leda by tam byl jmenovec toho, o kom poznámka je', traces('jak dopadl strom?', w, [], { scene: 'prázdný chat s Eliškou, dnes hraje strom' }));
  ok('profil: jméno, appka a co na něm je', same(lookOf('Soňa, Tinder: kaktus má židli / krmí lamu'), { name: 'sona', app: 'seznamka', co: 'kaktus má židli / krmí lamu' }) && lookOf('bez dvojtečky') === null && lookOf('Dorka, profil: leguán').app === '');
  ok('profil: stejný člověk ano, „Teta Sylva“ ani jiná appka ne', sameLook('Soňa, Tinder: kaktus', 'Soňa, Tinder: nic') && sameLook('Dorka, profil: leguán', 'Dorka, seznamka: nic') && !sameLook('Sylva, Bumble: zpívá', 'Teta Sylva, WhatsApp: nic') && !sameLook('Ela, Hinge: peče', 'Ela, WhatsApp: nic') && !sameLook('', ''));
  ok('profil: pozná, že se do cizího chatu dostal', fromLook('co sousedi, chteji pridavek?', [{ co: 'Sylva, Bumble: zpívá ve výtahu / sousedi tleskají' }]) && !fromLook('ahoj teto, mas chvilku?', [{ co: 'Sylva, Bumble: zpívá ve výtahu' }]) && !fromLook('neco', undefined));
}

const o = ['jj kdy', 'jo mami', 's nicim, jsem nudnej', 'Dobrý den, v sobotu nemůžu.', 'ne'];
ok('odpovědi ze hry jdou vzít jako vzory', same(samplesOfGame(o)[3], { na: ZPRAVY[3].text, t: o[3], k: 'prace', kde: 'odpoved' }));

// ---------- celý server ----------
const seen = []; let next = {}; let fail = null;
const claude = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; });
  req.on('end', async () => {
    const body = JSON.parse(b); const props = body.output_config?.format?.schema?.properties || {};
    const typ = props.messages ? 'prepis' : props.tah ? 'odpoved' : props.appka ? 'profil' : 'jine';
    const said = body.messages.flatMap((m) => (typeof m.content === 'string' ? [m.content] : m.content.filter((c) => c.type === 'text').map((c) => c.text))).join('\n');
    seen.push({ typ, said, model: body.model });
    if (fail) { res.writeHead(fail, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'nejde' } })); }
    const x = typeof next.odpoved === 'function' ? next.odpoved(said) : next.odpoved;
    const text = JSON.stringify(typ === 'prepis' ? { kind: 'chat', app: 'tinder', title: 'Klára', messages: [], names: [], private: false, ...next.prepis }
        : typ === 'profil' ? { kdo: 'Klára', appka: 'Tinder', veci: [], ...next.profil } : typ === 'odpoved' ? { co: 'rande', last: '', lang: 'cs', draft: '', o: 'nová shoda, nic k ní', tah: 'prvni', a: 'ahoj', b: 'cau', c: 'a', problem: '', ...x } : { style: 's', navrhy: '', gender: 'nejasne', reakce: {} });
    const message = { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, y) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...y })}\n\n`);
    ev('message_start', { message }); ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (let i = 0; i < text.length; i += 40) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } });
    ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { input_tokens: 10, output_tokens: 20 } }); ev('message_stop', {}); res.end();
  });
}).listen(CLAUDE);
const stripe = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'price_test', unit_amount: 1000, currency: 'czk', recurring: { interval: 'month' }, data: [] })); }).listen(STRIPE);
const servers = []; const dirs = []; let logs = '';
async function start(port, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vzory-')); dirs.push(dir);
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: APP, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), CODEPSAT_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test-nic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`, CODEPSAT_WARM: '0', CODEPSAT_MODEL: 'claude-sonnet-5-6', CODEPSAT_SECRET: 'tajne-na-test', CODEPSAT_FREE: '50', CODEPSAT_KLID: '99999999', STRIPE_SECRET_KEY: 'sk_test_nic', STRIPE_PRICE: 'price_test', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_API_BASE: `http://127.0.0.1:${STRIPE}`, ...env } });
  servers.push(srv); srv.stdout.on('data', (c) => { logs += c; }); srv.stderr.on('data', (c) => { logs += c; });
  for (let i = 0; i < 80; i += 1) { try { await fetch(`http://127.0.0.1:${port}/api/status`); return dir; } catch { await wait(80); } }
  throw new Error(`server ${port} nenaběhl: ${logs.slice(-600)}`);
}
const end = (code) => { for (const s of servers) s.kill(); claude.close(); stripe.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); process.exit(code); };
process.on('uncaughtException', (e) => { console.log('PÁD TESTU', e.message, logs.slice(-900)); end(1); });
process.on('unhandledRejection', (e) => { console.log('PÁD TESTU', e?.message, logs.slice(-900)); end(1); });
await start(PORT);
const url = (p, port = PORT) => `http://127.0.0.1:${port}${p}`;
const post = async (p, body, port) => { const r = await fetch(url(p, port), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const ID = 'c'.repeat(8) + '-1111-4111-8111-' + 'd'.repeat(12);
let shot = 0;
/** Podržení na obrazovce. Každá je jiná, ať to server nebere jako tu samou. */
const hold = async (x, name = `obrazovka ${shot}`) => {
  next = { ...next, ...x }; shot += 1; const od = seen.length;
  const r = await fetch(url('/api/reply'), { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-id': ID, 'x-codepsat-verze': '4' }, body: chatScreen(Array.from({ length: 1 + (shot % 6) }, (_, i) => `radek ${shot * 7 + i} neco`), { name }) });
  const j = await r.json(); await wait(260);
  return { ...j, zadani: seen.slice(od).filter((s) => s.typ === 'odpoved').map((s) => s.said) };
};

const prazdno = { prepis: { messages: [], kind: 'jine', title: '' } };
const profily = () => seen.filter((x) => x.typ === 'profil').length;
const p1 = await hold({ odpoved: { o: 'profil Kláry, kaktus má vlastní židli', a: 'a kam si sednu ja?', b: 'kolik toho ta lama snedla?' }, profil: { veci: ['kaktus má vlastní židli', 'krmí lamu'] }, ...prazdno });
ok('profil: první zpráva přijde, o jiném profilu se v zadání nemluví a co na něm je, se přečte až potom', p1.reply === 'a kam si sednu ja?' && !/Před chvílí měl uživatel/.test(p1.zadani[0]) && profily() === 1, p1);
const p2 = await hold({ odpoved: { o: 'Klára, Tinder: kaktus', a: 'jak se ten kaktus jmenuje?', b: 'uz ta lama spi?' } });
ok('prázdný chat s tím samým člověkem: AI ví, co na profilu bylo a co už navrhla', /- Klára, Tinder: kaktus má vlastní židli \/ krmí lamu \(dostal k němu návrh „a kam si sednu ja\?“\)/.test(p2.zadani[0]) && p2.zadani.length === 1 && p2.reply === 'jak se ten kaktus jmenuje?', p2);
const p3 = await hold({ odpoved: (said) => (/Před chvílí měl/.test(said) ? { co: 'rodina', o: 'Teta Klára, WhatsApp: prázdný chat', a: 'kolik toho ta lama snedla?', b: '' } : { co: 'rodina', o: 'prázdný chat s tetou', a: 'ahoj teto, mas chvilku?', b: '' }), profil: { veci: [] } });
ok('jmenovec: zpráva podle cizího profilu se nepošle a napíše se nová bez něj', p3.reply === 'ahoj teto, mas chvilku?' && p3.zadani.length === 2 && !/Před chvílí měl/.test(p3.zadani[1]), p3);
const p4 = await hold({ odpoved: { o: 'Klára, Tinder: kaktus', a: 'ahoj', b: 'cau' }, profil: { kdo: '', veci: ['x'] } });
ok('profil beze jména nebo bez věcí si nepamatuje', (p4.zadani[0].match(/^- .*Tinder: /gm) || []).length === 1, p4.zadani);
await wait(50);
{ // čerstvý telefon: o nikom neví a na obrazovce je jen jméno
  const ID2 = `${'e'.repeat(8)}-1111-4111-8111-${'f'.repeat(12)}`;
  const nova = async (o) => { next.odpoved = { o, a: `ahoj ${o.length}`, b: 'cau' }; shot += 1; const r = await fetch(url('/api/reply'), { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-id': ID2, 'x-codepsat-verze': '4' }, body: chatScreen([`radek ${shot * 7} neco`], { name: `nova ${shot}` }) }); return (await r.json()).title; };
  await nova('nová shoda s Ivou'); // první den oznámení připomíná novou verzi zkratky
  const t1 = await nova('nová shoda s Janou, nic k ní'); const t2 = await nova('nová shoda s Evou, taky nic');
  ok('když není vidět nic než jméno, oznámení poradí podržet na profilu, a jen jednou za den', /na profilu to půjde líp/.test(t1) && !/na profilu/.test(t2), [t1, t2]);
}

// vzory přes nastavení
const { t } = await (await fetch(url('/api/link'), { method: 'POST', headers: { 'x-codepsat-id': ID } })).json();
await hold({ odpoved: { co: 'kamarad', last: 'L: pujdes v patek na bowling?', o: 'zve na bowling', tah: 'anone', a: 'jo pujdu', b: 'ne nemuzu' }, prepis: { kind: 'chat', app: 'whatsapp', title: 'Radim', names: ['Radim'], messages: [{ side: 'vlevo', from: 'them', text: 'pujdes v patek na bowling?' }] } });
for (let i = 0; i < 20 && !/uložený přepis/.test(logs); i += 1) await wait(100);
const ucet = await post('/api/account', { t });
const navrh = ucet.vzory?.navrhy?.find((n) => n.na === 'pujdes v patek na bowling?');
ok('nastavení: poslední návrh jde opravit', navrh?.navrh === 'jo pujdu' && ucet.vzory.moje.length === 0, ucet.vzory);
const ulozen = await post('/api/vzor', { t, navrh: navrh.id, text: 'jen kdyz platis' });
ok('vzor se uloží k té zprávě', ulozen.status === 200 && ulozen.vzory.moje[0].text === 'jen kdyz platis' && ulozen.vzory.moje[0].na === 'pujdes v patek na bowling?', ulozen);
const po = await hold({ odpoved: { co: 'kamarad', last: 'L: a co kino?', o: 'zve do kina', tah: 'anone', a: 'jen kdyz platis', b: 'ne' } });
ok('a AI ho dostane hned u další odpovědi', po.zadani[0].includes('„pujdes v patek na bowling?“ → „jen kdyz platis“'), po.zadani);
const prvni = await post('/api/vzor', { t, text: 'cauko, co dobryho' });
ok('první zprávu jde napsat i bez návrhu', prvni.vzory.moje.some((m) => m.prvni && m.text === 'cauko, co dobryho'));
ok('cizí chat, prázdný text ani starý odkaz neprojdou', (await post('/api/vzor', { t, navrh: 999999, text: 'x' })).status === 404 && (await post('/api/vzor', { t, text: '  ' })).status === 400 && (await post('/api/vzor', { t: 'nesmysl', text: 'x' })).status === 400);
const smazany = await post('/api/vzor', { t, smazat: prvni.vzory.moje.find((m) => m.prvni).id });
ok('vzor jde smazat a ostatní zůstanou', smazany.vzory.moje.length === 1 && !smazany.vzory.moje[0].prvni, smazany);
await hold({ odpoved: { co: 'kamarad', last: 'L: tak jak?', o: 'ptá se', tah: 'reakce', a: 'dobry', b: 'jde to' }, prepis: { kind: 'chat', app: 'whatsapp', title: 'Radim', names: [], messages: Array.from({ length: 9 }, (_, i) => ({ side: i % 2 ? 'vpravo' : 'vlevo', from: i % 2 ? 'me' : 'them', text: `zprava cislo ${i} v chatu` })) } });
await wait(500);
ok('učení na pozadí vzory nesmaže', (await post('/api/account', { t })).vzory.moje[0]?.text === 'jen kdyz platis');
ok('odpovědi ze hry jdou vzít všechny naráz', (await post('/api/vzor', { t, hra: o })).vzory.moje.length === 6);
await post('/api/learn', { t, on: false });
ok('vypnutí učení smaže i vzory', same((await post('/api/account', { t })).vzory, { moje: [], navrhy: [] }));

ok('v logu není nic z toho, co kdo napsal', !/nudnej|bowling|cauko|lama/.test(logs), logs.match(/.*(nudnej|bowling|cauko|lama).*/)?.[0]);

console.log(bad ? `\nneshod ${bad}` : '\nVšechno sedí');
end(bad ? 1 : 0);
