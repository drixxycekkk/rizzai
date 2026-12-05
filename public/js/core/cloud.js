// Ostrý režim: přihlášení (Supabase), stav účtu ze serveru a platby (Stripe).
// Zapne se, jen když server v /api/status pošle `cloud`. Jinak appka jede po staru (vše v zařízení).
import { store, today } from './store.js';

const SUPABASE_JS = 'https://esm.sh/@supabase/supabase-js@2.120.0';

let cfg = null;
let sb = null;
let session = null;
const subs = new Set();

export const cloudOn = () => !!sb;
export const billingOn = () => !!(sb && cfg?.billing);
export const signedIn = () => !!session;
export const providers = () => cfg?.providers || [];
export const onAuth = (fn) => { subs.add(fn); return () => subs.delete(fn); };

/** Načte Supabase klienta a obnoví přihlášení. Vrací true, když ostrý režim běží. */
export async function initCloud(config) {
  if (!config?.supabaseUrl || !config?.supabaseAnonKey) return false;
  cfg = config;
  try {
    const { createClient } = await import(SUPABASE_JS);
    sb = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    });
  } catch (err) {
    console.error('Supabase se nenačetl', err);
    sb = null;
    return false;
  }
  const { data } = await sb.auth.getSession();
  session = data.session;
  sb.auth.onAuthStateChange((event, s) => {
    const was = !!session;
    session = s;
    if (s && !was) refreshMe().then(() => subs.forEach((f) => f('in')));
    if (!s && was) { clearAccount(); subs.forEach((f) => f('out')); }
  });
  if (session) await refreshMe();
  else clearAccount();
  return true;
}

/** Hlavička s přihlášením pro naše API. */
export async function authHeaders() {
  if (!sb) return {};
  const { data } = await sb.auth.getSession();
  session = data.session;
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  let j = {};
  try { j = await res.json(); } catch { /* bez těla */ }
  if (!res.ok) throw Object.assign(new Error(j.message || `Chyba ${res.status}`), { code: j.code || 'api', status: res.status });
  return j;
}

function clearAccount() {
  store.update((s) => {
    s.account = null;
    s.plan = null;
    s.bonus = 0;
    s.bonusFull = 0;
    s.hasBilling = false;
    s.free = { day: today(), used: 0 };
    s.invite = { ...s.invite, joined: 0, rewarded: false };
  });
}

/** Stáhne stav účtu ze serveru (Plus, analýzy, pozvánky) do appky. */
export async function refreshMe() {
  if (!sb || !session) return null;
  let me;
  try { me = await api('api/me'); } catch (err) {
    if (err.status === 401) { await sb.auth.signOut().catch(() => {}); }
    return null;
  }
  store.update((s) => {
    s.account = { provider: me.provider === 'google' || me.provider === 'apple' ? me.provider : 'email', email: me.email, since: s.account?.since || new Date().toISOString(), cloud: true };
    s.plan = me.plan ? { tier: me.plan.tier || 'month', until: me.plan.until, canceled: !!me.plan.canceled, since: s.plan?.since || null } : null;
    s.free = { day: today(), used: me.freeUsed };
    s.bonus = me.bonus;
    s.bonusFull = me.bonusFull;
    s.hasBilling = !!me.hasBilling;
    s.invite = { ...s.invite, code: me.invite.code, joined: me.invite.joined, rewarded: me.invite.rewarded };
  });
  return me;
}

// ---------- Přihlášení ----------
const here = () => `${location.origin}${location.pathname}`;

export async function sendCode(email) {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: here() } });
  if (error) throw error;
}

export async function verifyCode(email, token) {
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
  await refreshMe();
}

/** Google / Apple: odejde na jejich stránku a vrátí se zpátky do appky. */
export async function oauth(provider) {
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: here() } });
  if (error) throw error;
}

export async function signOut() {
  if (sb) await sb.auth.signOut().catch(() => {});
  session = null;
  clearAccount();
}

// ---------- Pozvánky ----------
/** Přidá nový účet k pozvánce kámoše (jednou). Vrací { ok, reason }. */
export async function joinPendingInvite() {
  const p = store.get().pendingInvite;
  if (!p || !session) return null;
  let r;
  try { r = await api('api/invite/join', { method: 'POST', body: { code: p.code } }); } catch { return null; }
  store.update((s) => { s.pendingInvite = null; });
  await refreshMe();
  return r;
}

// ---------- Platby ----------
export async function startCheckout(tier) {
  const { url } = await api('api/checkout', { method: 'POST', body: { tier } });
  location.href = url;
}

export async function openPortal() {
  const { url } = await api('api/portal', { method: 'POST' });
  location.href = url;
}
