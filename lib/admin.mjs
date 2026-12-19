// Přihlášení do přehledu na /admin. Heslo je v proměnné CODEPSAT_ADMIN_PASSWORD, v kódu ani v databázi není.
// Po přihlášení dostane prohlížeč podepsanou cookie na týden. Změnou hesla se všechna přihlášení zruší.
import crypto from 'node:crypto';

const DAYS = 7;
const MIN = 12; // kratší heslo by šlo uhodnout, přehled s ním zůstane vypnutý
const TRIES = 8; // kolik špatných hesel z jedné adresy za čtvrt hodiny
const WINDOW = 15 * 60 * 1000;
// Heslo z Railway i to napsané se srovnají stejně: pryč mezery, konce řádků a uvozovky kolem z kopírování
// a sjednocené háčky (iPhone a Mac je umí uložit dvěma způsoby).
const same = (v) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/, '$2').trim().normalize('NFC');
const sha = (s) => crypto.createHash('sha256').update(s).digest();

export function createAdmin({ password: set, secret }) {
  const password = same(set);
  const ready = password.length >= MIN;
  const key = sha(`${secret || crypto.randomBytes(32).toString('hex')}|${password}`);
  const mac = (s) => crypto.createHmac('sha256', key).update(`admin.${s}`).digest('base64url');
  const bad = new Map(); // adresa → časy špatných pokusů
  const recent = (ip) => (bad.get(ip) || []).filter((t) => Date.now() - t < WINDOW);
  setInterval(() => { for (const ip of bad.keys()) if (!recent(ip).length) bad.delete(ip); }, WINDOW).unref();
  const cookie = (value, age, https) => `codepsat_admin=${value}; Path=/api/admin; Max-Age=${age}; HttpOnly; SameSite=Strict${https ? '; Secure' : ''}`;

  return {
    ready,
    reason: password && !ready ? 'short' : ready ? null : 'missing',
    /** Vrací { cookie }, nebo { code } s důvodem. */
    login(given, ip, https) {
      const tries = recent(ip);
      if (tries.length >= TRIES) return { code: 'too_many' };
      if (!ready || typeof given !== 'string' || !crypto.timingSafeEqual(sha(same(given)), sha(password))) {
        bad.set(ip, [...tries, Date.now()]);
        return { code: 'bad_password' };
      }
      bad.delete(ip);
      const until = String(Math.floor(Date.now() / 1000) + DAYS * 86400);
      return { cookie: cookie(`${until}.${mac(until)}`, DAYS * 86400, https) };
    },
    logout: (https) => cookie('', 0, https),
    signedIn(req) {
      if (!ready) return false;
      const [until, sig] = (String(req.headers.cookie || '').match(/(?:^|;\s*)codepsat_admin=([^;]+)/)?.[1] || '').split('.');
      if (!until || !sig || !(Number(until) > Date.now() / 1000)) return false;
      const want = Buffer.from(mac(until));
      const got = Buffer.from(sig);
      return got.length === want.length && crypto.timingSafeEqual(got, want);
    },
  };
}
