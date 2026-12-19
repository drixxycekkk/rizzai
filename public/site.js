// Úvodní stránka. Tlačítko vede na /zkratka: server přesměruje na odkaz z iCloudu, nebo nabídne soubor se zkratkou.
// Když je zapnuté placení, ukáže se i sekce „Kolik to stojí“ (cena se bere ze Stripu) a všechno o učení (data-billing):
// bez placení server nic neukládá.
const $ = (id) => document.getElementById(id);
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');

const ua = navigator.userAgent;
const ios = /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPad se hlásí jako Mac
const android = /Android/i.test(ua);
// prohlížeč uvnitř jiné appky (odkaz ze storky na Instagramu a podobně)
const inApp = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|TikTok|musical_ly|Bytedance|Snapchat|Twitter|LinkedInApp|Line\//i.test(ua);

async function json(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

function setCta(href, label, enabled = true) {
  for (const a of [$('cta'), $('dock-cta')]) {
    a.href = href;
    if (label) a.textContent = label;
    if (enabled) a.removeAttribute('aria-disabled'); else a.setAttribute('aria-disabled', 'true');
  }
}

// tlačítko dole na mobilu: ukáže se, když to hlavní není na obrazovce
function startDock() {
  if (!('IntersectionObserver' in window) || !window.matchMedia('(max-width: 699px)').matches) return;
  const dock = $('dock');
  document.body.classList.add('has-dock');
  new IntersectionObserver(([e]) => {
    const on = !e.isIntersecting;
    dock.classList.toggle('on', on);
    dock.setAttribute('aria-hidden', on ? 'false' : 'true');
    $('dock-cta').tabIndex = on ? 0 : -1;
  }).observe($('cta'));
}

// ukázka tónů: stejná zpráva, jiná nálada
$('moods').addEventListener('click', (e) => {
  const pill = e.target.closest('.pill');
  if (!pill) return;
  for (const p of $('moods').children) p.setAttribute('aria-pressed', String(p === pill));
  const say = $('mood-reply');
  say.textContent = pill.dataset.say;
  say.classList.remove('pop');
  void say.offsetWidth; // ať se animace pustí znovu
  say.classList.add('pop');
  const box = $('moods');
  box.scrollTo({ left: pill.offsetLeft - (box.clientWidth - pill.offsetWidth) / 2, behavior: 'smooth' });
});

(async () => {
  const note = $('cta-note');
  if (ios && inApp) {
    $('inapp').hidden = false;
    $('inapp-try').href = `x-safari-https://${location.host}${location.pathname}`;
  }

  const s = await json('api/status');
  const free = s?.billing ? s.free : null;
  const freeText = free ? `Bez registrace a bez nastavování. ${free} ${odpovedi(free)} máš zdarma.` : 'Bez registrace a bez nastavování.';

  if (!s?.shortcut) {
    setCta('#', s ? 'Zkratku právě chystáme' : 'Přidat zkratku do iPhonu', false);
    note.textContent = s ? 'Odkaz tu bude za chvíli.' : 'Nejde se spojit se serverem. Zkus stránku načíst znovu.';
  } else if (!ios) {
    setCta(s.shortcut === 'icloud' ? s.shortcutUrl : '/zkratka', null, false);
    note.textContent = android ? 'codepsat je zatím jen pro iPhone.' : `Funguje na iPhonu. Otevři tuhle stránku v něm: ${location.host}`;
  } else {
    if (s.shortcut === 'icloud') {
      setCta(s.shortcutUrl);
      note.textContent = freeText;
    } else {
      // bez odkazu z iCloudu se stáhne soubor se zkratkou
      setCta('/codepsat.shortcut');
      note.textContent = `${freeText} Stáhne se soubor se zkratkou.`;
      $('step-1').textContent = 'Klepni na tlačítko nahoře a stáhni soubor. Pak ho otevři (v Safari klepni na ikonu stahování u adresy) a dej Přidat zkratku.';
    }
    if (!inApp) startDock();
  }

  if (!s?.billing) return;
  for (const el of document.querySelectorAll('[data-billing]')) el.hidden = false;
  const plan = await json('api/plan');
  const first = free === 1 ? 'První odpověď' : `${free < 5 ? 'První' : 'Prvních'} ${free}\u00a0${odpovedi(free)}`;
  $('price-free').textContent = `${first}, bez registrace a bez karty.`;
  if (plan?.available) {
    const [amount, ...every] = plan.label.split(' '); // „10 Kč měsíčně“: uvnitř částky je pevná mezera
    $('price-big').textContent = amount;
    $('price-unit').textContent = every.join(' ');
    $('price').hidden = false;
  }
  if (plan?.manage) $('price-plus').textContent += ' Zrušíš kdykoli v\u00a0nastavení.';
  $('pricing').hidden = false;
})();

// Dřívější verze webu byla appka, která se ukládala do prohlížeče. Tady ji odhlásíme, ať neukazuje staré stránky.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
}
