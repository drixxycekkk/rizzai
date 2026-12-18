// Úvodní stránka. Tlačítko vede na /zkratka: server přesměruje na odkaz z iCloudu, nebo nabídne soubor se zkratkou.
// Když je zapnuté placení, ukáže se i cena (bere se ze Stripu).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const nbsp = (s) => s.replace(/ (\S) /g, ' $1\u00a0'); // jednopísmenné předložky nenechat na konci řádku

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

(async () => {
  const note = $('cta-note');
  if (ios && inApp) {
    $('inapp').hidden = false;
    $('inapp-try').href = `x-safari-https://${location.host}${location.pathname}`;
  }

  const s = await json('api/status');
  const free = s?.billing ? s.free : null;
  const freeText = free ? `${free} ${odpovedi(free)} zdarma, bez registrace.` : 'Zdarma, bez registrace.';

  if (!s?.shortcut) {
    setCta('#', s ? 'Zkratku právě chystáme' : 'Přidat zkratku do iPhonu', false);
    note.textContent = s ? 'Odkaz tu bude za chvíli.' : 'Nejde se spojit se serverem. Zkus stránku načíst znovu.';
  } else if (!ios) {
    setCta(s.shortcut === 'icloud' ? s.shortcutUrl : '/zkratka', null, false);
    note.textContent = android ? 'codepsat je zatím jen pro iPhone.' : `Otevři tuhle stránku v iPhonu: ${location.host}`;
  } else if (s.shortcut === 'icloud') {
    setCta(s.shortcutUrl);
    note.textContent = freeText;
  } else {
    // bez odkazu z iCloudu se stáhne soubor se zkratkou
    setCta('/codepsat.shortcut');
    note.textContent = `${freeText} Stáhne se soubor se zkratkou.`;
    $('step-1').textContent = 'Klepni na Přidat zkratku do iPhonu a stáhni soubor. Pak ho otevři (Safari ukáže nahoře šipku se staženými soubory) a dej Přidat zkratku.';
  }

  if (s?.billing) {
    const plan = await json('api/plan');
    const price = plan?.available ? `<strong>${esc(plan.label)}</strong>` : 'předplatné';
    $('price-text').innerHTML = nbsp(`Prvních ${free} ${odpovedi(free)} máš zdarma, bez registrace. Pak ${price}, platí se kartou přes Stripe.`
      + (plan?.manage ? ' Zrušit můžeš kdykoli ve svém účtu.' : ''));
    $('cena').hidden = false;
  }
})();

// ukázka: oznámení přijede, až na ni člověk doscrolluje
const demo = $('demo');
if ('IntersectionObserver' in window) {
  new IntersectionObserver((items, obs) => {
    if (items.some((i) => i.isIntersecting)) { demo.classList.add('is-in'); obs.disconnect(); }
  }, { threshold: 0.45 }).observe(demo);
} else demo.classList.add('is-in');

// tlačítko dole: ukáže se, až to hlavní zmizí nahoře z obrazovky
const dock = $('dock');
if ('IntersectionObserver' in window && window.matchMedia('(max-width: 699px)').matches) {
  document.body.classList.add('has-dock');
  new IntersectionObserver(([e]) => {
    const on = !e.isIntersecting && e.boundingClientRect.top < 0;
    dock.classList.toggle('on', on);
    dock.setAttribute('aria-hidden', on ? 'false' : 'true');
    $('dock-cta').tabIndex = on ? 0 : -1;
  }).observe($('cta'));
}

// Dřívější verze webu byla appka, která se ukládala do prohlížeče. Tady ji odhlásíme, ať neukazuje staré stránky.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
}
