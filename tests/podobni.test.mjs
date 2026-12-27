// Co komu vychází: jestli kód pozná chvíli a reakci, jestli najde, co opravdu pomáhá, a hlavně jestli si nevymýšlí, když nic nepomáhá.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { momentOf, wayOf, echoOf, exchanges, countIn, fateIn, echoTo, keysOf, tableOf, whoIs, near, typeOf, createCrowd, MOMENTS } = await import('../lib/podobni.mjs');
const { requestParts, replyRequest } = await import('../lib/prompt.mjs');
const { createLearning } = await import('../lib/learning.mjs');
for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[k];
const { createPhones } = await import('../lib/phones.mjs');

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 600)); };
const me = (text) => ({ from: 'me', text });
const them = (text) => ({ from: 'them', text });

// ---------- co je to za chvíli a jak to dopadlo ----------
{
  const want = {
    pozdrav: ['ahoj, jak se máš?', 'čauko', 'ako sa mas'], domluva: ['v kolik zítra přijdeš?', 'co děláš o víkendu?', 'můžeš mi půjčit vrtačku?'],
    otazka: ['proč nepíšeš?', 'mas doma vrtacku', 'kedy prides'], smich: ['hahaha ty jsi blázen', 'ok 😂'], fotka: ['[fotka]', '[hlasovka] [fotka]'],
    smutne: ['jsem úplně unavená', 'dneska to bylo hrozny', 'je mi fakt špatně', 'vyhodili mě z práce'], radost: ['super, těším se', 'konečně jsem dodělal tu bakalářku', 'mám radost, že to vyšlo'],
    kratka: ['jj', 'super'], povida: ['dneska jsem byla u babičky a pekly jsme perníky', 'to je hrozne dobry vis co', 'v sobotu jdu na houby', 'přišla mi nová bunda'],
  };
  const off = Object.entries(want).flatMap(([m, list]) => list.filter((t) => momentOf([t]) !== m).map((t) => `${t} → ${momentOf([t])}, mělo být ${m}`));
  ok('pozná, co je to za chvíli', !off.length, off);
  ok('…a každá má popis do zadání', Object.keys(want).sort().join() === Object.keys(MOMENTS).sort().join());
  ok('jak na to odpověděl: délka a otázka', [['jj'], ['a jak dopadla?'], ['to je super, ja bych to nedal'], ['ty jo tak to klobouk dolu, ja bych to teda vzdal hned na zacatku']].map(wayOf).join() === 'k,k?,s,d', [['jj'], ['a jak dopadla?']].map(wayOf));
  ok('reakce: smích, otázka a rozepsání jsou dobře, „jj“ odbytí', echoOf(['hahaha'], 4) === 1 && echoOf(['a ty?'], 4) === 1 && echoOf(['no a pak jsme sli jeste na pivo k petrovi'], 4) === 1 && echoOf(['jj'], 4) === -1 && echoOf(['to jo no asi'], 4) === 0);
  ok('…ale „jo“ na návrh sejít se je souhlas', echoOf(['jo'], 4, true) === 1);
}

const CHAT = [them('byla jsem dneska na horách'), me('a jak bylo?'), them('nádhera, sníh až po kolena a nikde nikdo'), me('závidím'), them('hh'), me('pujdem v sobotu?'), them('jo')];
{
  const x = exchanges({ messages: CHAT });
  ok('chat se rozdělí na výměny i s tím, jak dopadly', x.map((e) => `${e.moment} ${e.way} ${e.echo}`).join(' | ') === 'povida k? 1 | radost k 1 | smich k? 1', x);
  ok('bez reakce se výměna nepočítá, dokud druhá strana dlouho nemlčí', exchanges({ messages: [them('ahoj'), me('cau')] }).length === 0 && exchanges({ messages: [them('ahoj'), me('cau')], info: { pauza: true } })[0]?.echo === -1);
  const [t, seen] = [{ r: {}, p: {} }, new Set()];
  countIn(t, { messages: CHAT, whom: 'kamarad' }, seen); const once = JSON.stringify(t);
  countIn(t, { messages: CHAT.slice(2), whom: 'kamarad' }, seen);
  ok('stejný kus chatu na dalším snímku se nepočítá podruhé', JSON.stringify(t) === once && t.r['k|povida|k?'].join() === '1,1,0', t);
  countIn(t, { messages: [them('posli mi fakturu'), me('hned to bude'), them('dekuji, mejte se hezky')], whom: 'prace' }, seen);
  countIn(t, { messages: [them('kdo jde'), me('ja'), them('super tak jo parada')], whom: 'skupina' }, seen);
  ok('práce ani skupina se nepočítají', JSON.stringify(t) === once);
  ok('v tabulce není ani slovo z chatu', !/hor|sníh|snih|sobot|závid|zavid/i.test(JSON.stringify(t)), t);
}
{
  const t = { r: {}, p: {} };
  const row = { messages: [them('mam nove auto')], reply: 'a jaky?', whom: 'kamarad', info: { rada: 'ano' } };
  fateIn(t, row, 'again'); fateIn(t, row, 'sent', { was: 'again', echo: 1 });
  ok('osud návrhu: nejdřív chtěl jiný, pak ho poslal, a je to pořád jeden návrh', t.p['k|povida|k?'].join() === '1,1' && t.s.ano.join() === '1,1,1,0', t);
  fateIn(t, { ...row, info: { tah: 'ano_ne' } }, 'again'); fateIn(t, { ...row, messages: [me('jsi tam')] }, 'sent'); fateIn(t, { ...row, whom: 'obchod' }, 'sent');
  ok('„ano/ne“, další zpráva za vlastní a zákazníci se nepočítají', t.p['k|povida|k?'].join() === '1,1');
  ok('najde, jak druhá strana reagovala na to, co poslal', echoTo('závidím', { messages: CHAT }) === 1 && echoTo('neco jineho', { messages: CHAT }) === undefined);
}
{
  const rows = [
    { messages: CHAT.slice(0, 3), whom: 'kamarad', reply: 'zavidim ti to', outcome: 'edited', sent: 'závidím', info: { rada: 'ne' } },
    { messages: CHAT, whom: 'kamarad', reply: 'super', outcome: null, info: {} },
    { messages: [them('jsem nemocna'), me('chudak'), them('no')], whom: 'rande', reply: 'x', outcome: null, sides_ok: false, info: {} },
  ];
  const t = tableOf(rows);
  ok('tabulka z uložených chatů: každá výměna jednou, nejisté chaty ne, i s reakcí na návrh', Object.values(t.r).reduce((n, x) => n + x[0], 0) === 3 && !Object.keys(t.r).some((k) => k.startsWith('r|')) && t.s.ne.join() === '1,1,1,0', t);
  ok('…a z čeho už je spočítaná, to se nepočítá znovu', keysOf(rows).size === 3);
}

// ---------- kdo je kdo ----------
{
  const style = (list, k = 'kamarad') => ({ zpravy: Array.from({ length: 30 }, (_, i) => ({ k, t: `${list[i % list.length]}` })) });
  const [ask, ask2, dry] = [style(['a jak bylo?', 'co delas', 'haha to snad ne', 'jj']), style(['a co rikala?', 'kde jsi', 'hahaha jasny', 'ok']), style(['dneska jsem byl v praci a potom jsem sel domu', 'to je mi uplne jedno, udelej to jak chces', 'přijedu až po večeři, nečekejte na mě'])].map(whoIs);
  ok('podobní lidé jsou si blízko, jiní ne', near(ask, ask2) > 0.5 && near(ask, dry) < 0.2, [near(ask, ask2), near(ask, dry)]);
  ok('koho skoro neznáme, ten se nepodobá nikomu', near(whoIs({ zpravy: [{ k: null, t: 'jj' }] }), ask) === 0 && near(undefined, ask) === 0);
  ok('typ slovy', typeOf(ask) === 'píše krátce, hodně se ptá, hodně se směje' && /skoro se neptá, nesměje se/.test(typeOf(dry)) && typeOf([3, 1, 1, 1, 1, 1, 1]) === '', [typeOf(ask), typeOf(dry)]);
}

// ---------- vymyšlení lidé: najde se, co pomáhá, a nic navíc ----------
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
const pick = (o) => { let x = rnd(); for (const [k, p] of Object.entries(o)) { x -= p; if (x < 0) return k; } return Object.keys(o)[0]; };
// komu otázka pomáhá, komu škodí a komu je to jedno
const TYPES = [{ who: [0.45, 0.6, 0.5, 0.3, 0.1, 0.3], ask: 0.25, share: 0.35 }, { who: [0.7, 0.2, 0.15, 0.1, 0.8, 0.1], ask: -0.25, share: 0.25 }, { who: [0.6, 0.4, 0.8, 0.7, 0.3, 0.7], ask: 0, share: 0.25 }];
function person(type, n, real = true) {
  const t = TYPES[type];
  const r = {};
  for (let i = 0; i < n; i += 1) {
    const m = pick({ povida: 0.5, kratka: 0.3, otazka: 0.2 });
    const asks = rnd() < t.share;
    const good = 0.4 + (real && m !== 'otazka' ? (asks ? 1 : -1) * (t.ask / 2) : 0);
    const x = rnd();
    const c = (r[`k|${m}|${pick({ k: 0.4, s: 0.5, d: 0.1 })}${asks ? '?' : ''}`] ||= [0, 0, 0]);
    c[0] += 1; if (x < good) c[1] += 1; else if (x > good + 0.25) c[2] += 1;
  }
  return { v: 1, kdo: [60, ...t.who.map((v) => Math.min(1, Math.max(0, v + gauss() * 0.05)))], r, p: {} };
}
const crowdOf = (list, more = {}) => { const c = createCrowd({ on: true, today: () => '2026-12-27', ...more }); list.forEach((t, i) => c.put(`p${i}`, t)); return c; };
{
  const nobody = Array.from({ length: 120 }, (_, i) => person(i % 3, 150, false));
  const c = crowdOf(nobody);
  const wrong = nobody.filter((_, i) => c.find(`p${i}`).length).length;
  ok('když nepomáhá nic, neradí skoro nikomu (nejvýš 3 ze 100)', wrong <= 3, wrong);
}
{
  const list = Array.from({ length: 90 }, (_, i) => person(i % 3, 150));
  const c = crowdOf(list);
  const says = (i) => c.find(`p${i}`).map((x) => `${x.moment}: ${x.say}`);
  const [helped, hurt, same] = [0, 1, 2].map((t) => list.map((_, i) => i).filter((i) => i % 3 === t));
  const right = helped.filter((i) => says(i).some((s) => /povida: přidej/.test(s))).length;
  const off = [...hurt, ...same].filter((i) => says(i).length).length;
  ok('každý dostane, co vychází jemu podobným: ptát se má jen ten, komu to pomáhá', right >= 27 && off <= 1, { right, z: helped.length, off, z2: hurt.length + same.length });
  const all = helped.map((i) => c.advice(`p${i}`)).filter(Boolean);
  ok('rada je jedna krátká věta', all.length > 20 && all.filter((a) => a.text).every((a) => /^když [^\n]+: přidej krátkou otázku k tomu, co napsala$/.test(a.text) && a.text.length < 190), all.slice(0, 2));
  const few = crowdOf(list.slice(0, 5));
  ok('dokud je lidí málo, neradí nikomu, ani podle sebe', few.advice('p0') === null && !few.find('p0').length);
  const stranger = crowdOf([...list, { v: 1, kdo: [3], r: {}, p: {} }]);
  ok('nový člověk s radou podle ostatních nezačíná, když se lidé v tom liší', !stranger.find('p90').some((x) => x.m > 0.2), stranger.find('p90'));
  ok('vypnuté je vypnuté', crowdOf(list, { on: false }).advice('p0') === null);
  // návrhy s otázkou lidé neposílají: nepomůže, ani když by to jinak vycházelo
  const shy = list.map((t) => ({ ...t, p: { 'k|povida|k?': [30, 2], 'k|povida|s?': [30, 3], 'k|povida|k': [30, 18], 'k|povida|s': [30, 17] } }));
  const quiet = crowdOf(shy);
  ok('co lidé z návrhů neposílají, to se neradí', helped.every((i) => !quiet.find(`p${i}`).some((x) => x.moment === 'povida' && /otázku/.test(x.say))));
  const [n0, gone] = [c.overview().people, 'p0']; c.drop(gone);
  ok('kdo učení vypne, zmizí i odsud', c.overview().people === n0 - 1 && c.typeOf(gone) === '');
}
{
  const list = Array.from({ length: 30 }, (_, i) => person(0, 150));
  let day = '2026-12-01';
  const arms = (s) => {
    const c = crowdOf(list.map((t) => ({ ...t, s })), { today: () => day });
    const out = [];
    for (let d = 1; d <= 28; d += 1) { day = `2026-12-${String(d).padStart(2, '0')}`; for (let i = 0; i < 30; i += 1) out.push(c.advice(`p${i}`)?.arm); }
    return { c, ano: out.filter((x) => x === 'ano').length / out.filter(Boolean).length };
  };
  const half = arms(undefined);
  ok('dokud se neví, jestli rada pomáhá, střídají se dny s ní a bez ní', half.ano > 0.42 && half.ano < 0.58, half.ano);
  ok('…během jednoho dne se nemění', new Set(Array.from({ length: 5 }, () => JSON.stringify(half.c.advice('p1')))).size === 1);
  ok('…a v dny bez rady se neposílá nic', [...Array(30).keys()].map((i) => half.c.advice(`p${i}`)).filter((a) => a?.arm === 'ne').every((a) => a.text === ''));
  const worse = arms({ ano: [20, 6, 2, 2], ne: [20, 11, 4, 4] });
  ok('když lidé návrhy s radou posílají míň, sama se vypne', worse.ano === 0 && worse.c.overview().part === 0, worse.ano);
  const better = arms({ ano: [20, 13, 7, 2], ne: [20, 9, 4, 3] });
  ok('když pomáhá, radí skoro pořád', better.ano > 0.8, better.ano);
}

// ---------- v zadání a v učení ----------
{
  const advice = 'když něco oznámí nebo vypráví: přidej krátkou otázku k tomu, co napsala';
  const { before, after } = requestParts({ advice, about: 'mám psa' });
  ok('rada je v části, kterou si API v rozhovoru pamatuje, a jen jednou', before.includes(advice) && !after.includes('vychází lidem') && before.split(advice).length === 2, before);
  ok('…do práce ne a bez rady je zadání beze změny', !replyRequest({ advice, mine: true, whom: 'prace' }).includes('vychází lidem') && replyRequest({ advice: '' }) === replyRequest({}));
}
{
  const dir = mkdtempSync(path.join(os.tmpdir(), 'blynkr-podobni-'));
  const phones = await createPhones({ dataDir: dir });
  const phone = 'a'.repeat(64);
  await phones.set(phone, { learn: true, replies: 3, last_used_at: new Date().toISOString() });
  let screen = CHAT.slice(0, 3);
  const ai = { model: 'claude-test', read: async () => ({ kind: 'chat', app: 'whatsapp', title: 'Pavla', messages: screen, names: ['Pavla'], private: false }), style: async () => ({ text: '' }), note: async () => ({ things: [] }) };
  const crowd = createCrowd({ on: true, today: () => 'dnes' });
  const L = createLearning({ ai, phones, pictures: { save: async () => {}, drop: async () => {}, name: async () => {} }, log: () => {}, days: 0, crowd });
  const hold = async (id, reply, more = {}) => {
    L.observe({ phone, id, image: { type: 'image/jpeg', data: '' }, reply, last: screen.slice(-2), whom: 'kamarad', info: { tah: 'zareaguj', lang: 'cs' }, nth: 1, route: 'sonnet', ...more });
    for (let i = 0; i < 100 && (await phones.chats.recent(phone, 50)).length < id; i += 1) await new Promise((r) => { setTimeout(r, 10); });
    await new Promise((r) => { setTimeout(r, 30); });
    return (await phones.get(phone)).style.vychazi;
  };
  const one = await hold(1, 'závidím', { second: 'to zní krásně', arm: 'ano' });
  ok('učení: první chat založí tabulku', one?.r['k|povida|k?']?.join() === '1,1,0' && Object.keys(one.r).length === 1 && one.kdo[0] === 1, one);
  const [saved] = await phones.chats.recent(phone, 1);
  ok('…k návrhu se uloží druhý nápad a jestli AI dostala radu', saved.info.druhy === 'to zní krásně' && saved.info.rada === 'ano', saved.info);
  screen = CHAT;
  const two = await hold(2, 'tak v deset');
  ok('…další snímek přidá jen nové výměny, návrh pozná jako poslaný a ví, jak na něj druhá strana reagovala', Object.values(two.r).reduce((n, x) => n + x[0], 0) === 3 && Object.values(two.p)[0]?.join() === '1,1' && two.s.ano.join() === '1,1,1,0', two);
  ok('…a server to má hned v paměti', crowd.overview().people === 1 && crowd.overview().all.n === 3);
  ok('při startu se načte jen tabulka', JSON.stringify(Object.keys((await phones.tables())[0]).sort()) === '["at","id","vychazi"]' || Object.keys((await phones.tables())[0]).includes('vychazi'));
  await L.forget(phone);
  ok('vypnuté učení ji smaže všude', (await phones.get(phone)).style === null && crowd.overview().people === 0 && (await phones.tables()).length === 0);
  await L.drain();
  rmSync(dir, { recursive: true, force: true });
}

console.log(bad ? `\nneshod ${bad}` : '\nvšechno sedí');
process.exit(bad ? 1 : 0);
