// Koření odpovědí: smích, emoji a oblíbená slova nesmí být ve všech odpovědích, když je člověk píše jen občas. Bez AI, jen kód.
const { spiceFor, spiceNote, usedIn, calm, calmText, hasLaugh, hasFace } = await import('../lib/spice.mjs');
const { habits, examples } = await import('../lib/habits.mjs');
const { requestParts, replyRequest, STYLE, REPLY } = await import('../lib/prompt.mjs');
const { lastOf, lastIsMine, wholeEnd } = await import('../lib/ai.mjs');

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 600)); };
const NONE = { laugh: false, face: false, avoid: [] };
const times = (n, t) => Array(n).fill(t);
/** Pevná „náhoda“, ať test pokaždé vyjde stejně. */
const dice = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// ---------- ubírání ----------
for (const [from, to] of [
  ['hh tak to je silny', 'tak to je silny'], ['no jasne hh', 'no jasne'], ['drahej popcorn 😭😭', 'drahej popcorn'], ['Hh dik, at se ti dari :)', 'Dik, at se ti dari'],
  ['jo xd ale fakt', 'jo ale fakt'], ['ahaha dobry', 'dobry'], ['schody jsou hhh!', 'schody jsou!'], ['vlak :D', 'vlak'], ['jasny haha, v pet', 'jasny, v pet'],
  ['jajaja muy bueno', 'muy bueno'], ['ahahaha 💀 ne', 'ne'], ['Hhh', 'Hhh'], ['😭😭', '😭😭'], ['hahaha 💀', 'hahaha 💀'], ['hned to je', 'hned to je'], ['haly jsou zavreny', 'haly jsou zavreny'], ['přijdu v 8:30', 'přijdu v 8:30'],
]) ok(`„${from}“ → „${to}“`, calm(from, NONE) === to, calm(from, NONE));
ok('co v odpovědi smí být, zůstane', calm('to je dobry hh 😭', { laugh: true, face: true }) === 'to je dobry hh 😭' && calm('to je dobry hh 😭', { laugh: true, face: false }) === 'to je dobry hh' && calm('to je dobry hh', null) === 'to je dobry hh');

// ---------- jak často ----------
/** AI, která smích přidá pokaždé, když smí. Vrací podíl odpovědí se smíchem a kolikrát byl dvakrát po sobě. */
function run(texts, n = 3000) {
  const d = dice(); let recent = []; let hits = 0; let twice = 0;
  for (let i = 0; i < n; i += 1) {
    const out = calm('tak jo hh', spiceFor(texts, recent, d));
    if (hasLaugh(out)) { hits += 1; if (recent.at(-1)?.laugh) twice += 1; }
    recent = [...recent, usedIn(out)].slice(-10);
  }
  return { share: hits / n, twice };
}
for (const [mine, all] of [[5, 24], [1, 40], [10, 25]]) {
  const r = run([...times(mine, 'dobry hh'), ...times(all - mine, 'uz jedu domu')]);
  ok(`píše „hh“ v ${mine} z ${all} zpráv → AI stejně často (${Math.round(r.share * 100)} %) a nikdy dvakrát po sobě`, Math.abs(r.share - mine / all) < 0.03 && r.twice === 0, r);
}
{
  const always = run(times(20, 'jj hh')); const never = run(times(20, 'uz jedu domu')); const unknown = run([]);
  ok('píše ho pořád → smí pořád; nepíše ho → nikdy; neznámý člověk → nejvýš v každé třetí', always.share === 1 && never.share === 0 && unknown.share <= 0.34 && unknown.twice === 0, { always, never, unknown });
}

// ---------- slova, která se vracejí ----------
{
  const chat = ['nohy me bolej od ctvrtka'];
  ok('zapamatuje se neobvyklé slovo, ne obyčejná ani slova z chatu', JSON.stringify(usedIn('tak to je fakt tuff, nohy dneska teda', chat).words) === '["tuff"]', usedIn('tak to je fakt tuff, nohy dneska teda', chat));
  const twice = [{ words: ['tuff'] }, { words: ['pivo'] }, { words: ['tuff'] }];
  ok('slovo ze dvou posledních odpovědí se příště zakáže', spiceFor([], twice).avoid.join() === 'tuff' && /nepoužívej, leda by o nich byla řeč v tomhle chatu: „tuff“/.test(spiceNote(spiceFor([], twice))));
  ok('…ale ne, když ho člověk sám píše pořád', spiceFor([...times(4, 'to je tuff'), ...times(12, 'uz jedu')], twice).avoid.length === 0);
}

// ---------- co dostane AI ----------
const MINE = ['kde ses', 'jo uz bezim', 'ta nova bunda je tuff', 'asi jo', 'a kolik to stalo', 'hele mne staci malej', 'nemam co na sebe', 'jeste nevim', 'hodne crispy', 'uz to mam doma', 'to bych taky chtel', 'musim jeste domu', 'dneska ne', 'uz jsem na ceste', 'dobry hh', 'to neni moje hh', 'hh nevim', '😭😭', 'jj'];
const OLD = { v: 2, zpravy: MINE.map((t) => ({ k: 'kamarad', t })), text: 'Píšeš krátce a bez háčků. Občas použiješ slang (kamo, tuff, lowkey). Často se směješ „hh“.', navrhy: 'Návrhy zkracuj na pár slov. Přidávej „hh“ na konec. Vynech empatii a rady. Otázku na konci nepřidávej.' };
ok('starý popis: slang, smích a „nepiš o tom“ se k AI nedostanou', calmText(OLD.text) === 'Píšeš krátce a bez háčků.' && calmText(OLD.navrhy, true) === 'Návrhy zkracuj na pár slov.', [calmText(OLD.text), calmText(OLD.navrhy, true)]);
{
  const quiet = replyRequest({ style: OLD, spice: NONE });
  ok('slovo z jediné zprávy není v ukázkách ani v popisu', !/tuff|crispy|lowkey|kamo/.test(quiet), quiet);
  ok('odpověď bez smíchu: AI ani nevidí, jak se směje', !/„[^“]*\bhh\b/.test(quiet) && /nedávej smích/.test(quiet), quiet);
  const loud = replyRequest({ style: OLD, spice: { laugh: true, face: true, avoid: [] } });
  ok('odpověď, kde smích být smí: ví, jak ho píše, a nic se nezakazuje', /když se směje, píše „hh“/.test(loud) && !/nedávej/.test(loud) && !/v každé/.test(loud), loud);
  ok('ukázky zůstanou skutečné zprávy, od nejstarší', examples(MINE, 9, NONE).length === 9 && examples(MINE, 9, NONE).every((t) => MINE.includes(t) && !hasLaugh(t) && !hasFace(t)), examples(MINE, 9, NONE));
  const { before, after } = requestParts({ style: OLD, about: 'mám psa', spice: NONE });
  ok('co víme o člověku, jde před snímek, úkol až za něj', /Ukázky jeho zpráv/.test(before) && /mám psa/.test(before) && after.startsWith('Napiš, co mám odepsat. Dnes je ') && !/Ukázky/.test(after), after);
  const on = (t) => JSON.stringify(requestParts({ now: new Date(t) })).replace(/\u00a0/g, ' ');
  ok('nikdo naučený: jen úkol a dnešní den', on('2026-12-23T22:30:00Z') === '{"before":"","after":"Napiš, co mám odepsat. Dnes je středa 23. 12. 2026 (jen kvůli tomu, jak staré jsou zprávy)."}', on('2026-12-23T22:30:00Z'));
  ok('…den je podle Prahy, ne podle serveru', /čtvrtek 24\. 12\. 2026/.test(on('2026-12-23T23:30:00Z')), on('2026-12-23T23:30:00Z'));
}
ok('popis stylu nemá vypisovat slova a rozbor má říct, čeho se odpověď chytí', /žádná jeho slova necituj/.test(STYLE.system) && 'navaz' in REPLY.schema.properties && 'dole' in REPLY.schema.properties);
ok('zvyky: smích bez toho, jak často', habits(MINE).includes('když se směje, píše „hh“') && !habits(MINE, NONE).includes('hh'), habits(MINE));

{
  const { after } = requestParts({ earlier: [{ from: 'me', text: 'vezmu stan' }, { from: 'them', text: 'ja varic' }] });
  ok('co v chatu zaznělo dřív, jde před úkol a je jasné, kdo to psal', /zaznělo dřív[^\n]*\nP: vezmu stan\nL: ja varic\n/.test(after) && after.indexOf('ja varic') < after.indexOf('Napiš, co mám odepsat.') && !/zaznělo/.test(requestParts({ earlier: [] }).after), after);
}

{
  const long = Array.from({ length: 18 }, (_, i) => ({ from: 'them', text: `${i} ${'dlouhe '.repeat(40)}` }));
  const { after } = requestParts({ earlier: long });
  ok('dlouhé starší zprávy odpověď nezdraží, zůstanou ty nejnovější', after.length < 2000 && after.includes('L: 17 dlouhe') && !after.includes('L: 0 dlouhe'), after.length);
}

// ---------- kdo psal poslední ----------
{
  const wrong = { kind: 'chat', dole: 'vlevo', last: 'P: to bylo ve ctvrtek\nL: presne\nL: a dneska je utery\nP: pujdem zitra na nohy?' };
  const l = lastOf(wrong);
  ok('starší zpráva přidaná na konec se vrátí nahoru', l.at(-1).text === 'a dneska je utery' && l[0].text === 'pujdem zitra na nohy?' && l.length === 4, l);
  const json = (o) => `${JSON.stringify({ kind: 'chat', cizi: 'ne', ...o, lang: 'cs', rozepsano: '', podvod: 'ne', pauza: 'ne', vztah: 'kamarad' }).slice(0, -1)},"situace":"`;
  ok('…a odpovídá se tomu druhému, ne místo něj', lastIsMine(json({ dole: 'vlevo', last: wrong.last })) === null && lastIsMine(json({ dole: 'vpravo', last: 'L: ahoj\nP: cus' }))?.last.length === 2);
  ok('správné pořadí, zprávy vlevo i starší tvar bez dole se nemění', lastOf({ dole: 'vpravo', last: 'L: a\nP: b' }).at(-1).from === 'me' && lastOf({ dole: 'vlevo', last: 'L: a\nJ: b' }).at(-1).from === 'me' && lastOf({ last: 'L: a\nP: b' }).at(-1).from === 'me' && lastOf({ dole: 'vlevo', last: 'P: a' }).length === 1);
}

// ---------- další návrh zná celý snímek ----------
{
  const me = (text) => ({ from: 'me', text }); const them = (text) => ({ from: 'them', text });
  const full = [me('pujdem zitra na nohy?'), them('ja mam jeste z minula mrtvy'), me('to bylo ve ctvrtek'), them('presne'), them('a dneska je utery')];
  ok('má i zprávy, které rychlé čtení vynechalo', wholeEnd(full.slice(-3), full).length === 5);
  ok('přepis, který nesedí, se nepoužije', wholeEnd(full.slice(-3), [...full, me('neco dalsiho')]).length === 3 && wholeEnd(full.slice(-3), null).length === 3 && wholeEnd(full.slice(-3), full.map((m) => ({ ...m, from: 'them' }))).length === 3);
}
console.log(bad ? `\nneshod ${bad}` : '\nvšechno sedí');
process.exit(bad ? 1 : 0);
