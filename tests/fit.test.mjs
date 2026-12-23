import { fit } from '../lib/fit.mjs';
let bad=0; const t=(want,...a)=>{const g=fit(...a); if(g!==want)bad++; console.log(g===want?'ok   ':'CHYBA',JSON.stringify(g),g===want?'':'čekám '+want)};
t('tak priste vyberu neco veselejsiho at nebrecis u popcornu','tak priste vyberu neco veselejsiho ať nebrecis u popcornu',['no pockej, vzdyt jsi u toho brecel','jasny z popcornu']);
t('Super, třeba v 15h?','super, třeba v 15h?',['V sobotu nemůžu, mám narozeniny táty.','Ale neděle by šla']);
t('Jo jo, uvidíme 😂 a ty?','jo jo, uvidíme 😂 a ty?',['Byla jsem dneska běhat a málem jsem to nedala 😂','Pět 😂 ale příště dám deset']);
t('jo, v osm','Jo, v osm. 😂',['asi jo kdyz prestane prset']);
t('jo, těším se','Jo, těším se.',['ok'] ,[]);
t('jo tesim se','jo těším se',['jj'],['uz letim','tak zejtra xd','nn to nejde']);
t('Těším se.','Těším se.',[]);
t('😂','😂',['nic moc'],[]);
t('Dobře, ide to','dobře, ide to',['Dobre','Jasne']);
t('Áno 👍🏽','Áno 👍🏽',['Som tu 👍']);
t('дай й','Дай й',['привет как дела что нового у тебя сегодня вечером']);
t('těším se...','těším se...',['píšu ti']);
// emoji, které si uživatel sám rozepsal do pole, zůstane, i když je jinak nepoužívá
t('Jo, dorazím 🙌','Jo, dorazím 🙌',['Běžel jsem deset km'],[],'cs','jo dorazim 🙌');
t('Jo, dorazím','Jo, dorazím 🙌',['Běžel jsem deset km'],[],'cs','jo dorazim');
// kdo nepíše čárky, tomu se uberou, ale po „ne“ v jeho jazyce zůstat musí: „nein, das passt“ není „nein das passt“
const bez=['wir sehen uns dann morgen im büro','ich komme heute etwas später vorbei','das passt mir eigentlich ganz gut so','kannst du mir das bitte nochmal schicken','ich glaube das wird schon irgendwie gehen'];
t('nein, das passt mir gut','nein, das passt mir gut',bez,[],'de');
t('ja das passt mir gut','ja, das passt mir gut',bez,[],'de');
const plain=['we can meet tomorrow at the office then','i will come by a little later today','that works pretty well for me honestly','can you send me that one more time please','i think it will all work out somehow'];
t('no, it works for me','no, it works for me',plain,[],'en');
t('sure it works for me','sure, it works for me',plain,[],'en');
const cz=['tak se uvidime zitra v praci asi rano','ja dneska prijdu o neco pozdeji domu','to mi docela dost sedi takhle fakt','muzes mi to prosim te poslat jeste jednou','myslim ze to nakonec nejak pujde samo'];
t('ne, to mi nesedi','ne, to mi nesedi',cz,[],'cs');
t('ale no to mi sedi','ale no, to mi sedi',cz,[],'cs');


{
  const { fit, uncommit } = await import('../lib/fit.mjs');
  let zle = 0;
  const eq = (a, b) => { if (a !== b) { zle += 1; console.log('CHYBA', JSON.stringify(a), '≠', JSON.stringify(b)); } };
  eq(uncommit('jo jasne, a od kolika to je?'), 'a od kolika to je?');
  eq(uncommit('Jo asi jo, na kdy ho potřebuješ?'), 'Na kdy ho potřebuješ?');
  eq(uncommit('Jo. V kolik to potřebuješ?'), 'V kolik to potřebuješ?');
  eq(uncommit('jo jasne, prijdu'), 'jo jasne, prijdu');
  eq(uncommit('jo?'), 'jo?');
  eq(uncommit('jojo kam jdete?'), 'jojo kam jdete?');
  eq(uncommit('Jasná věc, v kolik?'), 'Jasná věc, v kolik?');
  eq(uncommit('kam jdete?'), 'kam jdete?');
  eq(fit('Díky 😄 A ty běháš taky?', ['Běžel jsem deset km']), 'Díky. A ty běháš taky?');
  eq(fit('Díky 😄😄', ['Běžel jsem deset km']), 'Díky');
  eq(fit('Jo 😄 a ty?', ['Běžel jsem deset km']), 'Jo a ty?');
  console.log(zle ? `${zle} CHYB v úpravách` : 'úpravy v pořádku');
}

{
  const { promises, safer } = await import('../lib/fit.mjs');
  let zle = 0; const c = (want, ...a) => { const g = promises(...a); if (g !== want) { zle++; console.log('CHYBA pojistka', g, a[0]); } };
  c(true, 'Mám ho ještě, kdy ho potřebuješ?', 'nemáš ještě ten stan?', []);
  c(true, 'Dobrý den, děkuji. Vyhovoval by nám čtvrtek dopoledne, prosím.', 'můžu ve čtvrtek nebo v pátek dopoledne. Co Vám vyhovuje?', []);
  c(false, 'Děkuji, dám Vám vědět, jestli čtvrtek, nebo pátek.', 'můžu ve čtvrtek nebo v pátek dopoledne. Co Vám vyhovuje?', []);
  c(false, 'mrknu, jestli ho ještě mám, na kdy?', 'nemáš ještě ten stan?', []);
  c(false, 'radši čtvrtek, ať to nevisí', 'Co úterý večer, nebo čtvrtek?', []);
  c(false, 'mám ho doma', 'máš ten stan?', ['mam ho doma']);
  c(false, 'Podívám se, kolik můžu přidat.', 'Kolik dáš ty?', []);
  const s = safer('Mám ho ještě, kdy?', ['Mám ho ještě, kdy?', 'mrknu, jestli ho ještě mám. na kdy?'], 'nemáš ještě ten stan?', []);
  if (s !== 'mrknu, jestli ho ještě mám. na kdy?') { zle++; console.log('CHYBA safer', s); }
  if (safer('mám ho', ['mám ho', 'jo mám'], 'máš ho?', []) !== 'mám ho') { zle++; console.log('CHYBA safer bez náhrady'); }
  console.log(zle ? `${zle} CHYB pojistky` : 'pojistka v pořádku');
}

{
  const { tidyMessages } = await import('../lib/ai.mjs');
  const a = tidyMessages([{ side: 'vlevo', from: 'me', text: 'a' }, { side: 'vpravo', from: 'them', text: 'b' }]);
  const b = tidyMessages([{ side: 'vlevo', from: 'me', text: 'snap' }, { side: 'vlevo', from: 'them', text: 'x' }]);
  const ok = a[0].from === 'them' && a[1].from === 'me' && b[0].from === 'me' && b[1].from === 'them';
  console.log(ok ? 'strany v pořádku' : `CHYBA strany ${JSON.stringify([a, b])}`);
  // konec chatu jako řádky, tak ho model opisuje při odpovědi
  const { lastIsMine, analysis } = await import('../lib/ai.mjs');
  const t = (label, got, want) => { const g = JSON.stringify(got); console.log(g === JSON.stringify(want) ? 'ok   ' : 'CHYBA', label, g === JSON.stringify(want) ? '' : g); };
  const them = (text) => ({ from: 'them', text }); const me = (text) => ({ from: 'me', text });
  t('řádky: strana je na začátku', tidyMessages('L: jdes zitra?\nP: jo\nL: tak v osm\nP: PS: vem bundu'), [them('jdes zitra?'), me('jo'), them('tak v osm'), me('PS: vem bundu')]);
  t('…bublina na víc řádků zůstane jedna', tidyMessages('L: Dobrý den,\nposílám fakturu: 12 000\nP: děkuji'), [them('Dobrý den, posílám fakturu: 12 000'), me('děkuji')]);
  t('…appka se vším vlevo: J je uživatel', tidyMessages('L: ahoj\nJ: cau\nL: co delas'), [them('ahoj'), me('cau'), them('co delas')]);
  t('…když je něco vpravo, rozhoduje strana', tidyMessages('L: ahoj\nJ: cau\nP: nic'), [them('ahoj'), them('cau'), me('nic')]);
  t('…zdvojené zalomení, prázdné řádky a chybějící značka', [tidyMessages('L: a\\nP: b'), tidyMessages('L: a\n\nP: \nP: b'), tidyMessages('bez znacky\nP: b'), tidyMessages('')], [[them('a'), me('b')], [them('a'), me('b')], [them('bez znacky'), me('b')], []]);
  const half = (last, rest) => `{"co":"kamarad","last":${JSON.stringify(last)},"lang":"cs","draft":"","situace":"s","tah":"zareaguj"${rest}`;
  t('naposled psal uživatel: pozná se, hned jak je to přečtené', [lastIsMine(half('L: co "prvni": x\nP: jo', ',"prvni":'))?.last, lastIsMine(half('L: a\nP: jo', '')), lastIsMine(half('P: jo\nL: ok', ',"prvni":"x"'))], [[them('co "prvni": x'), me('jo')], null, null]);
  t('rozbor je hotový, až když model začne psát odpověď', [analysis(half('L: a, "reply": b', ',"situace":"x","reply":'))?.last, analysis(half('L: a, "reply": b', ',"situace":"x"'))], [[them('a, "reply": b')], null]);
}

// ---------- rozepsaný text: kontrola nepřidá poděkování ani podpis, který uživatel nenapsal ----------
{
  const { keepDraft } = await import('../lib/fit.mjs');
  let badK = 0;
  const k = (want, reply, draft) => { const g = keepDraft(reply, draft); if (g !== want) badK += 1; console.log(g === want ? 'ok   ' : 'CHYBA', JSON.stringify(g), g === want ? '' : `čekám ${JSON.stringify(want)}`); };
  k('Guten Tag,\n\nDas Angebot schicke ich Ihnen bis Donnerstag.', 'Guten Tag,\n\nvielen Dank für Ihre Nachricht. Das Angebot schicke ich Ihnen bis Donnerstag.\n\nViele Grüße', 'dobrý den, nabídku pošlu do čtvrtka');
  k('Bonjour,\n\nla livraison est prévue mardi 14 janvier.', 'Bonjour,\n\nla livraison est prévue mardi 14 janvier.\n\nCordialement,', 'dobrý den, dodání bude v úterý 14. ledna');
  k('Sure, Tuesday works.', 'Thanks for your message! Sure, Tuesday works.', 'jasne, utery mi sedi');
  k('Hi Hannah, sure, happy to.', 'Hi Hannah, thank you for your message. Sure, happy to.', 'jasně rád');
  k('díky za zprávu, jo jdu', 'díky za zprávu, jo jdu', 'díky, jo jdu'); // poděkování napsal sám
  k('Thanks!\n\nBest regards', 'Thanks!\n\nBest regards', 'díky, s pozdravem'); // podpis napsal sám
  k('jo jdu, vezmu dort', 'jo jdu, vezmu dort', 'jo jdu, vezmu dort');
  k('Thank you for your message.', 'Thank you for your message.', 'ok'); // nic by nezbylo → původní
  k('ahoj', 'ahoj', ''); // bez rozepsaného textu se nic neořezává
  console.log(badK ? `CHYBA rozepsaný text: ${badK}` : 'rozepsaný text v pořádku');
}
