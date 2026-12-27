// /navod: přidání zkratky krok za krokem. Krok si pamatuje prohlížeč, protože Safari může stránku po návratu
// z Nastavení načíst znovu. Na počítači ukáže QR kód, na Androidu pošle člověka na /napsat.
import { maskot } from './maskot.js';
import { sfx } from './tech3-audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'codepsat_navod';
const memory = (v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(KEY)) || {}; localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* soukromé okno */ } return {}; };
const ua = navigator.userAgent;
const iphone = /iPhone|iPod/.test(ua);
const inApp = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|TikTok|musical_ly|Bytedance|Snapchat|Twitter|LinkedInApp|Line\//i.test(ua);

/** Akční tlačítko podle rozměru displeje. Některé rozměry mají modely s ním i bez něj, tam se radši zeptáme. */
function guess() {
  const size = `${Math.min(screen.width, screen.height)}x${Math.max(screen.width, screen.height)}`;
  if (['402x874', '440x956', '420x912'].includes(size)) return 'akcni'; // 16 Pro, 17, Air a jejich větší verze
  if (['393x852', '430x932', '390x844'].includes(size)) return 'nevim'; // 15 Pro a 16 ho mají, 14 Pro a 15 ne
  return 'zada';
}

const friend = document.cookie.match(/(?:^|; )codepsat_p=([a-z2-9]{8})/)?.[1] || null; // kód od kamaráda
const nova = new URLSearchParams(location.search).get('nova'); // mění starší zkratku: 1 = ještě codepsat, 2 = už blynkr (iPhone nabídne Nahradit)
const update = nova !== null;
const same = nova === '2';
const state = { step: 1, kind: null, ...memory() };
if (update && !state.nova) state.step = 1; // výměna začíná od začátku, ale po návratu z Nastavení pokračuje, kde byla
let face = null;

function go(step, focus = true) {
  state.step = step;
  memory({ step: step === 4 ? 1 : step, kind: state.kind, nova: update && step !== 4 });
  for (const [i, id] of ['krok-1', 'krok-2', 'krok-3', 'hotovo'].entries()) $(id).hidden = i + 1 !== step;
  if (step === 2) pick(state.kind || guess(), false);
  if (step === 4) { sfx.chime(); face ||= maskot($('face')); setTimeout(() => face.mood('smich'), 350); setTimeout(() => face.mood('klid'), 3200); }
  document.querySelector('meta[name=theme-color]').content = step === 3 ? '#111113' : step === 2 && !$('pic-akcni').hidden ? '#05060A' : '#00C2F5';
  scrollTo(0, 0);
  if (focus) document.querySelector(`#${['krok-1', 'krok-2', 'krok-3', 'hotovo'][step - 1]} h1:not([hidden])`)?.focus({ preventScroll: true });
}

function pick(kind, remember = true) {
  if (remember) { state.kind = kind; memory({ step: 2, kind, nova: update }); }
  for (const k of ['nevim', 'akcni', 'zada']) $(`co-${k}`).hidden = k !== kind;
  $('pic-akcni').hidden = kind !== 'akcni';
  $('pic-zada').hidden = kind !== 'zada';
  $('krok-2').classList.toggle('light', kind === 'nevim'); // výběr nemá nahoře obrázek, hlavička je na bílé
  $('coach-h').textContent = kind === 'zada' ? 'Teď dvakrát ťukni na záda' : 'Teď podrž tlačítko';
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go], [data-kind]');
  if (!b) return;
  if (b.dataset.kind) pick(b.dataset.kind); else go(Number(b.dataset.go));
});

// ---------- zkouška ----------
function send(text) {
  const p = document.createElement('p');
  p.className = 'msg me say pop';
  p.textContent = text;
  $('talk').append(p);
  sfx.chime();
  $('paste').value = '';
  $('paste').blur();
  setTimeout(() => go(4), 1100);
}
$('write').addEventListener('submit', (e) => { e.preventDefault(); const t = $('paste').value.trim(); if (t) send(t); });
$('paste').addEventListener('paste', (e) => {
  const t = e.clipboardData?.getData('text').replace(/\s+/g, ' ').trim();
  if (!t) return;
  e.preventDefault();
  send(t);
});

// ---------- start ----------
if (friend) $('qr').src = `/qr.svg?p=${friend}&k=navod`;
if (update) {
  document.querySelector('#krok-1 h1').textContent = 'Vyměň si zkratku';
  const how = same ? 'stejna' : 'nova'; // stará je na tlačítku už vybraná
  for (const el of document.querySelectorAll(`[data-${how}]`)) el.textContent = el.dataset[how];
  $('update').hidden = false;
  $('old').hidden = same; // codepsat zůstane v telefonu vedle nové, blynkr se nahradí
}
if (iphone) {
  if (inApp) { $('inapp').hidden = false; $('file-how').hidden = true; $('get').textContent = 'Otevřít v Safari'; $('get').href = `x-safari-https://${location.host}/navod${update ? `?nova=${same ? 2 : 1}` : friend ? `?p=${friend}` : ''}`; }
  go([1, 2, 3].includes(state.step) ? state.step : 1, false);
} else {
  $('krok-1').hidden = true;
  $('jinde').hidden = false;
  const now = new Date(); $('clock').textContent = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (/Android/i.test(ua)) {
    $('qr-phone').hidden = true;
    $('droid').hidden = false;
    $('jinde-h').textContent = 'Na Androidu stačí screenshot';
    $('jinde-p').textContent = 'Tlačítko umí jen iPhone. Ty nahraješ snímek chatu a odpověď si zkopíruješ.';
    $('jinde-a').textContent = 'Nahrát screenshot';
    $('jinde-a').className = 'cta';
  }
}

fetch('api/status', { cache: 'no-store' }).then((r) => r.json()).then((s) => {
  for (const el of document.querySelectorAll('[data-billing]')) el.hidden = !s.billing;
  if (inApp) return;
  if (s.shortcut === 'icloud') {
    // odkaz z iCloudu otevře rovnou Zkratky, nic se nestahuje
    $('get').href = s.shortcutUrl;
    $('get').textContent = 'Přidat zkratku';
    $('file-how').hidden = true;
    $('icloud-p').hidden = false;
  } else if (!s.shortcut) {
    $('get').removeAttribute('href');
    $('get').setAttribute('aria-disabled', 'true');
    $('get').textContent = 'Zkratku právě chystáme';
  }
}).catch(() => {});
