// Učení z chatů: co se z podržení pozná, co se zapamatuje a jak se to dostane k AI. AI i úložiště jsou tu napodobeniny v paměti.
process.env.CODEPSAT_LEARN_RETRY = '30';
process.env.CODEPSAT_KLID = '150'; // klid, po kterém se z rozhovoru píšou poznámky
const { createLearning, outcomeOf, resolve, replay, grow, casesOf, maskMore, similarity, toText, fromText, headOf, newSince, isGuide } = await import('../lib/learning.mjs');
import fs from 'node:fs';
const { ownMessages, habits, examples, usualMax, pairs } = await import('../lib/habits.mjs');
const { replyRequest, requestParts, styleRequest, textTurns, mineTurns, STYLE, REACTS, reactLines } = await import('../lib/prompt.mjs');
const { fit, langOf } = await import('../lib/fit.mjs');

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 600)); };
const me = (text) => ({ from: 'me', text });
const them = (text) => ({ from: 'them', text });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- co se stalo s návrhem ----------
{
  const chat = [me('asi nic moc dneska'), them('nechces nekam zajit vecer?')];
  const row = (reply, more = {}) => ({ reply, messages: chat, outcome: null, sent: null, ...more });
  let a = row('jasne, v osm u kina?');
  let r = resolve([a], chat);
  ok('chat se nezměnil a chce další návrh → again', r.length === 1 && r[0].row === a && r[0].outcome === 'again' && r[0].sent === null, r);
  ok('…podruhé už se totéž nehlásí', resolve([row('x', { outcome: 'again' })], chat).length === 0);

  a = row('jasne, v osm u kina?', { outcome: 'again' });
  let b = row('a co zajit nekam na pivo?');
  const later = [...chat, me('A co zajít někam na pivo'), them('jo to muzem')];
  r = resolve([b, a], later);
  ok('poslal druhý návrh: druhý je sent, první again i s tím, co poslal', r.find((x) => x.row === b)?.outcome === 'sent' && r.find((x) => x.row === a)?.outcome === 'again' && r.find((x) => x.row === a).sent === 'A co zajít někam na pivo', r.map((x) => [x.row.reply, x.outcome, x.sent]));
  r = resolve([b, a], [...chat, me('jasne v osm u kina'), them('ok')]);
  ok('vrátil se k prvnímu návrhu: sent má první', r.find((x) => x.row === a)?.outcome === 'sent' && r.find((x) => x.row === b)?.outcome === 'again', r.map((x) => [x.row.reply, x.outcome]));
  r = resolve([b, a], [...chat, me('dneska fakt nestiham'), them('skoda')]);
  ok('nepoužil žádný: „napsal něco jiného“ má ten poslední, starší jen again', r.find((x) => x.row === b)?.outcome === 'own' && r.find((x) => x.row === a)?.outcome === 'again', r.map((x) => [x.row.reply, x.outcome]));
  ok('psal jen ten druhý → nevíme nic', resolve([row('x y z')], [...chat, them('hele?')]).length === 0);
  const pes = [me('umi tohle rufus?'), them('nee rufus umi jen aportovat a tak')];
  ok('jméno smazané jen v jednom přepisu: pořád stejný chat', newSince(pes, [me('umi tohle [jméno]?'), them('nee [jméno] umi jen aportovat a tak'), me('haha')])?.length === 1);
  ok('…ale jiná zpráva se s ním nesplete', newSince(pes, [me('kde je [jméno]?'), them('nee [jméno] neumi vubec nic')]) === null && newSince([them('ahoj')], [them('[jméno]')]) === null);
  ok('fotka přepsaná jednou jako [fotka] a podruhé jako [příspěvek] je pořád ta samá', newSince([me('takhle budem vypadat za rok'), them('[gif]')], [me('takhle budem vypadat za rok'), them('[fotka]')])?.length === 0);
  ok('…druhá fotka za ní se pozná jako nová', newSince([me('takhle budem vypadat za rok'), them('[gif]')], [me('takhle budem vypadat za rok'), them('[fotka]'), them('[fotka]')])?.length === 1);
  ok('jiný chat → nic', resolve([row('x y z')], [them('uplne jina konverzace tady'), me('moje jina zprava tam')]).length === 0);
  ok('hotový osud se nepřepisuje', resolve([row('x', { outcome: 'own', sent: 'y' })], [...chat, me('x')]).length === 0);

  ok('návrh poslaný s fotkou je pořád sent', outcomeOf('tady to mas', [me('[fotka]'), me('tady to mas')]).outcome === 'sent');
  ok('návrh ve dvou bublinách je sent', outcomeOf('jo jasne, v osm u kina', [me('jo jasne'), me('v osm u kina')]).outcome === 'sent');
  ok('pozdrav navíc před návrhem nevadí', outcomeOf('v osm u kina jak vzdycky', [me('cus'), me('v osm u kina jak vzdycky')]).outcome === 'sent');
  ok('jen nálepka = napsal něco jiného', outcomeOf('tak jo', [me('[nálepka]')]).outcome === 'own');
  ok('podobnost: moc rozdílná délka se nepočítá', similarity('ahoj', 'ahoj jak se dneska mas', { min: 0.8 }) === 0 && similarity('ahoj', 'Áhoj!') === 1);
}

// ---------- co se zapamatuje ----------
{
  const chat = [them('kam pujdem'), me('nekam ven asi')];
  let s = grow(null, [...chat, me('jasne v osm u kina'), me('😭😭')], 'kamarad', [{ reply: 'jasne, v osm u kina?' }]);
  ok('naše návrhy mezi jeho zprávy nepatří, samotné emoji ano', JSON.stringify(s.zpravy) === JSON.stringify([{ k: 'kamarad', t: 'nekam ven asi', na: 'kam pujdem' }, { k: 'kamarad', t: '😭😭' }]) && s.fresh === 2, s);
  {
    // na co odpověděl: poslední zpráva druhé strany těsně před ním
    const talk = [me('cau'), them('tak co'), them('kde jsi?'), me('jeste v praci'), me('uz se balim'), them('[jméno] rikala ze [odkaz] nejde'), me('zkusim to z pocitace'), them('[fotka]'), me('ty jo to je kus'), them('koukam na to uz hodinu a nic'), me('nech to na zitra')];
    const g = grow(null, talk, 'kamarad', []).zpravy;
    ok('u jeho zprávy zůstane i to, na co odpovídala; když začal sám nebo pokračuje, nic', g.map((m) => m.na ?? '-').join('|') === '-|tak co kde jsi?|-|rikala ze nejde|[fotka]|koukam na to uz hodinu a nic', g);
    const later = grow({ zpravy: [{ k: null, t: 'jeste v praci' }] }, talk, 'kamarad', []).zpravy;
    ok('…u dřív zapamatované zprávy se to doplní', later[0].na === 'tak co kde jsi?' && later[0].k === 'kamarad', later[0]);
  }
  s = grow(null, [me('jasne v osm u kina a vem i petra')], null, [{ reply: 'jasne, v osm u kina' }]);
  ok('náš návrh s něčím navíc taky ne', s.zpravy.length === 0, s);
  s = grow(null, [me('jo jasne'), me('v osm')], null, [{ reply: 'jo jasne, v osm', outcome: 'sent', sent: 'jo jasne v osm' }]);
  ok('návrh poslaný po kouskách taky ne', s.zpravy.length === 0, s);
  s = grow(null, [them('jdes?'), me('jj jasny')], null, [{ reply: 'jj jasny', messages: [them('uplne jiny chat s nekym'), me('o necem jinem')] }]);
  ok('krátké „jj jasny“ v jiném chatu si napsal sám', s.zpravy.length === 1, s);
  s = grow(grow(null, [me('jasne v osm u kina')], null, [{ reply: 'jasne, v osm u kina?' }]), [me('jasne v osm u kina'), me('uz se tesim')], null, [{ reply: 'neco uplne jineho' }]);
  ok('naši odeslanou větu pozná i po čase, kdy už návrh mezi posledními není', JSON.stringify(s.zpravy.map((m) => m.t)) === '["uz se tesim"]', s);
  s = grow({ zpravy: [{ k: null, t: 'nekam ven asi' }], fresh: 0 }, chat, 'rande', []);
  ok('když se vztah pozná později, doplní se', s.zpravy.length === 1 && s.zpravy[0].k === 'rande' && s.fresh === 0, s);
  s = { zpravy: [] };
  s = grow(s, [me('dobry den poslu to zitra')], 'prace', []);
  for (let i = 0; i < 200; i += 1) s = grow(s, [me(`zprava cislo ${i}`)], i % 2 ? 'kamarad' : 'rande', []);
  ok('zprávy kamarádům nevytlačí ty z práce a záznam neroste donekonečna', s.zpravy.length === 81 && s.zpravy[0].k === 'prace' && s.zpravy.at(-1).t === 'zprava cislo 199' && s.samples.length === 40, s.zpravy.length);
  s = grow({ samples: ['stara zprava'], text: 'Píšeš krátce.', fresh: 3 }, [me('nova zprava tady')], 'kamarad', []);
  ok('starší záznam (jen samples) se převede a nic neztratí', s.zpravy.length === 2 && s.zpravy[0].t === 'stara zprava' && s.text === 'Píšeš krátce.' && s.fresh === 4, s);
}

// ---------- paměť na rozjetý chat ----------
{
  const { joinTalk } = await import('../lib/talk.mjs');
  const a = [them('kam pojedem v lete'), me('ja bych k mori'), them('chorvatsko?'), me('jj klidne tam pojedem')];
  const b = [them('chorvatsko?'), me('jj klidne tam pojedem'), them('tak ja najdu ubytko'), me('super')];
  const t = (l) => l.map((m) => m.text).join('|');
  ok('nový snímek naváže na starší zprávy', t(joinTalk(a, b)) === 'kam pojedem v lete|ja bych k mori|chorvatsko?|jj klidne tam pojedem|tak ja najdu ubytko|super', t(joinTalk(a, b)));
  ok('…nic se nezdvojí', joinTalk(a, a).length === 4 && joinTalk(joinTalk(a, b), b).length === 6 && joinTalk(joinTalk(a, b), a).length === 6);
  ok('…nahoře useknutá zpráva nevadí', t(joinTalk(a, [them('sko?'), me('jj klidne tam pojedem'), them('tak ja najdu ubytko')])) === 'kam pojedem v lete|ja bych k mori|chorvatsko?|jj klidne tam pojedem|tak ja najdu ubytko');
  ok('…když na sebe nenavazují, platí jen nový snímek', joinTalk(a, [them('uplne jina vec o praci'), me('jasny')]).length === 2 && joinTalk(null, a).length === 4 && joinTalk(a, []).length === 4);
}

// ---------- přepočítání starších chatů ----------
{
  const c1 = [me('asi nic moc dneska'), them('nechces nekam zajit vecer?')];
  const c2 = [...c1, me('Jasně, v osm u kina'), them('platí')];
  const c3 = [...c2, me('uz se tesim na popcorn'), them('ja taky')];
  const rows = [
    { id: 1, messages: c1, whom: 'kamarad', reply: 'a co pivo?', outcome: null, sent: null },
    { id: 2, messages: c1, whom: 'kamarad', reply: 'jasne, v osm u kina?', outcome: 'own', sent: 'neco spatne' },
    { id: 3, messages: c2, whom: 'kamarad', reply: 'super', outcome: null, sent: null },
    { id: 4, messages: c3, whom: 'kamarad', reply: 'vezmu slany', outcome: 'sent', sent: 'vezmu slany' },
  ];
  const r = await replay(rows);
  const by = Object.fromEntries(r.changes.map((c) => [c.id, c]));
  ok('zpětně se pozná odmítnutý návrh i ten poslaný', by[1]?.outcome === 'again' && by[2]?.outcome === 'sent' && by[2].sent === 'Jasně, v osm u kina' && by[3]?.outcome === 'own', r.changes);
  ok('co už z chatů poznat nejde, zůstane, jak bylo', !by[4] && r.rows[3].outcome === 'sent', r.rows[3]);
  ok('z ukázek zmizí naše věty a jeho zůstanou', JSON.stringify(r.style.zpravy.map((m) => m.t)) === JSON.stringify(['asi nic moc dneska', 'uz se tesim na popcorn']), r.style.zpravy);
}

// ---------- jména ----------
{
  const names = ['Honza', 'Petra Nováková', 'Marek', 'Eva', 'Zuzka'];
  const cases = { 'čau Honzo, piš Markovi': 'čau [jméno], piš [jméno]', 'viděl jsem Evu a Zuzce volal Petře Novákové': 'viděl jsem [jméno] a [jméno] volal [jméno] [jméno]', 'v pět u kina, je to event': 'v pět u kina, je to event', 'pošli to na 777 123 456': 'pošli to na [číslo]' };
  for (const [a, b] of Object.entries(cases)) ok(`jména v jiném tvaru: ${b}`, maskMore(a, names) === b, maskMore(a, names));
}

// ---------- zvyky v číslech ----------
const FRIEND = ['uz jedu domu a nestiham to', 'jj', 'ty jo to je hustý vole', 'nevim jestli to dneska stihnu', 'kdyz prijdes tak mi napis', 'mam ted hodne prace doma', 'proc jsi mi to nerekl driv', 'dneska vecer hrajem u nas', 'ok', 'to je uplne stejny jako vcera', 'kup mi cestou rohliky', 'asi to nechame na zitra', 'ja uz jsem tam byl', 'musim jeste vyvencit psa', 'nn', 'zitra uz mam volno', '😭😭', 'nekde to tu bude'];
const WORK = ['Dobrý den, podklady pošlu zítra dopoledne.', 'Děkuji, v pondělí se Vám ozvu.', 'Dobrý den, faktura je v příloze.'];
const LEARNED = { v: 3, zpravy: [...FRIEND.map((t) => ({ k: 'kamarad', t })), ...WORK.map((t) => ({ k: 'prace', t }))], text: 'Píšeš krátce a malými písmeny.', navrhy: 'Návrhy zkracuješ.', gender: 'muz' };
{
  const h = habits(ownMessages(LEARNED));
  ok('zvyky: délka, písmena, háčky, čárky, začátek, smích, otázky', /obvykle \d až \d slov/.test(h) && h.includes('začíná malým písmenem') && h.includes('bez háčků') && h.includes('čárky ve větě nepíše') && h.includes('nezačíná slovy') && h.includes('„haha“ ani „xd“ nepíše') && h.includes('otázku na konec přidává málokdy'), h);
  ok('…z pár zpráv se nic netvrdí', habits(FRIEND.slice(0, 5)) === '' && usualMax(FRIEND.slice(0, 5)) === null);
  ok('…u smíchu jen jak ho píše, ne jak často (o tom rozhoduje lib/spice.mjs)', /když se směje, píše „hh“(?!.*v každé)/.test(habits(['to je fakt hh', 'jasny jdu na to', 'hh nevim', 'uz letim domu', 'hhh dobry', 'kde jsi', 'hh jj', 'zitra v pet'])), habits(['to je fakt hh', 'jasny jdu na to', 'hh nevim', 'uz letim domu', 'hhh dobry', 'kde jsi', 'hh jj', 'zitra v pet']));
  ok('kamarádi a práce se nemíchají', ownMessages(LEARNED).length === FRIEND.length && ownMessages(LEARNED, 'obchod').length === 3 && ownMessages(LEARNED, 'rande').length === FRIEND.length);
  ok('ukázky: nejvýš pár jednoslovných, nejnovější nakonec', examples(FRIEND, 8).length === 8 && examples(FRIEND, 8).at(-1) === 'nekde to tu bude' && examples(FRIEND, 8).filter((t) => !t.includes(' ')).length <= 2, examples(FRIEND, 8));
}

// ---------- co dostane AI ----------
{
  const q = replyRequest({ style: LEARNED });
  ok('snímek: popis, čísla, co na návrzích mění, ukázky i to, jak píše do práce', ['Takhle uživatel obvykle píše', 'Spočítané z jeho zpráv: obvykle', 'Návrhy zkracuješ.', 'v mužském rodě', '- „nekde to tu bude“', 'Do práce, zákazníkům a cizím lidem píše takhle:\n- „Dobrý den, podklady pošlu zítra dopoledne.“', 'drž se snímku'].every((x) => q.includes(x)), q);
  const friend = replyRequest({ style: LEARNED, mine: true, whom: 'kamarad' });
  ok('kamarádovi: žádné ukázky z práce', friend.includes('„nekde to tu bude“') && !friend.includes('Dobrý den'), friend);
  const work = replyRequest({ style: LEARNED, mine: true, whom: 'obchod' });
  ok('zákazníkovi: žádné zprávy kamarádům ani jejich čísla', work.includes('„Děkuji, v pondělí se Vám ozvu.“') && !work.includes('rohliky') && !work.includes('bez háčků'), work);
  const only = { ...LEARNED, zpravy: LEARNED.zpravy.filter((m) => m.k === 'kamarad') };
  ok('do práce ještě nepsal: řekne se, že má být slušně', /piš slušně a s háčky/.test(replyRequest({ style: only, mine: true, whom: 'prace' })) && !replyRequest({ style: only, mine: true, whom: 'prace' }).includes('rohliky'));
  ok('ukázky pomáhají už od třetí zprávy, popis být nemusí', replyRequest({ style: { zpravy: FRIEND.slice(0, 4).map((t) => ({ k: null, t })) } }).includes('Ukázky jeho zpráv') && !replyRequest({ style: { zpravy: FRIEND.slice(0, 2).map((t) => ({ k: null, t })) } }).includes('Ukázky'));
  ok('nikdo naučený: zadání jako dřív', /^Napiš, co mám odepsat\. Dnes je [^\n]+$/.test(replyRequest({})) && replyRequest({ style: null, mine: true }) === '');
  const last = [me('jj'), them('co delas?')];
  ok('nejvýš tolik slov, kolik sám píše', /nejvýš 6 slov/.test(textTurns(last, { vztah: 'kamarad', lang: 'cz' }, '', 6).at(-1).content) && /nejvýš 8 slov/.test(mineTurns([them('a'), me('jj')], '', 'cs', 'kamarad', 8).at(-1).content));
  ok('jazyk „cz“ je čeština, ne cizí jazyk', langOf('cz') === 'cs' && langOf('Czech') === 'cs' && langOf('slk') === 'sk' && langOf('en-US') === 'en' && !/jazyk/.test(textTurns(last, { lang: 'cz' }, '').at(-1).content) && !/Jazyk/.test(mineTurns([them('a'), me('jj')], '', 'CZ').at(-1).content) && /jazyk: en/.test(textTurns(last, { lang: 'English' }, '').at(-1).content));

  const cases = casesOf([
    { reply: 'jo jasne, v osm?', outcome: 'edited', sent: 'v osm', messages: [them('kdy prijdes')] }, { reply: 'super', outcome: 'sent', sent: 'super', messages: [them('platí')] },
    { reply: 'nevime nic', outcome: null, sent: null, messages: [] }, { reply: 'a co pivo?', outcome: 'again', sent: null, messages: [them('kam jdem')] }, { reply: 'hahaha', outcome: 'own', sent: '[nálepka]', messages: [them('x')] },
  ]);
  ok('do popisu stylu jdou známé osudy návrhů, neznámé a samotné nálepky ne', cases.length === 3, cases);
  const yn = (tah, outcome) => casesOf([{ reply: 'jo mam ho', outcome, sent: outcome === 'sent' ? 'jo mam ho' : null, messages: [them('mas stan?')], info: { tah } }]).length;
  ok('…„ano“, po kterém si řekl o „ne“, není špatný návrh, ale poslané se počítá', yn('ano_ne', 'again') === 0 && yn('ano_ne', 'sent') === 1 && yn('odpovez', 'again') === 1);
  const sr = styleRequest({ messages: LEARNED.zpravy, cases });
  ok('…zvlášť kamarádi, zvlášť práce, a co s návrhy udělal', /kamarádům, rodině a na rande:\n- „uz jedu/.test(sr) && /zákazníkům a cizím lidem:\n- „Dobrý den/.test(sr) && sr.includes('na „kdy prijdes“ AI navrhla „jo jasne, v osm?“: upravil na „v osm“') && sr.includes('AI navrhla „super“: poslal beze změny') && sr.includes('AI navrhla „a co pivo?“: chtěl jiný'), sr);
  ok('…schéma chce i to, co na návrzích mění, a jak na co reaguje', STYLE.schema.required.includes('navrhy') && Object.keys(REACTS).every((k) => STYLE.schema.properties.reakce.required.includes(k)));
  ok('…u zpráv, kde to víme, je i na co odpověděl', styleRequest({ messages: [{ k: 'kamarad', t: 'jj v osm', na: 'kdy prijdes?' }, { k: 'kamarad', t: 'uz jedu' }] }).includes('- na „kdy prijdes?“ odepsal „jj v osm“\n- „uz jedu“'));
}

// ---------- jak na co reaguje ----------
{
  const DUO = [['kamarad', 'mam ridicak!!', 'tak to si koupim prilbu'], ['kamarad', 'kdy prijdes?', 'v osm'], ['rande', 'slusi ti to', 'tobe vic'], ['kamarad', 'boli me hlava', 'dej si vodu a spi'], ['rodina', 'koupis chleba?', 'jj'], ['kamarad', 'co delas?', 'nic'], ['kamarad', 'prsi tu', 'aspon mas umyty auto'], ['kamarad', 'jdes ven?', 'za hodku'], ['kamarad', 'mas cas?', 'na tebe jo'], ['prace', 'Pošlete to dnes?', 'Ano, do večera to máte.']];
  const S = { v: 4, zpravy: DUO.map(([k, na, t]) => ({ k, na, t })), text: 'Píšeš krátce.', reakce: { vtip: 'Hned to vrátíš, krátce.', smutne: 'Poradíš něco praktického. Směješ se u toho.', radost: 'Popíchneš, třeba „tak to si koupim prilbu“', flirt: '', domluva: 'jen potvrdíš', bezne: 'xd' } };
  ok('dvojice: od nejstarší, na otázky nejvýš půlka, práce zvlášť', pairs(S, null, 6).map((m) => m.t).join('|') === 'tobe vic|dej si vodu a spi|nic|aspon mas umyty auto|za hodku|na tebe jo' && pairs(S, 'prace', 6).length === 1, pairs(S, null, 6));
  ok('popis reakcí: prázdné, smích ani citace se k AI nedostanou', reactLines(S.reakce) === `- ${REACTS.vtip}: Hned to vrátíš, krátce\n- ${REACTS.smutne}: Poradíš něco praktického\n- ${REACTS.radost}: Popíchneš,\n- ${REACTS.domluva}: jen potvrdíš`.replace('Popíchneš,', 'Popíchneš'), reactLines(S.reakce));
  const { before, after } = requestParts({ style: S });
  ok('snímek: dvojice i to, jak reaguje, jsou před ním, v části, kterou si API pamatuje', before.includes('- „mam ridicak!!“ → „tak to si koupim prilbu“') && before.includes('slova, obsah, jména, místa ani plány z nich nepřebírej') && !before.includes('Ukázky jeho zpráv') && before.includes(`- ${REACTS.vtip}: Hned to vrátíš, krátce`) && !after.includes('reaguje takhle'), [before, after]);
  const work = requestParts({ style: S, mine: true, whom: 'prace' });
  ok('…do práce z toho nejde nic', !work.before.includes('prilbu') && !`${work.before}${work.after}`.includes('Hned to vrátíš'), work);
  const few = requestParts({ style: { ...S, zpravy: S.zpravy.slice(0, 4), reakce: null } });
  ok('…z pár dvojic se nic netvrdí, zůstanou obyčejné ukázky', few.before.includes('Ukázky jeho zpráv') && !few.before.includes('→') && !`${few.before}${few.after}`.includes('reaguje takhle'), few);
}

// ---------- poslední úprava odpovědi ----------
{
  const own = ownMessages(LEARNED);
  const f = (want, reply, samples = own, lang = 'cs') => { const g = fit(reply, [], samples, lang); ok(`úprava: ${reply} → ${want}`, g === want, g); };
  f('platim pivem plot je odolny ja taky', 'platím pivem, plot je odolný, já taky');
  f('to je smula', 'tak to je smůla');
  f('ne, prijdu az v osm', 'ne, přijdu až v osm');
  f('tak se stav vecer', 'Tak se stav večer');
  f('bude to 1,5 hodiny asi', 'bude to 1,5 hodiny, asi');
  f('Dobrý den, ano, v pondělí to bude hotové.', 'Dobrý den, ano, v pondělí to bude hotové.', ownMessages(LEARNED, 'prace'));
  f('Dobrý den, ano, v pondělí to bude hotové.', 'Dobrý den, ano, v pondělí to bude hotové.', ownMessages({ zpravy: FRIEND.map((t) => ({ k: 'kamarad', t })) }, 'obchod'));
}

// ---------- celé učení ----------
function world({ row = {}, read, style, note = () => ({ veci: [] }), days = 0, shots = new Map() } = {}) {
  const phone = { learn: true, style: null, ...row };
  const chats = []; const logs = []; const hits = {}; const seen = { read: 0, style: [], note: [] };
  const phones = {
    get: async () => structuredClone(phone), set: async (id, f) => { Object.assign(phone, structuredClone(f)); }, list: async () => [{ id: 'p', ...structuredClone(phone) }],
    chats: {
      recent: async (id, n) => structuredClone(chats.slice(-n).reverse()), add: async (c) => { const made = { id: chats.length + 1, created_at: '2026-12-23T10:00:00Z', sent: null, outcome: null, ...structuredClone(c) }; chats.push(made); return made; },
      ids: async () => chats.map(({ id, created_at }) => ({ id, created_at })),
      update: async (id, f) => { Object.assign(chats.find((c) => c.id === id), f); }, clear: async () => { chats.length = 0; }, purge: async () => {},
    },
  };
  const ai = {
    model: 'claude-haiku-5-5',
    read: async (x) => { seen.read += 1; return { kind: 'chat', app: 'instagram', names: [], private: false, ...(await read(x, seen.read)) }; },
    style: async (x) => { seen.style.push(structuredClone(x)); return style || { text: 'Píšeš krátce.', navrhy: 'Návrhy zkracuješ.', gender: 'muz' }; },
    note: async (x) => { seen.note.push(structuredClone(x)); return note(x, seen.note.length); },
  };
  const down = { now: false };
  const pictures = {
    save: async (r, x) => { if (!x || down.now) throw new Error('úložiště neodpovídá'); shots.set(r.id, x); },
    drop: async (list) => { if (down.now) throw new Error('úložiště neodpovídá'); for (const r of list) shots.delete(r.id); }, purge: async () => {},
    who: () => down.name || null, name: async (p, x) => { down.name = x; },
  };
  const L = createLearning({ ai, phones, pictures, log: (x) => logs.push(x), days, hit: (k) => { hits[k] = (hits[k] || 0) + 1; } });
  const show = (job) => L.observe({ phone: 'p', image: { type: 'image/jpeg', data: '/9g=' }, ...job }); // jen podržení, rozhovor běží dál
  return { L, phone, chats, logs, seen, hits, shots, down, show, hold: async (job) => { show(job); await L.drain(); } };
}
{
  let chat = [me('asi nic moc dneska'), them('nechces nekam zajit vecer s Honzou?')];
  const w = world({ read: async () => ({ messages: chat, names: ['Honzou', 'Honza'] }) });
  await w.hold({ id: 1, reply: 'jasne, v osm u kina?', nth: 1, route: 'sonnet', model: 'claude-sonnet-5-5', ms: 3100, version: 4, info: { situace: '„nechces zajit“ pozvání s Honzou', tah: 'zeptej_se', odkud: 'vi_jen_uzivatel', lang: 'cz', turn: 'them', rozepsano: 'tajny text', pauza: 'ne' }, whom: 'kamarad' });
  await w.hold({ id: 1, reply: 'a co zajit s Honzíkem na pivo?', nth: 2, whom: 'kamarad' });
  ok('další návrh na stejné obrazovce se uloží a snímek se kvůli němu nečte znovu', w.chats.length === 2 && w.seen.read === 1 && w.chats[1].chat === w.chats[0].chat, [w.chats, w.seen.read]);
  ok('…první je označený jako odmítnutý', w.chats[0].outcome === 'again' && w.chats[1].outcome === null, w.chats.map((c) => c.outcome));
  ok('…jména zůstanou v uloženém návrhu, do stylu se nedostanou ani v jiném tvaru', w.chats[1].reply === 'a co zajit s Honzíkem na pivo?' && !/Honz/.test(JSON.stringify(w.phone.style)), [w.chats[1].reply, w.phone.style]);
  const i = w.chats[0].info;
  ok('rozbor: jak to AI pochopila, co měl rozepsané, jména z chatu, kudy a jak rychle', i.situace === '„nechces zajit“ pozvání s Honzou' && i.tah === 'zeptej_se' && i.odkud === 'vi_jen_uzivatel' && i.jazyk === 'cs' && i.navrh === 1 && i.cesta === 'sonnet' && i.ms === 3100 && i.zkratka === 4 && i.rozepsano === 'tajny text' && i.jmena.join() === 'Honzou,Honza' && !('pauza' in i), i);
  ok('…a model, který odpověď opravdu napsal', w.chats[0].model === 'claude-sonnet-5-5' && w.chats[1].model === 'claude-haiku-5-5');
  chat = [...chat, me('a co zajit na pivo'), them('jo to muzem')];
  await w.hold({ id: 2, reply: 'tak v osm' });
  ok('poslal druhý návrh: nic z toho se nenaučí jako jeho styl', w.chats[1].outcome === 'edited' || w.chats[1].outcome === 'sent', w.chats.map((c) => [c.reply, c.outcome]));
  ok('…v ukázkách je jen to, co napsal sám', JSON.stringify(w.phone.style.zpravy.map((m) => m.t)) === JSON.stringify(['asi nic moc dneska']), w.phone.style.zpravy);
  ok('komu píše, se u stejného chatu doplní z minula', w.chats[2].whom === 'kamarad', w.chats[2].whom);
  ok('v logu není text chatu', !/pivo|kina|nechces|Honz/.test(w.logs.join('\n')), w.logs);
}
{
  // rychlé čtení a pečlivý přepis se neshodly, kdo co napsal: do stylu by se dostala cizí slova
  let chat = [them('kam pujdem'), me('nekam ven asi')];
  const w = world({ read: async () => ({ messages: chat }) });
  const sure = [];
  await w.hold({ id: 1, reply: 'tak jo', last: chat, whom: 'kamarad', onRead: (_, ok) => sure.push(ok) });
  chat = [me('ja uz jsem v posteli'), them('tak dobrou'), me('zitra ti napisu hned rano')];
  await w.hold({ id: 2, reply: 'dobrou', last: chat.map((m) => ({ ...m, from: m.from === 'me' ? 'them' : 'me' })), whom: 'kamarad', onRead: (_, ok) => sure.push(ok) });
  ok('…ví to i paměť na rozjetý chat, ať si strany nepoplete', sure.join() === 'true,false', sure);
  ok('když není jisté, kdo co napsal, nic se z chatu nenaučí', JSON.stringify(w.phone.style.zpravy.map((m) => m.t)) === '["nekam ven asi"]', w.phone.style);
  ok('…uloží se s poznámkou a v přehledu je vidět, kolikrát se to stalo', w.chats.length === 2 && w.chats[0].sides_ok === true && w.chats[1].sides_ok === false && w.hits.uceni_ok === 2 && w.hits.uceni_strany === 1, [w.chats, w.hits]);
}
{
  const w = world({ read: async () => ({ messages: [me('tajne zdravi'), them('co je ti')], private: true }) });
  await w.hold({ id: 1, reply: 'to je mi lito' });
  await w.hold({ id: 1, reply: 'drz se' });
  ok('citlivý chat: neuloží se ani další návrh a snímek se nečte dvakrát', w.chats.length === 0 && w.seen.read === 1 && !w.phone.style, [w.chats, w.logs]);
}
{
  const w = world({ read: async (x, n) => { if (n === 1) throw Object.assign(new Error('moc'), { code: 'rate_limit' }); return { messages: [me('ahoj jak je'), them('dobry')] }; } });
  await w.hold({ id: 1, reply: 'super' });
  ok('když je AI chvilku přetížená, přepis se zkusí znovu a neztratí se', w.chats.length === 1 && w.seen.read === 2, w.logs);
  const x = world({ read: async () => { throw Object.assign(new Error('spatne'), { code: 'bad_request' }); } });
  await x.hold({ id: 1, reply: 'super' });
  ok('…chybný požadavek se neopakuje', x.seen.read === 1 && x.chats.length === 0 && /učení chyba: spatne/.test(x.logs.join()), x.logs);
  const y = world({ read: async (j, n) => { if (n === 1) throw Object.assign(new Error('spatne'), { code: 'bad_request' }); return { messages: [me('ahoj jak je'), them('dobry')] }; } });
  await y.hold({ id: 1, reply: 'super' }); await y.hold({ id: 1, reply: 'to rad slysim' });
  ok('…když se první přepis nepovedl, další návrh si snímek přečte sám', y.chats.length === 1 && y.seen.read === 2);
}
{
  // starší záznam: v ukázkách naše věta, osudy návrhů chybí
  const w = world({ row: { style: { samples: ['asi nic moc dneska', 'v osm u kina jak vzdycky'], text: 'Starý popis.', gender: 'muz', fresh: 2 } }, read: async () => ({ messages: [them('uplne jiny chat dneska'), me('jeste nevim co bude')] }) });
  const c1 = [me('asi nic moc dneska'), them('nechces nekam zajit vecer?')];
  const texts = ['uz jedu domu a nestiham', 'kup mi cestou rohliky', 'zitra uz mam volno', 'musim jeste vyvencit psa', 'nekde to tu bude', 'proc jsi to nerekl', 'dneska hrajem u nas', 'to je jako vcera', 'asi to nechame byt'];
  const add = (messages, reply, more) => w.chats.push({ id: w.chats.length + 1, chat: toText(messages), reply, whom: 'kamarad', outcome: null, sent: null, ...more });
  add(c1, 'a co pivo?'); add(c1, 'v osm u kina jak vzdycky?');
  add([...c1, me('v osm u kina jak vzdycky'), them('platí')], 'super');
  for (const t of texts) add([them(`zprava k tomu ${t}`), me(t)], 'nic');
  await w.hold({ id: 7, reply: 'uvidime' });
  ok('starší záznam se jednou přepočítá ze všech uložených chatů', w.phone.style.v === 4 && w.phone.style.zpravy.filter((m) => /^zprava k tomu/.test(m.na || '')).length === 9 && !w.phone.style.zpravy.some((m) => /kina/.test(m.t)) && w.phone.style.zpravy.length === 11 && w.chats[0].outcome === 'again' && w.chats[1].outcome === 'sent', [w.phone.style, w.chats.slice(0, 3)]);
  ok('…a popis stylu se rovnou napíše znovu, i s tím, co na návrzích mění', w.seen.style.length === 1 && w.phone.style.text === 'Píšeš krátce.' && w.phone.style.navrhy === 'Návrhy zkracuješ.' && w.phone.style.fresh === 0 && w.seen.style[0].cases.length === 2, w.seen.style[0]?.cases);
  await w.hold({ id: 8, reply: 'dobry' });
  ok('…podruhé už ne', w.logs.filter((x) => /přepočítaný/.test(x)).length === 1, w.logs);
}
{
  let n = 0;
  const texts = ['uz jedu domu a nestiham', 'kup mi cestou rohliky', 'zitra uz mam volno', 'musim jeste vyvencit psa', 'nekde to tu bude', 'proc jsi to nerekl', 'dneska hrajem u nas', 'asi to nechame byt'];
  const w = world({ read: async () => { n += 1; return { messages: [them(`${texts[n - 1].split('').reverse().join('')} ze?`), me(texts[n - 1])] }; } });
  for (let i = 1; i <= 8; i += 1) await w.hold({ id: i, reply: 'x' });
  ok('první popis stylu po 8 vlastních zprávách', w.seen.style.length === 1 && w.phone.style.fresh === 0);
  for (let i = 1; i <= 10; i += 1) await w.hold({ id: 8, reply: `navrh ${i}` });
  ok('i odmítnuté návrhy popis stylu časem obnoví', w.seen.style.length === 2 && w.seen.style[1].cases.length === 10, [w.seen.style.length, w.phone.style.fresh]);
  // koho už známe, tomu se popis nepíše každou chvíli: je dražší a skoro se nemění
  const x = world({ row: { style: { v: 4, sv: 4, text: 'Píšeš krátce.', fresh: 0, zpravy: Array.from({ length: 40 }, (_, i) => ({ k: 'kamarad', t: `zprava cislo ${i} o necem` })) } }, read: async () => ({ messages: [them('co je noveho?'), me('nic moc zatim')] }) });
  for (let i = 1; i <= 19; i += 1) await x.hold({ id: 8, reply: `navrh ${i}` });
  const early = x.seen.style.length;
  for (let i = 20; i <= 24; i += 1) await x.hold({ id: 8, reply: `navrh ${i}` });
  ok('…u toho, koho už známe, až po polovině zapamatovaných zpráv', early === 0 && x.seen.style.length === 1, [early, x.seen.style.length, x.phone.style.fresh]);
}
{
  // sbírá se všechno, od každého: s kým, z čeho, celý text i se jmény a snímek
  const text = toText([them('ahoj'), me('s kým: jdes?')], { who: 'Bara, @bara', device: 'asi iPhone Air, iOS 26.6' });
  ok('přepis má nahoře s kým a z jakého zařízení a zprávy z něj jdou přečíst', text === 's kým: Bara, @bara\nzařízení: asi iPhone Air, iOS 26.6\nprotějšek: ahoj\njá: s kým: jdes?' && JSON.stringify(fromText(text)) === JSON.stringify([them('ahoj'), me('s kým: jdes?')]) && headOf(text).who === 'Bara, @bara' && headOf(text).device === 'asi iPhone Air, iOS 26.6', text);
  ok('…starší přepis je nemá a nic se nesplete', headOf(toText([me('s kým: jdes?')])).who === null && headOf(null).device === null);
  const said = ['napis Honzovi at prijde', 'uz jedu domu a nestiham', 'kup mi cestou rohliky', 'zitra uz mam volno', 'musim jeste vyvencit psa', 'nekde to tu bude', 'proc jsi to nerekl', 'dneska hrajem u nas', 'asi to nechame byt'];
  let n = 0;
  const w = world({ read: async () => { n += 1; return { title: 'Bara, @bara', names: n === 1 ? ['Honzovi'] : [], messages: [them(`${said[n - 1].split('').reverse().join('')} ze?`), me(said[n - 1])] }; } });
  // první snímek se podrží dvakrát, ať má návrh se jménem svůj výsledek a dostane se do ukázek
  for (const i of [1, 1, 2, 3, 4, 5, 6, 7, 8, 9]) await w.hold({ id: i, reply: i === 1 ? 'rekni to Honzovi sam' : 'x', device: 'asi iPhone Air, iOS 26.6', agent: 'Zkratky/1 Darwin/25.6.0', screen: { w: 800, h: 1737, x: 1 } });
  const c = w.chats[0];
  ok('uloží se celý text i se jmény, s kým, z čeho a snímek', c.chat.startsWith('s kým: Bara, @bara\nzařízení: asi iPhone Air, iOS 26.6\n') && c.chat.endsWith('já: napis Honzovi at prijde') && c.reply === 'rekni to Honzovi sam' && c.info.jmena[0] === 'Honzovi' && c.info.agent === 'Zkratky/1 Darwin/25.6.0' && c.info.obrazovka === '800x1737' && w.shots.size === 10 && w.shots.get(c.id)?.type === 'image/jpeg' && w.hits.snimky === 10, [c, w.hits]);
  const learned = JSON.stringify([w.phone.style, w.seen.style]);
  ok('…ale k AI jdou ukázky a popis stylu bez jmen', w.seen.style.length === 1 && w.seen.style[0].cases.length === 1 && learned.includes('rekni to [jméno] sam') && !/Honz|Bara/.test(learned), learned);
  ok('v logu nejsou jména ani texty', !/Honz|Bara|rohlik/.test(w.logs.join('\n')), w.logs);
}
{
  // e-mail, chat kamaráda, profil a obrazovka bez zpráv: uložit ano, učit se z nich ne
  const kinds = { 1: { kind: 'email', messages: [them('Dobrý den, posílám smlouvu.')] }, 2: { messages: [me('co mam napsat'), them('nevim')] }, 3: { kind: 'profil', messages: [] }, 4: { kind: 'jine', messages: [] }, 5: { messages: [them('tak co'), me('jeste nevim co bude')] } };
  const w = world({ read: async (x, n) => kinds[n] });
  const read = [];
  for (const id of [1, 2, 3, 4, 5]) await w.hold({ id, reply: 'x', only: id === 2 ? 'kamarad' : null, onRead: () => read.push(id) });
  ok('e-mail, chat kamaráda, profil i jiná obrazovka se uloží i se snímkem', w.chats.map((c) => c.kind).join() === 'email,kamarad,profil,jine,chat' && w.shots.size === 5 && w.hits.uceni_nic === 4 && w.hits.uceni_ok === 1, [w.chats, w.hits]);
  ok('…učí se jen z vlastního chatu', JSON.stringify(w.phone.style.zpravy.map((m) => m.t)) === '["jeste nevim co bude"]' && read.join() === '5', [w.phone.style, read]);
}
{
  const w = world({ read: async (x, n) => ({ messages: [them('tak co'), me(`jeste nevim ${'x'.repeat(n)}`)] }) });
  await w.hold({ id: 1, reply: 'a' });
  w.down.now = true;
  await w.hold({ id: 2, reply: 'b' });
  ok('když snímek uložit nejde, text zůstane a v přehledu to je', w.chats.length === 2 && w.shots.size === 1 && w.hits.snimky_chyba === 1 && w.hits.uceni_ok === 2, w.hits);
  const said = await w.L.forget('p').then(() => 'smazáno', (e) => e.message);
  ok('když snímky smazat nejde, vypnutí to řekne a nic nepředstírá', /neodpovídá/.test(said) && w.phone.learn === true && w.chats.length === 2 && w.phone.style, [said, w.phone]);
  Object.assign(w.down, { now: false, name: 'Adam' });
  await w.L.forget('p');
  ok('…napodruhé zmizí snímky, texty, styl i jméno telefonu', w.down.name === '' && w.phone.learn === false && !w.chats.length && !w.shots.size && w.phone.style === null, w.phone);
}
{
  const w = world({ read: async () => { await sleep(40); return { messages: [me('rozdelana zprava'), them('hm')] }; } });
  const kept = [];
  w.L.observe({ phone: 'p', id: 1, reply: 'a', onRead: (m) => kept.push(m) });
  await sleep(10);
  w.L.observe({ phone: 'p', id: 1, reply: 'b', onRead: (m) => kept.push(m) });
  await w.L.forget('p');
  await w.L.drain(); await sleep(20);
  ok('vypnutí uprostřed: nezůstane přepis ani další návrh', w.chats.length === 0 && w.phone.style === null, [w.chats, w.phone]);
  ok('…a server si chat nenechá ani v paměti', kept.length === 0, kept);
  w.phone.learn = true;
  await w.hold({ id: 1, reply: 'c' });
  ok('…a po zapnutí se čte znovu, z paměti nic nezbylo', w.seen.read >= 2 && w.chats.length === 1, w.seen.read);
}
{
  // vypnutí učení během nahrávání snímku: snímek nesmí v úložišti zůstat
  let saving, release;
  const started = new Promise((r) => { saving = r; });
  const holdSave = new Promise((r) => { release = r; });
  const phone = { learn: true, style: null };
  const chats = []; const shots = new Map();
  let storedName = 'Adam';
  const phones = {
    get: async () => structuredClone(phone), set: async (id, f) => { Object.assign(phone, structuredClone(f)); },
    chats: {
      recent: async () => structuredClone([...chats].reverse()),
      add: async (c) => { const made = { id: chats.length + 1, created_at: '2026-12-23T10:00:00Z', sent: null, outcome: null, ...structuredClone(c) }; chats.push(made); return made; },
      ids: async () => chats.map(({ id, created_at }) => ({ id, created_at })),
      update: async (id, f) => { Object.assign(chats.find((c) => c.id === id) || {}, f); },
      clear: async () => { chats.length = 0; }, purge: async () => {},
    },
  };
  const ai = { model: 'claude-haiku-5-5', read: async () => ({ kind: 'chat', app: 'instagram', names: [], private: false, messages: [me('ahoj'), them('cau')] }), style: async () => ({ text: null }) };
  const pictures = {
    save: async (r, x) => { saving(); await holdSave; shots.set(r.id, x); },
    drop: async (list) => { for (const r of list) shots.delete(r.id); },
    purge: async () => {},
    who: () => null, // jmena.json se ještě nestihlo načíst
    name: async (p, x) => { storedName = x; },
  };
  const L = createLearning({ ai, phones, pictures, log: () => {}, days: 0 });
  L.observe({ phone: 'p', id: 1, reply: 'cau', image: { type: 'image/jpeg', data: '/9g=' } });
  await started;
  await L.forget('p');
  release();
  await L.drain(); await sleep(20);
  ok('vypnutí učení během ukládání snímku nezanechá snímek v úložišti', shots.size === 0 && chats.length === 0, { shots: shots.size, chats: chats.length });
  ok('vypnutí učení smaže jméno z jmena.json i když who() ještě vrací null', storedName === '', storedName);
}

// ---------- zápisník o lidech ----------
{
  const plati = (co) => ({ co, kdy: 'plati', den: '' });
  /** Chaty za sebou: co je na snímku a co z něj AI zapíše. */
  const people = (list, more = {}) => {
    const w = world({ read: async (x, n) => list[n - 1], note: (x, n) => { const got = more.note?.(x, n); return got || { veci: list.filter((c) => c.veci)[n - 1]?.veci || [] }; }, ...more.world });
    const run = async (from = 0) => { for (let i = from; i < list.length; i += 1) await w.hold({ id: i + 1, reply: 'ok', ...list[i].job }); return w.phone.style?.lide || []; };
    return { w, run };
  };
  const bara = { title: 'Bára', app: 'whatsapp', messages: [them('v patek mam ples'), me('jee to si uzij')], veci: [plati('má ples')] };
  {
    const { w, run } = people([bara, { ...bara, messages: [...bara.messages, them('dik moc'), me('a s kym jdes?')], veci: [plati('jde na ples se sestrou')] }]);
    const lide = await run();
    ok('zápisník: ke každému chatu se zapíše, co si o druhé straně pamatovat', lide.length === 1 && lide[0].veci.length === 1 && lide[0].veci[0].co === 'jde na ples se sestrou' && w.hits.zapis === 2, [lide, w.hits]);
    ok('…AI dostane jméno, zprávy, snímek a co už o ní ví', w.seen.note[1].who === 'Bára' && w.seen.note[1].messages.length === 4 && w.seen.note[1].image[0]?.data && w.seen.note[1].known[0].co === 'má ples' && !w.seen.note[1].maybe, w.seen.note[1]);
    ok('…a zbytek učení jede dál', w.chats.length === 2 && w.phone.style.zpravy.length === 2, w.phone.style);
    await w.hold({ id: 2, reply: 'jeste jinak' });
    ok('…další návrh ve stejném chatu nic nového nezapisuje', w.seen.note.length === 2 && w.phone.style.lide.length === 1, w.seen.note.length);
    ok('v logu nejsou jména ani poznámky', !/Bára|ples/.test(w.logs.join('\n')), w.logs);
  }
  {
    const { w, run } = people([
      { ...bara, private: true }, { ...bara, kind: 'skupina', title: 'Holky z plesu' }, { ...bara, job: { only: 'kamarad' } }, { ...bara, title: null },
      { ...bara, job: { last: [me('v patek mam ples'), them('jee to si uzij')] } }, { ...bara, kind: 'profil', messages: [] },
    ]);
    const lide = await run();
    ok('nezapisuje se z citlivého chatu, skupiny, chatu kamaráda, profilu, bez jména ani když nesedí, kdo co napsal', lide.length === 0 && w.seen.note.length === 0, [lide, w.seen.note.length]);
  }
  {
    const t1 = { title: 'Tereza', app: 'tinder', messages: [them('hraju na bici v kapele'), me('fakt?')], veci: [plati('hraje na bicí')] };
    const t2 = { title: 'Tereza', app: 'tinder', messages: [them('ja jsem z Ostravy a ty odkud'), me('z Brna')], veci: [plati('je z Ostravy')] };
    const { w, run } = people([t1, t2]);
    const lide = await run();
    ok('dvě Terezy na seznamce: dva řádky a o té první AI u druhé nic neví', lide.length === 2 && w.seen.note[1].known.length === 0 && !w.seen.note[1].maybe, [lide, w.seen.note[1]]);
  }
  {
    // ze seznamky na Instagram
    const tinder = { title: 'Klára', app: 'tinder', messages: [them('v pondeli mam pohovor v lekarne'), me('mas ig?')], veci: [plati('má pohovor v lékárně')] };
    const ig = { title: 'Klára, klarinka_n', app: 'instagram', messages: [them('ahoj, to jsem ja z tinderu'), me('cau')], veci: [] };
    const answer = (stejny, dukaz, veci = []) => (x, n) => (n === 2 ? { stejny, dukaz, veci } : null);
    let { w, run } = people([tinder, ig], { note: answer('ano', 'ahoj, to jsem ja z tinderu') });
    let lide = await run();
    ok('stejný člověk v jiné appce: s důkazem je to jeden řádek a poznámky zůstanou', lide.length === 1 && lide[0].kde.map((p) => p.app).join() === 'instagram,tinder' && lide[0].veci[0].co === 'má pohovor v lékárně' && w.hits.zapis_spojeni === 1, [lide, w.hits]);
    ok('…AI k tomu dostala, kdo by to mohl být a že si chtěli psát jinde', w.seen.note[1].maybe?.jmeno === 'Klára' && w.seen.note[1].maybe.jinam === 'Instagram' && w.seen.note[1].known.length === 0, w.seen.note[1]);
    ({ w, run } = people([tinder, ig], { note: answer('ano', 'pracuju v lekarne', [plati('má kočku')]) }));
    lide = await run();
    ok('…důkaz, který v chatu není, neplatí: dva lidé', lide.length === 2 && lide[0].veci.map((v) => v.co).join() === 'má kočku' && lide[0].kde.length === 1 && !w.hits.zapis_spojeni, lide);
    ({ w, run } = people([tinder, ig], { note: answer('ne', '') }));
    lide = await run();
    ok('…když to AI vyloučí, zůstane jen ten první', lide.filter((r) => r.veci.length).length === 1 && lide.find((r) => r.veci.length).kde[0].app === 'tinder', lide);
  }
  {
    const { w, run } = people([bara, { title: 'Karel Dub', app: 'messenger', messages: [them('pujcim ti tu vrtacku'), me('super')], veci: [plati('půjčí ti vrtačku')] }]);
    const lide = await run();
    await w.L.forgetOne('p', lide.find((r) => r.kde[0].kdo === 'Bára').id);
    ok('zapomenout jednoho člověka: ostatní a styl zůstanou', w.phone.style.lide.length === 1 && w.phone.style.lide[0].kde[0].kdo === 'Karel Dub' && w.phone.style.zpravy.length === 2, w.phone.style);
    await w.L.forgetOne('p', 'neexistuje');
    ok('…cizí číslo nic nesmaže', w.phone.style.lide.length === 1);
    await w.L.forget('p');
    ok('vypnutí učení smaže celý zápisník', w.phone.style === null, w.phone);
  }
  {
    // mazání a vypínání přesně ve chvíli, kdy se zapisuje
    const late = (what) => {
      let made; const { w, run } = people([bara, { ...bara, messages: [...bara.messages, them('dik moc'), me('a s kym jdes?')], veci: [plati('jde na ples se sestrou')] }], { note: (x, n) => (n === 2 ? (async () => { await made(); return { veci: [plati('jde na ples se sestrou')] }; })() : null) });
      made = () => what(w);
      return { w, run };
    };
    let { w, run } = late((x) => x.L.forgetOne('p', x.phone.style.lide[0].id));
    await run(); await sleep(20);
    ok('člověk smazaný během zápisu se nevrátí', !w.phone.style.lide?.length && w.phone.style.zpravy.length === 2, w.phone.style);
    ({ w, run } = late((x) => x.L.forget('p')));
    await run(); await sleep(20);
    ok('učení vypnuté během zápisu: nezůstane nic', w.phone.style === null && w.phone.learn === false && w.chats.length === 0, w.phone);
  }
  {
    const { w, run } = people([bara, { ...bara, messages: [...bara.messages, them('dik moc'), me('a s kym jdes?')] }], { note: (x, n) => { if (n === 2) throw new Error('přetížené'); return null; } });
    const lide = await run();
    ok('když se zápis nepovede, staré poznámky i zbytek učení zůstanou', lide.length === 1 && lide[0].veci[0].co === 'má ples' && w.chats.length === 2 && w.hits.zapis_chyba === 1 && w.phone.style.zpravy.length === 2, [lide, w.hits]);
  }
  // ---------- poznámky až po rozhovoru ----------
  {
    const start = [them('v patek mam ples'), me('jee to si uzij'), them('dik moc, uz se tesim')];
    const more = [them('dik moc, uz se tesim'), me('a s kym jdes?'), them('se segrou')];
    const last = [me('a s kym jdes?'), them('se segrou'), me('tak to bude jizda')];
    const chat = (messages, extra = {}) => ({ title: 'Bára', app: 'whatsapp', messages, ...extra });
    const pic = (data) => ({ image: { type: 'image/jpeg', data: `velky-${data}` }, small: { type: 'image/jpeg', data } });
    const screens = (list, more_ = {}) => world({ read: async (x, n) => list[n - 1], note: (x, n) => more_.note?.(x, n) || { veci: [plati(`poznámka ${n}`)] }, ...more_.world });

    let w = screens([chat(start), chat(more), chat(last)]);
    for (const n of [1, 2, 3]) { w.show({ id: n, reply: 'ok', ...pic(`s${n}`) }); await sleep(30); }
    ok('rozhovor ještě běží: poznámky se zatím nepíšou', w.seen.note.length === 0 && w.chats.length === 3 && !w.phone.style.lide, w.seen.note);
    await sleep(260);
    const n = w.seen.note[0];
    ok('…po chvíli klidu jednou za všechna podržení', w.seen.note.length === 1 && w.phone.style.lide.length === 1 && w.phone.style.lide[0].veci[0].co === 'poznámka 1' && w.hits.zapis === 1, [w.seen.note.length, w.phone.style]);
    ok('…z celého rozhovoru, i z toho, co z obrazovky odjelo', n?.messages.map((m) => m.text).join('|') === 'v patek mam ples|jee to si uzij|dik moc, uz se tesim|a s kym jdes?|se segrou|tak to bude jizda', n?.messages);
    ok('…a se snímkem začátku i konce, těmi menšími', n?.image.map((x) => x.data).join() === 's1,s3', n?.image);

    w = screens([chat(start), chat([...start, me('ja taky')])]);
    w.show({ id: 1, reply: 'ok', ...pic('s1') }); await sleep(20); w.show({ id: 2, reply: 'ok', ...pic('s2') }); await sleep(20);
    w.show({ id: 2, reply: 'jeste jinak' }); await sleep(90); // další návrh ve stejném chatu: pořád si píše
    ok('další návrh klid prodlouží', w.seen.note.length === 0, w.seen.note.length);
    await sleep(200);
    ok('když nic neodjelo, stačí poslední snímek', w.seen.note.length === 1 && w.seen.note[0].image.length === 1 && w.seen.note[0].image[0].data === 's2' && w.seen.note[0].messages.length === 4, w.seen.note);

    const karel = { title: 'Karel Dub', app: 'messenger', messages: [them('pujcim ti tu vrtacku'), me('super')] };
    w = screens([chat(start), karel]);
    w.show({ id: 1, reply: 'ok' }); await sleep(20); w.show({ id: 2, reply: 'ok' }); await sleep(40);
    ok('přechod do jiného chatu: z toho minulého se poznámky napíšou hned', w.seen.note.length === 1 && w.seen.note[0].who === 'Bára' && w.phone.style.lide.length === 1, w.seen.note);
    await sleep(200);
    ok('…a z nového zase po klidu', w.seen.note.length === 2 && w.seen.note[1].who === 'Karel Dub' && w.phone.style.lide.length === 2, w.seen.note.map((x) => x.who));

    // dvěma lidem poslal stejný úvod: zprávy sedí, jméno ne
    const intro = (title) => ({ title, app: 'tinder', messages: [me('ahoj, jak se ti dneska dari?'), them('jde to, co ty')] });
    w = screens([intro('Klára'), intro('Eliška')]);
    await w.hold({ id: 1, reply: 'ok' });
    w.show({ id: 2, reply: 'ok' }); await sleep(20);
    await w.L.drain();
    ok('stejný úvod dvěma lidem nejsou jeden rozhovor', w.seen.note.map((x) => x.who).join() === 'Klára,Eliška' && w.seen.note[1].messages.length === 2, w.seen.note.map((x) => [x.who, x.messages.length]));

    w = screens([chat(start)]);
    ok('nastavení: když není co dopisovat, na nic se nečeká', w.L.hurry('p') === false);
    w.show({ id: 1, reply: 'ok' }); await sleep(20);
    const writing = w.L.hurry('p'); await sleep(30);
    ok('…jinak se poznámky napíšou hned při otevření', writing === true && w.seen.note.length === 1 && w.phone.style.lide.length === 1 && w.L.hurry('p') === false, [writing, w.seen.note.length]);
    w.show({ id: 1, reply: 'ok' }); await sleep(20);

    // zapomenutý člověk se z rozdělaného rozhovoru nesmí vrátit
    w = screens([chat(start), chat([...start, me('ja taky')])]);
    await w.hold({ id: 1, reply: 'ok' });
    w.show({ id: 2, reply: 'ok' }); await sleep(20);
    await w.L.forgetOne('p', w.phone.style.lide[0].id); await sleep(220);
    ok('zapomenutý člověk se z rozdělaného rozhovoru nevrátí', !w.phone.style.lide?.length && w.seen.note.length === 1, [w.phone.style, w.seen.note.length]);
    w = screens([chat(start)]);
    w.show({ id: 1, reply: 'ok' }); await sleep(20);
    await w.L.forget('p'); await sleep(220);
    ok('vypnutí učení zahodí i rozdělaný rozhovor', w.seen.note.length === 0 && w.phone.style === null, [w.seen.note.length, w.phone]);

    w = screens([chat(start)], { note: (x, i) => { if (i === 1) throw Object.assign(new Error('moc požadavků'), { code: 'rate_limit' }); return null; } });
    await w.hold({ id: 1, reply: 'ok' });
    ok('když AI zrovna nestíhá, poznámky se zkusí ještě jednou', w.seen.note.length === 2 && w.phone.style.lide?.length === 1 && !w.hits.zapis_chyba, [w.seen.note.length, w.hits]);
  }
  {
    const lide = [{ id: 'aa', kde: [{ app: 'whatsapp', kdo: 'Bára', konec: '' }], veci: [{ co: 'má ples' }], at: new Date().toISOString() }];
    const w = world({ row: { style: { samples: ['nekam ven asi'], text: 'Starý popis.', lide } }, read: async () => ({ messages: [them('uplne jiny chat dneska'), me('jeste nevim')] }) });
    w.chats.push({ id: 1, chat: toText([them('kam pujdem'), me('nekam ven asi')]), reply: 'nic', whom: 'kamarad', outcome: null, sent: null });
    await w.hold({ id: 7, reply: 'uvidime' });
    ok('přepočítání staršího záznamu zápisník nesmaže', w.phone.style.v === 4 && JSON.stringify(w.phone.style.lide) === JSON.stringify(lide), w.phone.style);
    const real = globalThis.setTimeout;
    globalThis.setTimeout = (fn) => { real(fn, 0); return { unref() {} }; };
    const old = world({ row: { style: { v: 4, text: 'Píšeš krátce.', lide } }, days: 365 });
    old.L.cleanup();
    globalThis.setTimeout = real;
    await sleep(20);
    ok('kdo blynkr dva měsíce nepoužil, tomu zápisník zmizí a styl zůstane', !('lide' in old.phone.style) && old.phone.style.text === 'Píšeš krátce.', old.phone.style);
  }
}

// ---------- ukázkový chat z návodu ----------
{
  const guide = [them('jak se dneska máš?'), me('dneska uz toho mam fakt dost xd'), them('to znám 😅 a co víkend, máš něco v plánu?')];
  ok('ukázkový chat z návodu se pozná', isGuide(guide) && isGuide(guide.slice(1)) && isGuide([...guide, me('zatim nic, a ty?')]));
  ok('…i když přepis vynechá smajlík, háčky nebo začátek', isGuide([them('jak se dneska mas'), me('dneska uz toho mam fakt dost xd'), them('to znam a co vikend, mas neco v planu')]) && isGuide([me('dneska uz toho mam fakt dost xd'), them('to znám 😅 a co víkend')]));
  ok('…skutečný chat s jednou stejnou větou ne', !isGuide([them('jak se dneska máš?'), me('ale jo, jde to'), them('tak to rada slysim')]) && !isGuide([them('jak se dneska máš?'), them('jak se dneska máš?')].slice(1)) && !isGuide([]) && !isGuide(null));
  const page = fs.readFileSync(new URL('../public/navod.html', import.meta.url), 'utf8').match(/id="talk">([\s\S]*?)<\/div>/)[1];
  const texts = [...page.matchAll(/<p class="msg (them|me)">([^<]+)<\/p>/g)].map(([, from, text]) => ({ from, text: text.replace(/&nbsp;/g, ' ') }));
  ok('…a v návodu je pořád ten samý', texts.length === 3 && isGuide(texts.slice(0, 2)) && isGuide(texts.slice(1)), texts);
}

console.log(bad ? `\nneshod ${bad}` : '\nučení v pořádku');
process.exit(bad ? 1 : 0);
