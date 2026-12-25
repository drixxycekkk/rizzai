// /napsat: verze bez zkratky, pro Android a počítač. Člověk vybere, přetáhne nebo vloží screenshot chatu, prohlížeč ho zmenší
// a pošle na stejné /api/reply jako zkratka. Číslo z první odpovědi si stránka nechá v prohlížeči, takže i tady platí
// odpovědi zdarma, předplatné a nastavení.
import { maskot } from './maskot.js';
import { sfx } from './tech3-audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'codepsat_web';
const store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v) => { try { localStorage.setItem(KEY, v); } catch { /* soukromé okno */ } } };
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const touch = matchMedia('(pointer: coarse), (max-width: 700px)').matches;
const face = maskot($('face'));

if (!touch) {
  $('drop-tip').hidden = false;
  if (/Mac/.test(navigator.platform)) $('keys').textContent = '⌘\u00a0+\u00a0V';
}

/** Co je zrovna vidět. */
function show({ head, lead = '', mood = 'klid', view = false, reading = false, result = false, pick = null, pay = null }) {
  $('head').textContent = head;
  $('lead').textContent = lead;
  $('lead').hidden = !lead;
  $('view').hidden = !view;
  $('beam').hidden = !reading;
  $('result').hidden = !result;
  $('upload').hidden = !pick;
  if (pick) $('drop-label').textContent = pick;
  $('paybox').hidden = !pay;
  if (pay) $('pay').href = pay;
  face.mood(mood);
  if (!reading) face.look(0, 0.05, 200); // při čtení kouká dolů na snímek, pak zase na člověka
}
const start = () => show({ head: 'Nahraj screenshot chatu', lead: 'Nebo e‑mailu. Odpověď napíšu tak, jak píšeš ty.', pick: 'Vybrat screenshot' });

// ---------- snímek ----------
/** Zmenší snímek na velikost, ze které se chat pohodlně přečte. U dlouhého posouvaného snímku nechá konec. */
async function shrink(file) {
  const img = await createImageBitmap(file);
  const wide = img.width > img.height * 1.05;
  const cut = wide ? img.height : Math.min(img.height, Math.round(img.width * 2.3));
  const k = Math.min(1, wide ? 1568 / img.width : 800 / img.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(cut * k);
  const c = canvas.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, 0, img.height - cut, img.width, cut, 0, 0, canvas.width, canvas.height);
  img.close?.();
  const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/jpeg', 0.84); });
  if (!blob) throw new Error('prázdný snímek');
  return { blob, wide };
}

const PROBLEM = {
  unreadable: ['Tohle nevypadá jako chat', 'Nahraj snímek, na kterém je vidět otevřená konverzace.'],
  refusal: ['Na tohle odpověď nenapíšu', 'Zkus jiný chat.'],
  ip_cap: ['Dnes už to nepůjde', 'Z téhle sítě už je toho dnes moc. Zkus to zítra.'],
  day_cap: ['Dnes už to nepůjde', 'Dnes už je toho moc. Zkus to zítra.'],
  hour_cap: ['Teď je toho moc', 'Hodně lidí najednou. Zkus to za chvíli.'],
  too_large: ['Snímek je moc velký', 'Zkus menší screenshot, třeba jen část s konverzací.'],
  format: ['Tenhle obrázek neumím přečíst', 'Nahraj obrázek, třeba PNG nebo JPG.'],
  empty: ['Tentokrát mě nic nenapadlo', 'Zkus to znovu, napíšu jinou odpověď.'],
  phone_cap: ['Dnes už to nepůjde', 'Dnes už toho bylo opravdu hodně. Zkus to zítra.'],
  busy: ['Moc lidí najednou', 'Zkus to za chvilku.'],
  busy_ip: ['Ještě píšu předchozí odpověď', 'Za chvilku to zkus znovu.'],
  slow: ['Trvalo to moc dlouho', 'Zkus to znovu.'],
  ai_off: ['Odpovědi teď nejdou vytvořit', 'Zkus to za chvíli.'],
  offline: ['Nejde se připojit', 'Zkontroluj internet a zkus to znovu.'],
  file: ['Tenhle soubor neumím přečíst', 'Nahraj obrázek, třeba PNG nebo JPG.'],
};

let shot = null; // zmenšený snímek, pro „Jiný nápad“
let preview = '';
let running = false;

async function send() {
  if (!shot || running) return;
  running = true;
  sfx.shutter();
  show({ head: 'Čtu chat…', mood: 'premysli', view: true, reading: true });
  scrollTo({ top: 0, behavior: 'smooth' });
  face.look(0, -0.5, 60000);
  let d;
  try {
    const id = store.get();
    const r = await fetch('api/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'X-Codepsat-Verze': '3', ...(id ? { 'X-Codepsat-Id': id } : {}), ...(shot.wide ? { 'X-Codepsat-Siroky': '1' } : {}) },
      body: shot.blob,
    });
    d = await r.json();
  } catch { d = { error: 'offline' }; }
  running = false;
  if (d.id) store.set(d.id);
  if (d.reply) {
    sfx.chime();
    $('reply').textContent = d.reply;
    $('copy').textContent = 'Zkopírovat';
    $('left').textContent = d.left === null || d.left === undefined ? '' : d.left > 0 ? `Zdarma ti ${d.left >= 2 && d.left <= 4 ? 'zbývají' : 'zbývá'} ${d.left}\u00a0${odpovedi(d.left)}.` : 'To byla poslední odpověď zdarma.';
    show({ head: 'Tohle pošli', mood: 'smich', result: true });
    $('head').focus({ preventScroll: true });
    face.look(0.1, -0.4, 1800);
    setTimeout(() => face.mood('klid'), 2200);
    return;
  }
  if (d.error === 'paywall') {
    fetch('api/plan').then((r) => r.json()).then((p) => {
      if (p.label) $('pay-note').textContent = `Stojí ${p.label}${p.manage ? ' a zrušíš ho kdykoli v\u00a0nastavení' : ''}.`;
    }).catch(() => {});
    show({ head: 'Odpovědi zdarma došly', lead: 'S předplatným ti odepíšu pokaždé.', mood: 'sok', pay: d.url });
    return;
  }
  const [head, lead] = PROBLEM[d.error] || ['Odpověď se nepovedla', 'Zkus to znovu.'];
  show({ head, lead, mood: 'sok', pick: 'Vybrat jiný screenshot' });
}

async function take(file) {
  if (!file || running) return;
  try {
    shot = await shrink(file);
  } catch {
    show({ head: PROBLEM.file[0], lead: PROBLEM.file[1], mood: 'sok', pick: 'Vybrat jiný screenshot' });
    return;
  }
  if (preview) URL.revokeObjectURL(preview);
  preview = URL.createObjectURL(shot.blob);
  $('pic').src = preview;
  $('view').classList.toggle('wide', shot.wide);
  await send();
}

const imageIn = (list) => [...(list || [])].find((f) => f.type.startsWith('image/'));
$('file').addEventListener('change', (e) => { take(e.target.files[0]); e.target.value = ''; });
addEventListener('paste', (e) => { const f = imageIn(e.clipboardData?.files); if (f) { e.preventDefault(); take(f); } });
let deep = 0;
const drag = (on) => document.body.classList.toggle('drag', on);
addEventListener('dragenter', (e) => { e.preventDefault(); deep += 1; drag(true); });
addEventListener('dragover', (e) => { e.preventDefault(); face.lookAt(e.clientX, e.clientY, 1200); });
addEventListener('dragleave', () => { deep -= 1; if (deep <= 0) { deep = 0; drag(false); } });
addEventListener('drop', (e) => { e.preventDefault(); deep = 0; drag(false); take(imageIn(e.dataTransfer?.files) || e.dataTransfer?.files?.[0]); });

// ---------- odpověď ----------
$('copy').addEventListener('click', async () => {
  const text = $('reply').textContent;
  try {
    await navigator.clipboard.writeText(text);
    sfx.chime();
    $('copy').textContent = 'Zkopírováno, stačí vložit';
    face.mood('smich');
    setTimeout(() => face.mood('klid'), 1800);
  } catch {
    getSelection().selectAllChildren($('reply')); // prohlížeč kopírování nepovolil: text aspoň označíme
    $('copy').textContent = 'Označeno, zkopíruj ručně';
  }
});
$('more').addEventListener('click', send);
$('next').addEventListener('click', () => { start(); $('file').click(); });
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !running) face.lookAt(e.clientX, e.clientY, 1400); }, { passive: true });

// nastavení patří k číslu uloženému v tomhle prohlížeči
$('settings').addEventListener('click', async (e) => {
  const id = store.get();
  if (!id) return;
  e.preventDefault();
  try {
    const r = await (await fetch('api/link', { method: 'POST', headers: { 'X-Codepsat-Id': id } })).json();
    location.href = r.t ? `/ucet?z=web#t=${r.t}` : '/ucet';
  } catch { location.href = '/ucet'; }
});

fetch('api/status', { cache: 'no-store' }).then((r) => r.json()).then((s) => {
  $('store').hidden = !s.billing;
}).catch(() => {});
