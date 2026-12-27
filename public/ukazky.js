// Ukázkové konverzace pro vyzkoušení na úvodní stránce. Čte je stránka site.js i server (lib/prompt.mjs, lib/try.mjs),
// takže se texty mění jen tady.
// about říká, jak to je a k čemu se kloníš: bez toho píše AI pořád „ještě nevím“ nebo se jen vyptává.
// pick = komu (velké tlačítko), who = s kým si člověk píše, about = co o tom má vědět AI, chat = dvě zprávy od druhé strany,
// starts = co může člověk poslat jedním klepnutím, tones = nabízené tóny, ready = připravená odpověď, když AI zrovna nejde
export const SCENES = {
  kamarad: {
    pick: 'Kamarádovi', who: 'Kuba', to: 'Kubovi',
    about: 'Kuba je tvůj dobrý kamarád, tykáte si, žádný flirt. V pátek s nimi půjdeš.',
    chat: ['čau, žiješ?', 'dobrý. jdeš s náma v pátek ven?'],
    starts: ['jj jen nestiham xd', 'Čau, žiju, jen je toho moc.', 'zdar, jakž takž 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Jo, jdu. Už to potřebuju.',
      humor: 'Jestli mě tam někdo donese, tak jo.',
      short: 'Jo, jdu.',
      warm: 'Jasně že jdu, dlouho jsme nikde nebyli.',
    },
  },
  rande: {
    pick: 'Na rande', who: 'Saša', to: 'Saše',
    about: 'Saša je někdo, s kým si píšeš a líbíte se jeden druhému. Nevíš, jestli je to kluk, nebo holka, tak se rodu u Saši vyhni. O víkendu zatím nic nemáš a chceš, abyste se viděli. Neřekneš to přímo, jen s lehkou drzostí necháš otevřené dveře, aby to Saša navrhl(a). Žádné vyznání, lichotka ani hláška.',
    chat: ['jak se dneska máš?', 'a co víkend, máš něco v plánu?'],
    starts: ['dneska uz toho mam fakt dost xd', 'Jde to, mám se fajn.', 'docela v klidu 😄'],
    tones: ['auto', 'flirt', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Zatím nic, nechám se přemluvit.',
      flirt: 'Zatím mám volno. Čekám, jestli mě někam nevezmeš.',
      humor: 'V plánu mám gauč, ale ten počká.',
      short: 'Zatím nic, a ty?',
      warm: 'Zatím nic, ale s tebou klidně něco vymyslím.',
    },
  },
  prace: {
    pick: 'Do práce', who: 'Klára z práce', to: 'Kláře z práce',
    about: 'Klára je kolegyně z práce, tykáte si, žádný flirt. Prezentaci děláš ty a Klára na ni čeká. Do zítřka ji stihneš.',
    chat: ['Ahoj, jak to vypadá s tou prezentací?', 'Super. Stihneš to poslat do zítřka?'],
    starts: ['Ahoj, už na tom dělám.', 'jj uz to skoro mam', 'Makám na tom 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Stihnu, zítra ji máš.',
      humor: 'Pokud mi dneska nedojde kafe, tak jo.',
      short: 'Stihnu.',
      warm: 'Stihnu, a díky za trpělivost.',
    },
  },
  nabidka: {
    pick: 'Na nabídku', who: 'Martin z agentury', to: 'Martinovi',
    about: 'Martin ti píše poprvé a nabízí ti reklamu pro tvoji firmu. Vykej mu a piš slušně. Ukázky si klidně prohlédneš, ale nic neobjednávej a neslibuj schůzku ani peníze. Když jsi v předchozí zprávě napsal(a) „ne“ nebo „zatím ne“, nechceš ani ukázky: poděkuj a slušně je odmítni. „Možná“ a otázka odmítnutí nejsou.',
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
    about: 'Píšeš si se svojí mámou, žádný flirt. Na nedělní oběd přijedeš a těšíš se.',
    chat: ['Ahoj, jak se máš? Dlouho jsme se neslyšeli.', 'To jsem ráda. Přijedeš v neděli na oběd?'],
    starts: ['ahoj mami, vsechno v pohode', 'Ahoj mami, mám se fajn.', 'dobry, jen je toho ted hodne 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Přijedu, už se těším.',
      humor: 'Záleží, jestli bude řízek.',
      short: 'Přijedu.',
      warm: 'To víš, že přijedu. Už se těším.',
    },
  },
  bazar: {
    pick: 'Na inzerát', who: 'Zájemce o kolo', to: 'zájemci o kolo',
    about: 'Prodáváš přes inzerát kolo a píše ti zájemce, kterého neznáš. Vykej mu a piš slušně. Něco málo z ceny slevíš, ale částku neříkej.',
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
    about: 'Píšete si e-mailem. Petr Novák je obchodní partner. Vykej mu. Jen když jsi svůj e-mail začal(a) „Ahoj“, tak mu tykej. Odpověz jako v e-mailu: krátké oslovení, prázdný řádek, jedna až dvě věty a krátké rozloučení na novém řádku. Nepodepisuj se jménem. Hovor se ti hodí, konkrétní den nech vybrat jeho.',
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
