// Trvalý stav appky v localStorage. Screenshoty se neukládají nikdy, jen textové výsledky.

const KEY = 'codepsat:v1';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function genCode(len = 5) {
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return [...buf].map((n) => CODE_CHARS[n % CODE_CHARS.length]).join('');
}

const defaults = () => ({
  v: 2,
  device: genCode(8),
  onboarded: false,
  installSeen: false,
  plan: null, // { tier: 'month' | 'week', since, until }
  account: null, // { provider: 'apple' | 'google' | 'email', email, since }
  stash: {}, // provider → plan (po odhlášení a zpětném přihlášení se Plus vrátí)
  free: { day: today(), used: 0 },
  bonus: 0, // analýzy zdarma navíc (za pozvané kámoše)
  bonusFull: 0, // celé odemčené rozbory (pozvánka od kámoše)
  invite: { code: genCode(5), name: '', joined: 0, rewarded: false },
  pendingInvite: null, // { code, name } – kdo mě pozval
  settings: {
    tone: 'vtipna',
    diacritics: true,
    emoji: true,
    gender: 'm',
    chromik: true,
    theme: 'system',
    remind: true,
    retention: 30,
  },
  history: [],
  dev: { engine: 'auto', scenario: 'auto', failNext: false },
});

function merge(base, saved) {
  const out = { ...base, ...saved };
  for (const k of ['settings', 'invite', 'dev', 'free']) out[k] = { ...base[k], ...(saved?.[k] || {}) };
  return out;
}

// Úpravy uložených dat mezi verzemi appky.
function migrate(s) {
  if ((s.v || 1) < 2) {
    s.settings.remind = true; // připomínka čekajících chatů je nově zapnutá
    s.v = 2;
  }
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(merge(defaults(), JSON.parse(raw)));
  } catch { /* poškozená data: začneme znovu */ }
  return defaults();
}

let state = load();
const subs = new Set();
let saveTimer = 0;

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* plné úložiště */ }
  }, 60);
}

export const store = {
  get: () => state,
  /** Mutace přes funkci: store.update(s => { s.settings.tone = 'flirt' }) */
  update(fn) {
    fn(state);
    save();
    subs.forEach((f) => f(state));
  },
  subscribe(fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
  reset(keep = {}) {
    state = { ...defaults(), ...keep };
    save();
    subs.forEach((f) => f(state));
  },
  flush() {
    clearTimeout(saveTimer);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* nic */ }
  },
};

export { today };
