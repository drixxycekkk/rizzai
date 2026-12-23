// Přepnutí na model, který přemýšlí vždycky (Sonnet 5.6), a záloha na Sonnet 5.5. Claude API je tu napodobenina, která se drží
// dokumentace: co nový model odmítne (400), že před odpovědí pošle blok s přemýšlením, že JSON chodí po celých polích,
// že občas nedodrží tvar a že seznam utne po první položce, když položka končí volným textem.
import http from 'node:http';

const PORT = 4184;
process.env.ANTHROPIC_API_KEY = 'sk-test-nic';
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${PORT}`;
delete process.env.ANTHROPIC_AUTH_TOKEN;

const { createAI } = await import('../lib/ai.mjs');
const { REPLY, REPLY_TEXT, REPLY_MINE, READ, laterShape, textTurns } = await import('../lib/prompt.mjs');

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 700)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NEW = 'claude-sonnet-5-6'; const OLD = 'claude-sonnet-5-5'; const HAIKU = 'claude-haiku-5-5';

// ---------- napodobenina ----------
let scene = {}; // co je „na snímku“ a jak se který model zachová
const seen = []; const warm = [];
const taskOf = (p) => (p.za_uzivatele ? 'text' : p.kdo ? 'mine' : p.names ? 'read' : p.last ? 'reply' : p.style ? 'style' : 'try');
const answers = {
  // konec chatu je text: řádek na bublinu, na začátku strana
  reply: () => ({ kind: 'chat', cizi: scene.cizi || 'ne', last: scene.last.map((m) => `${m.side === 'vpravo' ? 'P' : 'L'}: ${m.text}`).join('\n'), lang: 'cs', rozepsano: scene.rozepsano || '', podvod: scene.podvod || 'ne', pauza: scene.pauza || 'ne', vztah: scene.vztah || 'kamarad', situace: 's', odkud: scene.odkud || 'nic_nechce', tah: scene.tah || 'zareaguj', reply: scene.reply, problem: '' }),
  text: () => ({ za_uzivatele: 'nic', reply: Array.isArray(scene.second) ? scene.second.shift() : scene.second }),
  mine: () => ({ kdo: 'ja', reply: scene.second }),
  read: () => ({ kind: 'chat', app: 'instagram', messages: scene.last, names: [], private: false }),
  try: () => ({ reply: scene.reply }),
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
  const newer = body.model === NEW;
  const task = taskOf(body.output_config.format.schema.properties);
  const entry = { task, model: body.model, body, beta: req.headers['anthropic-beta'] || '', closed: false };
  res.on('close', () => { entry.closed = !res.writableEnded; });
  const fail = (status, type, message) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type, message } })); };
  const ev = (type, x) => { if (!res.destroyed) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`); };
  const end = (stop, more = {}) => { ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null, ...more }, usage: { input_tokens: 5000, output_tokens: 80 } }); ev('message_stop', {}); res.end(); };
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
  say([...pieces, '}']);
  ev('content_block_stop', { index });
  return end('end_turn');
}).listen(PORT);

async function brain(env) {
  for (const k of ['MODEL', 'SMART', 'EFFORT', 'THINK', 'READER', 'WAIT']) delete process.env[`CODEPSAT_${k}`];
  Object.assign(process.env, { CODEPSAT_WARM: '0', CODEPSAT_SLOW: '600', ...env });
  const notes = []; const paid = [];
  const ai = await createAI({ onSpare: (t) => notes.push(t), onUsage: (u, model) => paid.push([model, u?.output_tokens]) });
  return { ai, notes, paid };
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
  ok('…pole jdou v pořadí, na kterém stojí čtení za běhu', Object.keys(REPLY.schema.properties).join() === 'kind,cizi,dole,last,lang,rozepsano,podvod,pauza,vztah,situace,odkud,tah,navaz,reply,problem', Object.keys(REPLY.schema.properties));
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
  ok('usnulý chat: i druhé kolo píše nový model', r.out.reply === 'tak v kolik' && r.asked.map((x) => `${x.task} ${x.model}`).join() === `reply ${NEW},text ${NEW}` && isNew(r.asked[1].body), r.asked.map((x) => [x.task, x.model]));
  r = await hold(ai, { last: L('cau', '>jdem vecer ven?') });
  ok('naposled psal uživatel: pozná se to a druhé kolo jede taky na nejnižší úsilí', r.out.reply === 'tak v kolik' && r.asked.map((x) => x.task).join() === 'reply,mine' && r.asked[1].model === NEW && isNew(r.asked[1].body), r.asked.map((x) => [x.task, x.model, x.body.output_config.effort]));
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

// ---------- kontrola hotové odpovědi ----------
{
  const { ai } = await brain({ CODEPSAT_MODEL: NEW });
  const tasks = (r) => r.asked.map((x) => x.task).join();
  const ASK = { last: L('cau', '>no nazdar', 'pomuzes mi v sobotu s nabytkem?'), odkud: 'vi_jen_uzivatel', tah: 'zeptej_se' };
  let r = await hold(ai, { ...ASK, reply: 'prijdu a vezmu auto', second: 'a na jak dlouho to vidis?' });
  await sleep(50); // cena se dopíše chvilku po odpovědi
  ok('slib za uživatele: jednou se napíše znovu, i s důvodem', r.out.reply === 'a na jak dlouho to vidis?' && r.out.fixed === 'slib' && r.out.route === 'sonnet-oprava' && tasks(r) === 'reply,text' && /neprošel kontrolou: „prijdu a vezmu auto“/.test(r.asked[1].body.messages.at(-1).content) && r.out.spent.length === 2, [r.out, tasks(r)]);
  ok('…oprava snímek znovu neposílá', r.asked[1].body.messages.every((m) => typeof m.content === 'string'));
  r = await hold(ai, { ...ASK, reply: 'nemuzu, neco mam', second: 'nestiham to' });
  ok('…když je špatně i druhý pokus, zůstane první a ví se to', r.out.reply === 'nemuzu, neco mam' && r.out.flaw === 'slib' && !r.out.fixed && tasks(r) === 'reply,text', r.out);
  r = await hold(ai, { ...ASK, reply: 'prijdu', rozepsano: 'prijdu' });
  ok('…co uživatel sám rozepsal, se nekontroluje', r.out.reply === 'prijdu' && tasks(r) === 'reply', [r.out, tasks(r)]);
  r = await hold(ai, { last: L('dneska jsem konecne udelala ridicak'), reply: 'to je fakt tuff', second: 'gratuluju, kdy me svezes?' });
  ok('prázdná reakce se napíše znovu', r.out.reply === 'gratuluju, kdy me svezes?' && r.out.fixed === 'prazdne', r.out);
  const slang = { recent: [{ words: ['tuff'] }, { words: ['tuff'] }] };
  r = await hold(ai, { last: L('koupil jsem si novy boty'), reply: 'ty boty musi bejt tuff', second: 'a jakou barvu?' }, slang);
  ok('zakázané slovo, které AI stejně napsala, projde druhým pokusem', r.out.reply === 'a jakou barvu?' && r.out.fixed === 'slovo' && /„tuff“/.test(r.asked[1].body.messages.at(-1).content), r.out);
  const first = await hold(ai, {});
  r = await hold(ai, { second: ['Jo, kam?', 'a co kino?'] }, { seen: { last: first.out.last, texts: ['jo, kam?'], info: first.out.info, same: true } });
  ok('jiný návrh, který je zase stejný, se opraví', r.out.reply === 'a co kino?' && r.out.fixed === 'stejne' && r.out.same, r.out);
  ok('…a jde jinou cestou než minule', /minulé návrhy šly cestou „zareaguj“, teď zkus jinou/.test(r.asked[0].body.messages.at(-1).content), r.asked[0].body.messages.at(-1).content);
  r = await hold(ai, { vztah: 'prace', last: L('Dobrý den, stihnete to do pátku?'), reply: 'Jo, hned se na to podívám hh 😭' });
  ok('při vykání žádné „jo“, smích ani emoji', r.out.reply === 'Ano, hned se na to podívám', r.out);
  r = await hold(ai, {});
  ok('odpověď v pořádku: žádné volání navíc', r.asked.length === 1 && !r.out.fixed && !r.out.flaw, r.out);
}
{
  process.env.CODEPSAT_CHECK = '0';
  const { ai } = await brain({ CODEPSAT_MODEL: NEW });
  delete process.env.CODEPSAT_CHECK;
  const r = await hold(ai, { odkud: 'vi_jen_uzivatel', reply: 'prijdu' });
  ok('CODEPSAT_CHECK=0 kontrolu vypne', r.asked.length === 1 && r.out.reply === 'prijdu', r.out);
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
  r = await hold(ai, { pauza: 'ano', neu: 'premysli' });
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
  r = await hold(ai, { last: L('cau', '>jdem vecer ven?') });
  ok('…druhé kolo se středním úsilím', r.asked[1].model === OLD && r.asked[1].body.output_config.effort === 'medium' && isOld(r.asked[1].body, REPLY_MINE), { ...r.asked[1]?.body, system: '', messages: '' });
  r = await hold(ai, { alt: '400' });
  ok('…chyba se nikam nepřeposílá', r.out.error === 'bad_request' && r.asked.length === 1 && !notes.length, [r.out, r.asked.length]);
}
{
  const { ai } = await brain({ CODEPSAT_MODEL: OLD, CODEPSAT_SMART: OLD });
  const r = await hold(ai, { vztah: 'rande' });
  ok('…ani se zapnutým CODEPSAT_SMART', r.asked.length === 1 && r.out.model === OLD, r.asked.map((x) => [x.task, x.model]));
}

// ---------- zahřívání ----------
for (let i = 0; i < 80 && !warm.length; i += 1) await sleep(50);
{
  const w = warm[0]?.body;
  const { asked: [{ body: real }] } = await hold(hot.ai, {});
  const same = (k) => JSON.stringify(w?.[k]) === JSON.stringify(real[k]);
  ok('zahřívání píše jeden token a má stejné zadání, úsilí i tvar jako odpověď (jinak by se paměť netrefila)', w?.max_tokens === 1 && w.model === NEW && same('system') && same('output_config') && same('thinking'), { w: { ...w, system: '' }, real: { ...real, system: '', messages: '' } });
}

server.close();
console.log(`\nhotovo, neshod ${bad}`);
process.exit(bad ? 1 : 0);
