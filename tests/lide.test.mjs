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
  ok('stejné křestní jméno v jiné appce: AI dostane, kdo by to mohl být', who === base[0] && maybeText(who, NOW).jmeno === 'Klára' && maybeText(who, NOW).kde === 'Seznamka' && /pohovor/.test(maybeText(who, NOW).veci), maybeText(who, NOW));
  ok('…jiné jméno, stejná appka nebo dva takoví lidé: neptá se', !maybeOf(base, chat('Petr', 'instagram')) && !maybeOf(base, chat('Klára', 'tinder', them('ahoj'))) && !maybeOf(book([tinder, [plati('má psa')]], [chat('Klára', 'bumble', them('ja jsem uplne jina')), [plati('má kočku')]]), ig));
  const yes = { stejny: 'ano', dukaz: 'ahoj, to jsem ja z tinderu' };
  ok('spojí se jen s důkazem, který je opravdu v chatu', proven(yes, ig, who, base, NOW) && !proven({ ...yes, dukaz: '' }, ig, who, base, NOW) && !proven({ ...yes, dukaz: 'pracuje v lekarne' }, ig, who, base, NOW) && !proven({ ...yes, stejny: 'nejde_rict' }, ig, who, base, NOW) && !proven(null, ig, who, base, NOW) && !proven(yes, ig, null, base, NOW));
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

// ---------- appku čtení plete, lidi se splést nesmí ----------
{
  const say = them('v patek mam premieru v divadle');
  let l = [];
  for (const app of ['tinder', 'bumble', 'jina', 'badoo']) l = writeRow(l, chat('Hana', app, say), [plati('hraje divadlo')], NOW);
  ok('stejný chat pojmenovaný pokaždé jinou seznamkou je pořád jeden člověk', l.length === 1 && l[0].kde.length === 1, l);
  ok('…a v nastavení je u něj jen „Seznamka“', peopleView(l, NOW)[0].kde.join() === 'Seznamka' && linesOf(l, NOW)[0].startsWith('- někdo (Seznamka, v chatu'), [peopleView(l, NOW), linesOf(l, NOW)]);
  ok('…a odpověď ho pozná, ať AI napíše kteroukoli', ['Tinder', 'Bumble', 'Seznamka', 'jiná appka'].every((a) => claimed(l, `Hana, ${a}`, [say])?.row?.id === l[0].id), ['Tinder', 'Bumble', 'Seznamka', 'jiná appka'].map((a) => claimed(l, `Hana, ${a}`, [say])));

  const wa = chat('Tadeáš', 'whatsapp', them('cau, to jsem ja z bumblu'));
  const yes = { stejny: 'ano', dukaz: 'cau, to jsem ja z bumblu' };
  const jina = book([chat('Tadeáš', 'jina', them('v sobotu mam zavody na koloběžce')), [plati('závodí na koloběžce')]]);
  ok('i když se appka nepoznala, jde člověka spojit s WhatsAppem', maybeOf(jina, wa) === jina[0] && maybeText(jina[0], NOW).kde === 'nejspíš seznamka' && proven(yes, wa, jina[0], jina, NOW), maybeOf(jina, wa));
  {
    const x = writeRow(jina, wa, [plati('závodí na koloběžce')], NOW, { maybe: jina[0], same: true });
    ok('…a v nastavení je vidět, že je ze dvou míst', x.length === 1 && peopleView(x, NOW)[0].kde.join() === 'WhatsApp,jiná appka' && peopleView(jina, NOW)[0].kde.length === 0, [peopleView(x, NOW), peopleView(jina, NOW)]);
  }
  ok('…dva nepoznané chaty se stejným jménem se spojit nezkouší', !maybeOf(jina, chat('Tadeáš', 'jina', them('cau, to jsem ja z bumblu'))) && !maybeOf(jina, chat('Tadeáš', 'tinder', them('cau, to jsem ja z bumblu'))));
  const nick = chat('Tadeáš, tada_kolo', 'jina', them('cau, to jsem ja z bumblu'));
  ok('…ale s uživatelským jménem nahoře je to Instagram, a tam ano', maybeOf(jina, nick) === jina[0] && proven(yes, nick, jina[0], jina, NOW));

  const hi = them('ahoj jak se mas');
  const two = writeRow(book([chat('Tereza', 'tinder', hi), [plati('hraje na bicí')]]), chat('Tereza', 'tinder', hi), [plati('je z Ostravy')], NOW);
  ok('podle zprávy, jakou píše každý, se dvě Terezy nespojí', two.length === 2 && ['ahoj jak se mas', 'jsem z Prahy a ty', 'vesele vanoce a stastny novy rok', 'co delas o vikendu?', 'odkud jsi a kolik ti je', 'napis mi na instagram', 'promin ze odpovidam az ted'].every((t) => lastSign([them(t)]) === ''), ['ahoj jak se mas', 'jsem z Prahy a ty', 'vesele vanoce a stastny novy rok', 'co delas o vikendu?', 'odkud jsi a kolik ti je'].map((t) => lastSign([them(t)])));
  const own = ['mam dneska pohovor', 'v lete mame svatbu', 'jdeme na veceri', 'dneska matematika', 'zitra mam promoci', 'napis mi na insta klar.ka'];
  ok('…zvláštní zpráva platí dál', lastSign([them('hraju na bici v kapele'), hi]) === 'hraju na bici v kapele' && own.every((t) => lastSign([them(t)]) === t), own.filter((t) => !lastSign([them(t)])));

  // „to jsem ja z tinderu“ může napsat kterákoli Tereza odtamtud
  const T = (text, ...more) => chat('Tereza', 'tinder', them(text), ...more);
  const ig = chat('Tereza, terka.v', 'instagram', them('ahoj, to jsem ja z tinderu'));
  const y = { stejny: 'ano', dukaz: 'ahoj, to jsem ja z tinderu' };
  const one = book([T('hraju na bici v kapele'), [plati('hraje na bicí')]]);
  const both = book([T('hraju na bici v kapele'), [plati('hraje na bicí')]], [T('mam doma tri papousky'), []]);
  ok('z poslední doby je jediná: platí', proven(y, ig, maybeOf(one, ig), one, NOW));
  ok('jsou dvě, i když o druhé není nic zapsané: neplatí', both.length === 2 && maybeOf(both, ig)?.veci[0].co === 'hraje na bicí' && !proven(y, ig, maybeOf(both, ig), both, NOW), both);
  ok('…leda když si jen s jednou domluvil, že si napíšou jinde', (() => { const b = book([T('hraju na bici v kapele', me('mas ig?')), [plati('hraje na bicí')]], [T('mam doma tri papousky'), []]); return proven(y, ig, maybeOf(b, ig), b, NOW); })());
  ok('…nebo mluví o věci, kterou o ní víme', proven({ stejny: 'ano', dukaz: 'hraju na ty bici dneska' }, chat('Tereza, terka.v', 'instagram', them('hraju na ty bici dneska')), maybeOf(both, ig), both, NOW));
  const old = book([T('hraju na bici v kapele'), [plati('hraje na bicí')], 15]);
  ok('psali si naposledy před dvěma týdny: samotné „to jsem ja“ nestačí', !proven(y, ig, maybeOf(old, ig), old, NOW));
  ok('jen podobné jméno („Terka“ × „Tereza“) potřebuje věc, kterou o ní víme', !proven(y, chat('Terka', 'whatsapp', ...ig.messages), one[0], one, NOW));

  {
    const dve = book([T('hraju na bici v kapele'), [plati('hraje na bicí')]], [T('delam zkousky na pilotku'), [plati('dělá zkoušky na pilotku')]]);
    const drum = chat('Tereza', 'whatsapp', them('dneska hraju na bici, prijdes?'));
    ok('dvě známé Terezy: porovnává se s tou, o jejíchž věcech je řeč', maybeOf(dve, drum)?.veci[0].co === 'hraje na bicí' && maybeOf(dve, chat('Tereza', 'whatsapp', them('ahoj, to jsem ja z tinderu'))) === null && proven({ stejny: 'ano', dukaz: 'dneska hraju na bici, prijdes?' }, drum, maybeOf(dve, drum), dve, NOW), maybeOf(dve, drum));
    const n = book([T('hraju na bici v kapele'), [plati('hraje na bicí'), plati('napíšeš jí na Tinder nebo Instagram')], 15]);
    ok('název appky v poznámce důkaz není', !proven(y, ig, maybeOf(n, ig), n, NOW) && maybeOf(n, ig) !== null);
  }
  {
    const w = [chat('Aleš Kotel', 'whatsapp', them('Dobrý den, přijdu v úterý v 9')), chat('Brácha', 'whatsapp', them('prijedu pro ten stan')), chat('Eliška', 'whatsapp', them('mame premieru'))].reduce((l, c) => writeRow(l, c, [plati('něco domluveného')], NOW), []);
    const last = [{ from: 'them', text: 'platí to?' }];
    ok('appku AI občas nenapíše: u celého jména a u rodiny to nevadí', claimed(w, 'Aleš Kotel', last)?.row?.kde[0].kdo === 'Aleš Kotel' && claimed(w, 'Aleš Kotel, online', last)?.row && claimed(w, 'Brácha', last)?.row?.kde[0].kdo === 'Brácha');
    ok('…samotné křestní jméno bez appky nestačí a jiná appka taky ne', !claimed(w, 'Eliška', last) && !claimed(w, 'Eliška, online', last) && !claimed(w, 'Aleš Kotel, Instagram', last) && !claimed(w, 'Aleš Novák', last));
    const two = writeRow(w, chat('Aleš Kotel', 'messenger', them('cau, hrajem v patek?')), [plati('hraje v pátek')], NOW);
    ok('…a když jsou takoví dva, taky ne', two.length === 4 && !claimed(two, 'Aleš Kotel', last), two.map((r) => r.kde.map((p) => p.app)));
  }
  // když to není jisté, nesmí se od jmenovce nic opsat, i kdyby to AI udělala
  {
    const l2 = book([T('maluju obrazy a jeden visi v nemocnici'), [plati('maluje obrazy, jeden visí v nemocnici')]], [T('mam doma tri papousky'), []]);
    const w2 = chat('Tereza', 'whatsapp', them('cau, z tinderu, pamatujes?'), me('jasne'), them('mam zitra zkousku'));
    const m2 = maybeOf(l2, w2);
    const x = writeRow(l2, w2, [plati('maluje obrazy, jeden visí v nemocnici'), bude('má zkoušku', '2026-12-28')], NOW, { maybe: m2, same: proven({ stejny: 'ano', dukaz: 'cau, z tinderu, pamatujes?' }, w2, m2, l2, NOW) });
    ok('nejistý jmenovec nedostane cizí poznámky, i když mu je AI opsala', m2 === l2.find((r) => r.veci.length) && x[0].kde[0].app === 'whatsapp' && x[0].veci.map((v) => v.co).join() === 'má zkoušku', x[0]);
    const w3 = chat('Tereza', 'whatsapp', them('taky maluju obrazy'));
    ok('…ale co říká sám, to se mu zapíše', writeRow(l2, w3, [plati('maluje obrazy')], NOW, { maybe: m2, same: false })[0].veci[0]?.co === 'maluje obrazy');
  }

  // lidé bez poznámek
  const bare = book([T('mam doma tri papousky'), []]);
  ok('o kom není co zapsat, toho nikde neukazuje', bare.length === 1 && !peopleView(bare, NOW).length && !linesOf(bare, NOW).length && claimed(bare, 'Tereza, Tinder', [them('mam doma tri papousky')]) === null, bare);
  ok('…pamatuje si ho jen ze seznamky a jen když ho příště pozná', !book([chat('Tereza', 'whatsapp', them('mam doma tri papousky')), []]).length && !book([chat('Tereza, terka.v', 'instagram', them('mam doma tri papousky')), []]).length && !book([T('ahoj jak se mas'), []]).length);
  ok('…po třech týdnech zmizí a nikoho nevytlačí', writeRow(book([T('mam doma tri papousky'), [], 22]), chat('Eva', 'whatsapp'), [plati('má psa')], NOW).length === 1
    && (() => { let x = book([chat('Eva', 'whatsapp', them('ok')), [plati('má psa')]]); for (let i = 0; i < 45; i += 1) x = writeRow(x, T(`${'abcdefghijklmnopqrstuvwxyz'[i % 26].repeat(9)} ${'klmnopqrst'[Math.floor(i / 26)].repeat(9)}`), [], NOW); return x.length === 31 && x.some((r) => r.veci.length); })());
  ok('…a když se o něm něco dozví, je to pořád on', (() => { const x = writeRow(bare, T('mam doma tri papousky', them('v utery mam zkousku z anatomie')), [bude('má zkoušku z anatomie', '2026-12-29')], NOW); return x.length === 1 && x[0].id === bare[0].id && x[0].veci.length === 1; })());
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
  ok('její Instagram v poznámce být nemusí, pamatuje si ho kód', t([plati('má instagram laura_lez'), plati('má instagram, ale nedává ho')]) === 'má instagram, ale nedává ho' && t([plati('dělá keramiku, insta bara.keramika')]) === 'dělá keramiku', [t([plati('má instagram laura_lez')]), t([plati('dělá keramiku, insta bara.keramika')])]);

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
  ok('když už není co, člověk zmizí', writeRow(l, chat('Eva', 'whatsapp', them('jedu na chatu')), [], NOW).length === 0);
  {
    const h = chat('Hynek', 'tinder', them('dneska jsem spadl z kola pred celou skolkou'));
    const k = writeRow([], h, [{ co: 'spadl z kola před celou školkou', kdy: 'bylo', den: '2026-12-27' }], NOW);
    const next = (...m) => writeRow(k, chat('Hynek', 'tinder', ...h.messages, ...m), [], NOW)[0];
    ok('co je pořád vidět na snímku, se nezahodí, i když to AI napodruhé vynechá', next(me('au'), them('tleskali')).veci[0]?.co === 'spadl z kola před celou školkou');
    const p = book([chat('Eva', 'whatsapp', them('v pondeli mam pohovor')), [bude('má pohovor', '2026-12-28')]]);
    const d = book([chat('Tomáš', 'whatsapp', them('hodim ti tech 300 v patek')), [plati('dluží ti 300 Kč')]]);
    ok('…a když už je to vyřízené, věří se AI', writeRow(d, chat('Tomáš', 'whatsapp', them('hodim ti tech 300 v patek'), them('poslal jsem ti to')), [], NOW).length === 0 && writeRow(d, chat('Tomáš', 'whatsapp', them('hodim ti tech 300 v patek'), me('dik')), [], NOW).length === 0 && writeRow(d, chat('Tomáš', 'whatsapp', them('hodim ti tech 300 v patek'), me('ok')), [], NOW).length === 1);
    ok('…jen když v chatu nepadlo, že z toho nic nebude', writeRow(p, chat('Eva', 'whatsapp', them('v pondeli mam pohovor'), them('tak ho zrusili')), [], NOW).length === 0 && writeRow(p, chat('Eva', 'whatsapp', them('v pondeli mam pohovor'), me('drzim palce')), [], NOW)[0]?.veci.length === 1);
  }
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
  ok('samotné křestní jméno AI nikdy nevidí', !/Klára|Viktorie|Eva/.test(text) && text.includes('- někdo (Seznamka, v chatu „v utery mam ten pohovor“): má pohovor (už bylo, včera)') && text.includes('- viki_x (Instagram, v chatu „letim balonem s bratrem“): letí balonem') && text.includes('- Tomáš Kroupa (WhatsApp): dluží ti 300 Kč'), text);
  ok('koho nejde poznat nebo co je dávno pryč, tam není', linesOf(l, NOW).length === 3 && !/ples|má psa/.test(text), text);
  ok('první je to, co se děje teď', linesOf(l, NOW)[0].includes('pohovor'), text);
  const many = Array.from({ length: 40 }, (_, i) => writeRow([], chat(`Jméno${'abcdefghijklmnopqrstuvwxyz'[i % 26]} Příjmení${'abcdefghij'[Math.floor(i / 10)]}`, 'whatsapp'), [plati('má velký pes který se jmenuje nějak dlouze a krásně'), plati('chce jet příští rok někam hodně daleko na sever')], NOW)[0]);
  ok('zápisník se do zadání vejde vždycky', linesOf(many, NOW).join('').length <= 2600 && linesOf(many, NOW).length > 10, linesOf(many, NOW).length);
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
  ok('ukazuje jméno, appky a co si pamatuje i se dnem', p.length === 2 && p.find((x) => x.kdo === 'Klára').kde.join() === 'Seznamka' && p.find((x) => x.kdo === 'Klára').veci.join(' | ') === 'má pohovor (pondělí 28. 12.) | má psa' && p.some((x) => x.kdo === 'viki_x') && p.every((x) => x.id), p);
}

console.log(bad ? `\nneshod ${bad}` : '\nVšechno sedí');
process.exit(bad ? 1 : 0);
