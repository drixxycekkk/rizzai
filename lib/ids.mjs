// Číslo zkratky a podepsané odkazy na předplatné.
//
// Zkratka si po prvním použití uloží v iPhonu náhodné číslo (soubor codepsat.txt ve složce Zkratky)
// a posílá ho v hlavičce X-Codepsat-Id. Server si z něj ukládá jen otisk SHA-256,
// takže kdo by viděl databázi, číslo zkratky z ní nezjistí.
import crypto from 'node:crypto';

export const newPhoneId = () => crypto.randomBytes(18).toString('base64url'); // 24 znaků
export const validPhoneId = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(s);
export const phoneKey = (id) => crypto.createHash('sha256').update(id).digest('hex');
export const validPhoneKey = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);

/**
 * Lístek do odkazu na předplatné: otisk zkratky a platnost, podepsané tajným klíčem serveru.
 * Bez CODEPSAT_SECRET se klíč vymyslí při startu, takže odkazy přestanou platit po restartu.
 */
export function createTokens(secret) {
  const key = secret || crypto.randomBytes(32);
  const mac = (s) => crypto.createHmac('sha256', key).update(s).digest('base64url').slice(0, 32);
  return {
    persistent: Boolean(secret),
    make(phone, days = 7) {
      const body = Buffer.from(`${phone}.${Math.floor(Date.now() / 1000) + days * 86400}`).toString('base64url');
      return `${body}.${mac(body)}`;
    },
    read(token) {
      const [body, sig, rest] = String(token || '').split('.');
      if (!body || !sig || rest !== undefined) return null;
      const want = Buffer.from(mac(body));
      const got = Buffer.from(sig);
      if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
      const [phone, exp] = Buffer.from(body, 'base64url').toString().split('.');
      return validPhoneKey(phone) && Number(exp) > Date.now() / 1000 ? phone : null;
    },
  };
}
