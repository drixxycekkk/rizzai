// Čísla pro přehled na /admin. Počítá se jen kolikrát se co stalo za den (návštěvy, stažení, odpovědi, chyby…).
// Nikdy text chatů, IP adresy ani nic, podle čeho by šel někdo poznat.
// Sbírá se v paměti a každou chvíli se přičte do úložiště (tabulka codepsat_dny), aby na to nikdo nečekal.
import crypto from 'node:crypto';
import { WHOM } from './prompt.mjs';

const EVERY = 20 * 1000;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|curl|wget|python|node|headless|lighthouse|monitor/i;
const DAY_MS = 86_400_000;
const MAX_PHONE_MS = 60_000;
const WAIT_MARK_MS = 1500;

/**
 * Rozebere hlavičku X-Codepsat-Cas: "<A0> <A1> <A2> <pásmo>".
 * Čísla jsou milisekundy od půlnoci v telefonu (podržení, po snímku, před odesláním).
 * Bere jen číslice 0–9 a zvládne přechod přes půlnoc; cokoliv jiného nebo rozdíl přes 60 s vrátí null.
 */
export function phoneTime(header) {
  if (typeof header !== 'string' || header.length > 80) return null;
  const m = header.trim().match(/^([0-9]{1,8}) ([0-9]{1,8}) ([0-9]{1,8}) (?:Z|[+-](?:0[0-9]|1[0-4]):[0-5][0-9])$/);
  if (!m) return null;
  const a0 = Number(m[1]);
  const a1 = Number(m[2]);
  const a2 = Number(m[3]);
  if (a0 >= DAY_MS || a1 >= DAY_MS || a2 >= DAY_MS) return null;
  const diff = (from, to) => {
    const d = to - from;
    return d < 0 ? d + DAY_MS : d;
  };
  const cekani = diff(a0, a1);
  const telefon = diff(a1, a2);
  if (cekani > MAX_PHONE_MS || telefon > MAX_PHONE_MS || cekani + telefon > MAX_PHONE_MS) return null;
  return { cekani, telefon, cekalo: cekani > WAIT_MARK_MS };
}

// Ceny za milion tokenů v dolarech: vstup, výstup, čtení z paměti, zápis do paměti na 5 minut a na hodinu. Ostatní modely se ukážou bez ceny.
// key = pod čím se tokeny počítají (Haiku má kvůli starším číslům holé t_).
const PRICES = {
  'claude-haiku-5-5': { key: 't', in: 0.1, out: 0.5, read: 0.01, write: 0.125, write1h: 0.2 },
  'claude-sonnet-5-5': { key: 'ts', in: 2, out: 10, read: 0.1, write: 2.5, write1h: 4 },
  'claude-sonnet-5-6': { key: 'ts6', in: 2, out: 10, read: 0.1, write: 2.5, write1h: 4 },
};
const OTHER = 'tx';

/** Cena jednoho volání v dolarech podle spotřeby, null u modelu bez ceny. */
export function usdOf(u, model) {
  const p = PRICES[model];
  if (!u || !p) return null;
  // zápis do paměti: na 5 minut 1,25× vstupu, na hodinu 2×; API rozpis posílá v cache_creation
  const h1 = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  const m5 = u.cache_creation ? (u.cache_creation.ephemeral_5m_input_tokens || 0) : (u.cache_creation_input_tokens || 0);
  return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out + (u.cache_read_input_tokens || 0) * p.read + m5 * p.write + h1 * p.write1h) / 1e6;
}

export function createStats({ phones, log, today }) {
  const recent = []; // cena posledních odpovědí od spuštění serveru (bez přepisu na pozadí)
  let waiting = new Map(); // den → { co: kolikrát }
  let seen = { day: '', salt: null, who: new Set() };
  const errors = []; // posledních pár chyb od spuštění serveru
  let asked = 0; // kdy se naposledy psalo do logu, že databáze čísla neumí

  const hit = (key, n = 1) => {
    if (!(n > 0)) return;
    const d = today();
    if (!waiting.has(d)) waiting.set(d, {});
    const day = waiting.get(d);
    day[key] = (day[key] || 0) + Math.round(n);
  };

  async function flush() {
    const batch = waiting;
    waiting = new Map();
    for (const [day, counts] of batch) {
      try { await phones.stats.add(day, counts); } catch (e) {
        // nepovedlo se: čísla se vrátí zpátky a zkusí se to příště
        const back = waiting.get(day) || {};
        for (const [k, n] of Object.entries(counts)) back[k] = (back[k] || 0) + n;
        waiting.set(day, back);
        if (Date.now() - asked > 3600e3) { asked = Date.now(); log(`přehled: ${e.message.slice(0, 120)}${/codepsat_count/.test(e.message) ? ' → v Supabase spusť znovu supabase/schema.sql' : ''}`); }
      }
    }
  }
  setInterval(flush, EVERY).unref();
  // Při novém nasazení se čísla uloží v šetrném vypnutí serveru (server.mjs volá flush). Dřív tady SIGTERM rovnou
  // ukončil proces, a tím utnul i rozepsané odpovědi.

  return {
    hit,
    flush,
    /** Otevření stránky. Každý člověk se za den počítá jednou: podle otisku se solí, která se každý den zahodí. */
    visit(key, req, ip) {
      const ua = String(req.headers['user-agent'] || '');
      if (req.method !== 'GET' || !ua || BOT.test(ua) || /prefetch|prerender/.test(`${req.headers['sec-purpose']}${req.headers.purpose}`)) return;
      const d = today();
      if (seen.day !== d) seen = { day: d, salt: crypto.randomBytes(16), who: new Set() };
      const who = crypto.createHash('sha256').update(seen.salt).update(`${key}|${ip}|${ua}`).digest('base64').slice(0, 16);
      if (seen.who.has(who) || seen.who.size > 500000) return;
      seen.who.add(who);
      hit(key);
    },
    tokens(u, model) {
      if (!u) return;
      const key = PRICES[model]?.key || OTHER;
      hit(`${key}_in`, u.input_tokens);
      hit(`${key}_out`, u.output_tokens);
      hit(`${key}_read`, u.cache_read_input_tokens);
      const long = u.cache_creation?.ephemeral_1h_input_tokens || 0; // zápis na hodinu je dražší
      hit(`${key}_write`, (u.cache_creation_input_tokens || 0) - long);
      hit(`${key}_write1h`, long);
    },
    /** Rychlost podle nastaveného modelu: po přepnutí je vidět, jestli je nový pomalejší. Patří sem i odpovědi, u kterých se na něj čekalo a napsal je záložní. */
    speed(model, ms) {
      const m = String(model || '').replace('claude-', '');
      if (!m) return;
      hit(`n_${m}`);
      hit(`ms_${m}`, ms);
    },
    /** Cena jedné odpovědi: spent = volání modelu, která k ní patřila. */
    replyCost(spent) {
      const usd = spent.reduce((s, x) => s + (usdOf(x.usage, x.model) || 0), 0);
      recent.unshift({ at: new Date().toISOString(), usd, models: [...new Set(spent.map((x) => x.model))] });
      recent.length = Math.min(recent.length, 10);
      return usd;
    },
    error(code) {
      hit('chyba');
      errors.unshift({ at: new Date().toISOString(), code });
      errors.length = Math.min(errors.length, 12);
    },

    /** Všechno pro stránku /admin. */
    async overview({ days, free, model, billing }) {
      await flush();
      const s = await phones.stats.summary(days, free);
      const sum = {};
      const perDay = {};
      for (const { d, k, n } of s.dny) { sum[k] = (sum[k] || 0) + n; (perDay[d] ||= {})[k] = n; }
      for (const { d, n } of s.nove) (perDay[d] ||= {}).nove = n;
      const list = [];
      const start = new Date(`${today()}T12:00:00Z`).getTime();
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(start - i * 86400e3).toISOString().slice(0, 10);
        const x = perDay[d] || {};
        list.push({ d, odpovedi: x.odpoved || 0, navstevy: x.web || 0, nove: x.nove || 0 });
      }
      const n = (k) => sum[k] || 0;
      const tokens = (key) => ['in', 'out', 'read', 'write', 'write1h'].reduce((sum, what) => sum + n(`${key}_${what}`), 0);
      const priced = Object.values(PRICES);
      const usd = tokens(OTHER) ? null // u modelu bez ceny radši žádná částka než špatná
        : priced.reduce((sum, p) => sum + n(`${p.key}_in`) * p.in + n(`${p.key}_out`) * p.out + n(`${p.key}_read`) * p.read + n(`${p.key}_write`) * p.write + n(`${p.key}_write1h`) * p.write1h, 0) / 1e6;
      let plan = null;
      try { plan = billing.enabled ? await billing.plan() : null; } catch { /* Stripe zrovna neodpovídá */ }
      return {
        days,
        since: s.od, // první den, ze kterého jsou čísla
        list,
        people: s.lide,
        money: plan ? { label: plan.label, monthly: plan.monthly === null ? null : plan.monthly * s.lide.plati, currency: plan.currency, test: billing.test } : null,
        path: [
          { id: 'web', label: 'Otevřeli web', n: n('web') },
          { id: 'navod', label: 'Otevřeli návod', n: n('navod') },
          { id: 'stazeni', label: 'Klepli na přidání zkratky', n: n('stazeni') },
          { id: 'prvni', label: 'Dostali první odpověď', n: s.cesta.prvni },
          { id: 'dosly', label: 'Vyčerpali odpovědi zdarma', n: s.cesta.dosly },
          { id: 'plati', label: 'Platí', n: s.cesta.plati },
        ],
        whom: [...Object.entries(WHOM).map(([k, w]) => ({ label: w.label, n: n(`v_${k}`) })), { label: 'E-maily', n: n('v_email') }, { label: 'Nepoznáno', n: n('v_nejasne') }]
          .filter((x) => x.n).sort((a, b) => b.n - a.n),
        fit: s.navrhy,
        back: s.vraci,
        invites: s.pozvanky,
        replies: n('odpoved'),
        tries: n('zkouska'),
        checkouts: n('platba'),
        speed: n('odpoved') ? Math.round(n('ms') / n('odpoved')) : null,
        nahrani: n('mereni') ? Math.round(n('nahrani') / n('mereni')) : null,
        priprava: n('mereni') ? Math.round(n('priprava') / n('mereni')) : null,
        kb: n('mereni') ? Math.round(n('kb') / n('mereni')) : null,
        stopky: n('stopky'),
        cekani: n('stopky') ? Math.round(n('cekani') / n('stopky')) : null,
        telefon: n('stopky') ? Math.round(n('telefon') / n('stopky')) : null,
        cekalo: n('cekalo'),
        znovu: n('znovu'),
        znovu_jinde: n('znovu_jinde'),
        models: Object.keys(sum).filter((k) => k.startsWith('n_')).map((k) => ({ model: k.slice(2), n: sum[k], ms: Math.round(n(`ms_${k.slice(2)}`) / sum[k]) })).sort((a, b) => b.n - a.n),
        spare: n('zaloha'), // kolikrát nový model nestíhal nebo selhal a zaskočil záložní
        failed: n('chyba'),
        // kolikrát ochrana proti zneužití někoho zastavila (když to roste, je čas zvednout CODEPSAT_DAILY_CAP a spol.)
        limits: { den: n('strop_day_cap'), hodina: n('strop_hour_cap'), sit: n('strop_ip_cap') + n('strop_nove_zkratky'), predplatne: n('strop_phone_cap'), nastaveni: n('strop_api') },
        friend: n('pro_kamarada'),
        memory: n('pamet'),
        ready: n('cesta_predem'), // druhý nápad napsaný předem: přišel hned a nic nestál
        pictures: { ok: n('snimky'), failed: n('snimky_chyba') },
        learning: { ok: n('uceni_ok'), sides: n('uceni_strany'), private: n('uceni_citlive'), none: n('uceni_nic'), failed: n('uceni_chyba') },
        // zápisník o lidech: kolikrát se do něj psalo, kolik lidí se spojilo přes víc appek, a u kolika odpovědí pomohl nebo nesedl
        book: { written: n('zapis'), linked: n('zapis_spojeni'), failed: n('zapis_chyba'), used: n('zapisnik'), wrong: n('zapisnik_vedle') },
        // cíle: u kolika odpovědí platil, kolikrát je lidé zadali v nastavení a kolikrát rovnou v chatu; a kolik vlastních vzorů a her
        goals: { used: n('cil'), set: n('cil_nastaveni'), typed: n('cil_v_chatu') },
        samples: n('vzor'),
        game: { played: n('ty'), sent: n('ty_poslano'), guessed: n('ty_hadano') },
        rozbor: { n: n('rozbor'), usd: n('rozbor_usd6') / 1e6, zprav: n('rozbor_zprav'), failed: n('rozbor_chyba'), stopped: n('rozbor_strop'), otazek: n('rozbor_otazka'), vlastnich: n('rozbor_otazka_vlastni'), otazkyUsd: n('rozbor_otazka_usd6') / 1e6 }, // rozbory chatu na /rozbor a otázky po nich
        cost: { recent, usd: usd === null ? null : usd + (n('rozbor_usd6') + n('rozbor_otazka_usd6')) / 1e6, perReply: usd !== null && n('odpoved') ? usd / n('odpoved') : null, tokens: [...priced.map((p) => p.key), OTHER].reduce((sum, key) => sum + tokens(key), 0), model },
        errors,
      };
    },
  };
}
