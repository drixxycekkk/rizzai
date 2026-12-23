// Pozvánky. Každý má svůj odkaz /p/KOD. Kód je začátek otisku zkratky, takže se nikam neukládá.
// Kdo přes něj přijde, má odpovědi navíc hned. Kdo ho pozval, dostane svoje, až kamarád codepsat opravdu používá.
// Zkratka a Safari o sobě nevědí: kód proto čeká v cookie a ke zkratce se přiřadí, když se z ní otevře web.
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const ABC = 'abcdefghijkmnpqrstuvwxyz23456789';

/** Otisk zkratky → kód do odkazu (8 znaků = prvních 10 znaků otisku). */
export function codeOf(phone) {
  let n = BigInt(`0x${phone.slice(0, 10)}`);
  let out = '';
  for (let i = 0; i < 8; i += 1) { out = ABC[Number(n & 31n)] + out; n >>= 5n; }
  return out;
}
export const validCode = (c) => typeof c === 'string' && /^[a-km-np-z2-9]{8}$/.test(c);
const prefixOf = (code) => [...code].reduce((n, c) => (n << 5n) | BigInt(ABC.indexOf(c)), 0n).toString(16).padStart(10, '0');
/** Kód z cookie, nebo null. */
export function codeFrom(req) {
  const c = String(req.headers.cookie || '').match(/(?:^|;\s*)codepsat_p=([^;]+)/)?.[1];
  return validCode(c) ? c : null;
}

const RETRY = Number(process.env.CODEPSAT_CREDIT_RETRY) || 60000; // za jak dlouho se sleva zkusí připsat znovu, když Stripe neodpovídá (ms)

/** trouble(kód) = problém, který má majitel vidět v přehledu. */
export function createInvites({ phones, billing, log, trouble = () => {} }) {
  const friend = num(process.env.CODEPSAT_INVITE_FRIEND, 5); // kolik odpovědí navíc dostane pozvaný
  const me = num(process.env.CODEPSAT_INVITE_ME, 10); // kolik dostane ten, kdo pozval
  const off = Math.min(100, Math.max(0, num(process.env.CODEPSAT_INVITE_OFF, 50))); // o kolik procent zlevní předplatiteli další platba
  const after = num(process.env.CODEPSAT_INVITE_AFTER, 3); // po kolika odpovědích se pozvaný počítá
  const max = num(process.env.CODEPSAT_INVITE_MAX, 10); // za kolik lidí nejvýš je odměna
  let ready = false;
  let asked = 0;

  /** Umí to databáze? (Bez nového supabase/schema.sql ne.) Dokud neumí, web o pozvánkách mlčí. */
  async function on() {
    if (!billing.enabled || max <= 0) return false;
    if (!ready && Date.now() - asked > 60000) {
      asked = Date.now();
      ready = await phones.invites.ready().catch((e) => { log(`pozvánky: databáze je ještě neumí, spusť znovu supabase/schema.sql (${e.message.slice(0, 80)})`); return false; });
    }
    return ready;
  }

  /**
   * Sleva předplatiteli: ve Stripu se mu připíše kredit a strhne se z další platby. Odměna je v databázi už vyplacená, takže když
   * Stripe zrovna neodpovídá, zkusí se to znovu za minutu, za deset minut a za hodinu. Stejný klíč (once) hlídá, že se nepřipíše dvakrát.
   */
  async function discount(customer, share, once, tries = 0) {
    try { await billing.credit(customer, share, once); if (tries) log('pozvánka: sleva připsaná napodruhé'); } catch (e) {
      log(`Stripe (sleva za pozvání): ${e.message}`);
      const wait = [1, 10, 60][tries];
      if (wait) setTimeout(() => discount(customer, share, once, tries + 1), wait * RETRY).unref();
      else trouble('sleva_za_pozvani');
    }
  }

  /** Přiřadí čekající pozvánku a připíše odměny za kamarády. Vrací { claimed, added, done, waiting }, nebo null. */
  async function refresh(phone, code, row) {
    if (!await on()) return null;
    try {
      // Pozvaný se počítá, až ze zkratky opravdu něco poslal. Jinak by šlo kamarády vyrábět jen vymyšlenými čísly.
      const used = !row || Boolean(row.last_used_at);
      const claimed = code && used && code !== codeOf(phone) ? await phones.invites.claim(phone, prefixOf(code), friend) : false;
      const s = await phones.invites.settle(phone, after, me, max);
      if (claimed) log('pozvánka: přiřazená');
      if (s.added) log(`pozvánka: odměna za ${s.added}`);
      // předplatitel má k odpovědím i slevu na další platbu
      if (s.added && off > 0 && row?.stripe_customer && row.plus_until && new Date(row.plus_until) > new Date()) await discount(row.stripe_customer, (off / 100) * s.added, `${phone}-${s.done}`);
      return { claimed: Boolean(claimed), ...s };
    } catch (e) { log(`pozvánky: ${e.message}`); return null; }
  }
  const view = (phone, url, s) => ({ code: codeOf(phone), url: `${url}/p/${codeOf(phone)}`, friend, me, off, after, max, claimed: s.claimed, added: s.added, done: s.done, waiting: s.waiting });
  return { on, refresh, view, terms: { friend, me, off } };
}
