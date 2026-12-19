// Ukázkové konverzace pro vyzkoušení na úvodní stránce. Čte je stránka (site.js) i server (lib/prompt.mjs, lib/try.mjs),
// takže se texty mění jen tady.
// who = s kým si člověk píše, about = co o tom má vědět AI, chat = dvě zprávy od druhé strany,
// starts = co může člověk poslat jedním klepnutím, tones = nabízené tóny, ready = připravená odpověď, když AI zrovna nejde
export const SCENES = {
  rande: {
    label: 'Rande', who: 'Saša', to: 'Saše',
    about: 'Saša je někdo, s kým si píšeš a líbíte se jeden druhému. Nevíš, jestli je to kluk, nebo holka, tak se rodu u Saši vyhni.',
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
    label: 'Práce', who: 'Klára z práce', to: 'Kláře z práce',
    about: 'Klára je kolegyně z práce, tykáte si. Piš věcně a slušně, žádný flirt. Neslibuj termín, který v chatu není.',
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
  rodina: {
    label: 'Rodina', who: 'Máma', to: 'mámě',
    about: 'Píšeš si se svojí mámou. Piš mile a přirozeně, žádný flirt. Nevíš, jestli přijedeš, tak nic neslibuj napevno.',
    chat: ['Ahoj, jak se máš? Dlouho jsme se neslyšeli.', 'To jsem ráda. Přijedeš v neděli na oběd?'],
    starts: ['ahoj mami, vsechno v pohode', 'Ahoj mami, mám se fajn.', 'dobry, jen je toho ted hodne 😅'],
    tones: ['auto', 'humor', 'short', 'warm'],
    ready: {
      auto: 'Ještě nevím, ale dám ti vědět. Co bude dobrého?',
      humor: 'Záleží, jestli bude řízek.',
      short: 'Ještě nevím, dám vědět.',
      warm: 'To by bylo hezké, dlouho jsme se neviděli. Dám ti vědět.',
    },
  },
  email: {
    label: 'E-mail', who: 'Petr Novák', to: 'Petru Novákovi',
    about: 'Píšete si e-mailem. Petr Novák je obchodní partner. Vykej mu, nebo tykej, podle toho, jak píšeš ve svém e-mailu. Odpověz jako v e-mailu: krátké oslovení, prázdný řádek, jedna až dvě věty a krátké rozloučení na novém řádku. Nepodepisuj se jménem. Neslibuj konkrétní den ani hodinu, nech vybrat jeho.',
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
export const sceneOf = (id) => (typeof id === 'string' && Object.hasOwn(SCENES, id) ? id : 'rande');
