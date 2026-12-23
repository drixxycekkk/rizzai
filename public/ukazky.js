// Ukázkové konverzace pro vyzkoušení na úvodní stránce. Čte je stránka site.js i server (lib/prompt.mjs, lib/try.mjs),
// takže se texty mění jen tady.
// about končí nápovědou, kudy se dá odpovědět: model bez ní píše pořád „ještě nevím“.
// pick = komu (velké tlačítko), who = s kým si člověk píše, about = co o tom má vědět AI, chat = dvě zprávy od druhé strany,
// starts = co může člověk poslat jedním klepnutím, tones = nabízené tóny, ready = připravená odpověď, když AI zrovna nejde
export const SCENES = {
  kamarad: {
    pick: 'Kamarádovi', who: 'Kuba', to: 'Kubovi',
    about: 'Kuba je tvůj dobrý kamarád, tykáte si. Piš uvolněně, žádný flirt. Nevíš, jestli máš v pátek čas, tak nic neslibuj napevno. Nápověda: zeptej se, kam se jde, kdo jde nebo v kolik.',
    chat: ['čau, žiješ?', 'dobrý. jdeš s náma v pátek ven?'],
    starts: ['jj jen nestiham xd', 'Čau, žiju, jen je toho moc.', 'zdar, jakž takž 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Možná, ještě nevím. Kdo všechno jde?',
      humor: 'Jestli mě tam někdo donese, tak jo.',
      short: 'Možná, dám vědět.',
      warm: 'To zní dobře, dlouho jsme nikde nebyli. Dám ti vědět.',
      sad: 'Asi by mi to prospělo. Kam se jde?',
    },
  },
  rande: {
    pick: 'Na rande', who: 'Saša', to: 'Saše',
    about: 'Saša je někdo, s kým si píšeš a líbíte se jeden druhému. Nevíš, jestli je to kluk, nebo holka, tak se rodu u Saši vyhni. Nápověda: víkend máš zatím volný a se Sašou by se ti líbilo něco podniknout. Dej to najevo s lehkou jiskrou, třeba že čekáš na dobrý tip nebo na pozvání. Nepoužívej slova jako "podnikl" a "podnikla".',
    chat: ['jak se dneska máš?', 'a co víkend, máš něco v plánu?'],
    starts: ['dneska uz toho mam fakt dost xd', 'Jde to, mám se fajn.', 'docela v klidu 😄'],
    tones: ['auto', 'flirt', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Zatím nic, ale jestli máš tip, nechám se přemluvit.',
      flirt: 'Zatím mám volno. Čekám, jestli mě někam nevezmeš.',
      humor: 'V plánu mám gauč, ale ten počká.',
      short: 'Zatím nic, a ty?',
      warm: 'Zatím nic, ale s tebou klidně něco vymyslím.',
    },
  },
  prace: {
    pick: 'Do práce', who: 'Klára z práce', to: 'Kláře z práce',
    about: 'Klára je kolegyně z práce, tykáte si. Piš věcně a slušně, žádný flirt. Neslibuj termín, který v chatu není. Nápověda: prezentaci děláš ty, Klára na ni čeká. Nepiš, že to zítra bude nebo že ji pošleš, to nevíš. Zeptej se, v kolik ji zítra nejpozději potřebuje.',
    chat: ['Ahoj, jak to vypadá s tou prezentací?', 'Super. Stihneš to poslat do zítřka?'],
    starts: ['Ahoj, už na tom dělám.', 'jj uz to skoro mam', 'Makám na tom 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Počítám s tím. Kdyby se něco zaseklo, dám ti hned vědět.',
      humor: 'Pokud mi dneska nedojde kafe, tak jo.',
      short: 'Počítám s tím.',
      warm: 'Počítám s tím, a díky za trpělivost.',
    },
  },
  nabidka: {
    pick: 'Na nabídku', who: 'Martin z agentury', to: 'Martinovi',
    about: 'Martin ti píše poprvé a nabízí ti reklamu pro tvoji firmu. Vykej mu a piš slušně a věcně. Nic neobjednávej, neslibuj schůzku ani peníze. Nápověda: když zájem spíš je, ať ukázky a ceník pošle a ty se podíváš. Když jsi v předchozí zprávě nabídku odmítl(a), poděkuj a řekni, že teď ukázky posílat nemusí.',
    chat: ['Dobrý den, děláme reklamu pro menší firmy. Řešíte teď něco takového?', 'Rozumím. Můžu Vám poslat ukázky a ceník?'],
    starts: ['Dobrý den, záleží na ceně.', 'Dobry den, mozna casem', 'Dobrý den, zatím si to děláme sami.'],
    tones: ['auto', 'short', 'warm'],
    ready: {
      auto: 'Můžete, podívám se na to. Nic ale zatím neslibuji.',
      short: 'Můžete, děkuji.',
      warm: 'Určitě, pošlete mi je prosím. Děkuji Vám.',
    },
  },
  rodina: {
    pick: 'Mámě', who: 'Máma', to: 'mámě',
    about: 'Píšeš si se svojí mámou. Piš mile a přirozeně, žádný flirt. Nevíš, jestli přijedeš, tak nic neslibuj napevno. Nápověda: zeptej se, co bude dobrého, v kolik se jí nebo kdo ještě přijede.',
    chat: ['Ahoj, jak se máš? Dlouho jsme se neslyšeli.', 'To jsem ráda. Přijedeš v neděli na oběd?'],
    starts: ['ahoj mami, vsechno v pohode', 'Ahoj mami, mám se fajn.', 'dobry, jen je toho ted hodne 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Ještě nevím, ale dám ti vědět. Co bude dobrého?',
      humor: 'Záleží, jestli bude řízek.',
      short: 'Ještě nevím, dám vědět.',
      warm: 'To by bylo hezké, dlouho jsme se neviděli. Dám ti vědět.',
      sad: 'Bylo by hezké tě vidět. Dám ti vědět.',
    },
  },
  bazar: {
    pick: 'Na inzerát', who: 'Zájemce o kolo', to: 'zájemci o kolo',
    about: 'Prodáváš přes inzerát kolo a píše ti zájemce, kterého neznáš. Vykej mu a piš slušně a věcně. Neříkej žádnou částku a slevu neslibuj napevno, radši se zeptej na jeho představu. Nápověda: zeptej se, jaká je jeho představa, nebo že záleží, kdy by si pro kolo přijel.',
    chat: ['Dobrý den, je to kolo ještě volné?', 'Super. Šlo by něco z ceny dolů?'],
    starts: ['Dobrý den, je.', 'ano, porad ho mam', 'Dobrý den, ano, je 🙂'],
    tones: ['auto', 'short', 'warm'],
    ready: {
      auto: 'Něco málo možná. Jaká je Vaše představa?',
      short: 'Jaká je Vaše představa?',
      warm: 'Určitě se domluvíme. Jaká je Vaše představa?',
    },
  },
  email: {
    pick: 'Na e-mail', who: 'Petr Novák', to: 'Petru Novákovi',
    about: 'Píšete si e-mailem. Petr Novák je obchodní partner. Vykej mu, nebo tykej, podle toho, jak píšeš ve svém e-mailu. Odpověz jako v e-mailu: krátké oslovení, prázdný řádek, jedna až dvě věty a krátké rozloučení na novém řádku. Nepodepisuj se jménem. Neslibuj konkrétní den ani hodinu, nech vybrat jeho. Nápověda: hovor neodmítej, zeptej se, který den se mu hodí.',
    chat: ['Dobrý den, posílám nabídku, o které jsme mluvili. Dorazila Vám v pořádku?', 'Výborně. Hodil by se Vám příští týden krátký hovor, ať ji projdeme?'],
    starts: ['Dobrý den, dorazila, děkuji.', 'Dobry den, mam ji, diky.', 'Ahoj Petře, přišla, díky!'],
    tones: ['auto', 'short', 'warm'],
    mail: true,
    ready: {
      auto: 'Dobrý den,\n\nhovor příští týden by šel. Který den se Vám hodí?\n\nDěkuji',
      short: 'Dobrý den,\n\nhodil. Který den navrhujete?\n\nDěkuji',
      warm: 'Dobrý den,\n\nhovor bude fajn, aspoň nabídku projdeme spolu. Který den se Vám hodí?\n\nDěkuji a přeji hezký den',
    },
  },
};
export const sceneOf = (id) => (typeof id === 'string' && Object.hasOwn(SCENES, id) ? id : 'kamarad');
