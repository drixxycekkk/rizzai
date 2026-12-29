// Cíle: o co uživateli v chatu jde (lib/cile.mjs). Claude i Stripe jsou napodobeniny, všechny věty i jména jsou vymyšlené.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { goalIn, setGoal, dropGoal, goalsFor, goalLines, goalOf, goalsOnly, goalsView, kindList, LONGEST } from '../lib/cile.mjs';
import { writeGoal, writeRow, dropCil, goalRows, claimed, peopleGoals, recentPeople, linesOf, peopleView, hasNamesake } from '../lib/zapisnik.mjs';
import { requestParts, replyRequest, BOOK } from '../lib/prompt.mjs';
import { widen, tidyReply } from '../lib/ai.mjs';
import { chatScreen } from './obrazovka.mjs';

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLAUDE = 4311; const STRIPE = 4312; const PORT = 4313;
let bad = 0;
const ok = (name, good, got) => { if (!good) bad += 1; console.log(good ? 'ok   ' : 'CHYBA', name, good ? '' : JSON.stringify(got)?.slice(0, 700)); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const L = (text) => ({ from: 'them', text }); const P = (text) => ({ from: 'me', text });
const NOW = new Date('2026-12-29T12:00:00Z');

// ---------- cíl napsaný rovnou v chatu ----------
{
  const co = (t) => goalIn(t)?.co;
  ok('pole: „cíl …“ je cíl, ať je napsaný jakkoli', ['cil domluvit rande', 'Cíl: domluvit rande', 'cíl – domluvit rande', 'můj cíl domluvit rande', 'CIL  domluvit   rande', 'účel: domluvit rande', 'cíl je domluvit rande'].every((t) => co(t) === 'domluvit rande'), co('cíl je domluvit rande'));
  ok('pole: obyčejná zpráva cíl není', ['cílová rovinka', 'cíl je jasnej', 'cíl byl vyhrat', 'jo cil mam', 'cilem je vyhrat', 'cíl', '', null, 'na zastavce', 'pozvi ho na pivo'].every((t) => goalIn(t) === null), ['cíl je jasnej', 'cíl byl vyhrat'].map(goalIn));
  ok('pole: „cíl zruš“ ho zruší', ['cíl zruš', 'cil nic', 'Cíl: žádný', 'cíl smaž.'].every((t) => co(t) === ''));
  ok('dlouhý cíl se zkrátí na celá slova', co(`cíl ${'prodat kurz '.repeat(40)}`).length <= LONGEST && /kurz$|prodat$/.test(co(`cíl ${'prodat kurz '.repeat(40)}`)));
}

// ---------- druhy chatů a vlastní situace ----------
{
  let s = setGoal({ text: 'styl' }, { k: 'obchod', co: ' prodat   kurz ' }, NOW);
  s = setGoal(s, { k: 'obchod', co: 'prodat kolo' }, NOW);
  ok('na druh chatu je jeden cíl, nový ho nahradí a zbytek stylu zůstane', s.cile.length === 1 && s.cile[0].co === 'prodat kolo' && s.text === 'styl', s);
  s = setGoal(s, { kdyz: 'Když se někdo ptá na kurz.', co: 'prodat ho' }, NOW);
  ok('vlastní situace se uloží bez „když“', s.cile[1].kdyz === 'se někdo ptá na kurz', s);
  ok('nesmysl se neuloží', setGoal(s, { k: 'nic', co: 'x' }) === null && setGoal(s, { co: 'x' }) === null && setGoal(s, { k: 'rande', co: '  ' }) === null && setGoal(s, { k: '__proto__', co: 'x' }) === null);
  const g = goalsFor(s.cile, [{ row: { id: 'r1', cil: 'domluvit rande' }, who: 'klar.ka (Instagram)' }]);
  ok('pro AI: lidé bez čísla, pak situace, pak druhy chatů', same(goalLines(g), ['- klar.ka (Instagram): domluvit rande', '#1 když se někdo ptá na kurz: prodat ho', '#2 zákazníci, kupující a všechno kolem prodeje: prodat kolo']), goalLines(g));
  ok('když AI člověka nepojmenovala a napsala číslo, platí číslo', goalOf(g, { nr: 2, row: { id: 'r1', cil: 'x' }, whom: 'obchod' }).co === 'prodat kolo');
  ok('platí cíl u člověka, pak podle čísla, pak podle druhu chatu', goalOf(g, { nr: 2, row: { id: 'r1', cil: 'x' }, named: true, whom: 'obchod' }).row === 'r1' && goalOf(g, { nr: 0, row: { id: 'r1', cil: 'x' }, whom: 'obchod' }).row === 'r1' && goalOf(g, { nr: 1, whom: 'obchod' }).co === 'prodat ho' && goalOf(g, { nr: 0, whom: 'obchod' }).co === 'prodat kolo' && goalOf(g, { nr: 0, whom: 'rande' }) === null && goalOf(g, { nr: 9, whom: null }) === null);
  ok('jde smazat, a bez učení zůstanou jen cíle', dropGoal(s, s.cile[0].id).cile.length === 1 && same(Object.keys(goalsOnly(s)), ['cile']) && goalsOnly({ text: 'x' }) === null && goalsOnly(null) === null);
  ok('nastavení: lidé nahoře, u situace je vidět, kdy platí', same(goalsView(s, [{ id: 'r1', komu: 'Klára', co: 'x' }]).map((x) => x.komu), ['Klára', 'Když se někdo ptá na kurz', 'Zákazníci']) && kindList().length === 6);
}

// ---------- cíl u člověka v zápisníku ----------
{
  const klara = { who: 'Klára, klar.ka', app: 'instagram', messages: [P('ahoj'), L('dneska jsem spadla z kola primo pred skolou')] };
  let l = writeGoal([], klara, 'domluvit rande', NOW);
  ok('nový člověk dostane řádek i bez poznámek', l.length === 1 && l[0].cil === 'domluvit rande' && l[0].veci.length === 0 && l[0].kde[0].konec.length > 10, l);
  ok('nahoře není jméno a nikdo známý to není: není ke komu', writeGoal([], { who: '', app: 'instagram', messages: [L('jj')] }, 'x', NOW) === null);
  ok('poznámky pro AI kvůli cíli nevzniknou ani se nic neukáže v seznamu lidí', linesOf(l, NOW).length === 0 && peopleView(l, NOW).length === 0);
  ok('AI ho pozná podle uživatelského jména i jména', same(goalRows(l, NOW).map((x) => x.who), ['klar.ka nebo Klára (Instagram, v chatu „dneska jsem spadla z kola“)']), goalRows(l, NOW));
  l = writeRow(l, { ...klara, messages: [...klara.messages, P('ty jo'), L('v patek mam zkousku z fyziky')] }, [{ co: 'má zkoušku z fyziky', kdy: 'plati', den: '' }], NOW);
  ok('poznámky z chatu cíl nesmažou', l.length === 1 && l[0].cil === 'domluvit rande' && l[0].veci.length === 1, l);
  l = writeRow(l, { ...klara, messages: [L('jj'), P('ok')] }, [], NOW);
  ok('ani když už není co zapsat', l.length === 1 && l[0].cil === 'domluvit rande', l);
  ok('změní se a zruší', writeGoal(l, klara, 'získat číslo', NOW)[0].cil === 'získat číslo' && !('cil' in writeGoal(l, klara, '', NOW)[0]) && !('cil' in dropCil(l, l[0].id)[0]));
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `x${i}`, kde: [{ app: 'whatsapp', kdo: `Člověk ${String.fromCharCode(97 + (i % 26))}${i}`, konec: '' }], veci: [{ co: `má psa číslo ${i}` }], at: NOW.toISOString(), ...(i > 54 && { cil: 'x' }) }));
  ok('kdo má cíl, ze zápisníku nevypadne', writeGoal(many, klara, 'a', NOW).filter((r) => r.cil).length === 6);

  const tinder = writeGoal([], { who: 'Klára', app: 'tinder', messages: [L('prave jsem se vratila z fjordu')] }, 'domluvit rande', NOW);
  ok('seznamka: jméno i poslední zpráva, ať AI jmenovkyni pozná', goalRows(tinder, NOW)[0].who === 'Klára (Seznamka, v chatu „prave jsem se vratila z“)', goalRows(tinder, NOW));
  ok('jmenovkyně v novém chatu to není', claimed(tinder, 'Klára, Tinder', [P('ahoj'), L('ahoj, ja jsem Klara')]) === null);
  ok('ona je to, když je její zpráva vidět, nebo když je vidět jen konec delšího chatu', claimed(tinder, 'Klára, Tinder', [L('prave jsem se vratila z fjordu'), P('jake to bylo')])?.row?.cil === 'domluvit rande' && claimed(tinder, 'Klára, Tinder', [L('a'), P('b'), L('c'), P('d')])?.row?.cil === 'domluvit rande');
  const beze = writeGoal([], { who: 'Klára', app: 'tinder', messages: [L('jj')] }, 'domluvit rande', NOW);
  ok('dokud o ní nic nevíme, stačí jméno a appka', claimed(beze, 'Klára, Tinder', [L('jj')])?.row?.cil === 'domluvit rande' && claimed(beze, 'Petra, Tinder', [L('jj')]) === null);
  const bracha = writeGoal([], { who: 'Brácha', app: 'messenger', messages: [L('ty jsi zacal')] }, 'usmířit se', NOW);
  ok('Brácha je jen jeden v každé appce', claimed(bracha, 'Brácha, Aktivní teď, Messenger', [P('tak co'), L('nic')])?.row?.cil === 'usmířit se');
  ok('jméno navíc u někoho, kdo v zápisníku není, nic neznamená', !hasNamesake(l, 'Marta, WhatsApp') && hasNamesake(l, 'Klára, Tinder') && hasNamesake(l, 'Klárka, WhatsApp'));

  const chats = [{ id: 9, who: 'Klára, klar.ka', app: 'instagram', whom: 'rande', messages: klara.messages }, { id: 8, who: 'Ondra', app: 'whatsapp', whom: 'kamarad', messages: [] }, { id: 7, who: 'Ondra', app: 'whatsapp', whom: null, messages: [] }, { id: 6, who: null, app: 'sms', messages: [] }, { id: 5, who: 'Týna', app: 'tinder', whom: 'rande', messages: [] }];
  ok('nastavení: komu jde cíl zadat, každý jednou a bez toho, kdo už ho má', same(recentPeople(chats, l), [{ chat: 8, komu: 'Ondra', kde: 'WhatsApp', k: 'kamarad' }, { chat: 5, komu: 'Týna', kde: 'Seznamka', k: 'rande' }]), recentPeople(chats, l));
  const dve = recentPeople([{ id: 3, who: 'Klára', app: 'tinder', whom: 'rande', messages: [L('prave jsem se vratila z fjordu a spim')] }, { id: 2, who: 'Klára', app: 'tinder', whom: 'rande', messages: [L('jj'), P('ok')] }, { id: 1, who: 'Mamka', app: 'jina', messages: [L('kup chleba')] }], writeGoal([], { who: 'Mamka', app: 'whatsapp', messages: [] }, 'uklidnit', NOW));
  ok('nastavení: dvě Kláry rozliší, co která napsala, a mamka je jen jedna, i když čtení jednou nepoznalo appku', same(dve.map((x) => [x.komu, x.kde]), [['Klára', 'Seznamka, „prave jsem se vratila z…“'], ['Klára', 'Seznamka, „jj“']]), dve);
  ok('nastavení: a bez cíle taky jen jednou, i s appkou', same(recentPeople([{ id: 2, who: 'Jan Dub', app: 'jina', messages: [] }, { id: 1, who: 'Jan Dub', app: 'whatsapp', messages: [] }], []), [{ chat: 1, komu: 'Jan Dub', kde: 'WhatsApp', k: null }]));
  ok('nastavení: lidé s cílem', same(peopleGoals(l, NOW), [{ id: l[0].id, komu: 'Klára', kde: 'Instagram', clovek: true, co: 'domluvit rande' }]), peopleGoals(l, NOW));
}

// ---------- co dostane a vrátí AI ----------
{
  const r = requestParts({ goals: ['#1 rodina: uklidnit'], now: NOW });
  ok('zadání: cíle jsou za snímkem a pravidla v systémové části', r.after.includes('Cíle, které si uživatel nastavil:\n#1 rodina: uklidnit') && !r.before && !r.book && /# Cíle/.test(BOOK) && /Nejnižší cenu z cíle nenapiš nikdy/.test(BOOK));
  ok('zadání: bez cílů o nich není ani slovo', !/[Cc]íl/.test(requestParts({ now: NOW }).after));
  ok('další návrh z textu dostane jen ten, který platí, i s pravidly', /jde o tohle: „uklidnit“\.\nCíl říká/.test(replyRequest({ mine: true, goal: 'uklidnit' })));
  const w = (x) => widen({ co: 'rande', last: '', lang: 'cs', draft: '', tah: 'reakce', a: 'jo', b: 'ne', c: 'a', problem: '', ...x });
  const v = [w({ o: '#2 ptá se na cenu' }), w({ o: '[Klára, klar.ka, Instagram] píše, že je doma' }), w({ o: 'ptá se', b: '[Marta, WhatsApp] #1 ahoj, šlo by to?', c: 'b' }), w({ o: '#1 [Klára] zdraví' }), w({ o: 'v 7 #1 hit' })];
  ok('rozbor: číslo cíle i jméno se poznají a do situace nepatří', same(v.map((x) => [x.cil || 0, x.kdo || '', x.situace]), [[2, '', 'ptá se na cenu'], [0, 'Klára, klar.ka, Instagram', 'píše, že je doma'], [1, 'Marta, WhatsApp', 'ptá se'], [1, 'Klára', 'zdraví'], [0, '', 'v 7 #1 hit']]), v);
  ok('do zprávy se číslo ani závorka nedostane', v[2].reply === 'ahoj, šlo by to?' && tidyReply('#1 promiň mami') === 'promiň mami' && tidyReply('[Mamka] #2: neboj') === 'neboj' && tidyReply('#blynkr je top') === '#blynkr je top' && tidyReply('jsem #1') === 'jsem #1');
  const d = w({ draft: 'cíl získat číslo', o: 'x' });
  ok('cíl v poli není rozepsaná zpráva', d.zadal === true && d.novy === 'získat číslo' && d.rozepsano === '' && !('zadal' in w({ draft: 'na zastavce', o: 'x' })));
}

// ---------- celý server ----------
const seen = []; let next = {}; let fail = null;
const claude = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; });
  req.on('end', async () => {
    const body = JSON.parse(b); const props = body.output_config?.format?.schema?.properties || {};
    const typ = props.messages ? 'prepis' : props.tah ? 'odpoved' : props.veci ? 'zapis' : props.reply ? 'text' : 'jine';
    const system = body.system.map((x) => x.text).join('\n');
    const said = body.messages.flatMap((m) => (typeof m.content === 'string' ? [m.content] : m.content.filter((c) => c.type === 'text').map((c) => c.text))).join('\n');
    seen.push({ typ, said, system, model: body.model });
    if (fail) { res.writeHead(fail, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'nejde' } })); }
    const x = typeof next.odpoved === 'function' ? next.odpoved(said) : next.odpoved;
    const text = JSON.stringify(typ === 'prepis' ? { kind: 'chat', app: 'tinder', title: 'Klára', messages: [], names: [], private: false, ...next.prepis }
        : typ === 'zapis' ? { veci: [] } : typ === 'text' ? { za_uzivatele: '', reply: 'a co treba kino?' } : typ === 'odpoved' ? { co: 'rande', last: '', lang: 'cs', draft: '', o: 'nová shoda, nic k ní', tah: 'prvni', a: 'ahoj', b: 'cau', c: 'a', problem: '', ...x } : { style: 's', navrhy: '', gender: 'nejasne', reakce: {} });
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cile-')); dirs.push(dir);
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: APP, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), CODEPSAT_DATA_DIR: dir, ANTHROPIC_API_KEY: 'sk-test-nic', ANTHROPIC_BASE_URL: `http://127.0.0.1:${CLAUDE}`, CODEPSAT_WARM: '0', CODEPSAT_MODEL: 'claude-sonnet-5-6', CODEPSAT_SECRET: 'tajne-na-test', CODEPSAT_FREE: '50', CODEPSAT_KLID: '99999999', STRIPE_SECRET_KEY: 'sk_test_nic', STRIPE_PRICE: 'price_test', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_API_BASE: `http://127.0.0.1:${STRIPE}`, ...env } });
  servers.push(srv); srv.stdout.on('data', (c) => { logs += c; }); srv.stderr.on('data', (c) => { logs += c; });
  for (let i = 0; i < 80; i += 1) { try { await fetch(`http://127.0.0.1:${port}/api/status`); return dir; } catch { await wait(80); } }
  throw new Error(`server ${port} nenaběhl: ${logs.slice(-600)}`);
}
const end = (code) => { for (const s of servers) s.kill(); claude.close(); stripe.close(); for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); process.exit(code); };
process.on('uncaughtException', (e) => { console.log('PÁD TESTU', e.message, logs.slice(-900)); end(1); });
process.on('unhandledRejection', (e) => { console.log('PÁD TESTU', e?.message, logs.slice(-900)); end(1); });
const DIR = await start(PORT);
const url = (p, port = PORT) => `http://127.0.0.1:${port}${p}`;
const post = async (p, body, port) => { const r = await fetch(url(p, port), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const ID = 'c'.repeat(8) + '-1111-4111-8111-' + 'd'.repeat(12);
let shot = 0;
/** Podržení na obrazovce. Každá je jiná, ať to server nebere jako tu samou. */
const hold = async (x, name = `obrazovka ${shot}`) => {
  next = { ...next, ...x }; shot += 1; const od = seen.length;
  const r = await fetch(url('/api/reply'), { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-id': ID, 'x-codepsat-verze': '4' }, body: chatScreen(Array.from({ length: 1 + (shot % 6) }, (_, i) => `radek ${shot * 7 + i} neco`), { name }) });
  const j = await r.json(); await wait(260);
  return { ...j, zadani: seen.slice(od).filter((s) => ['odpoved', 'text'].includes(s.typ)).map((s) => s.said), system: seen.slice(od).find((s) => s.typ === 'odpoved')?.system || '' };
};

const { t } = await (await fetch(url('/api/link'), { method: 'POST', headers: { 'x-codepsat-id': ID } })).json();
const chat = (app, title, texts) => ({ kind: 'chat', app, title, names: [], messages: texts.map(([s, text]) => ({ side: s === 'P' ? 'vpravo' : 'vlevo', from: s === 'P' ? 'me' : 'them', text })) });
const saved = async (n) => { for (let i = 0; i < 40 && (logs.match(/uložený přepis/g) || []).length < n; i += 1) await wait(50); };
const ucet = () => post('/api/account', { t });

// první chat: pak jde v nastavení vybrat
const KLARA = [['P', 'co delas kdyz zrovna nespis'], ['L', 'hraju na bici a sousedi me nenavidi']];
await hold({ odpoved: { co: 'rande', last: 'P: co delas kdyz zrovna nespis\nL: hraju na bici a sousedi me nenavidi', o: 'hraje na bicí', tah: 'vtip', a: 'a uz ti klepou na zed?', b: 'kdy mi zahrajes?' }, prepis: chat('instagram', 'Klára, klar.ka', KLARA) }, 'Klára');
await saved(1);
const u1 = await ucet();
ok('nastavení: poslední člověk a druhy chatů', same(u1.cile, { moje: [], lide: [{ chat: u1.cile?.lide?.[0]?.chat, komu: 'Klára', kde: 'Instagram', k: 'rande' }], druhy: kindList() }), u1.cile);
const c1 = await post('/api/cil', { t, chat: u1.cile.lide[0].chat, co: '  domluvit   rande ' });
ok('cíl u člověka se uloží a z nabídky zmizí', c1.status === 200 && same(c1.cile.moje.map((m) => [m.komu, m.kde, m.co]), [['Klára', 'Instagram', 'domluvit rande']]) && c1.cile.lide.length === 0, c1);
const h1 = await hold({ odpoved: { co: 'rande', last: 'L: hraju na bici a sousedi me nenavidi\nP: a uz ti klepou na zed?\nL: v sobotu nic nemam', o: '[Klára, klar.ka, Instagram] v sobotu nemá nic', tah: 'reakce', a: 'tak pojd ven', b: 'tak pojd v sobotu ven' }, prepis: chat('instagram', 'Klára, klar.ka', [...KLARA, ['P', 'a uz ti klepou na zed?'], ['L', 'v sobotu nic nemam']]) }, 'Klára');
ok('AI cíl dostane hned u další odpovědi, i s pravidly', h1.zadani.length === 1 && /^- klar\.ka nebo Klára \(Instagram, v chatu „[^“]+“\): domluvit rande$/m.test(h1.zadani[0]) && /# Cíle/.test(h1.system) && h1.reply === 'tak pojd ven', h1);
await saved(2);

// jmenovkyně: AI se splete, kód to pozná a zeptá se znovu bez lidí
const h2 = await hold({ odpoved: (said) => (/klar\.ka/.test(said) ? { co: 'prace', last: 'L: Ahoj, chybí mi dvě faktury', o: '[Klára Účetní, WhatsApp] chybí jí faktury', a: 'zajdeme na kafe?', b: '' } : { co: 'prace', last: 'L: Ahoj, chybí mi dvě faktury', o: 'chybí jí faktury', a: 'ahoj, ktere to jsou?', b: '' }), prepis: chat('whatsapp', 'Klára Účetní', [['L', 'Ahoj, chybí mi dvě faktury']]) }, 'Účetní');
ok('cíl jiné Kláry se do chatu nedostane', h2.reply === 'ahoj, ktere to jsou?' && h2.zadani.length === 2 && !h2.zadani[1].includes('klar.ka'), h2);
await saved(3);

// druh chatu a vlastní situace
await post('/api/cil', { t, k: 'obchod', co: 'prodat kurz za 4 990 Kč' });
const c2 = await post('/api/cil', { t, kdyz: 'Když mě někdo zve do podcastu', co: 'jít jen tam, kde proplatí cestu' });
ok('druh chatu i vlastní situace', same(c2.cile.moje.map((m) => m.komu), ['Klára', 'Když mě někdo zve do podcastu', 'Zákazníci']), c2.cile);
const h3 = await hold({ odpoved: { co: 'obchod', last: 'L: kolik stoji ten kurz?', o: '#2 ptá se na cenu', tah: 'odpovez', a: 'ahoj, stojí 4 990 Kč', b: '#2 stojí 4 990 Kč, co točíš?', c: 'b' }, prepis: chat('instagram', 'Nela, nela.zv', [['L', 'kolik stoji ten kurz?']]) }, 'Nela');
ok('cena z cíle projde a číslo cíle v odpovědi není', h3.reply === 'stojí 4 990 Kč, co točíš?' && h3.zadani[0].includes('#1 když mě někdo zve do podcastu: jít jen tam, kde proplatí cestu\n#2 zákazníci, kupující a všechno kolem prodeje: prodat kurz za 4 990 Kč'), h3);
await saved(4);

// cíl napsaný rovnou do pole
const TYNA = [['P', 'muj pes umi jen jeden trik'], ['L', 'jaky, aportovat rohliky?']];
const h4 = await hold({ odpoved: { co: 'rande', last: 'P: muj pes umi jen jeden trik\nL: jaky, aportovat rohliky?', draft: 'cil ziskat cislo', o: 'směje se psovi', tah: 'vtip', a: 'ignorovat me', b: 'ukazka jen pres telefon, das cislo?', c: 'b' }, prepis: chat('instagram', 'Týna, tyna.hr', TYNA) }, 'Týna');
ok('„cíl …“ v poli: přijde odpověď a oznámení řekne, že ho má', h4.reply === 'ukazka jen pres telefon, das cislo?' && h4.title === 'Cíl mám · vlož místo textu v poli', h4);
await saved(5); await wait(80);
ok('a uloží se k tomu člověku', (await ucet()).cile.moje.some((m) => m.komu === 'Týna' && m.co === 'ziskat cislo'), (await ucet()).cile.moje);
const h5 = await hold({ odpoved: { co: 'rande', last: 'L: jaky, aportovat rohliky?', draft: 'cíl zruš', o: 'ptá se', tah: 'vtip', a: 'jo a vraci je oslintany', b: 'ne' }, prepis: chat('instagram', 'Týna, tyna.hr', TYNA) }, 'Týna');
await saved(6); await wait(80);
ok('„cíl zruš“ ho zruší', h5.title === 'Cíl zrušený · vlož místo textu v poli' && !(await ucet()).cile.moje.some((m) => m.komu === 'Týna'), h5);
ok('do dat se uloží, o co šlo', fs.readdirSync(DIR, { recursive: true }).filter((f) => /\.jsonl?$/.test(f)).some((f) => /"cil":\s*"ziskat cislo"/.test(fs.readFileSync(path.join(DIR, f), 'utf8'))));

// druhé podržení ve stejném chatu: třetí nápad se píše z textu a cíl dostane taky
{
  const radky = ['v sobotu nic nemam', 'asi budu doma'];
  const drz = async () => { const od = seen.length; const r = await fetch(url('/api/reply'), { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-codepsat-id': ID, 'x-codepsat-verze': '4' }, body: chatScreen(radky, { name: 'Nela' }) }); const j = await r.json(); await wait(150); return { ...j, nove: seen.slice(od).filter((s) => ['odpoved', 'text'].includes(s.typ)) }; };
  next = { odpoved: { co: 'obchod', last: 'L: v sobotu nic nemam\nL: asi budu doma', o: '#2 je doma', tah: 'reakce', a: 'super', b: 'tak se stav' }, prepis: chat('instagram', 'Nela, nela.zv', [['L', 'v sobotu nic nemam'], ['L', 'asi budu doma']]) };
  await drz(); const b = await drz(); const c = await drz();
  ok('další podržení: druhý nápad hned, třetí z textu a s cílem', b.reply === 'tak se stav' && b.nove.length === 0 && c.nove.length === 1 && /Uživateli v tomhle chatu jde o tohle: „prodat kurz za 4 990 Kč“/.test(c.nove[0].said), [b.reply, c.reply, c.nove.map((x) => x.said.slice(0, 900))]);
}

// úprava, chyby a mazání
const klara = (await ucet()).cile.moje.find((m) => m.komu === 'Klára');
ok('cíl u člověka i u druhu jde přepsat', (await post('/api/cil', { t, id: klara.id, co: 'získat číslo' })).cile.moje.find((m) => m.komu === 'Klára').co === 'získat číslo' && (await post('/api/cil', { t, id: c2.cile.moje[2].id, co: 'prodat kolo' })).cile.moje.find((m) => m.k === 'obchod').co === 'prodat kolo');
ok('nesmysly neprojdou', (await post('/api/cil', { t, co: 'x' })).status === 400 && (await post('/api/cil', { t, k: 'nic', co: 'x' })).status === 400 && (await post('/api/cil', { t, k: 'rande', co: '  ' })).status === 400 && (await post('/api/cil', { t: 'cizi', k: 'rande', co: 'x' })).status === 400 && (await post('/api/cil', { t, chat: 999999, co: 'x' })).status === 404);
await hold({ odpoved: { co: 'kamarad', last: 'L: tak jak?', o: 'ptá se', tah: 'reakce', a: 'dobry', b: 'jde to' }, prepis: chat('whatsapp', 'Radim', Array.from({ length: 19 }, (_, i) => [i % 2 ? 'P' : 'L', `zprava cislo ${i} v tomhle chatu ${'abcdefghijklmnopqrstu'[i].repeat(4)}`])) }, 'Radim');
await wait(500);
ok('učení na pozadí cíle nesmaže', same((await ucet()).cile.moje.map((m) => m.co).sort(), ['jít jen tam, kde proplatí cestu', 'prodat kolo', 'získat číslo']), (await ucet()).cile.moje);
const c3 = await post('/api/cil', { t, smazat: klara.id });
ok('cíl u člověka jde smazat a ostatní zůstanou', c3.cile.moje.length === 2 && !c3.cile.moje.some((m) => m.komu === 'Klára'), c3.cile);
await post('/api/cil', { t, chat: c3.cile.lide.find((p) => p.komu === 'Klára').chat, co: 'domluvit rande' });
const off = await post('/api/learn', { t, on: false });
ok('vypnutí učení: cíle u lidí zmizí, u druhů chatů zůstanou', same(off.cile.moje.map((m) => m.komu).sort(), ['Když mě někdo zve do podcastu', 'Zákazníci']) && off.cile.lide.length === 0, off.cile);
const h6 = await hold({ odpoved: { co: 'obchod', last: 'L: je to kolo k mani?', draft: 'cil prodat ho do patku', o: '#2 ptá se na kolo', tah: 'odpovez', a: 'jj je', b: 'jj, stav se' }, prepis: chat('messenger', 'Jirka', []) }, 'Jirka');
ok('a platí i bez učení. Co se nemá kam uložit, to oznámení neslíbí', h6.zadani[0].includes('#2 zákazníci') && !/Cíl mám/.test(h6.title), h6.title);
ok('smazání posledního cíle', (await post('/api/cil', { t, smazat: off.cile.moje[0].id })).cile.moje.length === 1);

ok('v logu není nic z toho, co si kdo napsal', !/rande"|kurz za|cislo\?|sousedi|podcast|Klára/.test(logs), logs.match(/.*(kurz za|sousedi|podcast|Klára).*/)?.[0]);

console.log(bad ? `\nneshod ${bad}` : '\nVšechno sedí');
end(bad ? 1 : 0);
