// Odkaz na zkratku dá server (SHORTCUT_ICLOUD_URL). Dokud chybí, tlačítko zůstane šedé.
// Když je zapnuté placení, ukáže se i sekce „Kolik to stojí“ (cena se bere ze Stripu).
const $ = (id) => document.getElementById(id);
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');

async function json(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null; // bez spojení zůstane tlačítko vypnuté
  }
}

(async () => {
  const cta = $('cta');
  const note = $('cta-note');
  const iphone = /iPhone|iPod/.test(navigator.userAgent);
  const s = await json('api/status');
  const free = s?.billing ? s.free : null;

  if (s?.shortcutUrl) {
    cta.href = s.shortcutUrl;
    cta.removeAttribute('aria-disabled');
    if (!iphone) note.textContent = 'Funguje na iPhonu. Otevři tuhle stránku v něm.';
    else if (free) note.textContent = `Bez registrace a bez nastavování. ${free} ${odpovedi(free)} máš zdarma.`;
  } else {
    cta.textContent = 'Zkratku právě chystáme';
    note.textContent = 'Odkaz tu bude za chvíli.';
  }

  if (!s?.billing) return;
  const plan = await json('api/plan');
  const price = plan?.available ? `předplatné za ${plan.label}` : 'předplatné';
  $('pricing-text').textContent = `Prvních ${free} ${odpovedi(free)} je zdarma, bez registrace. Pak ${price}. `
    + 'Až ti odpovědi zdarma dojdou, tlačítko tě samo pošle na platbu.'
    + (plan?.portalUrl ? ' Zrušit můžeš kdykoli.' : '');
  $('pricing').hidden = false;
  $('foot-plan').hidden = false;
  if (plan?.portalUrl) {
    $('portal').href = plan.portalUrl;
    $('portal').hidden = false;
  }
})();

// Dřívější verze webu byla appka, která se ukládala do prohlížeče. Tady ji odhlásíme, ať neukazuje staré stránky.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
}
