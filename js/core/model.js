// Byznys logika: Plus, analýzy zdarma, rod, popisky, historie.

import { store, today } from './store.js';

export const FREE_PER_DAY = 1;
export const INVITE_GOAL = 2;
export const INVITE_REWARD = 3;

export const TONES = [
  { id: 'chill', label: 'Chill' },
  { id: 'vtipna', label: 'Vtipná' },
  { id: 'flirt', label: 'Flirt' },
  { id: 'drza', label: 'Drzá' },
];
export const toneLabel = (id) => TONES.find((t) => t.id === id)?.label || 'Vtipná';

export const PLANS = {
  month: { id: 'month', label: 'Měsíc', price: 199, days: 30, note: 'vychází 46 Kč týdně' },
  week: { id: 'week', label: 'Týden', price: 99, days: 7, note: 'na zkoušku' },
};

// ---------- Plus ----------
export function isPlus(s = store.get()) {
  return !!(s.plan && new Date(s.plan.until).getTime() > Date.now());
}

export function activatePlan(tier) {
  const plan = PLANS[tier] || PLANS.month;
  const since = new Date();
  const until = new Date(since);
  if (plan.id === 'month') until.setMonth(until.getMonth() + 1);
  else until.setDate(until.getDate() + plan.days);
  store.update((s) => { s.plan = { tier: plan.id, since: since.toISOString(), until: until.toISOString(), canceled: false }; });
}

export const fmtDate = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
};

// ---------- Kredity ----------
function usedToday(s) {
  return s.free.day === today() ? s.free.used : 0;
}

export function freeLeft(s = store.get()) {
  return Math.max(0, FREE_PER_DAY - usedToday(s)) + s.bonus + s.bonusFull;
}

export function canAnalyze(s = store.get()) {
  return isPlus(s) || freeLeft(s) > 0;
}

/** Odečte jednu analýzu. Vrací { full } (jestli je výsledek celý odemčený) nebo null. */
export function consumeCredit() {
  const s = store.get();
  if (isPlus(s)) return { full: true };
  if (s.bonusFull > 0) { store.update((x) => { x.bonusFull -= 1; }); return { full: true }; }
  const used = usedToday(s);
  if (used < FREE_PER_DAY) { store.update((x) => { x.free = { day: today(), used: used + 1 }; }); return { full: false }; }
  if (s.bonus > 0) { store.update((x) => { x.bonus -= 1; }); return { full: false }; }
  return null;
}

/** Kolik zbývá do půlnoci (kdy se obnoví analýza zdarma). */
export function untilMidnight() {
  const now = new Date();
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const ms = end - now;
  return { ms, h: Math.floor(ms / 3600000), m: Math.floor((ms % 3600000) / 60000), s: Math.floor((ms % 60000) / 1000) };
}

// ---------- Rod ----------
/** g('vyčerpal', 'vyčerpala') podle toho, jak se uživatel oslovuje. */
export const g = (m, f) => (store.get().settings.gender === 'f' ? f : m);
/** Druhá strana: ona / on. */
export const them = (entry) => (entry?.them || (store.get().settings.gender === 'f' ? 'on' : 'ona'));
export const themUpper = (entry) => them(entry).toUpperCase();
export const themDat = (entry) => (them(entry) === 'on' ? 'mu' : 'jí'); // co jí / mu odepsat
export const themGen = (entry) => (them(entry) === 'on' ? 'jeho' : 'její'); // její / jeho odpověď

// ---------- Historie ----------
export function addEntry(entry) {
  store.update((s) => {
    s.history = [entry, ...s.history.filter((e) => e.id !== entry.id)].slice(0, 60);
  });
  return entry;
}

export function updateEntry(id, fn) {
  store.update((s) => {
    const e = s.history.find((x) => x.id === id);
    if (e) { fn(e); e.updatedAt = new Date().toISOString(); }
  });
  return getEntry(id);
}

export const getEntry = (id) => store.get().history.find((e) => e.id === id) || null;

export function removeEntry(id) {
  store.update((s) => { s.history = s.history.filter((e) => e.id !== id); });
}

/** Smaže výsledky starší než nastavená doba. */
export function purgeHistory() {
  const s = store.get();
  const days = s.settings.retention;
  if (!days) { if (s.history.length) store.update((x) => { x.history = []; }); return; }
  const limit = Date.now() - days * 86400000;
  const keep = s.history.filter((e) => new Date(e.updatedAt || e.createdAt).getTime() > limit);
  if (keep.length !== s.history.length) store.update((x) => { x.history = keep; });
}

export const isUnlocked = (entry) => isPlus() || !!entry?.unlocked;

const TONE_PLURAL = { chill: 'Chill', vtipna: 'Vtipné', flirt: 'Flirtovací', drza: 'Drzé' };

/** Popisek do historie: „Vtipné odpovědi“, „Zájem 82 %“, „Red flagy 61 %“, „První zpráva“. */
export function entryTitle(e) {
  const a = e.result?.analysis;
  if (e.mode === 'opener') return 'První zpráva';
  if (e.mode === 'analysis' && a) return a.redFlags >= 50 ? `Red flagy ${a.redFlags} %` : `Zájem ${a.interest} %`;
  return `${TONE_PLURAL[e.tone] || 'Tvoje'} odpovědi`;
}

/** Druhý řádek: „Instagram · „jo dobrý““. */
export function entrySub(e) {
  const where = e.result?.platform || 'Chat';
  const msg = e.mode !== 'opener' && e.result?.lastMessage;
  return msg ? `${where} · „${msg}“` : where;
}

export function entryMood(e) {
  return e.result?.chromik?.mood || 'klid';
}

const DAYS = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
export function when(iso, { long = false } = {}) {
  const d = new Date(iso);
  const now = new Date();
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (diff === 0) return long ? `dnes v ${hm}` : hm;
  if (diff === 1) return long ? `včera v ${hm}` : 'včera';
  if (diff < 7) return DAYS[d.getDay()];
  return `${d.getDate()}. ${d.getMonth() + 1}.`;
}

export function dayGroup(iso) {
  const d = new Date(iso);
  const now = new Date();
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diff === 0) return 'Dnes';
  if (diff === 1) return 'Včera';
  if (diff < 7) return 'Tento týden';
  return 'Starší';
}

/** Kdy jsem to psal: „Včera 21:14“ */
export function stamp(iso) {
  const d = new Date(iso);
  const w = when(iso, { long: true });
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (w.startsWith('dnes')) return `Dnes ${hm}`;
  if (w.startsWith('včera')) return `Včera ${hm}`;
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${hm}`;
}

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Kam vede tlačítko „Otevřít Tinder“. */
export function platformLink(platform = '') {
  const p = platform.toLowerCase();
  if (p.includes('tinder')) return { label: 'Tinder', url: 'https://tinder.com/app/matches' };
  if (p.includes('bumble')) return { label: 'Bumble', url: 'https://bumble.com/app' };
  if (p.includes('insta')) return { label: 'Instagram', url: 'https://www.instagram.com/direct/inbox/' };
  if (p.includes('whats')) return { label: 'WhatsApp', url: 'https://web.whatsapp.com/' };
  if (p.includes('messenger') || p.includes('facebook')) return { label: 'Messenger', url: 'https://www.messenger.com/' };
  if (p.includes('snap')) return { label: 'Snapchat', url: 'https://web.snapchat.com/' };
  if (p.includes('hinge')) return { label: 'Hinge', url: 'https://hinge.co/' };
  return null;
}
