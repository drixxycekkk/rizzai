// Opakované podržení bez nového snímku (iOS 27 jinak na druhý snímek krátce po prvním čeká přes 3 s).
// Server spočítá krátké okno časů podle hodin telefonu a na chvíli si podrží jeho minulý snímek v paměti.

const DAY_MS = 86_400_000;
const HALF_DAY = DAY_MS / 2;
const MAX_PHONE_MS = 60_000;
const MAX_AGAIN_BODY = 64;
const DEFAULT_TTL = 30_000;
const DEFAULT_MAX = 300;

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Rozebere hlavičku X-Codepsat-Cas pro výpočet okna znovu: "<a0> <a1> <a2> <pásmo>" nebo "<a0>  <a2> <pásmo>".
 * Při podržení bez snímku je druhé číslo prázdné, což je pro okno v pořádku. Vrací { sent, offset } nebo null.
 */
export function phoneClock(header) {
  if (typeof header !== 'string' || header.length > 80) return null;
  const m = header.trim().match(/^([0-9]{1,8}) ([0-9]{1,8})? ([0-9]{1,8}) (Z|([+-])(0[0-9]|1[0-4]):([0-5][0-9]))$/);
  if (!m) return null;
  const a0 = Number(m[1]);
  const a2 = Number(m[3]);
  if (a0 >= DAY_MS || a2 >= DAY_MS) return null;
  const diff = (from, to) => {
    const d = to - from;
    return d < 0 ? d + DAY_MS : d;
  };
  if (m[2] !== undefined) {
    const a1 = Number(m[2]);
    if (a1 >= DAY_MS) return null;
    const cekani = diff(a0, a1);
    const telefon = diff(a1, a2);
    if (cekani > MAX_PHONE_MS || telefon > MAX_PHONE_MS || cekani + telefon > MAX_PHONE_MS) return null;
  } else if (diff(a0, a2) > MAX_PHONE_MS) {
    return null;
  }
  const offset = m[4] === 'Z' ? 0 : (m[5] === '-' ? -1 : 1) * (Number(m[6]) * 60 + Number(m[7]));
  return { sent: a2, offset };
}

/**
 * Časy „<ddHHmmss> <ddHHmmss> …“ podle hodin telefonu od teď do teď + seconds (jedna položka za každou sekundu).
 * Den v měsíci bere ze serveru a pásma telefonu a opraví o odchylku hodin telefonu srovnanou do ±12 h.
 */
export function againTimes(clock, arrivedAt, now, seconds) {
  if (!clock || !Number.isFinite(clock.sent) || !Number.isFinite(clock.offset)) return null;
  if (!Number.isFinite(arrivedAt) || !Number.isFinite(now) || !(seconds > 0)) return null;
  if (clock.sent < 0 || clock.sent >= DAY_MS || Math.abs(clock.offset) > 15 * 60) return null;
  const offsetMs = clock.offset * 60_000;
  const serverLocalAtArrival = arrivedAt + offsetMs;
  const serverTod = ((serverLocalAtArrival % DAY_MS) + DAY_MS) % DAY_MS;
  let drift = clock.sent - serverTod;
  if (drift > HALF_DAY) drift -= DAY_MS;
  else if (drift < -HALF_DAY) drift += DAY_MS;
  const phoneNow = serverLocalAtArrival + drift + Math.max(0, now - arrivedAt);
  const count = Math.floor(seconds);
  const list = [];
  for (let i = 0; i <= count; i += 1) {
    const d = new Date(phoneNow + i * 1000);
    list.push(`<${pad2(d.getUTCDate())}${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}>`);
  }
  return list.join(' ');
}

/** Je tělo požadavku krátký text „znovu“ ze zkratky (do 64 bajtů)? */
export function isAgainBody(raw) {
  return Buffer.isBuffer(raw) && raw.length > 0 && raw.length <= MAX_AGAIN_BODY && raw.toString('utf8').trim() === 'znovu';
}

/** Sklad minulých snímků v paměti: otisk zkratky → surové tělo, typ, čas. Nejvýš 30 s a nejvýš 300 zkratek. */
export function createShotStore({ ttl = DEFAULT_TTL, max = DEFAULT_MAX } = {}) {
  const map = new Map();
  const prune = (now = Date.now()) => {
    for (const [k, v] of map) {
      if (now - v.at > ttl) map.delete(k);
    }
    while (map.size > max) map.delete(map.keys().next().value);
  };
  setInterval(() => prune(), ttl).unref();
  return {
    get size() { return map.size; },
    put(phone, raw, type, now = Date.now()) {
      map.delete(phone);
      map.set(phone, { raw, type, at: now });
      prune(now);
    },
    get(phone, now = Date.now()) {
      const entry = map.get(phone);
      if (!entry) return null;
      if (now - entry.at > ttl) { map.delete(phone); return null; }
      return entry;
    },
    delete(phone) { map.delete(phone); },
    prune,
  };
}
