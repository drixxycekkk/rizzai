// Přepnutí na model, který přemýšlí vždycky (Sonnet 5.6), a záloha na Sonnet 5.5. Claude API je tu napodobenina, která se drží
// dokumentace: co nový model odmítne (400), že před odpovědí pošle blok s přemýšlením, že JSON chodí po celých polích,
// že občas nedodrží tvar a že seznam utne po první položce, když položka končí volným textem.
import http from 'node:http';

const PORT = 4184;
process.env.ANTHROPIC_API_KEY = 'sk-test-nic';
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${PORT}`;
delete process.env.ANTHROPIC_AUTH_TOKEN;

const { createAI, wholeEnd, warmNow, widen, tidyReply, tidyMail, sameLast } = await import('../lib/ai.mjs');
const { REPLY, REPLY_TEXT, REPLY_MINE, READ, BOOK, laterShape, textTurns, MOVES, WHOM } = await import('../lib/prompt.mjs');
const { shortly } = await import('./tvar.mjs');

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 700)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NEW = 'claude-sonnet-5-6'; const OLD = 'claude-sonnet-5-5'; const HAIKU = 'claude-haiku-5-5';

ok('písmeno z azbuky uvnitř českého slova se přepíše, slovo celé v azbuce zůstane', tidyReply('po\u0441\u043bu ti to') === 'poslu ti to' && tidyReply('Snese\u0161? b\u0435res') === 'Sneseš? beres'
  && tidyReply('ok, \u043f\u0440\u0438\u0432\u0435\u0442') === 'ok, \u043f\u0440\u0438\u0432\u0435\u0442' && tidyMail('Dobr\u00fd den,\n\nd\u0435kuji') === 'Dobrý den,\n\ndekuji', [tidyReply('po\u0441\u043bu ti to'), tidyMail('d\u0435kuji')]);

{
  const one = (text, from = 'them') => [{ from, text }]; const long = 'super a do kolika tam muzes zustat, my se vratime asi az po jedenacty';
  ok('stejná poslední zpráva se pozná, i když ji čtení pokaždé zkrátí jinde', sameLast(one(long), one('super a do kolika tam muzes zustat, my se…')) && sameLast(one('super a do kolika tam muzes…'), one('super a do kolika tam muzes zustat, my se…'))
    && !sameLast(one('super a do kolika tam muzes zustat'), one(long)) && !sameLast(one('a kde…'), one('a kde bydlis?')) && !sameLast(one(long), one('super a do kolika tam muzes…', 'me')) && !sameLast(one(long), one('uz jste na ceste nebo jeste doma…')));
}

// ---------- napodobenina ----------
let scene = {}; // co je „na snímku“ a jak se který model zachová
const seen = []; const warm = [];
const taskOf = (p) => (p.veci ? 'note' : p.za_uzivatele ? 'text' : p.kdo ? 'mine' : p.names ? 'read' : p.last ? 'reply' : p.style ? 'style' : 'try');
const answers = {
  // konec chatu je text: řádek na bublinu, na začátku strana
  reply: () => shortly({ vztah: 'kamarad', ...scene, last: scene.last.map((m) => `${m.side === 'vpravo' ? 'P' : 'L'}: ${m.text}`).join('\n') }),
  text: () => ({ za_uzivatele: 'nic', reply: scene.second }),
  mine: () => ({ kdo: 'ja', reply: scene.second }),
  read: () => ({ kind: 'chat', app: 'instagram', messages: scene.last, names: [], private: false }),
  try: () => ({ reply: scene.reply }),
  note: () => ({ veci: scene.veci, dukaz: scene.dukaz, stejny: scene.stejny }),
  style: () => ({ style: 'Píšeš krátce.', navrhy: '', reakce: { vtip: 'rýpneš si' }, gender: 'muz' }),
};
/** Hodnoty v pořadí podle schématu. Nový model seznam, jehož položka končí volným textem, utne po první položce. */
const shaped = (schema, data, cut) => Object.fromEntries(Object.keys(schema.properties).map((k) => {
  const s = schema.properties[k]; const v = data[k] ?? '';
  if (s.type !== 'array' || !Array.isArray(v)) return [k, v];
  const keys = Object.keys(s.items.properties || {});
  const loose = keys.length && !s.items.properties[keys.at(-1)].enum;
  return [k, (cut && loose ? v.slice(0, 1) : v).map((x) => Object.fromEntries(keys.map((n) => [n, x[n]])))];
}));
const server = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const body = JSON.parse(raw);
  if (req.url.startsWith('/rozbite')) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'takhle zahřívat nejde' } })); }
  const newer = body.model === NEW;
  const task = taskOf(body.output_config.format.schema.properties);
  const entry = { task, model: body.model, body, beta: req.headers['anthropic-beta'] || '', closed: false };
  res.on('close', () => { entry.closed = !res.writableEnded; });
  const fail = (status, type, message) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type, message } })); };
  const ev = (type, x) => { if (!res.destroyed) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`); };
  const end = (stop, more = {}) => { ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null, ...more }, usage: { input_tokens: 5000, output_tokens: 80, ...(scene.mysli ? { output_tokens_details: { thinking_tokens: scene.mysli.shift() ?? 0 } } : {}) } }); ev('message_stop', {}); res.end(); };
  const open = () => { res.writeHead(200, { 'content-type': 'text/event-stream' }); ev('message_start', { message: { id: 'msg_x', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 1 } } }); };
  if (body.max_tokens === 1) { warm.push(entry); open(); return end('max_tokens'); }
  seen.push(entry);
  if (!/^claude-(sonnet|haiku|opus|fable)-\d+-\d+$/.test(body.model)) return fail(404, 'not_found_error', `model: ${body.model}`);
  const off = body.thinking?.type;
  if (newer && off && off !== 'adaptive') return fail(400, 'invalid_request_error', `"thinking.type.${off}" is not supported for this model. Use "thinking.type.adaptive"`);
  if (body.model === OLD && off === 'disabled') return fail(400, 'invalid_request_error', '"thinking.type.disabled" is not supported for this model.');
  if (body.model === HAIKU && off === 'between_tools') return fail(400, 'invalid_request_error', '"thinking.type.between_tools" is not supported for this model.');
  if (newer && ['temperature', 'top_p', 'top_k'].some((k) => k in body)) return fail(400, 'invalid_request_error', 'sampling');
  const how = (newer ? scene.neu : body.model === OLD ? scene.alt : scene.haiku) || 'ok';
  if (how === '400') return fail(400, 'invalid_request_error', 'takhle ne');
  if (how === '403') return fail(403, 'permission_error', 'k tomuhle modelu nemáš přístup');
  if (how === '529') return fail(529, 'overloaded_error', 'Overloaded');
  open();
  let index = 0;
  if (newer) { // přemýšlení je ve výchozím nastavení prázdné, jen s podpisem
    ev('content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } });
    if (how === 'premysli') { await sleep(scene.ms); if (res.destroyed) return undefined; }
    ev('content_block_delta', { index, delta: { type: 'signature_delta', signature: 'podpis' } });
    ev('content_block_stop', { index }); index += 1;
  }
  if (how === 'limit') return end('max_tokens');
  if (how === 'odmitl') return end('refusal', { stop_details: { type: 'refusal', category: 'general_harms', explanation: null } });
  const data = shaped(body.output_config.format.schema, answers[task](), newer);
  const pieces = Object.entries(data).map(([k, v], i) => `${i ? ', ' : '{'}${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const say = (list) => { ev('content_block_start', { index, content_block: { type: 'text', text: '' } }); for (const t of list) ev('content_block_delta', { index, delta: { type: 'text_delta', text: t } }); };
  if (how === 'tvar') { say(pieces.slice(0, 3)); ev('content_block_stop', { index }); return end('schema_enforcement_failed', { stop_details: null }); }
  if (how === 'dvakrat') { say(pieces.slice(0, 2)); ev('content_block_stop', { index }); index += 1; } // nedopsaný JSON, pak znovu celý
  if (how === 'zasek') { say(pieces.slice(0, 2)); await sleep(scene.ms); return res.end(); }
  const till = scene.po || 4; // kolik polí stihne napsat, než se zasekne
  if (how === 'pomalu') { say(pieces.slice(0, till)); await sleep(scene.ms); if (res.destroyed) return undefined; for (const t of [...pieces.slice(till), '}']) ev('content_block_delta', { index, delta: { type: 'text_delta', text: t } }); ev('content_block_stop', { index }); return end('end_turn'); }
  say([...pieces, '}']);
  ev('content_block_stop', { index });
  return end('end_turn');
}).listen(PORT);

async function brain(env) {
  for (const k of ['MODEL', 'SMART', 'EFFORT', 'THINK', 'READER', 'WAIT', 'DVE_KOLA']) delete process.env[`CODEPSAT_${k}`];
  Object.assign(process.env, { CODEPSAT_WARM: '0', CODEPSAT_SLOW: '600', ...env });
  const notes = []; const paid = [];
  const logs = [];
  const ai = await createAI({ onSpare: (t) => notes.push(t), onUsage: (u, model) => paid.push([model, u?.output_tokens]), log: (t) => logs.push(t) });
  return { ai, notes, paid, logs };
}
const L = (...t) => t.map((x) => (x.startsWith('>') ? { side: 'vpravo', from: 'me', text: x.slice(1) } : { side: 'vlevo', from: 'them', text: x }));
const CHAT = L('cau', '>no nazdar', 'co vecer', 'jdem nekam?');
const image = { type: 'image/png', data: 'AAAA' };
/** Jedno podržení: co se vrátilo, co odešlo do API a jak dlouho to trvalo. */
async function hold(ai, s, more = {}, opts) {
  scene = { last: CHAT, reply: 'jo, kam?', second: 'tak v kolik', ms: 60000, ...s };
  const from = seen.length; const t = Date.now();
  const out = await ai.reply({ image, tone: null, style: null, shown: [], about: null, ...more }, opts).catch((e) => ({ error: e.code, message: e.message }));
  const ms = Date.now() - t;
  return { out, ms, asked: seen.slice(from) };
}
const isNew = (b) => !('thinking' in b) && b.output_config.effort === 'low' && b.max_tokens > 2500 && /Use absolutely minimal thinking/.test(b.system[0].text.slice(-260)) && b.fallbacks === 'default';
const isOld = (b, task = REPLY) => b.thinking?.type === 'between_tools' && b.max_tokens === 1500 && b.system[0].text === task.system && JSON.stringify(b.output_config.format.schema) === JSON.stringify(task.schema) && b.fallbacks === 'default';

// zahřívání začne 3 s po startu, tak ho pustíme hned a zkontroluje se na konci
const hot = await brain({ CODEPSAT_MODEL: NEW, CODEPSAT_WARM: '1' });

// ---------- tvar ----------
{
  const s = laterShape(READ.schema);
  ok('přepis chatu pro nový model: u zpráv je krátké pole až za textem, strana zůstává první', Object.keys(s.properties.messages.items.properties).join() === 'side,text,from' && s.properties.messages.items.required.join() === 'side,text,from', s.properties.messages);
  ok('…jinak je stejný a původní tvar se nezměnil', Object.keys(s.properties).join() === Object.keys(READ.schema.properties).join() && Object.keys(READ.schema.properties.messages.items.properties).join() === 'side,from,text' && JSON.stringify({ ...s.properties, messages: 0 }) === JSON.stringify({ ...READ.schema.properties, messages: 0 }));
  ok('odpověď má pro všechny modely stejný tvar a konec chatu je v ní text', JSON.stringify(laterShape(REPLY.schema)) === JSON.stringify(REPLY.schema) && REPLY.schema.properties.last.type === 'string');
  // podle pořadí polí se za běhu pozná, co už je přečtené (readTo v lib/ai.mjs)
  ok('…pole jdou v pořadí, na kterém stojí čtení za běhu', Object.keys(REPLY.schema.properties).join() === 'co,last,lang,draft,o,tah,a,b,c,problem', Object.keys(REPLY.schema.properties));
  // nový model vrací 400 na většinu slov, která do JSON Schema nepatří
  const words = new Set(); const walk = (x) => { if (Array.isArray(x)) return x.forEach(walk); if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { words.add(k); if (k === 'properties') Object.values(v).forEach(walk); else walk(v); } return undefined; };
  for (const t of [REPLY, REPLY_TEXT, REPLY_MINE, READ]) walk(laterShape(t.schema));
  ok('ve schématech jsou jen slova z JSON Schema', [...words].every((w) => ['type', 'properties', 'required', 'additionalProperties', 'items', 'enum'].includes(w)), [...words]);
}

// ---------- název modelu z nastavení ----------
{
  const got = [];
  for (const CODEPSAT_MODEL of [NEW, 'Sonnet 5.6', ' "claude-sonnet-5.6"\n', 'Claude Sonnet 5.6', OLD, 'claude-haiku-4-5-20251001', '']) got.push((await brain({ CODEPSAT_MODEL })).ai.model);
  ok('název modelu platí i s tečkou, mezerami a uvozovkami', got.join() === [NEW, NEW, NEW, NEW, OLD, 'claude-haiku-4-5-20251001', HAIKU].join(), got);
}

{
  let { ai, notes } = await brain({ CODEPSAT_MODEL: 'sonet 5.6' });
  let r = await hold(ai, {});
  ok('překlep v názvu modelu odpovědi nezastaví: píše Sonnet 5.5 a v logu je proč', r.out.reply === 'jo, kam?' && r.out.model === OLD && r.asked.map((x) => x.model).join() === `claude-sonet-5-6,${OLD}` && notes.length === 1 && /neexistuje.*zaskakuje/.test(notes[0]), [r.out, notes]);
  ({ ai, notes } = await brain({ CODEPSAT_MODEL: HAIKU, CODEPSAT_SMART: '0' }));
  r = await hold(ai, { haiku: '403' });
  ok('…a model, ke kterému účet nemá přístup, taky ne', r.out.reply === 'jo, kam?' && r.out.model === OLD && notes.length === 1 && /nemá k modelu přístup/.test(notes[0]), [r.out, notes]);
}

// ---------- nový model ----------
{
  const { ai, notes } = await brain({ CODEPSAT_MODEL: NEW });
  let r = await hold(ai, {});
  ok('odpověď od nového modelu, jedno volání, bez zálohy', r.out.reply === 'jo, kam?' && r.out.model === NEW && r.asked.length === 1 && !notes.length, [r.out, r.asked.map((x) => x.model), notes]);
  ok('…bez vypínání přemýšlení, s nejnižším úsilím, pokynem přemýšlet co nejmíň a větším limitem', isNew(r.asked[0].body) && r.asked[0].body.max_tokens === 1500 + 2048, { ...r.asked[0].body, system: '', messages: '' });
  ok('…s automatickým náhradním modelem při odmítnutí', /server-side-fallback-2026-07-01/.test(r.asked[0].beta), r.asked[0].beta);
  ok('…přečetl všechny zprávy ve správném pořadí', JSON.stringify(r.out.last.map((m) => `${m.from}:${m.text}`)) === '["them:cau","me:no nazdar","them:co vecer","them:jdem nekam?"]', r.out.last);
  r = await hold(ai, { vztah: 'rande' });
  ok('flirt píše taky on, žádné druhé kolo na starším modelu', r.out.reply === 'jo, kam?' && r.asked.length === 1 && r.asked[0].model === NEW, r.asked.map((x) => [x.task, x.model]));
  r = await hold(ai, { pauza: 'ano' });
  ok('usnulý chat: nový model ho oživí na jeden zátah', r.out.reply === 'jo, kam?' && r.asked.length === 1, r.asked.map((x) => [x.task, x.model]));
  r = await hold(ai, { last: L('cau', '>jdem vecer ven?') });
  ok('naposled psal uživatel: taky na jeden zátah', r.out.reply === 'jo, kam?' && r.asked.length === 1, r.asked.map((x) => [x.task, x.model]));
  r = await hold(ai, { reply: '' });
  ok('chat přečtený, ale odpověď prázdná: zkusí to ještě jednou z textu', r.out.reply === 'tak v kolik' && r.asked.map((x) => x.task).join() === 'reply,text', [r.out, r.asked.map((x) => x.task)]);
  r = await hold(ai, { reply: '', last: L('cau', '>jdem vecer ven?') });
  ok('…i když naposled psal uživatel', r.out.reply === 'tak v kolik' && r.asked.map((x) => x.task).join() === 'reply,mine', [r.out, r.asked.map((x) => x.task)]);
  const two = (await brain({ CODEPSAT_MODEL: NEW, CODEPSAT_DVE_KOLA: '1' })).ai;
  r = await hold(two, { pauza: 'ano' });
  ok('CODEPSAT_DVE_KOLA=1, usnulý chat: i druhé kolo píše nový model', r.out.reply === 'tak v kolik' && r.asked.map((x) => `${x.task} ${x.model}`).join() === `reply ${NEW},text ${NEW}` && isNew(r.asked[1].body), r.asked.map((x) => [x.task, x.model]));
  r = await hold(two, { last: L('cau', '>jdem vecer ven?') });
  ok('…a když naposled psal uživatel, pozná se to a druhé kolo jede taky na nejnižší úsilí', r.out.reply === 'tak v kolik' && r.asked.map((x) => x.task).join() === 'reply,mine' && r.asked[1].model === NEW && isNew(r.asked[1].body), r.asked.map((x) => [x.task, x.model, x.body.output_config.effort]));
  r = await hold(ai, { neu: 'dvakrat' });
  ok('nedopsaný první pokus v odpovědi nevadí', r.out.reply === 'jo, kam?' && r.asked.length === 1, r.out);
  scene = { reply: 'nic moc, co ty' }; const from = seen.length;
  const t = await ai.tryOut({ text: 'co delas', tone: null });
  ok('vyzkoušení na webu', t.reply === 'nic moc, co ty' && seen.length - from === 1 && seen.at(-1).model === NEW && !('thinking' in seen.at(-1).body), [t, seen.slice(from).map((x) => x.model)]);
}
{
  const { ai } = await brain({ CODEPSAT_MODEL: HAIKU, CODEPSAT_READER: NEW });
  scene = { last: CHAT, neu: 'dvakrat' };
  const from = seen.length;
  const r = await ai.read({ image });
  ok('přepis chatu: bere se poslední blok textu a jsou v něm všechny zprávy', seen.length - from === 1 && r.messages.length === 4 && r.messages.at(-1).text === 'jdem nekam?' && r.messages[1].from === 'me', r);
}

// ---------- další podržení v rozjetém chatu ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: NEW });
  const first = await hold(ai, {});
  const before = (more) => ({ seen: { last: first.out.last, texts: ['jo, kam?'], info: first.out.info, same: false, ...more } });
  const tasks = (r) => r.asked.map((x) => x.task).join();
  const knows = (x) => JSON.stringify(x.body.messages).includes('Přijď s jiným nápadem');
  let r = await hold(ai, { last: L('jdem nekam?', '>jo, kam?', 'do kina'), reply: 'a na co?' }, before());
  ok('v chatu přibyla zpráva: jedno volání a starý návrh se neposílá', r.out.reply === 'a na co?' && !r.out.same && tasks(r) === 'reply' && !knows(r.asked[0]), [r.out, tasks(r)]);
  r = await hold(ai, {}, before());
  await sleep(50);
  ok('nepřibylo nic: jiný nápad se napíše z textu a nečeká se na odpověď ze snímku', r.out.same && r.out.reply === 'tak v kolik' && tasks(r) === 'reply,text' && knows(r.asked[1]) && r.asked[1].body.messages.every((m) => typeof m.content === 'string'), [r.out, tasks(r)]);
  ok('…v ceně jsou obě volání a rozbor zůstal pro další podržení', r.out.spent.length === 2 && r.out.info?.tah === 'zareaguj' && r.out.info.last.length === 4 && r.out.route === 'sonnet-znovu', r.out);
  r = await hold(ai, {}, before({ same: true }));
  ok('stejná obrazovka: snímek se nečte vůbec', r.out.same && r.out.reply === 'tak v kolik' && tasks(r) === 'text' && knows(r.asked[0]), [r.out, tasks(r)]);
  r = await hold(ai, { rozepsano: 'jo klidne kam', reply: 'jo, klidne, kam?' }, before());
  ok('nepřibylo nic, ale v poli je vlastní text: dokončí se', !r.out.same && r.out.reply === 'jo, klidne, kam?' && tasks(r) === 'reply', [r.out, tasks(r)]);
  r = await hold(ai, { rozepsano: 'jo, kam?' }, before());
  ok('…náš vložený návrh vlastní text není: chce jiný nápad', r.out.same && r.out.reply === 'tak v kolik' && tasks(r) === 'reply,text' && !JSON.stringify(r.asked[1].body.messages).includes('Uživatel už začal psát'), [r.out, tasks(r)]);
  // vložený návrh a k tomu zprávy, ze kterých nejde poznat, jestli je to pořád tentýž chat (dvě krátké, které nesedí na minulé)
  r = await hold(ai, { last: L('ok', '>jj'), rozepsano: 'jo, kam?' }, before());
  ok('…když nejde poznat, jestli něco přibylo, AI aspoň ví, co už navrhla, a nenapíše to znovu', r.out.reply === 'tak v kolik' && /^reply,(text|mine)$/.test(tasks(r)) && knows(r.asked[1]) && JSON.stringify(r.asked[1].body.messages).includes('jo, kam?'), [r.out, tasks(r)]);
  r = await hold(ai, { last: L('no nic', 'jj'), rozepsano: 'jo, kam?' }, before());
  ok('…stejně, když naposled psal ten druhý', r.out.reply === 'tak v kolik' && tasks(r) === 'reply,text' && knows(r.asked[1]), [r.out, tasks(r)]);
  r = await hold(ai, { last: L('co vecer', 'jdem nekam?', 'halo?'), rozepsano: 'jo, kam?' }, before());
  ok('…když určitě něco přibylo, může být ten samý návrh pořád správně', r.out.reply === 'tak v kolik' && tasks(r) === 'reply,text' && !knows(r.asked[1]), [r.out, tasks(r)]);
  r = await hold(ai, { reply: 'neco jineho' }, before({ same: true, info: null }));
  ok('e-mail a profil (bez rozboru): znovu ze snímku a ví, co už navrhl', r.out.same && r.out.reply === 'neco jineho' && tasks(r) === 'reply' && knows(r.asked[0]), [r.out, tasks(r)]);
  r = await hold(ai, { last: L('>posli mi to', 'jo hned') }, before());
  ok('jiný chat: jedno volání a starý návrh se neposílá', !r.out.same && tasks(r) === 'reply' && !knows(r.asked[0]), [r.out, tasks(r)]);
  // image je zmenšený screenshot, big jeho větší verze
  const big = { type: 'image/jpeg', data: 'BBBB' };
  const pics = (x) => x.asked.map((y) => y.body.messages[0].content[0].source?.data).join();
  r = await hold(ai, {}, { big });
  ok('obyčejný chat: stačí malý snímek', r.out.reply === 'jo, kam?' && pics(r) === 'AAAA', [r.out, pics(r)]);
  r = await hold(ai, { cizi: 'ano' }, { big });
  await sleep(50); // cena zastaveného volání se dopíše chvilku po něm
  ok('fotka cizího telefonu: odpověď se píše z velkého snímku', r.out.reply === 'jo, kam?' && r.out.foreign && pics(r) === 'AAAA,BBBB' && r.out.spent.length === 2, [r.out, pics(r)]);
  r = await hold(ai, { cizi: 'ano' });
  ok('…a když už velký byl, čte se jednou', r.out.foreign && pics(r) === 'AAAA', [r.out, pics(r)]);
  const note = (info) => textTurns(L('posli mi kod z sms'), { vztah: 'cizi', ...info }, '').at(-1).content;
  ok('jiný nápad u podvodu: ví, že má jen odmítnout', /podvod: jen krátce a slušně odmítni/.test(note({ podvod: 'ano' })) && !/podvod/.test(note({ podvod: 'ne' })), note({ podvod: 'ano' }));
}

// ---------- zkrácený rozbor ----------
{
  const a = (more) => widen({ co: 'kamarad', last: 'L: x', lang: 'cs', draft: '', o: 's', tah: 'reakce', a: 'a', b: 'b', c: 'a', problem: '', ...more });
  ok('rozbor: komu se píše, zůstane tak, jak to model určil', Object.keys(WHOM).every((k) => a({ co: k }).vztah === k && a({ co: k }).kind === 'chat') && a({ co: 'nejasne' }).vztah === 'nejasne', a());
  ok('…e-mail, profil a obrazovka bez chatu', ['email', 'profil', 'jine'].every((k) => a({ co: k }).kind === k));
  const scam = a({ co: 'podvod', tah: 'uhni' }); const friend = a({ co: 'chat_kamarada' });
  ok('…podvod a chat kamaráda', scam.podvod === 'ano' && scam.vztah === 'cizi' && friend.cizi === 'ano' && friend.podvod === 'ne' && a().cizi === 'ne' && a().podvod === 'ne', [scam, friend]);
  ok('…podle tahu se ví, kdo zná odpověď a jestli chat usnul', Object.entries(MOVES).every(([k, v]) => a({ tah: k }).odkud === v) && a({ tah: 'oziv' }).pauza === 'ano' && a().pauza === 'ne' && a({ tah: 'neznam' }).odkud === 'nic_nechce');
  ok('…pošle se vybraný nápad, a když je prázdný, ten druhý', a().reply === 'a' && a().jina === 'b' && a({ c: 'b' }).reply === 'b' && a({ c: 'b' }).jina === 'a' && a({ a: ' ' }).reply === 'b' && a({ c: 'b', b: '' }).reply === 'a');
  ok('…rozečtený rozbor ještě žádnou odpověď nemá a odpovědi z textu se nemění', !('reply' in widen({ co: 'kamarad', last: 'L: x' })) && widen({ reply: 'x' }).reply === 'x' && widen(null) === null);
}

// ---------- dva nápady: lepší se pošle, druhý počká na další podržení ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: NEW });
  const tasks = (r) => r.asked.map((x) => x.task).join();
  const two = { reply: 'jo, kam?', jina: 'a co treba kino' };
  let r = await hold(ai, two);
  const first = r.out;
  ok('ze dvou nápadů se pošle vybraný, druhý zůstane schovaný a stojí to jedno volání', first.reply === 'jo, kam?' && first.next?.reply === 'a co treba kino' && r.asked.length === 1, first);
  r = await hold(ai, { ...two, lepsi: 'druha' });
  ok('…když je lepší druhý, je to naopak', r.out.reply === 'a co treba kino' && r.out.next?.reply === 'jo, kam?', r.out);
  const again = (more) => ({ seen: { last: first.last, texts: [first.reply], info: first.info, next: first.next, same: true, ...more } });
  r = await hold(ai, two, again());
  ok('druhé podržení: schovaný nápad přijde hned a AI se nevolá', r.out.same && r.out.free === true && r.out.reply === 'a co treba kino' && r.out.route === 'predem' && r.out.model === NEW && r.out.whom === 'kamarad' && r.out.readable && !r.asked.length && !r.out.spent.length && r.ms < 50, [r.out, r.ms, tasks(r)]);
  ok('…chat zůstane přečtený pro třetí podržení a schovaný už není nic', r.out.next === null && r.out.info === first.info && r.out.last === first.last, r.out);
  r = await hold(ai, two, again({ same: false }));
  await sleep(50);
  ok('…když obrázky nesedí, stačí přečíst zprávy a zbytek se zastaví', r.out.same && r.out.free === false && r.out.reply === 'a co treba kino' && tasks(r) === 'reply' && r.out.spent.length === 1, [r.out, tasks(r)]);
  // vložený vlastní návrh v poli (klávesnice posunula chat a zůstala jen krátká poslední zpráva, na kterou newSince nestačí)
  const shortChat = L('jdem ven?');
  const firstShort = (await hold(ai, { ...two, last: shortChat })).out;
  const seenShort = (more) => ({ seen: { last: firstShort.last, texts: [firstShort.reply], info: firstShort.info, next: firstShort.next, same: false, ...more } });
  r = await hold(ai, { ...two, last: shortChat, rozepsano: 'jo, kam?', neu: 'pomalu', ms: 500 }, seenShort());
  await sleep(50);
  ok('vložený náš návrh + stejná krátká poslední zpráva + next: pošle next hned po poli draft, zbytek utne a cenu počítá', r.out.same && r.out.free === false && r.out.reply === 'a co treba kino' && r.out.route === 'predem' && tasks(r) === 'reply' && r.ms < 250 && r.asked[0].closed && r.out.spent.length === 1, [r.out, r.ms, tasks(r), r.asked[0]?.closed]);
  r = await hold(ai, { ...two, last: shortChat, rozepsano: 'jo, kam?' }, seenShort({ next: null }));
  ok('…bez připraveného next jede dnešní cesta (druhé kolo z textu)', !r.out.same && r.out.reply === 'tak v kolik' && tasks(r) === 'reply,text', [r.out, tasks(r)]);
  r = await hold(ai, { ...two, last: L('jdem ven?', 'tak co?'), rozepsano: 'jo, kam?' }, seenShort());
  ok('…při jiné poslední zprávě se starý next nepošle (dnešní cesta)', !r.out.same && r.out.reply === 'tak v kolik' && tasks(r) === 'reply,text', [r.out, tasks(r)]);
  r = await hold(ai, { ...two, last: shortChat, rozepsano: 'jasne ale az vecer', reply: 'jasne, ale az vecer' }, seenShort());
  ok('…při vlastním rozepsaném textu se starý next nepošle', !r.out.same && r.out.reply === 'jasne, ale az vecer' && tasks(r) === 'reply', [r.out, tasks(r)]);
  const word = (await hold(ai, { ...two, last: L('v kolik muzes?'), rozepsano: '7', reply: 'muzu v 7' })).out;
  ok('slovo v poli: přijde z něj odpověď a druhý nápad se neschovává', word.reply === 'muzu v 7' && word.next === null && word.info?.rozepsano === '7', word);
  r = await hold(ai, { ...two, rozepsano: '7' }, { seen: { last: word.last, texts: [word.reply], info: word.info, next: null, same: true } });
  const wish = JSON.stringify(r.asked[0]?.body.messages);
  ok('…další podržení to řekne jinak, ale pořád totéž', tasks(r) === 'text' && wish.includes('Uživatel už začal psát: „7“') && wish.includes('Řekni totéž jinými slovy') && !wish.includes('Přijď s jiným nápadem') && r.out.info?.rozepsano === '7', [tasks(r), wish]);
  r = await hold(ai, { ...two, last: L('v kolik muzes?'), rozepsano: 'muzu v 7' }, { seen: { last: word.last, texts: [word.reply], info: word.info, next: null, same: false } });
  const kept = JSON.stringify(r.asked.at(-1)?.body.messages);
  ok('…i když si ten návrh mezitím vložil do pole', tasks(r) === 'reply,text' && kept.includes('Uživatel už začal psát: „7“') && kept.includes('Řekni totéž jinými slovy') && r.out.info?.rozepsano === '7', [tasks(r), kept, r.out]);
  r = await hold(ai, { ...two, last: L('v kolik muzes?', 'a kde?'), rozepsano: 'muzu v 7' }, { seen: { last: word.last, texts: [word.reply], info: word.info, next: null, same: false } });
  ok('…ale ne, když se mezitím zeptali na něco dalšího', !JSON.stringify(r.asked.at(-1)?.body.messages).includes('„7“') && !r.out.info?.rozepsano, [tasks(r), r.out]);
  r = await hold(ai, { ...two, last: L('jdem nekam?', '>jo, kam?', 'do kina'), reply: 'a na co?' }, again({ same: false }));
  ok('…když v chatu něco přibylo, starý nápad se nepošle', !r.out.same && r.out.reply === 'a na co?', r.out);
  r = await hold(ai, two, again({ next: null, texts: ['jo, kam?', 'a co treba kino'] }));
  const asked = JSON.stringify(r.asked[0]?.body.messages);
  ok('třetí podržení: nový nápad z textu a AI ví o obou, které nesedly', r.out.reply === 'tak v kolik' && tasks(r) === 'text' && asked.includes('jo, kam?') && asked.includes('a co treba kino'), [r.out, asked]);
  // kdy se druhý nápad neschová
  const none = async (label, s) => { const x = (await hold(ai, { ...two, ...s })).out; ok(`…neschová se: ${label}`, x.reply && x.next === null, x); return x; };
  await none('když ho model nenapsal', { jina: '' });
  await none('když je to skoro stejná věta', { jina: 'jo a kam?' });
  await none('u e-mailu', { kind: 'email' });
  await none('když uživatel sám něco rozepsal', { rozepsano: 'jo klidne', reply: 'jo, klidne, kam?' });
  await none('u podvodu, tam má oznámení varovat pokaždé', { podvod: 'ano', reply: 'Kód nikomu neposílám.' });
  await none('když by za uživatele něco sliboval', { last: L('mas ten stan?'), tah: 'uhni', reply: 'mrknu a dam vedet', jina: 'jo mam ho doma' });
  r = await hold(ai, { last: L('mas ten stan?'), tah: 'uhni', reply: 'jo mam ho doma', jina: 'mrknu a dam vedet' });
  ok('když něco slibuje vybraný nápad, pošle se rovnou ten druhý', r.out.reply === 'mrknu a dam vedet' && r.out.next === null, r.out);
  ok('pravidlo o ano, nebo ne zná jen hlavní zadání, ostatní o něm nic zmateného neříkají', /- anone: /.test(REPLY.system) && !/anone/.test(REPLY_TEXT.system + REPLY_MINE.system));
  // otázka na ano, nebo ne: napoprvé „ano“, po druhém podržení „ne“, a až potřetí „ještě nevím“
  const yn = { last: L('mas ten stan?'), tah: 'ano_ne', reply: 'jo mam ho doma', jina: 'jo nemam ho doma' };
  r = await hold(ai, yn);
  const either = r.out;
  ok('ano, nebo ne: přijde rovnou „ano“ a „ne“ počká, i když jsou si věty podobné', either.reply === 'jo mam ho doma' && either.next?.reply === 'jo nemam ho doma' && either.either === true, either);
  r = await hold(ai, yn, { seen: { last: either.last, texts: [either.reply], info: either.info, next: either.next, same: true } });
  ok('…druhé podržení dá „ne“ hned a bez AI', r.out.reply === 'jo nemam ho doma' && r.out.route === 'predem' && !r.asked.length, r.out);
  r = await hold(ai, yn, { seen: { last: either.last, texts: [either.reply, either.next.reply], info: either.info, next: null, same: true } });
  ok('…třetí se napíše z textu a AI ví, že se uživatel ještě nerozhodl', tasks(r) === 'text' && /uživatel to ještě neví/.test(JSON.stringify(r.asked[0].body.messages)) && !/zná jen uživatel, takže si ji nevymýšlej/.test(JSON.stringify(r.asked[0].body.messages)), tasks(r));
  r = await hold(ai, { ...yn, lepsi: 'druha' });
  ok('…když je z chatu vidět, že chce odmítnout, je první „ne“', r.out.reply === 'jo nemam ho doma' && r.out.next?.reply === 'jo mam ho doma' && r.out.either === true, r.out);
  r = await hold(ai, { ...yn, jina: '' });
  ok('…bez druhé možnosti platí pojistka jako dřív', r.out.either === false && r.out.next === null, r.out);
  r = await hold(ai, { ...yn, podvod: 'ano' });
  ok('…u podvodu se ano, nebo ne nenabízí', r.out.either === false && r.out.next === null, r.out);
  r = await hold(ai, { ...yn, rozepsano: 'mam ho kde', reply: 'mam ho, kde?' });
  ok('…a když uživatel sám něco rozepsal, taky ne', r.out.either === false && r.out.next === null && r.out.reply === 'mam ho, kde?', r.out);
  r = await hold(ai, { ...two, kind: 'profil', last: [] });
  ok('profil na seznamce: druhý nápad se schová taky', r.out.next?.reply === 'a co treba kino' && r.out.info === null, r.out);
}

// ---------- zahřívání ----------
{
  const min = 60 * 1000; const day = Date.parse('2026-12-23T12:00:00Z'); const night = Date.parse('2026-12-23T02:00:00Z');
  ok('zahřívá se, jen když cache nedrží běžný provoz', warmNow(day, day - 5 * min, 0) && !warmNow(day, day - 2 * min, 0));
  ok('…v noci jen do dvou hodin od poslední odpovědi', !warmNow(night, night - 5 * min, night - 150 * min) && warmNow(night, night - 5 * min, night - 60 * min));
  ok('s hodinovou pamětí stačí jednou za hodinu, ve dne i v noci', !warmNow(day, day - 50 * min, day - 50 * min, true) && warmNow(day, day - 55 * min, day - 55 * min, true) && warmNow(night, night - 55 * min, night - 600 * min, true));
  ok('…a po den a půl bez jediné odpovědi se přestane', !warmNow(day, day - 55 * min, day - 37 * 60 * min, true));
}

// ---------- co drží API v paměti ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: NEW, CODEPSAT_WARM: '1' });
  const zpravy = Array.from({ length: 45 }, (_, i) => ({ k: 'kamarad', t: `nevim jestli to dneska stihnu ${i}` }));
  const style = { text: 'Píšeš krátce a malými písmeny.', at: '2026-12-20T10:00:00Z', zpravy };
  const lide = [{ id: 'k1', kde: [{ app: 'whatsapp', kdo: 'Karel Dub', konec: '' }], veci: [{ co: 'půjčí ti vrtačku' }], at: new Date().toISOString() }];
  const blocks = (r) => r.asked[0].body.messages[0].content;
  const kept = (b) => b.cache_control?.type === 'ephemeral' && (b.cache_control.ttl || '5m');
  let r = await hold(ai, {}, { style, who: 'p1' });
  const first = blocks(r)[0].text;
  ok('hlavní zadání je v paměti na hodinu', r.asked[0].body.system.length === 1 && kept(r.asked[0].body.system[0]) === '1h', r.asked[0].body.system.map(kept));
  ok('…a jak člověk píše, na 5 minut', kept(blocks(r)[0]) === '5m' && first.includes('Píšeš krátce') && blocks(r)[1].type === 'image' && !blocks(r)[2].cache_control, blocks(r).map(kept));
  const grown = { ...style, zpravy: [...zpravy, ...Array.from({ length: 12 }, (_, i) => ({ k: 'kamarad', t: `tohle je uplne nova zprava ${i}` }))] };
  r = await hold(ai, {}, { style: grown, who: 'p1' });
  ok('…v jednom rozhovoru se nemění, ani když přibudou zprávy', blocks(r)[0].text === first, blocks(r)[0].text.slice(0, 300));
  r = await hold(ai, {}, { style: grown, who: 'p2' });
  ok('…jiný člověk nikdy nedostane cizí', blocks(r)[0].text !== first && blocks(r)[0].text.includes('uplne nova'), blocks(r)[0].text.slice(0, 300));
  r = await hold(ai, {}, { style: { ...grown, text: 'Píšeš s tečkami.', at: '2026-12-27T10:00:00Z' }, who: 'p1' });
  ok('…a nový popis platí hned', blocks(r)[0].text.includes('Píšeš s tečkami.'), blocks(r)[0].text.slice(0, 200));
  ai.forget('p1');
  r = await hold(ai, {}, { style: grown, who: 'p1' });
  ok('…vypnuté učení po sobě nenechá ani tenhle text', blocks(r)[0].text !== first, blocks(r)[0].text.slice(0, 200));
  {
    // směje se v každé třetí zprávě a emoji píše skoro všude: v popisu je jen to, co je u něj běžné, a popis je ke každé odpovědi stejný
    const merry = { ...style, at: '2026-12-21T10:00:00Z', zpravy: zpravy.map((m, i) => ({ ...m, t: `${m.t}${i % 3 ? '' : ' hh'}${i % 9 ? ' 🙃' : ''}` })) };
    const real = Math.random;
    Math.random = () => 0;
    const yes = await hold(ai, {}, { style: merry, who: 'p5' });
    const no = await hold(ai, {}, { style: merry, who: 'p5', recent: [{ laugh: true, words: [] }] });
    Math.random = real;
    const [a, b] = [blocks(yes), blocks(no)];
    ok('popis je stejný, ať v odpovědi smí být smích, nebo ne', a[0].text === b[0].text && kept(a[0]) === '5m' && /🙃/.test(a[0].text) && !/hh/.test(a[0].text), a[0].text);
    ok('…a co smí být navíc, stojí až u úkolu', a[2].text.includes('V téhle odpovědi může být smích (píše „hh“), když se to k ní hodí.') && !b[2].text.includes('může být') && b[2].text.includes('nedávej smích'), [a[2].text, b[2].text]);
  }
  r = await hold(ai, {}, { style: { ...style, zpravy: zpravy.slice(0, 20) }, who: 'p3' });
  ok('koho ještě moc neznáme, dostane pokaždé čerstvý popis a do paměti nejde', !blocks(r)[0].cache_control && blocks(r)[0].text.includes('Píšeš krátce'), blocks(r)[0]);
  r = await hold(ai, {}, { style: { ...style, lide }, who: 'p1' });
  const sys = r.asked[0].body.system;
  ok('kdo má zápisník: pravidla k němu jsou zvlášť v zadání, taky na hodinu', sys.length === 2 && sys[1].text === BOOK && kept(sys[1]) === '1h' && sys[0].text.endsWith('Your reply should still be complete.'), sys.map((x) => x.text.slice(-60)));
  const notes = (x) => blocks(x).find((b) => b.text?.startsWith('Zápisník:'));
  ok('…a ve zprávě jsou jen poznámky, před snímkem a taky na 5 minut', notes(r)?.text === 'Zápisník:\n- Karel Dub (WhatsApp): půjčí ti vrtačku' && kept(notes(r)) === '5m' && blocks(r)[0] === notes(r) && blocks(r)[1].text.includes('Píšeš krátce') && blocks(r)[2].type === 'image' && !JSON.stringify(blocks(r)).includes('Platí jen řádek'), blocks(r).map((b) => b.text?.slice(-120)));
  ok('…víc než čtyři místa si API nepamatuje', [...sys, ...blocks(r)].filter((b) => b.cache_control).length === 4);
  const same = notes(r).text;
  r = await hold(ai, {}, { style: { ...style, lide: [{ ...lide[0], veci: [{ co: 'půjčí ti vrtačku v pátek' }] }] }, who: 'p1' });
  ok('…co se k někomu právě dopsalo, je vidět v chatu: poznámky se v rozhovoru nemění', notes(r)?.text === same, notes(r)?.text);
  const nova = { id: 'k2', kde: [{ app: 'instagram', kdo: 'Klára, klarinka_n', konec: '' }], veci: [{ co: 'má kočku' }], at: new Date().toISOString() };
  r = await hold(ai, {}, { style: { ...style, lide: [nova, ...lide] }, who: 'p1' });
  const task = blocks(r).at(-1).text;
  ok('…nový člověk k nim přibude hned, ale to, co si API pamatuje, se kvůli němu nemění', notes(r)?.text === same && task.startsWith('V zápisníku přibylo:\n- klarinka_n (Instagram)') && task.includes('má kočku') && !task.includes('vrtačku'), [notes(r)?.text, task.slice(0, 200)]);
  r = await hold(ai, {}, { style: { ...style, lide: [nova] }, who: 'p1' });
  ok('…a kdo v zápisníku už není, nezůstane ani v tom, co si API pamatuje', notes(r)?.text === 'Zápisník:\n- klarinka_n (Instagram): má kočku' && !JSON.stringify(blocks(r)).includes('vrtačku') && !blocks(r).at(-1).text.includes('V zápisníku přibylo'), blocks(r).map((b) => b.text?.slice(0, 120)));
  ai.forget('p1');
  r = await hold(ai, {}, { style: { ...style, lide }, who: 'p1' });
  ok('…a zapomenutý hned zmizí', notes(r)?.text === same && !blocks(r).at(-1).text.includes('V zápisníku přibylo'), notes(r)?.text);
  r = await hold(ai, {}, { style: { ...style, zpravy: zpravy.slice(0, 20), lide }, who: 'p4' });
  ok('…koho ještě moc neznáme, má poznámky v paměti taky, jen popis stylu ne', kept(notes(r)) === '5m' && blocks(r)[1].text.includes('Píšeš krátce') && !blocks(r)[1].cache_control, blocks(r).map((b) => b.cache_control));
}

// ---------- co je na fotce ----------
{
  const m = (from, text) => ({ from, text });
  const end = (last, full) => wholeEnd(last, full).map((x) => x.text).join(' | ');
  ok('pečlivý přepis přidá starší zprávy a nesmaže, co je na fotce', end([m('them', '[fotka: pes v autě]'), m('them', 'koukej na nej')], [m('me', 'co delas'), m('them', '[fotka]'), m('them', 'koukej na nej')]) === 'co delas | [fotka: pes v autě] | koukej na nej');
  ok('…ani když fotka přišla jako poslední', end([m('them', '[fotka: pes v autě]')], [m('me', 'co delas'), m('them', '[fotka]')]) === 'co delas | [fotka: pes v autě]');
  ok('…cizí popis se k jiné zprávě nepřilepí', end([m('them', '[fotka: pes v autě]'), m('them', 'koukej na nej')], [m('them', 'cus'), m('me', '[fotka]'), m('them', 'koukej na nej')]) === '[fotka: pes v autě] | koukej na nej' || !/me: \[fotka: pes/.test(JSON.stringify(wholeEnd([m('them', '[fotka: pes v autě]'), m('them', 'koukej na nej')], [m('them', 'cus'), m('me', '[fotka]'), m('them', 'koukej na nej')]))));
}

// ---------- záloha ----------
{
  const { ai, notes, paid } = await brain({ CODEPSAT_MODEL: NEW });
  for (const [how, why, note] of [['400', 'API požadavek odmítne', /takhle ne/], ['403', 'účet k modelu nemá přístup', /nemá k modelu přístup/], ['tvar', 'model nedodrží tvar odpovědi', /nedodržel tvar/], ['limit', 'celý limit propřemýšlí', /nevešla/]]) {
    notes.length = 0;
    const r = await hold(ai, { neu: how });
    ok(`záloha: ${why} → odpoví Sonnet 5.5`, r.out.reply === 'jo, kam?' && r.out.model === OLD && r.asked.map((x) => x.model).join() === `${NEW},${OLD}` && r.ms < 500 && notes.length === 1 && /zaskakuje claude-sonnet-5-5/.test(notes[0]) && note.test(notes[0]), [r.out, r.ms, notes]);
    if (how === '400') ok('…a dostane přesně to, co dostává dnes', isOld(r.asked[1].body) && /server-side-fallback/.test(r.asked[1].beta), { ...r.asked[1].body, system: '', messages: '' });
  }
  let r = await hold(ai, { neu: 'premysli' });
  await sleep(50);
  ok('dlouhé přemýšlení: po limitu odpoví 5.5 a nový se zastaví', r.out.model === OLD && r.ms >= 590 && r.ms < 1100 && r.asked[0].closed, [r.out.model, r.ms, r.asked.map((x) => x.closed)]);
  ok('…zastavené volání se počítá do ceny', r.out.spent.length === 2 && paid.slice(-2).map((x) => x[0]).sort().join() === `${OLD},${NEW}`, [r.out.spent, paid.slice(-2)]);
  r = await hold(ai, { neu: 'premysli', ms: 150 });
  ok('krátké přemýšlení zálohu nespustí', r.out.model === NEW && r.asked.length === 1 && r.ms >= 145, [r.out.model, r.ms]);
  await sleep(550);
  ok('…ani dodatečně', r.asked.length === 1 && seen.at(-1).model === NEW, seen.at(-1).model);
  r = await hold(ai, { neu: 'zasek' });
  ok('začal psát a zasekl se: záloha po dvojnásobku', r.out.model === OLD && r.ms >= 1190 && r.ms < 1800, [r.out.model, r.ms]);
  r = await hold(ai, { neu: 'odmitl' });
  ok('odmítnutý chat se jinému modelu neposílá a v logu je proč', r.out.error === 'refusal' && /general_harms/.test(r.out.message) && r.asked.length === 1, [r.out, r.asked.map((x) => x.model)]);
  r = await hold(ai, { neu: '400', alt: '529' });
  ok('když selže i záloha, vrátí se její chyba', r.out.error === 'rate_limit' && r.asked.some((x) => x.model === OLD), r.out);
  const stop = new AbortController(); setTimeout(() => stop.abort(), 100);
  r = await hold(ai, { neu: 'premysli' }, {}, { signal: stop.signal });
  await sleep(600);
  ok('člověk to zruší: nic dalšího se neposílá', r.out.error === 'aborted' && r.ms < 450 && seen.at(-1).model === NEW, [r.out, r.ms]);
  {
    const p0 = paid.length;
    r = await hold(ai, {}, { seen: { same: true, next: { reply: 'x' }, last: CHAT, texts: ['a'], info: null } }, { signal: AbortSignal.abort() });
    ok('už zrušený signál nevrátí připravený nápad a nevolá API', r.out.error === 'aborted' && r.asked.length === 0 && paid.length === p0, [r.out, r.asked.length, paid.length - p0]);
    const p1 = paid.length;
    r = await hold(ai, {}, {}, { signal: AbortSignal.abort() });
    await sleep(30);
    ok('už zrušený signál při čtení snímku skončí hned bez volání API', r.out.error === 'aborted' && r.asked.length === 0 && paid.length === p1, [r.out, r.asked.length, paid.length - p1]);
    const mid = new AbortController();
    const first0 = await hold(ai, { reply: 'jo, kam?', jina: 'predem' });
    const seenMid = { same: false, next: first0.out.next, get last() { mid.abort(); return first0.out.last; }, texts: [first0.out.reply], info: first0.out.info };
    r = await hold(ai, {}, { seen: seenMid }, { signal: mid.signal });
    ok('zrušení těsně po přečtení stejných zpráv nevrátí připravený nápad', r.out.error === 'aborted', r.out);
  }
  r = await hold((await brain({ CODEPSAT_MODEL: NEW, CODEPSAT_DVE_KOLA: '1' })).ai, { pauza: 'ano', neu: 'premysli' });
  ok('záloha funguje v obou kolech', r.out.reply === 'tak v kolik' && r.out.model === OLD && r.asked.map((x) => `${x.task} ${x.model}`).join() === `reply ${NEW},reply ${OLD},text ${NEW},text ${OLD}`, r.asked.map((x) => [x.task, x.model]));
}

// ---------- nový model jen na těžké případy, zbytek píše Haiku ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: HAIKU, CODEPSAT_SMART: NEW });
  let r = await hold(ai, { vztah: 'rande' });
  ok('Haiku čte, flirt píše nový model z textu', r.out.reply === 'tak v kolik' && r.asked.map((x) => `${x.task} ${x.model}`).join() === `reply ${HAIKU},text ${NEW}` && r.out.model === NEW, r.asked.map((x) => [x.task, x.model]));
  r = await hold(ai, { vztah: 'rande', neu: '400', alt: '400' });
  ok('…když selže nový i 5.5, napíše to Haiku', r.out.reply === 'tak v kolik' && r.out.model === HAIKU && r.asked.map((x) => x.model).join() === `${HAIKU},${NEW},${OLD},${HAIKU}`, r.asked.map((x) => [x.task, x.model]));
}

// ---------- dnešní stav se nesmí změnit ----------
{
  const { ai, notes } = await brain({ CODEPSAT_MODEL: OLD });
  let r = await hold(ai, {});
  ok('Sonnet 5.5 jako hlavní: požadavek beze změny', r.out.reply === 'jo, kam?' && r.out.model === OLD && r.asked.length === 1 && isOld(r.asked[0].body), { ...r.asked[0].body, system: '', messages: '' });
  r = await hold(ai, { vztah: 'rande' });
  ok('…flirt na jedno kolo', r.asked.length === 1 && r.out.model === OLD, r.asked.map((x) => [x.task, x.model]));
  r = await hold((await brain({ CODEPSAT_MODEL: OLD, CODEPSAT_DVE_KOLA: '1' })).ai, { last: L('cau', '>jdem vecer ven?') });
  ok('…druhé kolo se středním úsilím', r.asked[1].model === OLD && r.asked[1].body.output_config.effort === 'medium' && isOld(r.asked[1].body, REPLY_MINE), { ...r.asked[1]?.body, system: '', messages: '' });
  r = await hold(ai, { alt: '400' });
  ok('…chyba se nikam nepřeposílá', r.out.error === 'bad_request' && r.asked.length === 1 && !notes.length, [r.out, r.asked.length]);
}
{
  const { ai } = await brain({ CODEPSAT_MODEL: OLD, CODEPSAT_SMART: OLD });
  const r = await hold(ai, { vztah: 'rande' });
  ok('…ani se zapnutým CODEPSAT_SMART', r.asked.length === 1 && r.out.model === OLD, r.asked.map((x) => [x.task, x.model]));
}

// ---------- zápisník o lidech ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: NEW });
  const day = (n) => new Date(Date.now() + n * 86400e3).toISOString();
  const row = (id, app, kdo, konec, co, den) => ({ id, kde: [{ app, kdo, konec }], veci: [{ co, ...(den && { den }) }], at: day(-2) });
  const style = { text: null, lide: [row('t1', 'tinder', 'Klára', 'v utery mam ten pohovor', 'má pohovor v lékárně', day(-1).slice(0, 10)), row('w1', 'whatsapp', 'Karel Dub', '', 'půjčí ti vrtačku')] };
  const tasks = (r) => r.asked.map((x) => x.task).join();
  const text = (x) => JSON.stringify(x.body.messages);
  const hers = L('v utery mam ten pohovor', '>drzim palce', 'ahoj');
  let r = await hold(ai, {}, { style: { text: null } });
  ok('zápisník: kdo žádný nemá, tomu se zadání nezmění', !text(r.asked[0]).includes('Zápisník') && !text(r.asked[0]).includes('minimal thinking') && !r.out.route.includes('zapisnik'), r.out);
  r = await hold(ai, { last: hers, situace: '[Klára, Tinder] zdraví', reply: 'jak dopadl pohovor?', jina: 'co ty dneska' }, { style });
  const good = r.out;
  ok('odpověď smí navázat na to, co o tomhle člověku víme', good.reply === 'jak dopadl pohovor?' && good.route === 'sonnet-zapisnik' && good.info.row === 't1' && good.info.situace === 'zdraví' && tasks(r) === 'reply', [good, tasks(r)]);
  ok('…a na úplném konci zprávy stojí, ať předem nepřemýšlí', /minimal thinking\. [^"]+a program checks that after you\."\}\]\}\]$/.test(text(r.asked[0])), text(r.asked[0]).slice(-260));
  ok('…AI v zadání nemá samotné křestní jméno, jen podle čeho ji pozná', text(r.asked[0]).includes('- někdo (Seznamka, v chatu „v utery mam ten pohovor“): má pohovor v lékárně (už bylo, včera)') && !text(r.asked[0]).includes('Klára') && text(r.asked[0]).includes('- Karel Dub (WhatsApp): půjčí ti vrtačku'), text(r.asked[0]).slice(0, 900));
  // závorku napíše omylem až před zprávu
  r = await hold(ai, { last: hers, situace: 'zdraví', reply: '[Klára, Seznamka] jak dopadl pohovor?', jina: 'co ty dneska' }, { style });
  ok('závorka se jménem se do schránky nedostane, ani když ji AI napíše před zprávu', r.out.reply === 'jak dopadl pohovor?' && r.out.next?.reply === 'co ty dneska' && r.out.route === 'sonnet-zapisnik' && r.out.info.row === 't1' && tasks(r) === 'reply', [r.out, tasks(r)]);
  r = await hold(ai, { last: hers, situace: '[Klára, Tinder] zdraví', reply: 'jak dopadl pohovor?', jina: '[Klára, Tinder] co ty dneska' }, { style });
  ok('…ani v druhém nápadu', r.out.reply === 'jak dopadl pohovor?' && r.out.next?.reply === 'co ty dneska', r.out);
  r = await hold(ai, { last: L('ahoj'), situace: 'zdraví', reply: '[Klára, Seznamka] jak dopadl pohovor?', jina: 'co ty dneska' }, { style });
  ok('…a jmenovkyni se podle ní pozná stejně', tasks(r) === 'reply,reply' && !text(r.asked[1]).includes('Zápisník') && !r.out.reply.includes('['), [r.out, tasks(r)]);
  ok('…a neprojde ani odjinud', tidyReply('[Klára, Seznamka] ahoj') === 'ahoj' && tidyReply('„[Klára, Seznamka] ahoj“') === 'ahoj' && tidyReply('ahoj [tady]') === 'ahoj [tady]' && tidyMail('[Jan, E-mail]\nDobrý den,\n\nděkuji') === 'Dobrý den,\n\nděkuji', tidyMail('[Jan, E-mail]\nDobrý den,\n\nděkuji'));
  // jiná Klára
  r = await hold(ai, { last: L('ahoj'), situace: '[Klára, Tinder] zdraví', reply: 'jak dopadl pohovor?', jina: 'co ty dneska' }, { style });
  await sleep(50); // cena zastaveného volání se dopíše chvilku po něm
  ok('jmenovkyně: odpověď se zahodí a napíše se znovu bez zápisníku', tasks(r) === 'reply,reply' && text(r.asked[0]).includes('Zápisník') && !text(r.asked[1]).includes('Zápisník') && r.out.route.endsWith('-bez-zapisniku') && r.out.spent.length === 2, [r.out, tasks(r)]);
  r = await hold(ai, { last: L('ahoj'), situace: '[Klára, Tinder] zdraví', reply: 'jak dopadl pohovor?', neu: 'pomalu', po: 6, ms: 900 }, { style });
  ok('…pozná se to už při psaní a na zbytek se nečeká', r.asked[0].closed && r.out.route.endsWith('-bez-zapisniku') && r.ms < 1800, [r.ms, r.asked.map((x) => x.closed)]);
  r = await hold(ai, { last: hers, cizi: 'ano', situace: '[Klára, Tinder] zdraví', reply: 'jak dopadl pohovor?' }, { style });
  ok('chat kamaráda: zápisník neplatí', text(r.asked[1] || r.asked[0]).includes('Zápisník') === false && r.out.foreign, [r.out, tasks(r)]);
  // nepřiznal se, že něco vzal ze zápisníku
  r = await hold(ai, { last: L('co delas'), reply: 'cekam na tu vrtacku', jina: 'nic moc a ty' }, { style });
  ok('co je jen v zápisníku a AI to nepřiznala, se nepošle: přijde druhý nápad', r.out.reply === 'nic moc a ty' && r.out.next === null && tasks(r) === 'reply' && !r.out.info.row, [r.out, tasks(r)]);
  r = await hold(ai, { last: L('co delas'), reply: 'nic moc a ty', jina: 'cekam na tu vrtacku' }, { style });
  ok('…a když je to v tom druhém, neschová se', r.out.reply === 'nic moc a ty' && r.out.next === null && tasks(r) === 'reply', r.out);
  r = await hold(ai, { last: L('co delas'), reply: 'cekam na tu vrtacku', jina: 'zkousim vrtacku' }, { style });
  ok('…když v obou, napíše se to znovu', tasks(r) === 'reply,reply' && !text(r.asked[1]).includes('Zápisník'), [r.out, tasks(r)]);
  r = await hold(ai, { last: L('pujdes na ten pohovor?'), tah: 'ano_ne', reply: 'jj pujdu a mam vrtacku', jina: 'ne nejdu' }, { style });
  ok('…a u otázky na ano, nebo ne se kvůli tomu z „ano“ nestane „ne“', tasks(r) === 'reply,reply', [r.out, tasks(r)]);
  r = await hold(ai, { last: L('mas tu vrtacku?'), reply: 'vrtacku mam doma', jina: 'jo mam' }, { style });
  ok('…co zaznělo v chatu, říct smí', r.out.reply === 'vrtacku mam doma' && tasks(r) === 'reply', [r.out, tasks(r)]);
  // odpověď psaná jen z textu a další podržení
  r = await hold(ai, { last: hers, situace: '[Klára, Tinder] zdraví', reply: '' }, { style });
  ok('odpověď psaná jen z textu dostane poznámky o ní a o nikom jiném', tasks(r) === 'reply,text' && text(r.asked[1]).includes('má pohovor v lékárně (už bylo, včera)') && !text(r.asked[1]).includes('vrtačku') && text(r.asked[1]).includes('minimal thinking.') && !text(r.asked[1]).includes('a program checks') && r.out.route === 'sonnet-text-zapisnik', [r.out, tasks(r)]);
  const seenBefore = { last: good.last, texts: [good.reply, 'co ty dneska'], info: good.info, next: null, same: true };
  r = await hold(ai, {}, { style, seen: seenBefore });
  ok('další podržení je zná taky', tasks(r) === 'text' && text(r.asked[0]).includes('má pohovor v lékárně') && !text(r.asked[0]).includes('vrtačku'), [r.out, tasks(r)]);
  r = await hold(ai, {}, { style: { ...style, lide: style.lide.slice(1) }, seen: seenBefore });
  ok('…a když ji mezitím smažeš v nastavení, už ne', tasks(r) === 'text' && !text(r.asked[0]).includes('pohovor v lékárně'), text(r.asked[0]).slice(0, 600));

  // zápis
  const calls = async (scene2, x) => { scene = scene2; const from = seen.length; const out = await ai.note({ image, messages: [{ from: 'them', text: 'v pondeli mam pohovor' }], ...x }); return { out, asked: seen.slice(from) }; };
  let w = await calls({ veci: [{ co: 'má pohovor', kdy: 'bude', den: '2026-12-28' }] }, { who: 'Klára', known: [{ co: 'má psa' }], now: new Date('2026-12-27T14:00:00Z') });
  ok('zápis dělá levný model a dostane snímek, kalendář, jméno a co už se ví', w.out.veci[0].den === '2026-12-28' && w.asked.length === 1 && w.asked[0].model === HAIKU && text(w.asked[0]).includes('AAAA') && text(w.asked[0]).includes('pondělí 28. 12. = 2026-12-28 (zítra)') && text(w.asked[0]).includes('Druhá strana: Klára') && text(w.asked[0]).includes('- má psa'), [w.out, w.asked.map((x) => x.model)]);
  ok('…bez někoho podobného odjinud se na něj neptá', !w.asked[0].body.system[0].text.includes('známe odjinud') && w.out.stejny === '', w.out);
  w = await calls({ veci: [], stejny: 'ANO', dukaz: ' to jsem ja z tinderu ' }, { who: 'Klára, klarinka_n', known: [], maybe: { jmeno: 'Klára', kde: 'Tinder', veci: 'má pohovor', jinam: 'Instagram', jak: 'bez háčků' } });
  ok('…jinak dostane i jeho záznam a vrátí důkaz', w.out.stejny === 'ano' && w.out.dukaz === 'to jsem ja z tinderu' && w.asked[0].body.system[0].text.includes('známe odjinud') && text(w.asked[0]).includes('Klára (Tinder). Zapsáno: má pohovor.'), w.out);
  w = await calls({ veci: 'nesmysl' }, { who: 'Klára' });
  ok('…nesmysl od AI nespadne', Array.isArray(w.out.veci) && !w.out.veci.length, w.out);
  ok('…a je v něm řečeno, ať si to nejdřív promyslí', text(w.asked[0]).includes('Než začneš psát, pečlivě si to promysli.') && !w.asked[0].body.thinking, text(w.asked[0]).slice(-200));
  w = await calls({ veci: [{ co: 'má pohovor' }], mysli: [0, 640] }, { who: 'Klára' });
  ok('…když přemýšlení přesto vynechá, napíše se to ještě jednou a důkladněji', w.asked.length === 2 && w.asked[0].body.output_config.effort === 'medium' && w.asked[1].body.output_config.effort === 'high' && w.out.usage.output_tokens_details.thinking_tokens === 640, [w.out, w.asked.length]);
  w = await calls({ veci: [{ co: 'má pohovor' }], mysli: [300] }, { who: 'Klára' });
  ok('…když přemýšlí, stačí to jednou', w.asked.length === 1, w.asked.length);
}

// ---------- popis stylu ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: NEW });
  scene = {}; const from = seen.length;
  const out = await ai.style({ messages: Array.from({ length: 12 }, (_, i) => ({ k: 'kamarad', t: `zprava cislo ${i}` })), cases: [] });
  const asked = seen.slice(from);
  ok('popis toho, jak člověk píše, dělá hlavní model, i u nového člověka', asked.length === 1 && asked[0].model === NEW && asked[0].body.output_config.effort === 'low' && !asked[0].body.thinking
    && out.text === 'Píšeš krátce.' && out.reakce.vtip === 'rýpneš si' && out.gender === 'muz', [asked.map((x) => x.model), out]);
}

// ---------- zahřívání ----------
for (let i = 0; i < 80 && !warm.length; i += 1) await sleep(50);
{
  const w = warm[0]?.body;
  const { asked: [{ body: fresh }] } = await hold(hot.ai, {});
  const { asked: [{ body: real }] } = await hold(hot.ai, {}, { who: 'z1', style: { lide: [{ id: 'k1', kde: [{ app: 'whatsapp', kdo: 'Karel Dub', konec: '' }], veci: [{ co: 'půjčí ti vrtačku' }], at: new Date().toISOString() }] } });
  const same = (k) => JSON.stringify(w?.[k]) === JSON.stringify(real[k]);
  ok('…hřeje se zadání se zápisníkem a uloží se s ním i to kratší pro nové lidi', w?.system.length === 2 && w.system[1].text === BOOK && fresh.system.length === 1 && JSON.stringify(fresh.system[0]) === JSON.stringify(w.system[0]), [w?.system.length, fresh.system.length]);
  ok('zahřívání píše jeden token a má stejné zadání, úsilí i tvar jako odpověď (jinak by se paměť netrefila)', w?.max_tokens === 1 && w.model === NEW && same('system') && same('output_config') && same('thinking'), { w: { ...w, system: '' }, real: { ...real, system: '', messages: '' } });
}

{
  ok('…a že ho API po jednom tokenu utne, není chyba, do logu nic nejde', hot.logs.length === 0, hot.logs);
  // zahřívání nejde (tady neznámý model): v logu je to jednou, ne po každém pokusu
  const n = seen.length;
  const cold = await brain({ CODEPSAT_MODEL: NEW, CODEPSAT_WARM: '1', ANTHROPIC_BASE_URL: `http://127.0.0.1:${PORT}/rozbite` });
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 100 && !cold.logs.length; i += 1) await sleep(50);
  ok('když zahřívání nejde, je to v logu srozumitelně', cold.logs.length === 1 && /zahřívání paměti nejde: .+pomalejší/.test(cold.logs[0]) && !/sk-test/.test(cold.logs[0]), [cold.logs, seen.length - n]);
}

server.close();
console.log(`\nhotovo, neshod ${bad}`);
process.exit(bad ? 1 : 0);
