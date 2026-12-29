// Pět zpráv do hry „Ty, nebo blynkr?“ (/ty). Stejný seznam má stránka i server (lib/ty.mjs). id se posílá v odkazu kamarádům, tak ho neměnit.
export const ZPRAVY = [
  { id: 'k', kdo: 'Kámoš', cas: '18:04', text: 'cus jdes dneska ven', whom: 'kamarad' },
  { id: 'm', kdo: 'Máma', cas: '12:31', text: 'Jíš tam vůbec něco?', whom: 'rodina' },
  { id: 's', kdo: 'Nová shoda', cas: '21:47', text: 'tak čím mě překvapíš?', whom: 'rande' },
  { id: 'p', kdo: 'Šéf', cas: '7:12', text: 'Potřebuju na sobotu záskok. Můžu s vámi počítat?', whom: 'prace' },
  { id: 'e', kdo: 'Ex', cas: '2:14', text: 'spíš?', whom: 'rande' },
];
export const NEJDELSI = 120; // odpověď, víc znaků se do bubliny ani do odkazu nevejde
