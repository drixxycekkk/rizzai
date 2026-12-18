// Stránka předplatného. Otevírá ji zkratka, když dojdou odpovědi zdarma: v adrese je #t=lístek té zkratky.
// Po platbě se Stripe vrátí na /predplatne?hotovo=1.
const $ = (id) => document.getElementById(id);
const token = new URLSearchParams(location.hash.slice(1)).get('t');
const done = new URLSearchParams(location.search).has('hotovo');

const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');

function show({ h, lead, price, button, note }) {
  $('pay-h').textContent = h;
  $('pay-lead').textContent = lead;
  $('plan').hidden = !price;
  if (price) $('plan-price').textContent = price;
  $('pay-btn').hidden = !button;
  $('pay-note').textContent = note || '';
}

let plan = null;
try {
  const r = await fetch('api/plan', { cache: 'no-store' });
  if (r.ok) plan = await r.json();
} catch { /* bez spojení ukážeme obecný text */ }

if (plan?.portalUrl) {
  $('portal').href = plan.portalUrl;
  $('portal').hidden = false;
  $('plan-cancel').hidden = false; // zrušení slibujeme, jen když je kde to udělat
}

if (done) {
  show({
    h: 'Hotovo, předplatné máš',
    lead: 'Vrať se do chatu a podrž tlačítko. Odpověď ti zase přijde do schránky.',
  });
} else if (!plan?.available) {
  show({
    h: 'Předplatné',
    lead: plan && !plan.free ? 'Předplatné zatím nespouštíme. Odpovědi jsou teď zdarma.' : 'Předplatné se teď nedá načíst. Zkus to za chvíli.',
  });
} else if (token) {
  show({
    h: 'Odpovědi zdarma došly',
    lead: 'S předplatným ti tlačítko odepíše pokaždé, když ho podržíš.',
    price: plan.label,
    button: true,
    note: 'Platí se kartou přes Stripe.',
  });
  $('pay-btn').addEventListener('click', async () => {
    const btn = $('pay-btn');
    btn.disabled = true;
    btn.textContent = 'Otevírám platbu…';
    try {
      const r = await fetch('api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token }) });
      const body = await r.json().catch(() => ({}));
      if (r.ok && body.url) { location.href = body.url; return; }
      if (body.code === 'bad_token') {
        show({ h: 'Odkaz už neplatí', lead: 'Podrž v chatu tlačítko znovu. Zkratka ti otevře nový.' });
        return;
      }
      $('pay-note').textContent = 'Platba se teď nedá otevřít. Zkus to za chvíli.';
    } catch {
      $('pay-note').textContent = 'Nejde se připojit. Zkontroluj internet a zkus to znovu.';
    }
    btn.disabled = false;
    btn.textContent = 'Pokračovat k platbě';
  });
} else {
  show({
    h: 'Předplatné',
    lead: `Prvních ${plan.free} ${odpovedi(plan.free)} je zdarma. Až dojdou, podrž v chatu tlačítko a zkratka tě sem pošle zaplatit.`,
    price: plan.label,
  });
}
