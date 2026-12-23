// Kontrola hotové odpovědi (lib/check.mjs): co se má napsat znovu a co ne. Bez AI, všechny chaty jsou vymyšlené.
const { flawOf } = await import('../lib/check.mjs');
const { polite } = await import('../lib/fit.mjs');
const { formalSpice } = await import('../lib/spice.mjs');
const { readyReply } = await import('../lib/try.mjs');

let bad = 0;
const ok = (label, cond, extra) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(extra)?.slice(0, 400)); };
const L = (...t) => t.map((x) => (x.startsWith('>') ? { from: 'me', text: x.slice(1) } : { from: 'them', text: x }));
const t = (want, reply, last, more = {}) => { const g = flawOf(reply, { last: L(...last), ...more })?.code || null; ok(`${want || 'v pořádku'}: „${reply}“`, g === want, g); };
const ONLY = { odkud: 'vi_jen_uzivatel' };

t('slib', 'jo mam, stav se', ['mas doma vrtacku?'], ONLY);
t('slib', 'nemam cas', ['pomuzes mi zitra?'], ONLY);
t(null, 'mrknu, jestli ji mam', ['mas doma vrtacku?'], ONLY);
t(null, 'jo mam', ['mas doma vrtacku?'], { odkud: 'je_v_chatu' });
t(null, 'nemam cas', ['>nemam cas cely tyden', 'ani zitra?'], ONLY);
t('slib', 'jasně, posílám', ['posli mi kod z sms'], { podvod: 'ano' });

t('prazdne', 'to je fakt hustý', ['dneska jsem prosel u zkousky']);
t('prazdne', '😭😭', ['dneska jsem prosel u zkousky']);
t(null, '😭😭', ['spadl jsem ze zidle na zoomu'], { tah: 'vtip', spice: { laugh: true, face: true, avoid: [] } });
t('prazdne', 'hahaha', ['spadl jsem ze zidle na zoomu'], { tah: 'vtip', spice: { laugh: false, face: true, avoid: [] } });
t(null, 'jasny', ['tak v sedm u kina jo?']);
t(null, 'super', ['tak v sedm u toho kina']);
t(null, 'jo', ['a ty jdes taky na to?']);
t(null, 'gratuluju, z ceho to bylo?', ['dneska jsem prosel u zkousky']);

t('stejne', 'a kam jdete', ['jdes ven?'], { shown: ['A kam jdete?'] });
t('slovo', 'tak to je tuff bunda', ['mam novou bundu'], { spice: { laugh: true, face: true, avoid: ['tuff'] } });
t(null, 'proc tuff', ['ta bunda je tuff'], { spice: { laugh: true, face: true, avoid: ['tuff'] } });
t('ozvena', 'mam novou bundu', ['mam novou bundu']);
t('znacka', 'ahoj [jméno], díky', ['ahoj']);
t('fraze', 'Děkuji za optání, mám se dobře', ['jak se máš?']);
t('dlouhe', 'no tak to je teda fakt pech protoze ja jsem si myslel ze to dneska vyjde a ze pojedeme spolu ale tak nevadi', ['zas mi ujel vlak']);
t(null, 'Dobrý den, děkuji za podklady. Podívám se na ně a dám Vám vědět, jestli je do pátku stihnu zkontrolovat.', ['Dobrý den, stihnete to do pátku?'], { ...ONLY, vztah: 'prace' });
t(null, 'to mě mrzí, snad už bude babičce jen líp, drž se. na ty zápisky z pondělí se podívám a ozvu se', ['Ahoj, nic moc. Babička je od neděle v nemocnici, doktoři říkají, že to vypadá líp, ale mamka je z toho hotová a já taky. Mohl bys mi prosím poslat zápisky z pondělí?'], ONLY);
t(null, '', ['ahoj']);

const FORMAL = ['Dobrý den, můžu Vám poslat ceník?'];
ok('vykání: „jo“ → „ano“', polite('Jo, pošlete', FORMAL) === 'Ano, pošlete' && polite('jj, poslete', FORMAL) === 'ano, poslete');
ok('…kamarádovi a tomu, kdo tak píše sám, zůstane', polite('jo, posli', ['posles to?']) === 'jo, posli' && polite('Jo, pošlete', FORMAL, ['jo dobrý den']) === 'Jo, pošlete' && polite('Jonáš přijde', FORMAL) === 'Jonáš přijde');
const S = { laugh: true, face: true, avoid: [] };
ok('do práce smích z chatů s kamarády nepatří', !formalSpice(S, ['Děkuji, ozvu se.']).laugh && formalSpice(S, ['jasně haha']).laugh && !formalSpice(S, ['jasně haha']).face);
ok('připravená odpověď na smutnou zprávu není vtip', readyReply('nic moc, rozesel jsem se', 'humor', 'kamarad') === 'asi by mi to prospělo. kam se jde?' && /donese/.test(readyReply('ahoj, žiju', 'humor', 'kamarad')), readyReply('nic moc, rozesel jsem se', 'humor', 'kamarad'));
console.log(bad ? `\nneshod ${bad}` : '\nvšechno sedí');
process.exit(bad ? 1 : 0);
