// Zápisník o lidech: co se do něj zapíše, kdy je to ten samý člověk a kdy jen jmenovec. Nejhorší, co se může stát, je splést dva lidi.
const Z = await import('../lib/zapisnik.mjs');
const { nameOf, rowOf, writeRow, linesOf, claimed, traces, tidyThings, dayLabel, handleOf, maybeOf, maybeText, proven, elsewhere, lastSign, peopleView, lineOf, writing } = Z;

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 600)); };
const me = (text) => ({ from: 'me', text });
const them = (text) => ({ from: 'them', text });
const NOW = new Date('2026-12-27T14:00:00Z'); // neděle
const day = (n) => new Date(NOW.getTime() + n * 86400e3);
const plati = (co) => ({ co, kdy: 'plati', den: '' });
const bude = (co, den) => ({ co, kdy: 'bude', den });
const chat = (who, app, ...messages) => ({ who, app, messages });
/** Zápisník z několika chatů za sebou: [chat, věci, před kolika dny] */
const book = (...list) => list.reduce((l, [seen, veci, ago = 2]) => writeRow(l, seen, veci, day(-ago)), []);

// ---------- jméno z hlavičky ----------
{
  const n = (t, app = 'instagram') => { const x = nameOf(t, app); return `${x.name}|${x.nick}`; };
  ok('jméno a uživatelské jméno', n('Viktorie, viki_x') === 'Viktorie|viki_x' && n('viki_x') === '|viki_x' && n('zuz.ka') === '|zuz.ka' && n('Honza, honzavot') === 'Honza|honzavot', [n('Viktorie, viki_x'), n('Honza, honzavot')]);
  ok('„online“, titul ani věk uživatelské jméno nejsou', n('Honza, online', 'whatsapp') === 'Honza|' && n('Ing. Karel Dušek', 'whatsapp') === 'Ing. Karel Dušek|' && n('Eva 24', 'tinder') === 'Eva 24|' && n('Honza, online') === 'Honza|', [n('Ing. Karel Dušek'), n('Eva 24')]);
  ok('prázdná hlavička nespadne', n(null) === '|' && n('') === '|');
}

// ---------- ten samý člověk, nebo jmenovec ----------
{
  const l = book([chat('Klára, klar.ka', 'instagram', them('zitra mam prvni zkousku')), [bude('má první zkoušku', '2026-12-26')]]);
  const is = (who, app, ...m) => Boolean(rowOf(l, chat(who, app, ...m)));
  ok('Instagram: rozhoduje uživatelské jméno', is('Klára, klar.ka', 'instagram') && is('klárka 🌸, klar.ka', 'instagram') && !is('Klára, klarinka_n', 'instagram'));
  ok('…samotné křestní jméno nestačí, ani ve stejné appce', !is('Klára', 'instagram') && !is('Klára', 'tinder') && !is('Klára', 'whatsapp'));
  ok('…leda když je v chatu vidět její poslední zpráva', is('Klára', 'instagram', them('zitra mam prvni zkousku')) && !is('Petr', 'instagram', them('zitra mam prvni zkousku')) && !is('Klára', 'whatsapp', them('zitra mam prvni zkousku')));
  ok('…napsaná uživatelem se nepočítá', !is('Klára', 'instagram', me('zitra mam prvni zkousku')));
  const t = book([chat('Tereza', 'tinder', them('jo a hraju na bici')), [plati('hraje na bicí')]], [chat('Tereza', 'tinder', them('ja jsem z Ostravy, ty?')), [plati('je z Ostravy')]]);
  ok('dvě Terezy ze seznamky mají každá svůj řádek', t.length === 2 && rowOf(t, chat('Tereza', 'tinder', them('jo a hraju na bici'))).veci[0].co === 'hraje na bicí' && !rowOf(t, chat('Tereza', 'tinder', them('ahoj'))), t);
  const w = book([chat('Klára', 'whatsapp', them('ok')), [plati('má psa')]], [chat('Tomáš Kroupa', 'messenger', them('ok')), [plati('má kočku')]], [chat('Máma', 'imessage', them('ok')), [plati('má křečka')]]);
  const isW = (who, app) => rowOf(w, chat(who, app))?.veci[0].co;
  ok('jméno z kontaktů a celé jméno stačí, ale jen ve stejné appce', isW('Klára', 'whatsapp') === 'má psa' && isW('Tomáš Kroupa', 'messenger') === 'má kočku' && !isW('Klára', 'messenger') && !isW('Tomáš Kroupa', 'instagram') && !isW('Tomáš Kroutil', 'messenger'));
  ok('Zprávy a SMS jsou jedna appka, písmena přečtená špatně nevadí', isW('Máma', 'sms') === 'má křečka' && isW('KIára', 'whatsapp') === 'má psa' && rowOf(book([chat('Vlk', 'whatsapp'), [plati('má psa')]]), chat('VIk', 'whatsapp')) !== null);
  ok('krátká zpráva jako znamení neplatí („jj“ píše každý)', lastSign([them('jj'), them('tak jo')]) === '' && lastSign([them('uz jsem zase doma z prace'), them('jj')]) === 'uz jsem zase doma z prace');
}

// ---------- ta samá osoba v jiné appce ----------
{
  const from = (...m) => handleOf(m);
  ok('Instagram, který sama dala, se pozná', from(them('muj ig je klar.ka')) === 'klar.ka' && from(me('mas ig?'), them('jj luci_vrba')) === 'luci_vrba' && from(them('najdi me na instagramu @petra')) === 'petra');
  ok('…ale jen její, jeden a když je řeč o Instagramu', from(me('muj ig je pat.novak')) === '' && from(them('sleduj na ig @jedna nebo @druha')) === '' && from(them('koukni na web moje.cz')) === '' && from(me('mas ig?'), them('jo ale nedavam')) === '');
  let l = book([chat('Lucie', 'tinder', them('v nedeli mam zavody'), me('mas ig?'), them('jj luci.vrba')), [bude('má závody', '2026-12-27')]]);
  ok('podle něj se na Instagramu najde', rowOf(l, chat('Lucie Vrbová, luci.vrba', 'instagram'))?.veci[0].co === 'má závody' && rowOf(l, chat('luci.vrba', 'instagram')));
  ok('…jiná Lucie, někdo jiný se stejným jménem účtu ani jiná appka ne', !rowOf(l, chat('Lucie, lucinka_k', 'instagram')) && !rowOf(l, chat('Petr, luci.vrba', 'instagram')) && !rowOf(l, chat('Lucie', 'whatsapp')));
  l = writeRow(l, chat('Lucie Vrbová, luci.vrba', 'instagram', them('ahoj ahoj ahoj')), [bude('má závody', '2026-12-27')], NOW);
  ok('…a řádek je jeden s oběma appkami', l.length === 1 && l[0].kde.map((p) => p.app).join() === 'instagram,tinder', l);

  const tinder = chat('Klára', 'tinder', them('v pondeli mam pohovor v lekarne'), me('drzim palce'));
  const base = book([tinder, [bude('má pohovor v lékárně', '2026-12-28')]]);
  const ig = chat('Klára, klarinka_n', 'instagram', them('ahoj, to jsem ja z tinderu'));
  const who = maybeOf(base, ig);
  ok('stejné křestní jméno v jiné appce: AI dostane, kdo by to mohl být', who === base[0] && maybeText(who, NOW).jmeno === 'Klára' && maybeText(who, NOW).kde === 'Tinder' && /pohovor/.test(maybeText(who, NOW).veci), maybeText(who, NOW));
  ok('…jiné jméno, stejná appka nebo dva takoví lidé: neptá se', !maybeOf(base, chat('Petr', 'instagram')) && !maybeOf(base, chat('Klára', 'tinder', them('ahoj'))) && !maybeOf(book([tinder, [plati('má psa')]], [chat('Klára', 'bumble', them('ja jsem uplne jina')), [plati('má kočku')]]), ig));
  const yes = { stejny: 'ano', dukaz: 'ahoj, to jsem ja z tinderu' };
  ok('spojí se jen s důkazem, který je opravdu v chatu', proven(yes, ig.messages) && !proven({ ...yes, dukaz: '' }, ig.messages) && !proven({ ...yes, dukaz: 'pracuje v lekarne' }, ig.messages) && !proven({ ...yes, stejny: 'nejde_rict' }, ig.messages) && !proven(null, ig.messages));
  let j = writeRow(base, ig, [], NOW, { maybe: who, same: true });
  ok('spojený člověk: jeden řádek, obě místa, poznámky zůstaly', j.length === 1 && j[0].id === base[0].id && j[0].kde.length === 2 && j[0].veci[0].co === 'má pohovor v lékárně', j);
  j = writeRow(base, ig, [plati('pohovor v lékárně dopadl')], NOW, { maybe: who, same: true });
  ok('…co se mezitím změnilo, nahradí starou poznámku', j[0].veci.length === 1 && j[0].veci[0].co === 'pohovor v lékárně dopadl', j[0].veci);
  j = writeRow(base, ig, [plati('sbírá známky')], NOW, { maybe: who, same: false });
  ok('nespojený: dva řádky a nic se nepřelije', j.length === 2 && j[0].veci.length === 1 && j[0].veci[0].co === 'sbírá známky' && j[1].veci[0].co === 'má pohovor v lékárně', j);
  let tries = 0; let k = base;
  for (let i = 0; i < 6; i += 1) { const m = maybeOf(k, ig); if (!m) break; tries += 1; k = writeRow(k, ig, [], NOW, { maybe: m, same: false }); }
  ok('ptá se nejvýš třikrát: čím víc pokusů, tím spíš by se jednou spletla', tries === 3, tries);
  k = writeRow(base, ig, [], NOW, { maybe: who, same: false, ne: true });
  ok('…a když je to určitě někdo jiný, už se neptá', !maybeOf(k, ig));
  ok('řádek jen kvůli ptaní se v nastavení ani pro AI neukazuje', peopleView(k, NOW).length === 1 && linesOf(k, NOW).length === 1, [peopleView(k, NOW), linesOf(k, NOW)]);
  ok('o které jiné appce byla řeč', elsewhere([me('mas ig?')]) === 'Instagram' && elsewhere([them('hod mi cislo')]) === 'WhatsApp nebo SMS' && elsewhere([them('hral jsem piskvorky')]) === '' && elsewhere([them('cislovka')]) === '');
}

// ---------- co se zapíše ----------
{
  const t = (veci, more = {}) => tidyThings(veci, NOW, more).map((v) => `${v.co}${v.den ? ` ${v.den}` : ''}`).join(' | ');
  ok('slova, která zestárnou, a datum do textu nepatří', t([bude('zítra má zkoušku', '2026-12-28')]) === 'má zkoušku 2026-12-28' && t([bude('v pondělí má pohovor (2026-12-28)', '2026-12-28')]) === 'má pohovor 2026-12-28', t([bude('v pondělí má pohovor (2026-12-28)', '2026-12-28')]));
  ok('co bude, nemůže být v minulosti, a naopak', t([bude('má finále', '2026-12-22')]) === 'má finále 2026-12-29' && t([{ co: 'dala zkoušku', kdy: 'bylo', den: '2026-12-29' }]) === 'dala zkoušku 2026-12-22');
  ok('trvalá věc datum nemá, nesmyslné datum zmizí', t([{ co: 'má štěně', kdy: 'plati', den: '2026-12-25' }]) === 'má štěně' && t([bude('letí balonem', '2026-02-31')]) === 'letí balonem' && t([bude('letí balonem', 'v pátek')]) === 'letí balonem' && t([bude('letí balonem', '2031-01-01')]) === 'letí balonem');
  ok('datum u opsané věci se znovu neposouvá', t([bude('má finále', '2026-12-22')], { known: [{ co: 'má finále', den: '2026-12-22' }] }) === 'má finále 2026-12-22');
  ok('jméno v poznámce nezůstane', t([plati('Kája: má kočku')], { who: 'Kája', app: 'whatsapp' }) === 'má kočku' && t([plati('půjčíš Káje vrtačku, Kája ji vrátí')], { who: 'Kája', app: 'whatsapp' }).includes('druhá strana ji vrátí') && t([plati('hraje s laura_lez karty')], { who: 'Laura', app: 'tinder' }) === 'hraje s laura_lez karty');
  ok('nejvýš čtyři věci, krátké, bez značek a nic dvakrát', tidyThings([1, 2, 3, 4, 5, 6].map((i) => plati(`${'abcdef'[i - 1].repeat(5)} věc číslo ${i}`)), NOW).length === 4 && tidyThings([plati('x'.repeat(30) + ' slovo'.repeat(40))], NOW)[0].co.length <= 90 && t([plati('[jméno] má psa'), plati('má psa'), plati('ok')]) === 'má psa', t([plati('[jméno] má psa'), plati('má psa')]));
  ok('nesmysl od AI nespadne', tidyThings(null, NOW).length === 0 && tidyThings([null, 5, {}, { co: 7 }], NOW).length === 0);
  ok('její Instagram v poznámce být nemusí, pamatuje si ho kód', t([plati('má instagram laura_lez'), plati('má instagram, ale nedává ho')]) === 'má instagram, ale nedává ho', t([plati('má instagram laura_lez')]));

  ok('telefon, účet ani e-mail se nezapíše', t([plati('tvoje číslo je 777 000 222'), plati('účet 1234567890/0100'), plati('píše z klara@example.com'), plati('dluží ti 1 200 Kč')]) === 'dluží ti 1 200 Kč');
  ok('číslo dne v poznámce, když má datum, je zbytečné; hodina zůstane', t([bude('staví srub, 29. dávají střechu', '2026-12-29'), bude('spolu do kina v 19:45, 30. 12.', '2026-12-30')]) === 'staví srub, dávají střechu 2026-12-29 | spolu do kina v 19:45 2026-12-30', t([bude('staví srub, 29. dávají střechu', '2026-12-29'), bude('spolu do kina v 19:45, 30. 12.', '2026-12-30')]));
  ok('datum, které AI nechala jen v textu, se dopočítá', t([{ co: 'jede 29. na závod v hale', kdy: 'bude', den: '' }]) === 'jede na závod v hale 2026-12-29' && t([{ co: 'má narozeniny 3. 1.', kdy: 'bude', den: '' }]) === 'má narozeniny 2027-01-03' && t([{ co: 'byl na závodech 20.', kdy: 'bylo', den: '' }]) === 'byl na závodech 2026-12-20' && t([{ co: 'bude hrát 2. ligu', kdy: 'bude', den: '' }]) === 'bude hrát 2. ligu' && t([{ co: 'bydlí ve 3. patře', kdy: 'plati', den: '' }]) === 'bydlí ve 3. patře', [t([{ co: 'jede 29. na závod v hale', kdy: 'bude', den: '' }]), t([{ co: 'má narozeniny 3. 1.', kdy: 'bude', den: '' }]), t([{ co: 'bude hrát 2. ligu', kdy: 'bude', den: '' }])]);
  {
    const known = [{ co: 'skáče padákem, dárek k narozkám', den: '2026-12-26' }, { co: 'má psa' }];
    const re = (...veci) => t(veci, { known });
    ok('jen přeformulovaná poznámka zůstane, jak byla', re(bude('dáš mu dárek k narozkám', '2026-12-26'), plati('skáče padákem'), plati('má psa')) === 'skáče padákem, dárek k narozkám 2026-12-26 | má psa', re(bude('dáš mu dárek k narozkám', '2026-12-26'), plati('skáče padákem'), plati('má psa')));
    ok('…ale co se změnilo, platí nově', re(bude('skáče padákem', '2026-12-30')) === 'skáče padákem 2026-12-30' && re(plati('neskáče padákem')) === 'neskáče padákem' && re(plati('padák se povedl')) === 'padák se povedl' && t([bude('oběd ve 13:00 v pizzerii', '2026-12-28')], { known: [{ co: 'oběd ve 12:30 v pizzerii', den: '2026-12-28' }] }) === 'oběd ve 13:00 v pizzerii 2026-12-28', [re(plati('neskáče padákem')), re(plati('padák se povedl'))]);
  }

  const s = chat('Eva', 'whatsapp', them('v patek mam ples'));
  let l = writeRow([], s, [bude('má ples', '2026-12-25')], day(-3));
  l = writeRow(l, s, [plati('na plese byla do rána')], NOW);
  ok('nový zápis nahradí starý a člověk zůstane jeden', l.length === 1 && l[0].veci.length === 1 && l[0].veci[0].co === 'na plese byla do rána', l);
  ok('když už není co, člověk zmizí', writeRow(l, s, [], NOW).length === 0);
  ok('bez jména v hlavičce se nezapíše nikdo nový', writeRow([], chat('', 'whatsapp', them('v patek mam ples')), [plati('má ples')], NOW).length === 0);
  l = book([chat('Klára, klar.ka', 'instagram', them('jedu zitra do Brna na vylet')), [plati('jede do Brna')]]);
  l = writeRow(l, chat('Klára', 'instagram', them('jedu zitra do Brna na vylet'), them('uz se fakt moc tesim')), [plati('jede do Brna')], NOW);
  ok('uživatelské jméno se neztratí, když ho hlavička zrovna neukazuje', l.length === 1 && l[0].kde[0].kdo === 'Klára, klar.ka' && l[0].kde[0].konec === 'uz se fakt moc tesim', l);
  l = Array.from({ length: 60 }, (_, i) => [chat(`Člověk ${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10)]}`, 'whatsapp'), [plati('má psa')]]).reduce((x, [c, v]) => writeRow(x, c, v, NOW), []);
  ok('nejvýš 40 lidí, nejstarší vypadnou', l.length === 40, l.length);
  ok('po dvou měsících bez chatu člověk zmizí', writeRow(book([s, [plati('má psa')], 61]), chat('Jana', 'whatsapp'), [plati('má kočku')], NOW).length === 1);
  ok('jak píše: jen z více zpráv, pár slov', writing([them('ahoj')]) === '' && writing([them('ahoj jak se máš'), them('hahaha to je dobrý 😂'), them('večer jdu ven s holkama')]) === 's háčky, malá písmena, směje se „haha“, emoji 😂', writing([them('ahoj jak se máš'), them('hahaha to je dobrý 😂'), them('večer jdu ven s holkama')]));
}

// ---------- co dostane AI ----------
{
  ok('dny počítá kód', ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-31', '2027-01-20', '2026-12-26', '2026-12-22'].map((d) => dayLabel(d, NOW)).join(' | ') === 'dnes | zítra, pondělí | pozítří, úterý | čtvrtek 31. 12. | 20. 1. | už bylo, včera | už bylo, před 5 dny', ['2026-12-27', '2026-12-28'].map((d) => dayLabel(d, NOW)));
  const l = book(
    [chat('Klára', 'tinder', them('v utery mam ten pohovor')), [bude('má pohovor', '2026-12-26')]],
    [chat('Viktorie, viki_x', 'instagram', them('letim balonem s bratrem')), [plati('letí balonem')]],
    [chat('Tomáš Kroupa', 'whatsapp', them('ok')), [plati('dluží ti 300 Kč')]],
    [chat('Eva', 'bumble', them('jj')), [plati('má psa')]],
    [chat('Olga', 'whatsapp', them('ok')), [bude('měla ples', '2026-12-10')], 20],
  );
  const text = linesOf(l, NOW).join('\n');
  ok('samotné křestní jméno AI nikdy nevidí', !/Klára|Viktorie|Eva/.test(text) && text.includes('- někdo (Tinder, v chatu „v utery mam ten pohovor“): má pohovor (už bylo, včera)') && text.includes('- viki_x (Instagram, v chatu „letim balonem s bratrem“): letí balonem') && text.includes('- Tomáš Kroupa (WhatsApp): dluží ti 300 Kč'), text);
  ok('koho nejde poznat nebo co je dávno pryč, tam není', linesOf(l, NOW).length === 3 && !/ples|má psa/.test(text), text);
  ok('první je to, co se děje teď', linesOf(l, NOW)[0].includes('pohovor'), text);
  const many = Array.from({ length: 40 }, (_, i) => writeRow([], chat(`Jméno${'abcdefghijklmnopqrstuvwxyz'[i % 26]} Příjmení${'abcdefghij'[Math.floor(i / 10)]}`, 'whatsapp'), [plati('má velký pes který se jmenuje nějak dlouze a krásně'), plati('chce jet příští rok někam hodně daleko na sever')], NOW)[0]);
  ok('zápisník se do zadání vejde vždycky', linesOf(many, NOW).join('').length <= 2400 && linesOf(many, NOW).length > 10, linesOf(many, NOW).length);
  const two = writeRow(book([chat('Ema', 'tinder', them('mam prvni smenu v pekarne')), [plati('peče v pekárně')]]), chat('Ema, ema.pece', 'instagram', them('to jsem ja z tinderu')), [], NOW, { maybe: null });
  ok('spojený člověk má na řádku appku, kde ho jde poznat podle jména', two.length === 1 && linesOf(writeRow(two, chat('Ema, ema.pece', 'instagram', them('to jsem ja z tinderu')), [], NOW, { maybe: two[0], same: true }), NOW)[0].startsWith('- ema.pece (Instagram, v chatu „to jsem ja z tinderu“): peče'), two);
  ok('prázdný zápisník = nic', linesOf(null, NOW).length === 0 && linesOf([], NOW).length === 0 && lineOf(null) === '' && peopleView(null).length === 0);
}

// ---------- smí odpověď zápisník použít? ----------
{
  const l = book([chat('Klára', 'tinder', them('v utery mam ten pohovor')), [bude('má pohovor v lékárně', '2026-12-26')]], [chat('Klára, klar.ka', 'instagram', them('hraju zitra ragby')), [plati('hraje ragby')]], [chat('Petr Malina', 'messenger', them('ok')), [plati('má karavan')]]);
  const co = (kdo, last = [], earlier) => { const c = claimed(l, kdo, last, earlier); return c ? c.row?.veci[0].co ?? 'nejisté' : null; };
  ok('kdo sedí, ten sedí', co('Klára, klar.ka, Instagram') === 'hraje ragby' && co('Petr Malina, Aktivní teď, Messenger') === 'má karavan' && co('Klára, Tinder', [them('v utery mam ten pohovor'), them('ahoj')]) === 'má pohovor v lékárně');
  ok('jmenovec, jiná appka ani nikdo ne', co('Klára, klarinka, Instagram') === null && co('Klára, Tinder', [them('ahoj')]) === null && co('Petr Malina, Instagram') === null && co('Petr Malý, Messenger') === null && co('') === null && co(undefined) === null);
  ok('pomůže i to, co v chatu zaznělo před chvílí', co('Klára, Tinder', [them('ahoj')], [them('v utery mam ten pohovor')]) === 'má pohovor v lékárně');
  const long = [them('a co ty'), me('nic'), them('fakt?'), me('fakt')];
  ok('delší chat: zpráva, podle které se pozná, může být výš, než kam sahá rychlé čtení', co('Klára, Tinder', long) === 'má pohovor v lékárně' && co('Jana, Tinder', long) === null);

  ok('co je jen v zápisníku, se v odpovědi pozná', traces('jak dopadl pohovor?', l, ['ahoj']) && traces('a co to ragby', l, ['ahoj']) && !traces('jak se mas', l, ['ahoj']));
  ok('…a co zaznělo v chatu, tam být smí', !traces('jak dopadl pohovor?', l, ['mel jsem dneska pohovor']));
  const v = book([chat('Máma', 'imessage'), [bude('spolu večeře v 17:00 u ní', '2026-12-27')]]);
  {
    const w = [{ id: 'w', kde: [{ app: 'whatsapp', kdo: 'Ota', konec: '' }], veci: [{ co: 'má pohovor v lékárně' }, { co: 'uděláš grafy k prezentaci, budeš doma' }, { co: 'jde na koncert a na svatbu' }, { co: 'má závod na bruslích' }] }];
    const by = (yes) => (t) => traces(t, w, ['ahoj']) === yes;
    ok('běžná slova nejsou stopa po zápisníku, i když začínají stejně', ['cau, v pohode, co ty', 'a co s tim udelas?', 'jsem doma', 'jak bylo o svatkach?', 'na konci to dalo', 'prezil jsem to', 'mam ti zavolat?'].every(by(false)), ['cau, v pohode, co ty', 'a co s tim udelas?', 'jsem doma', 'jak bylo o svatkach?', 'na konci to dalo', 'prezil jsem to', 'mam ti zavolat?'].filter(by(true)));
    ok('…ale pohovor, koncert, svatba, prezentace a závod ano', ['jak dopadl pohovor', 'co ten koncert', 'a svatba byla?', 'uz mas prezentaci?', 'jak bylo na zavodech'].every(by(true)), ['jak dopadl pohovor', 'co ten koncert', 'a svatba byla?', 'uz mas prezentaci?', 'jak bylo na zavodech'].filter(by(false)));
  }
  ok('„večeře“ s někým jiným se neprozradí, „večer“ říct smí', traces('mam veceri u mamy', v, ['co dneska']) && !traces('vecer asi nic', v, ['co dneska']), [traces('mam veceri u mamy', v, ['co dneska'])]);
}

// ---------- nastavení ----------
{
  const l = book([chat('Klára', 'tinder', them('v utery mam ten pohovor')), [bude('má pohovor', '2026-12-28'), plati('má psa')]], [chat('viki_x', 'instagram', them('ok')), [plati('letí balonem')]]);
  const p = peopleView(l, NOW);
  ok('ukazuje jméno, appky a co si pamatuje i se dnem', p.length === 2 && p.find((x) => x.kdo === 'Klára').kde.join() === 'Tinder' && p.find((x) => x.kdo === 'Klára').veci.join(' | ') === 'má pohovor (pondělí 28. 12.) | má psa' && p.some((x) => x.kdo === 'viki_x') && p.every((x) => x.id), p);
}

console.log(bad ? `\nneshod ${bad}` : '\nVšechno sedí');
process.exit(bad ? 1 : 0);
