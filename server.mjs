// blynkr (dřív codepsat): zkratka v iPhonu pošle screenshot chatu a dostane jednu odpověď napsanou stylem uživatele.
// Server servíruje web (./public), odpovídá zkratce na /api/reply a hlídá odpovědi zdarma a předplatné.
// Spuštění: npm start  (port 4174, jde změnit přes PORT)

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '.env'));

const { createAI, AIError } = await import('./lib/ai.mjs');
const { imageFrom, imageType, prepare } = await import('./lib/image.mjs');
const { netOf } = await import('./lib/net.mjs');
const { newPhoneId, validPhoneId, phoneKey, cardFor, idFrom, createTokens } = await import('./lib/ids.mjs');
const { createStats, usdOf, phoneTime } = await import('./lib/stats.mjs');
const { createRuns, chatZ, cislaZ, hotove, cast: castRozboru, srovnejStrany, verdiktZ, otazkaZ, otisk, MALO, DUELY } = await import('./lib/rozbor.mjs');
const { createAdmin } = await import('./lib/admin.mjs');
const { createData } = await import('./lib/data.mjs');
const { createCleanup } = await import('./lib/uklid.mjs');
const { createPhones } = await import('./lib/phones.mjs');
const { createPictures } = await import('./lib/pictures.mjs');
const { deviceOf } = await import('./lib/device.mjs');
const { createBilling } = await import('./lib/billing.mjs');
const { toneOf, toneList, validTone } = await import('./lib/tones.mjs');
const { createLearning, isGuide, headOf, fromText } = await import('./lib/learning.mjs');
const { samplesView, tidy: cleanSample } = await import('./lib/vzory.mjs');
const { KINDS, kindList, goalsView, tidyGoal } = await import('./lib/cile.mjs');
const { createGames, gameView, answersFrom, validGame, samplesOfGame } = await import('./lib/ty.mjs');
const { createCrowd } = await import('./lib/podobni.mjs');
const { reactsOf } = await import('./lib/prompt.mjs');
const { peopleView, peopleGoals, recentPeople } = await import('./lib/zapisnik.mjs');
const { sameScreen, sameChat, continues, typedOwn } = await import('./lib/screen.mjs');
const { joinTalk } = await import('./lib/talk.mjs');
const { SCENES, sceneOf } = await import('./public/ukazky.js');
const { tryText, readyReply } = await import('./lib/try.mjs');
const { createAssets } = await import('./lib/assets.mjs');
const { qrSvg } = await import('./lib/qr.mjs');
const { createInvites, codeFrom, validCode } = await import('./lib/invites.mjs');
const { phoneClock, againTimes, isAgainBody, createShotStore } = await import('./lib/znovu.mjs');

const PORT = Number(process.env.PORT) || 4174;
const PUBLIC = path.join(here, 'public');
// podepsaná zkratka (vyrábí ji tools/zkratka.py); stáhne se, dokud není odkaz z iCloudu.
// Web nabízí blynkr.shortcut (verze 5). Starší codepsat.shortcut (3) zůstává pro odkazy, které už kolují, a jako pojistka:
// CODEPSAT_SHORTCUT_LATEST=3 na Railway ho na web vrátí.
const SHORTCUT_FILES = { codepsat: path.join(PUBLIC, 'codepsat.shortcut'), blynkr: path.join(PUBLIC, 'blynkr.shortcut') };
/** Soubor zkratky, který web nabídne, nebo null. */
const shortcutFile = () => [LATEST >= 4 && SHORTCUT_FILES.blynkr, SHORTCUT_FILES.codepsat].find((f) => f && fs.existsSync(f)) || null;
const MAX_BODY = 12 * 1024 * 1024; // obrázek v base64 je o třetinu větší
const MAX_IMAGE = 5 * 1024 * 1024; // větší obrázek Claude API nevezme
const TIMEOUT = 25000;
const DB_WAIT = Number(process.env.CODEPSAT_DB_WAIT) || 3000; // jak dlouho nejvýš se čeká na databázi, než odpověď odejde bez ní (ms)

const clean = (v) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
const odpovedi = (n) => (n === 1 ? 'odpověď' : n >= 2 && n <= 4 ? 'odpovědi' : 'odpovědí');
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
// Strop proti zneužití. Odpovědi zdarma: na jednu IP adresu a celkem za den. S předplatným: na jednu zkratku za den.
// Ochrana proti zneužití. Odpověď stojí asi 0,12 Kč, takže limity hlídají, kolik může kdo spálit (všechno jde změnit v proměnných).
const PER_IP = num(process.env.CODEPSAT_PER_IP, 40); // odpovědí zdarma z jedné sítě za den
const DAILY_CAP = num(process.env.CODEPSAT_DAILY_CAP, 1500); // odpovědí zdarma pro všechny za den (nejvýš asi 180 Kč); předplatitelů se netýká
const HOUR_CAP = num(process.env.CODEPSAT_HOUR_CAP, 400); // odpovědí zdarma pro všechny za hodinu: zastaví náhlý nápor dřív, než spálí celý den
const NEW_PER_IP = num(process.env.CODEPSAT_NEW_PER_IP, 15); // nových zkratek z jedné sítě za den: každá nová má odpovědi zdarma
const API_PER_IP = num(process.env.CODEPSAT_API_PER_IP, 120); // ostatních požadavků na /api z jedné sítě za 10 minut (nastavení, platba)
const PLUS_DAILY = num(process.env.CODEPSAT_PLUS_DAILY, 60); // běžný člověk jich za den pošle pár; 60 denně stojí nejvýš asi 7 Kč
// Kolik odpovědí se smí psát najednou z jedné IP adresy (za jednou adresou mobilního operátora bývá víc lidí).
const BUSY_IP = num(process.env.CODEPSAT_BUSY_IP, 8);
// Strop pro vyzkoušení na úvodní stránce: na jednu IP adresu a celkem za den. Nad ním přijde připravená ukázka.
const TRY_PER_IP = num(process.env.CODEPSAT_TRY_PER_IP, 60);
const TRY_DAILY = num(process.env.CODEPSAT_TRY_DAILY, 1500); // vyzkoušení píše Sonnet, strop hlídá cenu
// Hra „Ty, nebo blynkr?“ (/ty): jeden hráč stojí asi osm haléřů, kamarádi, kteří hádají, nic. CODEPSAT_TY=0 ji vypne.
const TY_ON = process.env.CODEPSAT_TY !== '0';
const TY_PER_IP = num(process.env.CODEPSAT_TY_PER_IP, 20);
const TY_DAILY = num(process.env.CODEPSAT_TY_DAILY, 600);
// Rozbor chatu (/rozbor): jeden stojí asi korunu, otázka po něm desetník až dva. Proto strop z jedné sítě i celkem za den. CODEPSAT_ROZBOR=0 ho vypne.
const ROZBOR_ON = process.env.CODEPSAT_ROZBOR !== '0';
const ROZBOR_PER_IP = num(process.env.CODEPSAT_ROZBOR_PER_IP, 20);
const ROZBOR_DAILY = num(process.env.CODEPSAT_ROZBOR_DAILY, 40);
const ROZBOR_KUSU = num(process.env.CODEPSAT_ROZBOR_KUSU, 70); // kus = asi obrazovka a půl chatu
const ROZBOR_OTAZEK = num(process.env.CODEPSAT_ROZBOR_OTAZEK, 25); // otázek k jednomu chatu: deset našich a zbytek vlastní
const ROZBOR_OTAZEK_DENNE = num(process.env.CODEPSAT_ROZBOR_OTAZEK_DENNE, 500); // otázek od všech za den
// Kolik odpovědí má každá zkratka zdarma, než ji tlačítko pošle na předplatné. Platí jen se zapnutým placením.
const FREE = num(process.env.CODEPSAT_FREE, 5);
// Kolik sekund po odpovědi smí další podržení ze zkratky přijít bez nového snímku (0 = vypnuto).
const AGAIN_SEC = num(process.env.CODEPSAT_ZNOVU, 7);
// Jak dlouho platí odkaz na nastavení, který otevře zkratka (dny).
const ACCOUNT_DAYS = 7; // nový odkaz dostaneš podržením tlačítka mimo chat, dlouhá platnost by jen zvětšila riziko, kdyby unikl
// Od které verze zkratky se chaty ukládají (na /navod a /napsat to u tlačítka tak stojí). Starší zkratky to nemají, u nich se
// neukládá nic.
const LEARN_SINCE = 3;
// Verze zkratky (VERSION v tools/zkratka.py). Skoro všechno řídí server, takže nová zkratka je potřeba jen výjimečně.
// Když vyjde, zvedni LATEST: starší zkratky fungují dál a jednou denně v oznámení připomenou, že je nová.
// Pod OLDEST zkratka místo odpovědi otevře průvodce s novou verzí. To jen když by stará opravdu přestala fungovat.
const LATEST = num(process.env.CODEPSAT_SHORTCUT_LATEST, 5);
const OLDEST = num(process.env.CODEPSAT_SHORTCUT_OLDEST, 0);
const reminded = new Map(); // otisk zkratky → den poslední připomínky
const aboutTip = new Map(); // otisk zkratky → den, kdy dostal tip na „Pár věcí o mně“
const lookTip = new Map(); // a kdy jsme mu poradili podržet na profilu, když v chatu nic není vidět
const wordTip = new Map(); // otisk zkratky → den, kdy dostal tip, že stačí napsat do pole slovo a podržet
const rewarded = new Map(); // otisk zkratky s předplatným → den, kdy se naposledy počítaly odměny za pozvané kamarády
// Po kolika dnech se přepisy chatů samy smažou (0 = nikdy).
const CHAT_DAYS = num(process.env.CODEPSAT_CHAT_DAYS, 365);

const DATA_DIR = clean(process.env.CODEPSAT_DATA_DIR) || path.join(here, 'data');
const phones = await createPhones({ dataDir: DATA_DIR });
const pictures = createPictures({ dataDir: DATA_DIR, log }); // snímky k uloženým konverzacím
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
const stats = createStats({ phones, log, today }); // čísla pro /admin
const admin = createAdmin({ password: clean(process.env.CODEPSAT_ADMIN_PASSWORD), secret: clean(process.env.CODEPSAT_SECRET) });
const data = createData({ phones, pictures, secret: clean(process.env.CODEPSAT_SECRET) }); // konverzace pro /admin
const crowd = createCrowd({ today }); // co komu vychází: kdo píše podobně, tomu může poradit i zkušenost ostatních
phones.tables().then(crowd.load).catch((e) => log(`co vychází: ${e.message}`)); // bez toho se to doplní, jak lidé píšou
const cleanup = createCleanup({ phones, pictures, tag: data.tag, log, crowd }); // lidé na /admin a úklid zkušebních zkratek
let warmLogged = 0; // zahřívání paměti se do logu vypíše jen jednou za hodinu
// Každé volání Claude API do logu: úkol, model, tokeny (vstup, výstup, zápis a čtení paměti) a cena v centech.
// Silnější model i u zkušebních odpovědí zdarma: CODEPSAT_SMART_FREE=0 ho tam vypne (nouzová brzda nákladů), předplatitelé ho mají vždycky.
const SMART_FREE = process.env.CODEPSAT_SMART_FREE !== '0';
const ai = await createAI({
  log,
  onSpare: (why) => { stats.hit('zaloha'); log(why); },
  onUsage: (u, model, task, time = {}) => {
    stats.tokens(u, model);
    if (!u) return;
    const usd = usdOf(u, model);
    const line = `API ${task} · ${model} · vstup ${u.input_tokens || 0}, výstup ${u.output_tokens || 0}, zápis paměti ${u.cache_creation_input_tokens || 0}, čtení paměti ${u.cache_read_input_tokens || 0} · ${usd == null ? '?' : (usd * 100).toFixed(3)} centu · první text ${time.first || '?'} ms, celkem ${time.ms || '?'} ms`;
    if (task === 'zahrati') { if (!warmLogged || Date.now() - warmLogged > 3600 * 1000) { warmLogged = Date.now(); log(`${line} (zahřívání, další hodinu se nevypisuje)`); } return; }
    log(line);
  },
});
const billing = await createBilling({ phones, trouble: (code, text) => { stats.error(code); log(text); } });
const tokens = createTokens(clean(process.env.CODEPSAT_SECRET));
const invites = createInvites({ phones, billing, log, trouble: (code) => stats.error(code) });
const learning = createLearning({ ai, phones, pictures, log, days: CHAT_DAYS, hit: stats.hit, crowd });
// odkaz na zkratku sdílenou z iCloudu (https://www.icloud.com/shortcuts/…)
const SHORTCUT_URL = /^https:\/\/\S+$/.test(clean(process.env.SHORTCUT_ICLOUD_URL)) ? clean(process.env.SHORTCUT_ICLOUD_URL) : null;
// Adresa zapsaná přímo ve zkratce (DEFAULT_URL v tools/zkratka.py). Volá ji každý napoprvé, dokud si neuloží vizitku od serveru.
const SHORTCUT_HOME = 'https://rizzai-production.up.railway.app';
// Kam se mají zkratky přestěhovat (třeba https://blynkr.app). Zkratka od verze 4 si adresu uloží a příště volá ji.
// Pozor: špatná adresa by zkratky odřízla, proto jen https a nastavit až ve chvíli, kdy na ní server opravdu běží.
const SERVER_URL = /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(clean(process.env.CODEPSAT_SERVER_URL).replace(/\/+$/, '')) ? clean(process.env.CODEPSAT_SERVER_URL).replace(/\/+$/, '') : null;
// veřejná adresa webu (třeba https://codepsat.cz); bez ní adresa od Railway, nebo z požadavku
const APP_URL = /^https?:\/\/\S+$/.test(clean(process.env.APP_URL)) ? clean(process.env.APP_URL).replace(/\/+$/, '') : null;
const RAILWAY_URL = /^[a-z0-9.-]+$/i.test(clean(process.env.RAILWAY_PUBLIC_DOMAIN)) ? `https://${clean(process.env.RAILWAY_PUBLIC_DOMAIN)}` : null;
// Za proxy (Railway) je skutečná adresa návštěvníka v hlavičkách, které proxy sama přepisuje.
const BEHIND_PROXY = process.env.TRUST_PROXY === '1' || Boolean(process.env.RAILWAY_ENVIRONMENT);

const QR_LOGO = `data:image/webp;base64,${fs.readFileSync(path.join(PUBLIC, 'img', 'logo.webp')).toString('base64')}`;
const sendFile = createAssets({ dir: PUBLIC, frozen: Boolean(process.env.RAILWAY_ENVIRONMENT) });

// ---------- .env ----------
function loadEnv(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (value && process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

// ---------- HTTP pomocníci ----------
function sendJSON(res, status, body) {
  res.sent = body; // co šlo ven: dvojité podržení stejné obrazovky dostane totéž (viz reply)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

function readRaw(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJSON(req) {
  const raw = await readRaw(req, 16 * 1024);
  try { return JSON.parse(raw.toString('utf8') || '{}'); } catch { return null; }
}

// Za proxy (Railway, Render, Fly) je skutečná IP v X-Real-IP nebo X-Forwarded-For. Věříme jim jen za proxy
// (TRUST_PROXY=1 nebo na Railway, kde je proxy při každém požadavku přepíše).
function clientIp(req) {
  if (BEHIND_PROXY) {
    // Railway na veřejném vstupu X-Real-IP i X-Forwarded-For přepisuje, takže klient je podvrhnout nemůže
    const real = String(req.headers['x-real-ip'] || '').trim();
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (real || fwd) return netOf(real || fwd);
  }
  return netOf(req.socket.remoteAddress);
}


/** Adresa webu pro odkazy (nastavení, návrat z platby). */
function appUrl(req) {
  if (APP_URL) return APP_URL;
  if (RAILWAY_URL) return RAILWAY_URL;
  const first = (h) => String(req.headers[h] || '').split(',')[0].trim();
  const proto = (BEHIND_PROXY && first('x-forwarded-proto')) || 'http';
  const host = (BEHIND_PROXY && first('x-forwarded-host')) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

// Adresy, na kterých tenhle server určitě běží. Zkratka od verze 5 si uloží, kam má příště volat, a sama se zpátky vrátit neumí:
// cokoli jiného v hlavičce (překlep, cizí adresa) se proto nikdy neposílá.
const HOMES = new Set([SHORTCUT_HOME, RAILWAY_URL, APP_URL, SERVER_URL].filter((u) => u?.startsWith('https://')).map((u) => new URL(u).host));
/** Kam má zkratka příště poslat snímek: na novou adresu, když už na ní server běží, jinak tam, kam se právě dovolala. null = neznámá. */
function homeFor(req) {
  if (SERVER_URL && serverReady) return SERVER_URL;
  const host = String(req.headers.host || '').toLowerCase();
  return HOMES.has(host) ? `https://${host}` : null;
}

/** Odkaz na nastavení jedné zkratky. Lístek je v části za #, takže se neposílá serveru ani nezůstává v logu. */
const accountUrl = (req, phone, query = '') => `${appUrl(req)}/ucet${query}#t=${tokens.make(phone, ACCOUNT_DAYS)}`;

function log(msg) {
  const t = new Date().toLocaleTimeString('cs-CZ', { hour12: false });
  console.log(`[${t}] ${msg}`);
}

// ---------- Denní strop ----------
const usage = { day: today(), total: 0, byIp: new Map(), byPhone: new Map(), tries: 0, triesByIp: new Map(), newByIp: new Map(), fresh: new Set(), hour: -1, hourTotal: 0 };
// kolik odpovědí se právě píše: pro jednu zkratku a z jedné IP adresy
const busyPhone = new Map();
const busyIp = new Map();
const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
const dec = (m, k) => { const n = (m.get(k) || 1) - 1; if (n > 0) m.set(k, n); else m.delete(k); };

function resetIfNewDay() {
  const d = today();
  if (d !== usage.day) {
    usage.day = d; usage.total = 0; usage.byIp.clear(); usage.byPhone.clear(); usage.tries = 0; usage.triesByIp.clear(); usage.newByIp.clear(); usage.fresh.clear();
    reminded.clear(); aboutTip.clear(); wordTip.clear(); lookTip.clear(); rewarded.clear(); // pamatují si jen dnešek: bez úklidu by rostly s každou zkratkou donekonečna
  }
  const h = Math.floor(Date.now() / 3600000);
  if (h !== usage.hour) { usage.hour = h; usage.hourTotal = 0; }
}

/** Smí tahle odpověď ještě projít? Vrací kód chyby, nebo null. */
function capFor(ip, phone, plus) {
  resetIfNewDay();
  if (plus) return PLUS_DAILY > 0 && (usage.byPhone.get(phone) || 0) >= PLUS_DAILY ? 'phone_cap' : null;
  if (DAILY_CAP > 0 && usage.total >= DAILY_CAP) return 'day_cap';
  if (HOUR_CAP > 0 && usage.hourTotal >= HOUR_CAP) return 'hour_cap';
  if (PER_IP > 0 && (usage.byIp.get(ip) || 0) >= PER_IP) return 'ip_cap';
  return null;
}

/**
 * Započítá odpověď do stropů ve chvíli, kdy se začne psát. Kdyby se počítala až hotová, desítky snímků poslané naráz by prošly
 * všechny a volání, která skončí odmítnutím, chybou nebo zavěšením, by se nepočítala vůbec, i když se za ně platí.
 * Vrací funkci, která započtení vezme zpátky.
 */
function book(ip, phone, plus) {
  resetIfNewDay();
  const { day, hour } = usage;
  if (plus) inc(usage.byPhone, phone);
  else { usage.total += 1; usage.hourTotal += 1; inc(usage.byIp, ip); }
  let undone = false;
  return () => {
    if (undone) return;
    undone = true;
    resetIfNewDay();
    if (day === usage.day && plus) dec(usage.byPhone, phone);
    if (day === usage.day && !plus) { usage.total -= 1; dec(usage.byIp, ip); }
    if (hour === usage.hour && !plus) usage.hourTotal -= 1;
  };
}
// Chyby, za které nemůže člověk a za které se nic neplatí: do stropů se nepočítají.
const UNPAID = new Set(['rate_limit', 'network', 'api', 'auth', 'no_model']);

/** Vyčerpala tahle síť dnešní limit nových zkratek (a tahle mezi nimi ještě není)? */
const newFull = (ip, phone) => {
  resetIfNewDay();
  return NEW_PER_IP > 0 && !usage.fresh.has(phone) && (usage.newByIp.get(ip) || 0) >= NEW_PER_IP;
};

/** Smí z téhle sítě dnes vzniknout další nová zkratka? (Každá nová má odpovědi zdarma.) Každá se počítá jen jednou. */
function newAllowed(ip, phone) {
  resetIfNewDay();
  if (usage.fresh.has(phone)) return true;
  if (NEW_PER_IP > 0 && (usage.newByIp.get(ip) || 0) >= NEW_PER_IP) return false;
  inc(usage.newByIp, ip);
  usage.fresh.add(phone);
  return true;
}

// Ostatní požadavky na /api (nastavení, platba, odkazy): z jedné sítě nejvýš API_PER_IP za 10 minut.
const apiHits = new Map(); // síť → { at, n }
function apiLimited(ip) {
  if (API_PER_IP <= 0) return false;
  const now = Date.now();
  const h = apiHits.get(ip);
  if (!h || now - h.at > 600000) { apiHits.set(ip, { at: now, n: 1 }); return false; }
  h.n += 1;
  return h.n > API_PER_IP;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of apiHits) if (now - h.at > 600000) apiHits.delete(k); }, 600000).unref();

// ---------- Další podržení ve stejném chatu ----------
// Když člověk podrží tlačítko hned znovu a v chatu nic nepřibylo, návrh mu nesedl a má přijít jiný nápad.
// Server si proto čtvrt hodiny pamatuje poslední chat a co v něm navrhl. Je to jen v paměti, nikam se to neukládá.
const SHOWN_FOR = 15 * 60 * 1000;
const REPLAY_CHECK_FOR = 20 * 1000;
const inflight = new Map(); // otisk zkratky → { fp, hash, done }: odpověď, která se právě píše (kvůli dvojitému podržení)
const shown = new Map(); // otisk zkratky → { last: poslední zprávy chatu, texts: co dostal navržené, next: druhý nápad napsaný předem, mood: s jakým nastavením, at, nth: kolikátý návrh to byl, read: číslo přepisu }
const shots = createShotStore(); // otisk zkratky → minulý snímek pro podržení bez focení (nejvýš 30 s, 300 zkratek)
const replayed = new Map(); // otisk zkratky → { fp, at }: poslední odpověď bez snímku (hlídá, jestli do 20 s nepřišel jiný chat)
let reads = 0; // každý nový stav chatu má svoje číslo přepisu; další návrh ve stejném chatu ho sdílí a snímek se kvůli učení nečte znovu
setInterval(() => {
  const now = Date.now();
  for (const [phone, s] of shown) if (now - s.at > SHOWN_FOR) shown.delete(phone);
  for (const [phone, r] of replayed) if (now - r.at > REPLAY_CHECK_FOR) replayed.delete(phone);
}, 60 * 1000).unref();

/**
 * Nechá napsat odpověď. Když od minulého návrhu uběhla nejvýš čtvrthodina, dostane AI i to, co v chatu bylo a co navrhla.
 * Jestli mezitím něco přibylo, pozná sama při čtení (viz seen v lib/ai.mjs): buď rovnou odpoví, nebo přijde s jiným nápadem.
 * Dřív se kvůli tomu psaly dvě odpovědi naráz a platily se obě.
 */
async function writeFor(phone, write, fp, mood) {
  const prev = shown.get(phone);
  if (!prev || Date.now() - prev.at > SHOWN_FOR || (prev.fp && fp && !sameChat(prev.fp, fp))) return { r: await write(null), before: [] };
  // same: obrazovka je stejná jako minule (porovnání obrázků bez AI) a v poli není nic vlastního, takže se snímek nečte vůbec
  // next: druhý nápad napsala AI už minule, pošle se hned. Neplatí, když si člověk mezitím změnil tón, co o sobě napsal, nebo vypnul učení.
  const r = await write({ last: prev.last, texts: prev.texts, info: prev.info, full: prev.full, next: sameMood(prev.mood, mood) ? prev.next : null, same: sameScreen(prev.fp, fp) && !typedOwn(prev.fp, fp, prev.texts) });
  return r.same ? { r, before: prev.texts, nth: prev.nth + 1, read: prev.read } : { r, before: [] };
}

// ---------- Paměť na rozjetý chat ----------
// Na snímku je jen posledních pár zpráv. Když člověk v chatu pokračuje, dostane AI i to, co z obrazovky mezitím odjelo.
// Že je to opravdu stejný chat, se pozná z obrázku: kus minulé obrazovky je vidět i na nové, jen posunutý (continues).
// Jen se zapnutým učením, nikdy u citlivých chatů, jen v paměti serveru a nejvýš 12 hodin.
const TALK_FOR = 12 * 60 * 60 * 1000;
const talks = new Map(); // otisk zkratky → [{ fp, messages, at }], nejnovější první
setInterval(() => {
  for (const [phone, list] of talks) { const fresh = list.filter((t) => Date.now() - t.at < TALK_FOR); if (fresh.length) talks.set(phone, fresh); else talks.delete(phone); }
  while (talks.size > 3000) talks.delete(talks.keys().next().value);
}, 10 * 60 * 1000).unref();
const talkOf = (phone, fp) => (fp ? (talks.get(phone) || []).find((t) => Date.now() - t.at < TALK_FOR && continues(t.fp, fp)) : null) || null;
const keepTalk = (phone, talk, fp, messages) => {
  if (!fp || !messages?.length) return;
  const now = { fp: { w: fp.w, h: fp.h, ink: fp.ink, head: fp.head }, messages: joinTalk(talk?.messages, messages), at: Date.now() };
  talks.set(phone, [now, ...(talks.get(phone) || []).filter((t) => t !== talk)].slice(0, 3));
};

// ---------- Paměť na profil ----------
// Po nové shodě je v chatu vidět jen jméno a první zpráva se nemá čeho chytit. Když si člověk předtím nechal poradit u profilu nebo
// příběhu, dostane AI i to, co na něm bylo. Jen se zapnutým učením, jen v paměti serveru a nejvýš půl hodiny.
const LOOK_FOR = 30 * 60 * 1000;
const looks = new Map(); // otisk zkratky → [{ co, navrh, at }], nejnovější první
setInterval(() => { for (const [phone, list] of looks) if (Date.now() - list[0].at > LOOK_FOR) looks.delete(phone); }, 60 * 1000).unref();
const lookedOf = (phone) => (looks.get(phone) || []).filter((x) => Date.now() - x.at < LOOK_FOR);
/** Přečte profil na pozadí, až odpověď odejde. Stojí to asi půl haléře a nikdo na to nečeká. */
const keepLook = (phone, image, navrh) => ai.look({ image }, { signal: AbortSignal.timeout(20000) }).then((co) => {
  if (!co) return;
  stats.hit('profil');
  looks.set(phone, [{ co, navrh, at: Date.now() }, ...lookedOf(phone).filter((x) => x.co.split(':')[0] !== co.split(':')[0])].slice(0, 2));
}).catch((e) => log(`profil: ${e.message}`));

// ---------- Co bylo v posledních odpovědích ----------
// AI píše každou odpověď zvlášť a neví, že „hh“ nebo „tuff“ dala i do té minulé. Server si proto pamatuje, co z toho v posledních
// odpovědích bylo (jen smích, emoji a neobvyklá slova, jen v paměti a nejvýš den), a lib/spice.mjs podle toho rozhodne.
const SPICE_FOR = 24 * 60 * 60 * 1000;
const spices = new Map(); // otisk zkratky → { at, list }
setInterval(() => { for (const [phone, s] of spices) if (Date.now() - s.at > SPICE_FOR) spices.delete(phone); }, 60 * 60 * 1000).unref();
const recentOf = (phone) => spices.get(phone)?.list || [];
const remember = (phone, used) => { if (used) spices.set(phone, { at: Date.now(), list: [...recentOf(phone), used].slice(-10) }); };

// ---------- Známé zkratky ----------
// Kdo tlačítko používá opakovaně, u toho server už ví tón a styl. Psát proto začne hned a odečtení odpovědi
// v databázi běží zároveň. Když databáze řekne, že odpovědi došly, rozepsaná odpověď se zahodí.
// Kdo se dlouho neozval, tomu se nastavení načte, zatímco ještě chodí snímek (fromRow), takže se nečeká ani tam.
const KNOWN_FOR = 7 * 24 * 60 * 60 * 1000;
const known = new Map(); // otisk zkratky → { tone, style, learn, plus, left, at }
let changedGen = 0; // zvedá se při změně nastavení/předplatného, aby doběhlý phones.take() nevrátil starý stav do known
const changed = new Map(); // otisk zkratky → číslo poslední změny
let allChanged = 0; // změna předplatného podle ID ve Stripu bez otisku zkratky
const markChanged = (phone) => {
  changedGen += 1;
  if (!phone) { allChanged = changedGen; return; }
  changed.delete(phone);
  changed.set(phone, changedGen);
  while (changed.size > 5000) changed.delete(changed.keys().next().value);
};
const changeOf = (phone) => Math.max(allChanged, changed.get(phone) || 0);
const dropKnown = (phone) => { markChanged(phone); known.delete(phone); };
setInterval(() => { for (const [phone, k] of known) if (Date.now() - k.at > KNOWN_FOR) known.delete(phone); while (known.size > 5000) known.delete(known.keys().next().value); }, 10 * 60 * 1000).unref();
const knownNow = (phone) => { const k = known.get(phone); return k && Date.now() - k.at < KNOWN_FOR ? k : null; };
/** Zkratka z databáze, která ještě nikdy nic neposlala. Řádek mohl vzniknout i nastavením, nebo teprve touhle odpovědí. */
const neverUsed = (row) => !row?.last_used_at || Date.now() - new Date(row.created_at) < 10 * 60 * 1000;
const pays = (r) => Boolean(r?.plus_until && new Date(r.plus_until) > new Date());
const fromRow = (r) => ({ tone: r.tone ?? null, style: r.style ?? null, learn: r.learn ?? null, about: r.about ?? null, plus: pays(r), left: FREE - (r.free_used || 0) });
const NO_DB = Symbol('no_db'); // odlišuje chybu/timeout databáze od prázdného řádku (nové zkratky)
const inTime = (work, ms) => { let t; return Promise.race([work, new Promise((_, no) => { t = setTimeout(() => no(new Error(`databáze neodpověděla do ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };
const saveSettings = phones.set;
phones.set = (phone, fields) => {
  markChanged(phone);
  const k = known.get(phone);
  if (k) for (const f of ['tone', 'style', 'learn', 'about']) if (f in fields) k[f] = fields[f];
  return saveSettings(phone, fields);
};
const savePlan = phones.setPlan;
phones.setPlan = async (match, fields) => {
  markChanged(match.phone);
  const out = await savePlan(match, fields);
  markChanged(match.phone);
  if (match.phone) known.delete(match.phone); else known.clear();
  return out;
};
const saveRefund = phones.refund;
phones.refund = async (phone, plus) => {
  if (!plus) markChanged(phone);
  const out = await saveRefund(phone, plus);
  if (!plus) dropKnown(phone);
  return out;
};
const claimInvite = phones.invites.claim;
phones.invites.claim = async (phone, prefix, bonus) => {
  const ok = await claimInvite(phone, prefix, bonus);
  if (ok) dropKnown(phone);
  return ok;
};
const settleInvites = phones.invites.settle;
phones.invites.settle = async (phone, after, bonus, max) => {
  const out = await settleInvites(phone, after, bonus, max);
  if (out?.added) dropKnown(phone);
  return out;
};
/** Podle jakého nastavení byl návrh napsaný. Že se mezitím něco naučil, nevadí. Vypnuté učení (styl zmizel) ano. */
const moodOf = (s) => ({ set: JSON.stringify([s.tone || null, s.about || null]), style: Boolean(s.style) });
const sameMood = (was, now) => was?.set === now.set && (now.style || !was.style);
// Cíle pro druhy chatů platí i s vypnutým učením, ty u lidí jsou v zápisníku (style.lide).
const settingsOf = (t) => ({ tone: t.tone ?? null, style: (t.learn === true && t.style) || null, cile: t.style?.cile || null, about: typeof t.about === 'string' && t.about.trim() ? t.about.trim().slice(0, 400) : null });

// ---------- Odpověď pro zkratku ----------
// Vždy 200 a JSON. Zkratka ukáže oznámení s nadpisem "title".
// Když je všechno v pořádku, je text v "reply" a zkratka ho zkopíruje.
// Když ne, "reply" chybí a v "message" je věta pro uživatele. Když přijde i "url", zkratka ho otevře.
// "left" = kolik odpovědí zdarma zbývá (null = předplatné); zkratka ho nečte, ukazuje ho stránka /napsat.
// "id" je nové číslo zkratky (nebo číslo převzaté ze starší zkratky); zkratka si ho uloží a příště ho pošle v hlavičce X-Codepsat-Id.
// Od verze 5 je to vizitka: adresa, kterou má příště volat, a za # číslo (viz cardFor). Pošle se, jen když má uloženo něco jiného.
// Když člověk podrží tlačítko mimo chat (třeba na ploše), zkratka mu otevře nastavení.
const TITLE = {
  paywall: 'Odpovědi zdarma došly',
  unreadable: 'Na obrazovce není chat',
  empty: 'Odpověď se nepovedla',
  refusal: 'Tohle nechám být',
  busy_ip: 'Ještě píšu',
  ip_cap: 'Dnes už to nepůjde',
  day_cap: 'Dnes už to nepůjde',
  hour_cap: 'Teď je toho moc',
  phone_cap: 'Dnes už to nepůjde',
  old: 'Je nová verze zkratky',
  no_shot: 'Ještě jednou',
  default: 'Odpověď se nepovedla',
};
const MSG = {
  paywall: 'Pokračovat můžeš s předplatným. Otevírám ho na webu.',
  old: 'Tahle už nefunguje. Otevírám novou, nastavení i předplatné ti zůstanou.',
  no_shot: 'Podrž tlačítko znovu.',
  image: 'Zkratka neposlala snímek obrazovky. Přidej si ji znovu.',
  format: 'Tenhle obrázek neumím přečíst.',
  too_large: 'Snímek je moc velký.',
  unreadable: 'Otevři konverzaci a podrž tlačítko znovu.',
  empty: 'Tentokrát mě nic nenapadlo. Podrž tlačítko znovu.',
  unreadable_account: 'Otevírám nastavení. Pro odpověď otevři chat a podrž tlačítko znovu.',
  ip_cap: 'Z téhle sítě už je toho dnes moc. Přepni na mobilní data, nebo to zkus zítra.', // škola nebo práce: víc lidí na jedné wifi
  day_cap: 'Dnes už je toho moc. Zkus to zítra.',
  hour_cap: 'Hodně lidí najednou. Zkus to za chvíli.',
  phone_cap: 'Dnes už toho bylo opravdu hodně. Zkus to zítra.',
  busy_ip: 'Chvilku počkej, dopisuju předchozí odpověď.',
  ai_off: 'Odpovědi teď nejdou vytvořit. Zkus to za chvíli.',
  busy: 'Moc lidí najednou. Zkus to za chvilku.',
  slow: 'Trvalo to moc dlouho. Zkus to znovu.',
  refusal: 'Na tenhle chat odpověď nenapíšu.',
  failed: 'Něco se pokazilo. Zkus to znovu.',
};

// Dvojité podržení dostane totéž, co první. U ostatních chyb (výpadek, přetížení) má druhý pokus smysl.
const SETTLED = new Set(['paywall', 'unreadable', 'refusal', 'ip_cap', 'day_cap', 'hour_cap', 'phone_cap']);

/** Nadpis oznámení s odpovědí. left = kolik odpovědí zdarma zbývá (null = předplatné nebo bez placení). */
// lead = začátek nadpisu: „Zkopírováno“, u dalšího podržení ve stejném chatu „Jiná odpověď“.
// U chatu kamaráda (fotka jeho telefonu) se nic nevkládá: „Ať kamarád odepíše:“ a pod tím odpověď.
function okTitle(left, lead = 'Zkopírováno', end = ', stačí vložit') {
  if (left === null || left === undefined) return `${lead}${end}`;
  if (left <= 0) return `${lead} · to byla poslední zdarma`;
  if (left === 1) return `${lead} · zbývá 1 zdarma`;
  if (left <= 4) return `${lead} · zbývají ${left} zdarma`;
  return `${lead} · zbývá ${left} zdarma`;
}

async function reply(req, res) {
  const started = Date.now();
  let closed = false;
  res.once('close', () => { closed = true; });
  const gone = () => closed || res.closed || res.destroyed;

  // Číslo zkratky. Když ho zkratka ještě nemá (první použití), dostane nové a uloží si ho.
  // Zkratka od verze 4 pošle i číslo ze starší zkratky codepsat. Platí, jen když vlastní ještě nemá: předplatné i nastavení
  // tak zůstanou a zkratka si ho uloží jako svoje.
  const version = req.headers.origin ? 0 : Number(req.headers['x-codepsat-verze']) || 0; // prohlížeč (stránka /napsat) posílá Origin, zkratka ne
  const card = String(req.headers['x-codepsat-id'] || '').trim();
  const own = idFrom(card);
  const before = String(req.headers['x-codepsat-stare-id'] || '').trim();
  const moved = !validPhoneId(own) && validPhoneId(before);
  const sent = moved ? before : own;
  const fresh = validPhoneId(sent) ? null : newPhoneId();
  const phone = phoneKey(fresh || sent);
  // nastavení a styl se načítají hned, zatímco ještě chodí snímek
  const earlyAt = changeOf(phone);
  const early = billing.enabled && ai.available && !fresh && !knownNow(phone) ? phones.get(phone).catch(() => NO_DB) : null;
  const raw = await readRaw(req);
  const bodyAt = Date.now();
  if (gone()) return undefined;
  // Co si má zkratka uložit. Od verze 5 vizitku s adresou i číslem, takže se umí sama přestěhovat. Verze 4 má na adresu zvláštní soubor.
  const keep = version >= 5 ? cardFor(homeFor(req), fresh || sent) : fresh || sent;
  const move = version === 4 && SERVER_URL && serverReady && new URL(SERVER_URL).host !== String(req.headers.host || '').toLowerCase();
  const extra = { ...(fresh || moved || (version >= 5 && keep !== card) ? { id: keep } : {}), ...(move ? { server: SERVER_URL } : {}) };
  const fail = (code, text, more) => sendJSON(res, 200, {
    ...extra, ...more, title: TITLE[code] || TITLE.default, message: text || MSG[code] || MSG.failed, error: code,
  });

  // nova=1: mění codepsat za blynkr (jiný název). nova=2: má už blynkr (od verze 4), iPhone nabídne Nahradit.
  const old = version > 0 && version < LATEST;
  if (version > 0 && version < OLDEST) return fail('old', null, { url: `${appUrl(req)}/navod?nova=${version >= 4 ? 2 : 1}` });

  if (!ai.available) return fail('ai_off');
  const replay = isAgainBody(raw);
  let image;
  let type;
  if (replay) {
    const saved = shots.get(phone);
    if (!saved) return fail('no_shot', null, { again: '-' });
    image = saved.raw;
    type = saved.type;
  } else {
    image = await imageFrom(raw, req.headers['content-type']);
    if (gone()) return undefined;
    if (!image) return fail('image');
    type = imageType(image);
    if (!type) return fail('format');
  }

  const ip = clientIp(req);
  if (fresh && !newAllowed(ip, phone)) {
    stats.hit('strop_nove_zkratky');
    log('odpověď: z téhle sítě už je dnes moc nových zkratek');
    return sendJSON(res, 200, { title: TITLE.ip_cap, message: MSG.ip_cap, error: 'ip_cap' });
  }
  // Kolik se jich píše naráz. Zapíše se hned při kontrole, ještě před prvním čekáním: jinak by desítky snímků poslané naráz prošly všechny.
  let working = false;
  const enter = () => {
    if (gone() || working) return false;
    if ((busyPhone.get(phone) || 0) >= 2 || (BUSY_IP > 0 && (busyIp.get(ip) || 0) >= BUSY_IP)) return false;
    inc(busyPhone, phone);
    inc(busyIp, ip);
    working = true;
    return true;
  };
  const leave = () => { if (working) { working = false; dec(busyPhone, phone); dec(busyIp, ip); } };
  if (gone()) return undefined; // zkratka to mezitím vzdala: „close“ už proběhlo a počítadla by neměl kdo vrátit
  if (!enter()) return fail('busy_ip');
  const controller = new AbortController();
  res.once('close', () => { leave(); if (!res.writableEnded) controller.abort(); }); // zkratka to vzdala, ať se nepíše dál
  let mine = null;
  let settle = () => {};
  try {
    // Odpovědi zdarma a předplatné (jen se zapnutým placením). Odpověď se odečte hned a vrátí se, když se nepovede.
    let plan = { plus: false, left: null, taken: false, tone: null, style: null, learn: false };
    // Do stropů se odpověď počítá, jakmile se začne psát. Vrací kód stropu, nebo null.
    let booked = null;
    const admit = (plus) => {
      const code = capFor(ip, phone, plus);
      if (!code) booked = { plus, undo: book(ip, phone, plus) };
      return code;
    };
    const wide = req.headers['x-codepsat-siroky'] === '1'; // snímek z počítače, posílá to stránka /napsat
    const { small, fp, lighter } = await prepare(image, type, { wide, maxBytes: MAX_IMAGE }); // menší snímek a otisk jedním dekódováním
    if (gone()) return undefined;
    // limit API platí pro to, co se pošle: velký snímek z počítače se po zmenšení většinou vejde
    if (small.tooBig || small.data.length > MAX_IMAGE) return fail('too_large');
    const picture = { type: small.type, data: small.data.toString('base64') };
    // Dvojité podržení: člověk podržel znovu, než přišla první odpověď (myslel si, že to nejde). Stejná obrazovka se už píše,
    // druhé podržení proto počká na první a dostane stejnou odpověď. Neodečte se druhá odpověď zdarma ani se neplatí AI dvakrát.
    const hash = crypto.createHash('sha1').update(small.data).digest('base64');
    for (;;) {
      const twin = inflight.get(phone);
      if (!twin || !(twin.hash === hash || (fp && sameScreen(twin.fp, fp)))) break;
      leave(); // jen čeká, nic se tu nepíše: třetí netrpělivé podržení kvůli tomu nesmí dostat „Ještě píšu“
      const body = await twin.done;
      if (gone()) return undefined;
      if (body?.reply || SETTLED.has(body?.error)) { stats.hit('dvojite_podrzeni'); log('odpověď: dvojité podržení, posílám tu samou'); return sendJSON(res, 200, { ...extra, ...body }); }
    }
    if (gone()) return undefined; // jinak by na ni další podržení čekalo navždy
    if (!working && !enter()) return fail('busy_ip');
    mine = { fp, hash, done: new Promise((ok) => { settle = ok; }) };
    inflight.set(phone, mine);
    // Odpověď se čte z menšího snímku (je rychlejší a levnější), přepis na učení z většího. Fotka cizího telefonu se čte velká:
    // většinou se pozná už tady (flat), jinak si o velkou řekne AI (big).
    const less = fp?.flat ? lighter : null;
    const forReply = less ? { type: less.type, data: less.data.toString('base64') } : picture;
    const talk = talkOf(phone, fp);
    if (talk) stats.hit('pamet');
    const smartOkFor = (settings) => !billing.enabled || SMART_FREE || Boolean(settings.plus);
    let aiAt = 0; // kdy začal start AI, pro měření přípravy v /admin
    const write = (settings) => writeFor(phone, (seen) => {
      aiAt = Date.now();
      return ai.reply(
        { image: forReply, big: less && picture, ...settings, seen, wide, earlier: talk?.messages, recent: recentOf(phone), who: phone, looked: lookedOf(phone), advice: settings.style && crowd.advice(phone)?.text, smartOk: smartOkFor(settings) }, { signal: controller.signal },
      );
    }, fp, moodOf(settings));
    let writing = null; // odpověď rozepsaná dřív, než se ozvala databáze
    let wrote = null; // hotový výsledek writing (kvůli poznání připraveného nápadu při zavěšení)
    let asked = null; // odečtení odpovědi v databázi, i když se ozve až pozdě
    let learnOn = null; // první zapnutí učení běží na pozadí, přepis na něj počká až po odeslání odpovědi
    let refunded = false;
    const giveBack = async (taken = plan.taken, plus = plan.plus) => {
      if (refunded) return;
      refunded = true;
      if (taken) await phones.refund(phone, plus).catch((e) => log(`úložiště: ${e.message}`));
      // Databáze se ozvala až po chvíli a odpověď odečetla, i když žádná nepřišla. Vrátí se, jakmile o tom víme.
      else asked?.then((late) => (late?.ok ? phones.refund(phone, Boolean(late.plus)) : null), () => null).catch((e) => log(`úložiště: ${e.message}`));
    };
    if (billing.enabled) {
      const start = (k) => {
        if (!(k.plus || k.left > 0) || admit(k.plus)) return;
        writing = write({ ...settingsOf(k), plus: k.plus });
        writing.then((x) => { wrote = x; }, () => {}); // chyba se vyřeší níž, až se na odpověď čeká
      };
      let k = knownNow(phone) || (fresh ? { plus: false, left: FREE } : null); // o úplně nové zkratce není co zjišťovat
      const stranger = !k && Boolean(early); // o téhle zkratce server zatím nic neví
      let beforeRow;
      // Síť už vyčerpala limit nových zkratek: vymyšlené číslo odhalíme dřív, než založí řádek v databázi nebo zavolá AI.
      if (stranger && newFull(ip, phone)) {
        beforeRow = await inTime(early, DB_WAIT).catch(() => NO_DB);
        if (gone()) return undefined;
        if (beforeRow !== NO_DB && !pays(beforeRow) && neverUsed(beforeRow)) {
          stats.hit('strop_nove_zkratky');
          log('odpověď: z téhle sítě už je dnes moc nových zkratek (číslo od zkratky)');
          return sendJSON(res, 200, { title: TITLE.ip_cap, message: MSG.ip_cap, error: 'ip_cap' });
        }
        if (beforeRow && beforeRow !== NO_DB && changeOf(phone) === earlyAt) k = fromRow(beforeRow);
      }
      if (k) start(k);
      const dbAt = Date.now();
      let ver = changeOf(phone);
      asked = phones.take(phone, FREE);
      asked.catch(() => {});
      const taking = inTime(asked, DB_WAIT);
      taking.catch(() => {});
      if (!k && early) {
        const row = await Promise.race([early, taking.then(() => null, () => null)]);
        if (row && row !== NO_DB && !gone() && changeOf(phone) === earlyAt) {
          k = fromRow(row);
          if (k.plus || !(NEW_PER_IP > 0 && neverUsed(row))) start(k);
        }
      }
      let t = null;
      // Databáze neodpovídá: odpověď přijde i tak, jen se neodečte a nic se z ní neučí. Stropy proti zneužití platí dál.
      try { t = await taking || {}; } catch (e) { stats.error('databaze'); log(`úložiště: ${e.message}, odpovídám bez něj`); }
      if (gone()) {
        controller.abort();
        if (wrote?.r?.route === 'predem' && wrote.r.free) booked?.undo();
        if (!t || t.ok) await giveBack(Boolean(t?.ok), Boolean(t?.plus));
        return undefined;
      }
      // Než pošleme člověka platit: neplatí už (zpráva o obnovení ze Stripu se může ztratit)? A nemá odměny za pozvané kamarády?
      if (t && !t.ok) {
        const row = await recheck(await phones.get(phone).catch(() => null));
        const won = await invites.refresh(phone, codeFrom(req), row);
        if (gone()) { controller.abort(); return undefined; }
        if (won?.claimed || won?.added || pays(row)) { ver = changeOf(phone); t = await phones.take(phone, FREE).catch(() => t); }
      }
      if (t && !t.ok) {
        controller.abort();
        known.delete(phone);
        if (gone()) return undefined;
        log('odpověď: odpovědi zdarma došly');
        return fail('paywall', null, { url: accountUrl(req, phone) });
      }
      // Číslo, které server nevydal (vymyšlené), by obešlo limit nových zkratek z jedné sítě. Nová zkratka se proto pozná
      // i podle databáze: ještě nikdy nic neposlala. Kdo tlačítko používá, ale první odpověď se mu vrátila, nový není.
      if (t && stranger && !t.plus) {
        const before = beforeRow !== undefined ? beforeRow : await inTime(early, Math.max(0, DB_WAIT - (Date.now() - dbAt))).catch(() => NO_DB);
        if (gone()) { controller.abort(); await giveBack(true, false); return undefined; }
        if (before !== NO_DB && neverUsed(before) && !newAllowed(ip, phone)) {
          controller.abort();
          await giveBack(true, false);
          stats.hit('strop_nove_zkratky');
          log('odpověď: z téhle sítě už je dnes moc nových zkratek (číslo od zkratky)');
          return sendJSON(res, 200, { title: TITLE.ip_cap, message: MSG.ip_cap, error: 'ip_cap' });
        }
      }
      // i „pár věcí o mně“: bez nich by druhá a další odpověď (psaná dřív, než odpoví databáze) údaje o člověku neznala
      if (t && changeOf(phone) === ver) {
        known.delete(phone);
        known.set(phone, { tone: t.tone ?? null, style: t.style ?? null, learn: t.learn, about: t.about ?? null, plus: Boolean(t.plus), left: t.left ?? 0, at: Date.now() });
      }
      const learn = t?.learn === true;
      plan = t ? { plus: Boolean(t.plus), left: t.plus ? null : t.left, taken: true, ...settingsOf(t), learn } : { plus: Boolean(k?.plus), left: null, taken: false, ...settingsOf(k || {}), learn: false };
      // první použití nové zkratky: učení se zapne a platí, dokud ho člověk v nastavení nevypne
      if (t?.learn === null && Number(req.headers['x-codepsat-verze']) >= LEARN_SINCE) {
        plan.learn = true;
        learnOn = phones.set(phone, { learn: true, learn_at: new Date().toISOString() }).catch((e) => log(`úložiště (učení): ${e.message}`));
      }
    }
    if (gone()) { controller.abort(); if (wrote?.r?.route === 'predem' && wrote.r.free) booked?.undo(); await giveBack(); return undefined; }

    if (booked && booked.plus !== plan.plus) { booked.undo(); booked = null; } // předplatné mezitím začalo nebo skončilo
    const capped = booked ? null : admit(plan.plus);
    if (capped) { controller.abort(); await giveBack(); stats.hit(`strop_${capped}`); log(`odpověď: ${capped}`); return fail(capped); }

    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, TIMEOUT);
    try {
      const { r, before, nth = 1, read } = await (writing || write({ tone: plan.tone, style: plan.style, cile: plan.cile, about: plan.about, plus: plan.plus }));
      if (gone()) { if (r.route === 'predem' && r.free) booked?.undo(); await giveBack(); return undefined; }
      if (!r.readable || !r.reply) {
        await giveBack(); // odpověď zdarma se vrátí, ale do stropu proti zneužití se volání počítá
        // chat to byl, jen AI nic nenapsala: „na obrazovce není chat“ by člověka zmátlo
        if (r.readable) { stats.error('prazdna'); log(`odpověď: AI nic nenapsala (${Date.now() - started} ms)`); return fail('empty'); }
        log(`odpověď: na snímku není chat (${Date.now() - started} ms)`);
        const why = r.problem ? `${r.problem.replace(/[.!\s]+$/, '')}. ` : '';
        // se zapnutým placením otevře zkratka nastavení: tak se do něj člověk dostane (podrží tlačítko na ploše)
        if (billing.enabled) return fail('unreadable', `${why}${MSG.unreadable_account}`, { url: accountUrl(req, phone, old ? `?z=plocha&nova=${version >= 4 ? 2 : 1}` : '?z=plocha') });
        return fail('unreadable', why ? `${why}${MSG.unreadable}` : null);
      }
      // „ne“ po „ano“ je druhá půlka jedné odpovědi: ze zdarma se neodečte podruhé
      if (r.half && plan.taken) { if (Number.isFinite(plan.left)) plan.left += 1; giveBack(); }
      const who = plan.plus ? ', předplatné' : plan.left !== null ? `, zdarma zbývá ${plan.left}` : '';
      const tone = plan.tone && toneOf(plan.tone) !== 'auto' ? `, tón ${toneOf(plan.tone)}` : '';
      const how = `${tone}${plan.style?.text ? ', zná styl' : ''}${before.length ? `, ${nth}. návrh` : ''}`;
      stats.hit('odpoved');
      stats.hit('ms', Date.now() - started);
      if (!req.headers.origin) {
        if (!replay) {
          stats.hit('mereni');
          stats.hit('nahrani', bodyAt - started);
          stats.hit('priprava', aiAt ? aiAt - bodyAt : 0);
          stats.hit('kb', Math.round(image.length / 1024));
        }
        const cas = phoneTime(req.headers['x-codepsat-cas']);
        if (cas) {
          stats.hit('stopky');
          stats.hit('cekani', cas.cekani);
          stats.hit('telefon', cas.telefon);
          if (cas.cekalo) stats.hit('cekalo');
        }
      }
      if (r.route !== 'predem') stats.speed(ai.model, Date.now() - started); // na druhý nápad napsaný předem se na model nečeká
      stats.hit(`v_${r.email ? 'email' : r.whom || 'nejasne'}`);
      stats.hit(`cesta_${r.route || 'haiku'}`); // podíl Haiku a Sonnetu v přehledu
      if (/-zapisnik$/.test(r.route)) stats.hit('zapisnik');
      if (/-bez-zapisniku$/.test(r.route)) stats.hit('zapisnik_vedle');
      if (r.trimmed) stats.hit('orez_prekladu');
      if (r.info?.cil) stats.hit('cil');
      // cena až po chvilce: zastavená volání se dopočítají, až doběhnou
      if (r.spent) setTimeout(() => r.spent.length && log(`cena odpovědi: ${(stats.replyCost(r.spent) * 100).toFixed(2)} centu`), 2000).unref();
      log(`odpověď ok ${Date.now() - started} ms, cesta ${r.route}${r.trimmed ? ', překlad oříznut' : ''}, ${Math.round(image.length / 1024)} kB → ${Math.round(small.data.length / 1024)} kB, tokeny ${r.usage?.input_tokens ?? '?'}/${r.usage?.output_tokens ?? '?'}${who}${how}`);
      let wordy = false; // v titulku je rada napsat slovo do pole
      let title = r.foreign ? okTitle(plan.left, 'Ať kamarád odepíše', ':') : okTitle(plan.left, before.length ? 'Jiná odpověď' : 'Zkopírováno');
      if (r.foreign) stats.hit('pro_kamarada');
      // úplně první odpověď: ať každý ví, že jiný návrh je jen o podržení dál
      if (FREE >= 4 && plan.left === FREE - 1 && !before.length && !r.foreign) title = 'Zkopírováno · nesedí? Podrž znovu';
      if (r.scam) { title = 'Pozor, vypadá to na podvod · nic neposílej'; stats.hit('podvod'); } // varování má přednost před vším
      // do pole napsal „cíl dostat ji na kafe“: u toho člověka to od teď platí (uloží se to při učení)
      else if (r.set && plan.learn && !r.foreign) title = r.set.co ? 'Cíl mám · vlož místo textu v poli' : 'Cíl zrušený · vlož místo textu v poli';
      else if (old && !r.foreign && reminded.get(phone) !== today()) { reminded.set(phone, today()); title = 'Zkopírováno · nová verze v nastavení'; } // „Ať kamarád odepíše“ má přednost, připomene se příště
      // odpověď řekla ano za něj: připomenout, že při dalším podržení přijde ne. Když zdarma skoro nic nezbývá, je důležitější počet.
      else if (r.either && !before.length && !r.foreign && !(Number.isFinite(plan.left) && plan.left <= 1)) title = 'Zkopírováno · nesedí? Podrž znovu';
      // odpověď vznikla z toho, co má v poli („7“, „odmitni to slusne“): text tam zůstal, vložit se má místo něj, ne za něj
      else if (r.info?.rozepsano && !r.foreign && !(Number.isFinite(plan.left) && plan.left <= 1)) { wordTip.set(phone, today()); title = 'Zkopírováno · vlož místo textu v poli'; } // kdo to umí, tomu se to dnes už neradí
      // ptali se na něco, co ví jen on, první návrh neseděl a drží znovu, nebo píše další zprávu za svou vlastní (co chce dodat, ví taky jen on):
      // jednou denně mu poradíme, že stačí napsat do pole slovo a podržet.
      // Podruhé ten den u osobní otázky, že o sobě může něco napsat napořád.
      else if ((r.personal || before.length || (r.last?.at(-1)?.from === 'me' && plan.left !== FREE - 1)) && !r.foreign && wordTip.get(phone) !== today() && !(Number.isFinite(plan.left) && plan.left <= 1)) { wordTip.set(phone, today()); wordy = true; title = 'Víš to líp? Napiš slovo a podrž znovu'; }
      // nová shoda a na obrazovce jen jméno: na profilu se má AI čeho chytit
      else if (r.match && r.whom === 'rande' && !lookedOf(phone).length && !before.length && lookTip.get(phone) !== today() && !(Number.isFinite(plan.left) && plan.left <= 1)) { lookTip.set(phone, today()); title = 'Zkopírováno · na profilu to půjde líp'; }
      else if (r.personal && !r.foreign && !plan.about && billing.enabled && aboutTip.get(phone) !== today()) { aboutTip.set(phone, today()); title = 'Zkopírováno · tip: v nastavení si napiš pár věcí o sobě'; }
      const sentAt = Date.now();
      const clock = AGAIN_SEC > 0 && !req.headers.origin && version >= 5 ? phoneClock(req.headers['x-codepsat-cas']) : null;
      // ptali se na něco, co ví jen on, nebo jsme mu to právě poradili: než podrží znovu, může si do pole napsat slovo, a to je vidět jen na novém snímku
      const again = clock ? againTimes(clock, started, sentAt, wordy || (r.personal && !r.either) ? Math.min(AGAIN_SEC, 3) : AGAIN_SEC) : null;
      if (gone()) { if (r.route === 'predem' && r.free) booked?.undo(); await giveBack(); return undefined; }
      sendJSON(res, 200, { ...extra, title, reply: r.reply, left: plan.left, ...(again ? { again } : {}) });
      if (AGAIN_SEC > 0 && !req.headers.origin && version >= 5) shots.put(phone, image, type, sentAt);
      if (replay) {
        stats.hit('znovu');
        replayed.set(phone, { fp, at: sentAt });
      } else if (!req.headers.origin) {
        const prevReplay = replayed.get(phone);
        if (prevReplay) {
          replayed.delete(phone);
          if (sentAt - prevReplay.at <= REPLAY_CHECK_FOR && prevReplay.fp && fp && !sameChat(prevReplay.fp, fp)) stats.hit('znovu_jinde');
        }
      }
      const ms = sentAt - started;
      const id = read || (reads += 1);
      shown.set(phone, { last: r.last, texts: [...before, r.reply].slice(-3), at: Date.now(), fp, info: r.info, next: r.next || null, mood: moodOf(plan), nth, read: id, full: read ? shown.get(phone)?.full : null });
      if (!r.foreign) remember(phone, r.used); // odpověď za kamaráda o tomhle člověku nic neříká
      if (r.empty && !r.match && plan.learn) keepLook(phone, forReply, r.reply);
      // Slevu za pozvané kamarády předplatitel dostane, i když nastavení nikdy neotevře. Kdo neplatí, tomu se odměny počítají, až odpovědi dojdou.
      if (plan.plus && rewarded.get(phone) !== today()) {
        rewarded.set(phone, today());
        phones.get(phone).then((row) => row && invites.refresh(phone, null, row)).catch((e) => log(`pozvánky: ${e.message}`));
      }
      // přepis do textu a učení až teď, ať na ně nikdo nečeká
      // E-mail a chat kamaráda (fotka nebo jeho screenshot) se jen uloží, o tom, jak tenhle člověk píše, nic neříkají.
      if (plan.learn && !isGuide(r.last)) {
        const agent = String(req.headers['user-agent'] || '').slice(0, 200);
        learning.observe({
          phone, id, ready: learnOn, image: picture, small: forReply, wide, reply: r.reply, last: r.last, tone: toneOf(plan.tone), whom: r.whom,
          info: r.info, goal: r.set, nth, route: r.route, model: r.model, ms, version, agent, screen: fp, second: r.next?.reply, arm: plan.style && crowd.advice(phone)?.arm, device: deviceOf(agent, fp), only: r.email ? 'email' : r.foreign ? 'kamarad' : null,
          // kde nesedí, kdo co napsal, to si paměť na chat nebere, jinak by AI strany popletla i příště
          // (a druhý nápad psaný podle stejného čtení se zahodí, napíše se nový z pečlivého přepisu)
          onRead: (messages, ok) => { const s = shown.get(phone); if (s?.read === id) { s.full = messages; if (ok === false) s.next = null; } if (ok !== false) keepTalk(phone, talk, fp, messages); },
        });
      }
      return undefined;
    } catch (err) {
      await giveBack();
      const e = err instanceof AIError ? err : new AIError('internal', err?.message);
      if (UNPAID.has(e.code)) booked?.undo();
      if (gone()) return; // zkratka to mezitím vzdala
      if (e.code !== 'aborted' || timedOut) stats.error(timedOut ? 'timeout' : e.code);
      log(`odpověď chyba: ${timedOut ? 'timeout' : `${e.code} ${e.message}`}`);
      return fail(timedOut ? 'slow' : e.code === 'rate_limit' ? 'busy' : e.code === 'refusal' ? 'refusal' : 'failed');
    } finally {
      clearTimeout(timer);
    }
  } finally {
    // Dvojče se probudí až po případném vrácení odpovědi v giveBack, jinak by narazilo na prázdný zůstatek.
    leave();
    if (mine && inflight.get(phone) === mine) inflight.delete(phone);
    settle(res.sent || null);
  }
}

// ---------- Vyzkoušení na úvodní stránce ----------
async function tryOut(req, res) {
  const body = await readJSON(req);
  const text = tryText(body?.text);
  const scene = sceneOf(body?.scene);
  const tone = SCENES[scene].tones.includes(body?.tone) ? body.tone : 'auto';
  if (!text) return sendJSON(res, 400, { code: 'empty' });
  const ready = () => sendJSON(res, 200, { reply: readyReply(text, tone, scene), ready: true });
  const ip = clientIp(req);
  resetIfNewDay();
  const over = (TRY_DAILY > 0 && usage.tries >= TRY_DAILY) || (TRY_PER_IP > 0 && (usage.triesByIp.get(ip) || 0) >= TRY_PER_IP);
  if (!ai.available || over || (BUSY_IP > 0 && (busyIp.get(ip) || 0) >= BUSY_IP)) return ready();
  usage.tries += 1;
  inc(usage.triesByIp, ip);
  inc(busyIp, ip);
  const started = Date.now();
  try {
    const r = await ai.tryOut({ text, tone, scene }, { signal: AbortSignal.timeout(9000) });
    if (!r.reply) return ready();
    stats.hit('zkouska');
    log(`zkouška ok ${Date.now() - started} ms`);
    return sendJSON(res, 200, { reply: r.reply, ready: false });
  } catch (e) {
    log(`zkouška: ${e.code || ''} ${e.message}`);
    return ready();
  } finally {
    dec(busyIp, ip);
  }
}

// ---------- Hra „Ty, nebo blynkr?“ ----------
// Člověk odepíše na pět zpráv, AI na ně odepíše jako on a kamarádi hádají, kdo psal co (lib/ty.mjs). Uloží se to, až když to chce poslat dál.
const games = createGames({ files: pictures.files, secret: clean(process.env.CODEPSAT_SECRET), log, crypto });
const played = new Map(); // síť → kolikrát dnes; celkem pod ''
const tyCount = (k) => { const n = (played.get(k) || 0) + 1; played.set(k, n); return n; };

async function tyStart(req, res) {
  if (!TY_ON || !ai.available) return sendJSON(res, 503, { code: 'vypnuto' });
  const o = answersFrom((await readJSON(req))?.odpovedi);
  if (!o) return sendJSON(res, 400, { code: 'chybi' });
  const ip = clientIp(req);
  if (played.get('den') !== today()) { played.clear(); played.set('den', today()); }
  if ((TY_PER_IP > 0 && (played.get(ip) || 0) >= TY_PER_IP) || (TY_DAILY > 0 && (played.get('') || 0) >= TY_DAILY)) { stats.hit('ty_strop'); return sendJSON(res, 429, { code: 'strop' }); }
  if (BUSY_IP > 0 && (busyIp.get(ip) || 0) >= BUSY_IP) return sendJSON(res, 429, { code: 'pomalu' });
  tyCount(ip); tyCount('');
  inc(busyIp, ip);
  const started = Date.now();
  try {
    const a = await ai.mimic(o, { signal: AbortSignal.timeout(20000) });
    stats.hit('ty');
    log(`hra ok ${Date.now() - started} ms`);
    return sendJSON(res, 200, { ...games.deal(o, a), uci: billing.enabled });
  } catch (e) {
    log(`hra: ${e.code || ''} ${e.message}`);
    return sendJSON(res, e.code === 'refusal' ? 422 : 503, { code: e.code === 'refusal' ? 'odmitnuto' : 'chyba' });
  } finally { dec(busyIp, ip); }
}
async function tySave(req, res) {
  if (!TY_ON) return sendJSON(res, 503, { code: 'vypnuto' });
  const body = await readJSON(req);
  try {
    const made = await games.save(body || {});
    if (!made) return sendJSON(res, 400, { code: 'nesedi' });
    stats.hit('ty_poslano');
    return sendJSON(res, 200, { ...made, url: `${appUrl(req)}/ty/${made.id}` });
  } catch (e) { log(`hra (uložení): ${e.message}`); return sendJSON(res, 502, { code: 'storage' }); }
}
async function tyGame(req, res, id, end) {
  try {
    if (end && req.method === 'POST') {
      const r = await games.result(id, (await readJSON(req))?.trefy);
      if (r) stats.hit('ty_hadano');
      return sendJSON(res, r ? 200 : 404, r || { code: 'neni' });
    }
    const g = !end && req.method === 'GET' && await games.open(id);
    return sendJSON(res, g ? 200 : 404, g ? gameView(id, g) : { code: 'neni' });
  } catch (e) { log(`hra (čtení): ${e.message}`); return sendJSON(res, 502, { code: 'storage' }); }
}
setTimeout(() => games.purge().catch((e) => log(`hra (stará data): ${e.message}`)), 90e3).unref();
setInterval(() => games.purge().catch((e) => log(`hra (stará data): ${e.message}`)), 86400e3).unref();

// ---------- Rozbor chatu ----------
// Telefon si nahrávku složí do obrázků sám a posílá je po jednom, přepis drží u sebe a nakonec ho pošle k rozboru.
// Server nic z obsahu neukládá ani nepíše do logu, počítá jen kolik rozborů bylo a co stály.
const runs = createRuns({ perIp: ROZBOR_PER_IP, daily: ROZBOR_DAILY, pieces: ROZBOR_KUSU, questions: ROZBOR_OTAZEK, asked: ROZBOR_OTAZEK_DENNE, today });
const rozborOff = () => !ROZBOR_ON || !ai.available;

function rozborStart(req, res) {
  if (rozborOff()) return sendJSON(res, 503, { code: 'vypnuto' });
  const r = runs.start(clientIp(req));
  if (r.code) { stats.hit('rozbor_strop'); return sendJSON(res, 429, { code: r.code }); }
  return sendJSON(res, 200, { id: r.id, kusu: ROZBOR_KUSU });
}

/** Jeden obrázek → zprávy. Když to zrovna nejde, telefon ten samý kus pošle za chvilku znovu. */
async function rozborPiece(req, res) {
  if (rozborOff()) return sendJSON(res, 503, { code: 'vypnuto' });
  const run = runs.get(req.headers['x-rozbor']);
  if (!run) return sendJSON(res, 410, { code: 'stary_listek' });
  const wait = runs.take(run);
  if (wait) return sendJSON(res, wait === 'pomalu' ? 503 : 413, { code: wait });
  try {
    const data = await readRaw(req, 3 * 1024 * 1024);
    const type = imageType(data);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) return sendJSON(res, 400, { code: 'neni_obrazek' });
    const r = await ai.readPiece({ image: { type, data: data.toString('base64') } }, { signal: AbortSignal.timeout(45000) });
    run.usd += usdOf(r.usage, r.by);
    return sendJSON(res, 200, { chat: r.chat, jmeno: r.jmeno, skupina: r.skupina, radky: srovnejStrany(r.radky, req.headers['x-strany']) });
  } catch (e) {
    log(`rozbor, čtení: ${e.code || ''} ${e.message}`);
    if (UNPAID.has(e.code) || e.name === 'TimeoutError' || e.code === 'aborted') run.read -= 1;
    return sendJSON(res, e.code === 'refusal' ? 422 : e.status || 503, { code: e.code || 'chyba' });
  } finally { run.busy -= 1; }
}

/** Přepis celého chatu → rozbor. Chodí po řádcích, jak ho AI píše: {"cast":"vzorec","v":…}, na konci {"cast":"konec"}. */
async function rozborResult(req, res) {
  if (rozborOff()) return sendJSON(res, 503, { code: 'vypnuto' });
  let body = null;
  try { body = JSON.parse((await readRaw(req, 2 * 1024 * 1024)).toString('utf8')); } catch { /* níž */ }
  const run = runs.get(body?.id);
  if (!run) return sendJSON(res, 410, { code: 'stary_listek' });
  if (run.state === 'pise') return sendJSON(res, 409, { code: 'uz_bezi' });
  const chat = chatZ(body.radky);
  if (chat.me + chat.them < MALO || !chat.me || !chat.them) return sendJSON(res, 422, { code: 'malo' });
  run.state = 'pise';
  const stop = new AbortController();
  res.on('close', () => stop.abort()); // kdo stránku zavře, za toho se dál neplatí
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff' });
  const send = (o) => { if (!res.writableEnded) res.write(`${JSON.stringify(o)}\n`); };
  send({ cast: 'zacatek', left: chat.left, pad: ' '.repeat(1024) }); // Safari ukazuje až od prvního kilobajtu
  const beat = setInterval(() => send({ cast: 'pise' }), 4000);
  const sent = new Map();
  const part = (key, value, n) => {
    const id = n === undefined ? key : `${key}${n}`;
    if (sent.has(id)) return;
    const v = castRozboru(key, value, chat.rows);
    sent.set(id, v);
    if (v) send({ cast: key, v });
  };
  const started = Date.now();
  try {
    const r = await ai.analyse({ ...chat, left: chat.left || body.left > 0, jmeno: body.jmeno, cisla: cislaZ(body.cisla) }, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(110000)]), onText: (s) => { for (const x of hotove(s)) part(...x); } });
    // celý výsledek ještě jednou: kdyby uprostřed zaskočil záložní model, platí tohle
    const whole = {};
    for (const [key, value] of Object.entries(r.data)) {
      const v = Array.isArray(value) ? value.slice(0, 3).map((x) => castRozboru(key, x, chat.rows)).filter(Boolean) : castRozboru(key, value, chat.rows);
      if (v) whole[key] = v;
    }
    send({ cast: 'konec', v: whole });
    run.state = 'hotovo';
    run.chat = otisk(chat.rows);
    run.vazne = Boolean(whole.vazne); // kde jde o bezpečí, tam se nesoutěží
    run.usd += usdOf(r.usage, r.by);
    stats.hit('rozbor');
    stats.hit('rozbor_usd6', Math.round(run.usd * 1e6)); // miliontiny dolaru, ať jde v přehledu spočítat průměr
    stats.hit('rozbor_zprav', chat.me + chat.them);
    log(`rozbor hotový za ${((Date.now() - started) / 1000).toFixed(0)} s, zpráv ${chat.me + chat.them}, kusů ${run.read}, $${run.usd.toFixed(4)}`);
  } catch (e) {
    run.state = 'cte'; // může se zkusit znovu
    if (!stop.signal.aborted) {
      log(`rozbor: ${e.code || ''} ${e.message}`);
      stats.hit('rozbor_chyba');
      if (UNPAID.has(e.code)) runs.giveBack(run);
      send({ cast: 'chyba', code: e.code || 'chyba' });
    }
  } finally { clearInterval(beat); res.end(); }
}

/**
 * Jedna otázka k chatu: „Kdo je víc toxic?“ nebo vlastní. Každá je samostatné volání a samostatný verdikt.
 * Telefon posílá stejný přepis jako k rozboru, API si ho pět minut pamatuje, takže se znovu neplatí.
 */
async function rozborQuestion(req, res) {
  if (rozborOff()) return sendJSON(res, 503, { code: 'vypnuto' });
  let body = null;
  try { body = JSON.parse((await readRaw(req, 2 * 1024 * 1024)).toString('utf8')); } catch { /* níž */ }
  const nase = DUELY.has(body?.otazka);
  const otazka = nase ? body.otazka : otazkaZ(body?.otazka);
  if (!otazka) return sendJSON(res, 400, { code: 'prazdna' });
  const chat = chatZ(body.radky);
  if (chat.me + chat.them < MALO || !chat.me || !chat.them) return sendJSON(res, 422, { code: 'malo' });
  const { run, code } = runs.ask(body.id, otisk(chat.rows));
  if (!run) {
    if (code === 'dnes_dost') stats.hit('rozbor_strop');
    return sendJSON(res, { stary_listek: 410, uz_bezi: 409, dost_otazek: 429, dnes_dost: 429 }[code] || 422, { code });
  }
  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const started = Date.now();
  let ok = false;
  try {
    const r = await ai.question({ ...chat, left: chat.left || body.left > 0, jmeno: body.jmeno, cisla: cislaZ(body.cisla) }, otazka, body.padlo, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(60000)]) });
    ok = true;
    const usd = usdOf(r.usage, r.by);
    const v = verdiktZ(otazka, r.data, chat.rows);
    if (v.kdo === 'vazne') run.vazne = true;
    stats.hit('rozbor_otazka');
    if (!nase) stats.hit('rozbor_otazka_vlastni');
    stats.hit('rozbor_otazka_usd6', Math.round(usd * 1e6));
    log(`rozbor, otázka (${nase ? otazka : 'vlastní'}) za ${((Date.now() - started) / 1000).toFixed(1)} s, $${usd.toFixed(4)}`); // text vlastní otázky do logu nepatří
    return sendJSON(res, 200, v);
  } catch (e) {
    if (stop.signal.aborted) return undefined;
    log(`rozbor, otázka: ${e.code || ''} ${e.message}`);
    stats.hit('rozbor_chyba');
    return sendJSON(res, e.code === 'refusal' ? 422 : e.status || 503, { code: e.code || 'chyba' });
  } finally { runs.answered(run, ok); }
}

// ---------- Nastavení ----------
/** Lístek z těla požadavku → otisk zkratky, nebo null. */
async function phoneFromBody(req) {
  const body = await readJSON(req);
  return { body, phone: tokens.read(body?.t) };
}

/** Učení z chatů pro stránku nastavení. null = databáze ho ještě neumí (chybí nové supabase/schema.sql). */
async function learnView(row) {
  if (!row || !('learn' in row)) return null;
  const on = row.learn === true;
  // popis i to, co člověk na návrzích mění: ať vidí všechno, co o jeho psaní víme
  return {
    on, chats: on ? await phones.chats.count(row.id) : 0, style: (on && [row.style?.text, row.style?.navrhy].filter(Boolean).join(' ')) || null,
    reacts: on ? reactsOf(row.style?.reakce).map(([na, jak]) => ({ na, jak })) : [],
    people: on ? peopleView(row.style?.lide) : [], // koho si pamatuje a co o něm ví
    writing: on && learning.hurry(row.id), // a jestli si k tomu z posledního chatu zrovna něco dopisuje
  };
}

/** Poslední uložené chaty. Bez učení se neukládají. */
const lastChats = async (row, count) => (row?.learn === true ? phones.chats.recent(row.id, count).catch((e) => { log(`nastavení (poslední chaty): ${e.message}`); return []; }) : []);
/** Vlastní vzory a poslední návrhy, které nesedly. Bez učení jsou tu jen vzory. */
async function samplesOf(row, chats = null) {
  if (!row || !('style' in row)) return null;
  return samplesView(row.style, (chats || await lastChats(row, 14)).slice(0, 14));
}
/** Cíle: co má nastavené, komu dalšímu jde cíl zadat (s kým si psal naposledy) a druhy chatů. */
async function goalsOf(row, chats = null) {
  if (!row || !('style' in row)) return null;
  const lide = (row.learn === true && row.style?.lide) || [];
  const people = (chats || await lastChats(row, 40)).filter((c) => c.kind === 'chat').map((c) => ({ id: c.id, who: headOf(c.chat).who, app: c.app || 'jina', whom: c.whom, messages: fromText(c.chat) }));
  return { moje: goalsView(row.style, peopleGoals(lide)), lide: recentPeople(people, lide), druhy: kindList() };
}

/** Co ukazuje stránka nastavení: odpovědi zdarma, předplatné, tón a učení. */
async function accountView(row) {
  let sub = null;
  if (row?.stripe_subscription) {
    try {
      const before = row.stripe_subscription;
      sub = await billing.subscription(before);
      const sameUntil = (!sub.plusUntil && !row.plus_until)
        || (sub.plusUntil && row.plus_until && Math.abs(new Date(sub.plusUntil) - new Date(row.plus_until)) < 1000);
      if (sub.status !== row.sub_status || !sameUntil) {
        await sub.save(row.id);
        row = await phones.get(row.id) || row;
        if (row.stripe_subscription && row.stripe_subscription !== before) {
          sub = await billing.subscription(row.stripe_subscription).catch(() => null);
        }
      }
    } catch (e) { log(`Stripe (stav předplatného): ${e.message}`); }
  }
  const chats = lastChats(row, 40);
  const [price, manage, learn, vzory, cile] = await Promise.all([
    billing.plan().then((x) => x.label).catch((e) => { log(`Stripe (cena): ${e.message}`); return null; }),
    billing.canManage(),
    learnView(row).catch((e) => { log(`úložiště (učení): ${e.message}`); return null; }),
    chats.then((l) => samplesOf(row, l)).catch((e) => { log(`úložiště (vzory): ${e.message}`); return null; }),
    chats.then((l) => goalsOf(row, l)).catch((e) => { log(`úložiště (cíle): ${e.message}`); return null; }),
  ]);
  const plus = pays(row);
  // plus_until má den rezervy navíc, člověku ukážeme skutečný konec období
  const until = sub?.periodEnd || (row?.plus_until ? new Date(new Date(row.plus_until).getTime() - 86400e3).toISOString() : null);
  return {
    free: FREE,
    freeLeft: Math.max(0, FREE - (row?.free_used || 0)), // s pozvánkami může být víc než FREE
    replies: row?.replies || 0,
    plus,
    status: sub?.status || row?.sub_status || null,
    until: plus ? until : null,
    ending: Boolean(sub?.cancelAtPeriodEnd),
    manage, // je ve Stripu nastavený portál, kde jde předplatné zrušit
    canManage: Boolean(row?.stripe_customer) && manage,
    portalUrl: billing.portalUrl || null,
    price,
    tone: toneOf(row?.tone),
    about: row?.about || '', // pár věcí o sobě
    tones: toneList(),
    learn,
    vzory,
    cile,
  };
}

// ---------- Placení ----------
const RECHECK_OK = 600e3;
const RECHECK_ERR = num(process.env.CODEPSAT_RECHECK_ERR, 60e3);
const openCheckout = new Map(); // otisk zkratky → { id, at }: rozdělaná platba ve Stripu
const paying = new Map(); // otisk zkratky → platba, která se právě zakládá
const askedStripe = new Map(); // otisk zkratky → do kdy se server znovu neptá Stripu
let hookWarned = 0; // kdy se naposledy psalo do logu, že webhook ze Stripu má špatný podpis
setInterval(() => {
  for (const [k, v] of openCheckout) if (Date.now() - v.at > 3600e3) openCheckout.delete(k);
  for (const [k, until] of askedStripe) if (Date.now() >= until) askedStripe.delete(k);
}, 600e3).unref();

const missingSub = (e) => e?.statusCode === 404 || e?.code === 'resource_missing';
const missingCustomer = (e) => /No such customer/i.test(e?.message || '') || (e?.code === 'resource_missing' && (!e?.param || e.param === 'customer') && !/price/i.test(e?.message || ''));

/**
 * Podle databáze předplatné neběží, i když ho člověk měl. Zpráva o obnovení se ale může ztratit, a pak by platil a odpovědi
 * nedostal, nebo by si pořídil druhé. Zeptá se proto přímo Stripu (nejvýš jednou za 10 minut po odpovědi, minutu po chybě,
 * now = hned) a zapíše, co zjistí. Vrací řádek zkratky podle nejnovějšího stavu.
 */
async function recheck(row, { now = false } = {}) {
  if (!row?.stripe_subscription || pays(row) || ['canceled', 'incomplete_expired'].includes(row.sub_status)) return row;
  if (!now && Date.now() < (askedStripe.get(row.id) || 0)) return row;
  askedStripe.set(row.id, Date.now() + RECHECK_ERR);
  try {
    await billing.subscription(row.stripe_subscription, { save: true, hint: row.id });
    askedStripe.set(row.id, Date.now() + RECHECK_OK);
    const after = await phones.get(row.id) || row;
    if (pays(after)) { stats.error('stripe_zprava'); log('Stripe: předplatné běží, jen o tom nedorazila zpráva. Zapsáno. (Zkontroluj ve Stripu Developers → Webhooks.)'); }
    return after;
  } catch (e) {
    log(`Stripe (ověření předplatného): ${e.message}`);
    if (missingSub(e)) {
      askedStripe.set(row.id, Date.now() + RECHECK_OK);
      return { ...row, stripe_subscription: null, sub_status: null };
    }
    askedStripe.set(row.id, Date.now() + RECHECK_ERR);
    if (now) throw e;
    return row;
  }
}

/** Odkaz na platbu pro jednu zkratku: [stav HTTP, odpověď]. */
async function checkoutFor(phone, ticket, home) {
  let row;
  // Bez databáze nejde poznat, jestli předplatné už neběží. Radši „zkus to za chvíli“ než druhé předplatné vedle prvního.
  try { row = await phones.get(phone); } catch (e) { log(`úložiště (platba): ${e.message}`); return [502, { code: 'storage' }]; }
  try { row = await recheck(row, { now: true }); } catch { return [502, { code: 'stripe' }]; }
  if (row?.stripe_customer && !pays(row) && !['past_due', 'unpaid', 'incomplete'].includes(row.sub_status)) {
    try {
      if (await billing.syncCustomer(row.stripe_customer, phone)) row = await phones.get(phone) || row;
    } catch (e) {
      if (!missingCustomer(e)) { log(`Stripe (předplatná zákazníka): ${e.message}`); return [502, { code: 'stripe' }]; }
    }
  }
  if (pays(row)) return [409, { code: 'already' }];
  const toPortal = async (customer) => {
    if (customer && await billing.canManage()) {
      const url = await billing.portal(customer, `${home}/ucet#t=${ticket}`).catch((e) => { log(`Stripe (portál): ${e.message}`); return null; });
      if (url) return [200, { url }];
    }
    return [502, { code: 'stripe' }];
  };
  // Nezaplacené předplatné ve Stripu pořád trvá, opravuje se u něj karta. Nové by běželo vedle něj a platilo by se dvakrát.
  if (['past_due', 'unpaid'].includes(row?.sub_status)) return toPortal(row.stripe_customer);
  if (row?.sub_status === 'incomplete') return [502, { code: 'stripe' }];
  // Rozdělaná platba z poslední hodiny (druhá karta prohlížeče, tlačítko zpět, dvojí klepnutí): stejný odkaz, ne druhá
  // platba. Dvě dokončené platby by založily dvě předplatná a člověk by platil dvakrát.
  const open = openCheckout.get(phone);
  if (open && Date.now() - open.at < 3600e3) {
    let st;
    try {
      st = await billing.checkoutState(open.id, { save: true });
    } catch (e) {
      log(`Stripe (rozdělaná platba): ${e.message}`);
      return [502, { code: 'stripe' }];
    }
    if (st.status === 'open' && st.url) return [200, { url: st.url }];
    if (st.status === 'complete' && st.active) return [409, { code: 'already' }]; // zaplaceno, webhook ještě nedorazil
    if (st.status === 'complete' && ['past_due', 'unpaid'].includes(st.subStatus)) { openCheckout.delete(phone); return toPortal(st.customer || row?.stripe_customer); }
    if (st.status === 'complete' && st.subStatus === 'incomplete') { openCheckout.delete(phone); return [502, { code: 'stripe' }]; }
    openCheckout.delete(phone);
  }
  try {
    let session;
    try {
      session = await billing.checkout(phone, ticket, home, row?.stripe_customer || null);
    } catch (e) {
      if (!row?.stripe_customer || !missingCustomer(e)) throw e;
      log(`Stripe (platba se zákazníkem): ${e.message}, zkouším bez něj`);
      session = await billing.checkout(phone, ticket, home, null);
    }
    openCheckout.set(phone, { id: session.id, at: Date.now() });
    stats.hit('platba');
    return [200, { url: session.url }];
  } catch (e) {
    stats.error('stripe');
    log(`Stripe (platba): ${e.message}`);
    return [502, { code: 'stripe' }];
  }
}

// ---------- API ----------

async function api(req, res, url) {
  const p = url.pathname;
  // kusů nahrávky chodí desítky za sebou, hlídá je lístek
  if (!['/api/reply', '/api/try', '/api/status', '/api/stripe/webhook', '/api/rozbor/kus'].includes(p) && !p.startsWith('/api/admin') && apiLimited(clientIp(req))) {
    stats.hit('strop_api');
    return sendJSON(res, 429, { code: 'too_many' });
  }
  if (p === '/api/status' && req.method === 'GET') {
    const lan = lanAddress();
    return sendJSON(res, 200, {
      ok: true, ai: ai.available, model: ai.model, reason: ai.reason || null,
      shortcutUrl: SHORTCUT_URL,
      // icloud = odkaz z iCloudu (otevře rovnou Zkratky), file = stáhne se soubor, null = zkratka chybí
      shortcut: SHORTCUT_URL ? 'icloud' : shortcutFile() ? 'file' : null,
      billing: billing.enabled, free: billing.enabled ? FREE : null,
      invite: await invites.on() ? invites.terms : null,
      lan: lan && !process.env.RAILWAY_ENVIRONMENT ? `http://${lan}:${PORT}` : null,
    });
  }
  if (p === '/api/reply' && req.method === 'POST') return reply(req, res);
  if (p === '/api/try' && req.method === 'POST') return tryOut(req, res);
  if (p === '/api/ty' && req.method === 'POST') return tyStart(req, res);
  if (p === '/api/ty/ulozit' && req.method === 'POST') return tySave(req, res);
  const game = p.match(/^\/api\/ty\/([a-z0-9]{9})(\/konec)?$/);
  if (game) return tyGame(req, res, game[1], Boolean(game[2]));
  if (p === '/api/rozbor/zacatek' && req.method === 'POST') return rozborStart(req, res);
  if (p === '/api/rozbor/kus' && req.method === 'POST') return rozborPiece(req, res);
  if (p === '/api/rozbor/vysledek' && req.method === 'POST') return rozborResult(req, res);
  if (p === '/api/rozbor/otazka' && req.method === 'POST') return rozborQuestion(req, res);

  // lístek do nastavení pro stránku /napsat: prokáže se číslem, které dostala při prvním použití
  if (p === '/api/link' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const id = String(req.headers['x-codepsat-id'] || '').trim();
    if (!validPhoneId(id)) return sendJSON(res, 400, { code: 'bad_id' });
    return sendJSON(res, 200, { t: tokens.make(phoneKey(id), ACCOUNT_DAYS) });
  }

  // cena předplatného pro web (bere se ze Stripu)
  if (p === '/api/plan' && req.method === 'GET') {
    const base = { available: false, free: billing.enabled ? FREE : null, portalUrl: billing.portalUrl || null, manage: false };
    if (!billing.enabled) return sendJSON(res, 200, base);
    const manage = await billing.canManage();
    try {
      const plan = await billing.plan();
      return sendJSON(res, 200, { ...base, manage, available: true, label: plan.label });
    } catch (e) {
      log(`Stripe (cena): ${e.message}`);
      return sendJSON(res, 200, { ...base, manage });
    }
  }

  // Stránka nastavení: lístek dostane z odkazu, který otevřela zkratka (#t=…)
  if (p === '/api/account' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    let row;
    try { row = await phones.get(phone); } catch (e) { log(`úložiště (nastavení): ${e.message}`); return sendJSON(res, 502, { code: 'storage' }); }
    // návrat z platby: zaplacené předplatné se zapíše hned ze Stripu, nečeká se na webhook
    const open = openCheckout.get(phone);
    if (open && !pays(row)) {
      const st = await billing.checkoutState(open.id, { save: true }).catch((e) => { log(`Stripe (rozdělaná platba): ${e.message}`); return null; });
      if (st?.active || st?.subStatus) row = await phones.get(phone).catch(() => row);
    }
    row = await recheck(row);
    const won = row && await invites.refresh(phone, codeFrom(req), row);
    if (won?.claimed || won?.added) row = await phones.get(phone).catch(() => row);
    return sendJSON(res, 200, { ...await accountView(row), invite: won ? invites.view(phone, appUrl(req), won) : null });
  }

  // pár věcí o mně: AI je použije, když se někdo zeptá na něco, co ví jen uživatel (má auto, kde studuje…)
  if (p === '/api/about' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    if (typeof body.about !== 'string' || body.about.length > 2000) return sendJSON(res, 400, { code: 'bad_value' });
    const about = body.about.replace(/\s+/g, ' ').trim().slice(0, 400);
    try {
      await phones.set(phone, { about: about || null });
    } catch (e) {
      log(`úložiště (o mně): ${e.message}${/about/.test(e.message) ? ' → v Supabase spusť znovu supabase/schema.sql' : ''}`);
      return sendJSON(res, 502, { code: 'storage' });
    }
    dropKnown(phone); // další odpověď už s novým textem
    return sendJSON(res, 200, { about });
  }

  // tón odpovědí
  if (p === '/api/tone' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    if (!validTone(body.tone)) return sendJSON(res, 400, { code: 'bad_tone' });
    try {
      await phones.set(phone, { tone: body.tone });
    } catch (e) {
      log(`úložiště (tón): ${e.message}${/tone/.test(e.message) ? ' → v Supabase spusť znovu supabase/schema.sql' : ''}`);
      return sendJSON(res, 502, { code: 'storage' });
    }
    dropKnown(phone); // další odpověď už v novém tónu
    return sendJSON(res, 200, { tone: body.tone });
  }

  // učení z chatů; vypnutí smaže i všechno, co se z nich uložilo
  if (p === '/api/learn' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    if (typeof body.on !== 'boolean') return sendJSON(res, 400, { code: 'bad_value' });
    try {
      if (body.on) await phones.set(phone, { learn: true, learn_at: new Date().toISOString() });
      else { await learning.forget(phone); spices.delete(phone); talks.delete(phone); looks.delete(phone); shown.delete(phone); shots.delete(phone); replayed.delete(phone); }
      dropKnown(phone); // smazaný styl nesmí použít ani jediná další odpověď
      const row = await phones.get(phone);
      return sendJSON(res, 200, { learn: await learnView(row), cile: await goalsOf(row) });
    } catch (e) {
      log(`úložiště (učení): ${e.message}`);
      return sendJSON(res, 502, { code: 'storage' });
    }
  }

  // vlastní vzor: jak by to znělo od něj. navrh = číslo uloženého chatu, u kterého návrh nesedl; bez něj je to jeho první zpráva
  if (p === '/api/vzor' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    const drop = typeof body.smazat === 'string' && body.smazat;
    const text = cleanSample(body.text);
    const hra = answersFrom(body.hra);
    if (!drop && !text && !hra) return sendJSON(res, 400, { code: 'bad_value' });
    try {
      const view = await learning.sample(phone, { text, navrh: Number.isSafeInteger(body.navrh) ? body.navrh : null, drop, more: hra ? samplesOfGame(hra) : null });
      if (!view) return sendJSON(res, 404, { code: 'neni' });
      if (!drop) stats.hit('vzor');
      dropKnown(phone); // platí hned od další odpovědi
      shown.delete(phone); // a návrh napsaný předem o vzoru ještě neví
      return sendJSON(res, 200, { vzory: await samplesOf(await phones.get(phone)) });
    } catch (e) {
      log(`úložiště (vzor): ${e.message}`);
      return sendJSON(res, 502, { code: 'storage' });
    }
  }

  // cíl: o co mu v chatu jde. chat = číslo uloženého chatu (cíl patří člověku), k = druh chatu, kdyz = situace vlastními slovy, id = který přepsat, smazat = který zrušit
  if (p === '/api/cil' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    const word = (v, max) => (typeof v === 'string' && v.length <= max ? v : '');
    const [drop, co, kdyz, id] = [word(body.smazat, 40), word(body.co, 1000), word(body.kdyz, 400), word(body.id, 40)];
    if (!drop && !(tidyGoal(co) && (Number.isSafeInteger(body.chat) || Object.hasOwn(KINDS, word(body.k, 20)) || kdyz.trim() || id))) return sendJSON(res, 400, { code: 'bad_value' });
    try {
      const ok = await learning.goal(phone, { co, chat: Number.isSafeInteger(body.chat) ? body.chat : null, k: Object.hasOwn(KINDS, word(body.k, 20)) ? body.k : null, kdyz, id: id || null, drop: drop || null });
      if (!ok) return sendJSON(res, 404, { code: 'neni' });
      if (!drop) stats.hit('cil_nastaveni');
      dropKnown(phone); // platí hned od další odpovědi
      shown.delete(phone); // a návrh napsaný předem o cíli ještě neví
      return sendJSON(res, 200, { cile: await goalsOf(await phones.get(phone)) });
    } catch (e) {
      log(`úložiště (cíl): ${e.message}`);
      return sendJSON(res, 502, { code: 'storage' });
    }
  }

  // zápisník: vymaže jednoho člověka i s poznámkami o něm
  if (p === '/api/forget' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    if (typeof body.id !== 'string' || !body.id) return sendJSON(res, 400, { code: 'bad_value' });
    try {
      await learning.forgetOne(phone, body.id);
      dropKnown(phone);
      shown.delete(phone); // návrh napsaný předem by o něm ještě mohl něco vědět
      const row = await phones.get(phone);
      return sendJSON(res, 200, { learn: await learnView(row), cile: await goalsOf(row) }); // s člověkem zmizel i cíl u něj
    } catch (e) {
      log(`úložiště (zápisník): ${e.message}`);
      return sendJSON(res, 502, { code: 'storage' });
    }
  }

  // zákaznický portál Stripe: zrušení předplatného, karta, faktury
  if (p === '/api/portal' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    let row;
    try { row = await phones.get(phone); } catch (e) { log(`úložiště (portál): ${e.message}`); return sendJSON(res, 502, { code: 'storage' }); }
    if (!row?.stripe_customer) return sendJSON(res, 404, { code: 'no_customer' });
    try {
      return sendJSON(res, 200, { url: await billing.portal(row.stripe_customer, `${appUrl(req)}/ucet#t=${body.t}`) });
    } catch (e) {
      log(`Stripe (portál): ${e.message}`);
      if (billing.portalUrl) return sendJSON(res, 200, { url: billing.portalUrl }); // aspoň přihlášení e-mailem
      return sendJSON(res, 502, { code: 'stripe' });
    }
  }

  // odkaz na platbu: stránka nastavení pošle lístek z odkazu, který otevřela zkratka
  if (p === '/api/checkout' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 503, { code: 'billing_off' });
    const { body, phone } = await phoneFromBody(req);
    if (!phone) return sendJSON(res, 400, { code: 'bad_token' });
    // dvě klepnutí naráz (dvě karty prohlížeče) dostanou tutéž platbu
    if (!paying.has(phone)) paying.set(phone, checkoutFor(phone, body.t, appUrl(req)).finally(() => paying.delete(phone)));
    const [status, out] = await paying.get(phone);
    return sendJSON(res, status, out);
  }

  if (p === '/api/stripe/webhook' && req.method === 'POST') {
    if (!billing.enabled) return sendJSON(res, 404, { code: 'not_found' });
    const raw = await readRaw(req, 1024 * 1024);
    try {
      log(`Stripe: ${await billing.webhook(raw, req.headers['stripe-signature'])}`);
      return sendJSON(res, 200, { received: true });
    } catch (e) {
      if (e.status === 400) {
        // Špatný podpis: skoro vždy jiný STRIPE_WEBHOOK_SECRET, než ukazuje Stripe (typicky po přepnutí na ostrý režim).
        // Předplatná by se pak nezapínala ani neobnovovala, tak to musí být vidět v logu i na /admin.
        stats.error('stripe_podpis');
        if (Date.now() - hookWarned > 600e3) { hookWarned = Date.now(); log('Stripe: webhook má špatný podpis. Zkontroluj STRIPE_WEBHOOK_SECRET (Stripe → Developers → Webhooks → Signing secret)'); }
        return sendJSON(res, 400, { code: 'bad_signature' });
      }
      log(`Stripe webhook: ${e.message}`);
      return sendJSON(res, 500, { code: 'internal' }); // Stripe to zkusí znovu
    }
  }
  if (p.startsWith('/api/admin')) return adminApi(req, res, url);
  return sendJSON(res, 404, { code: 'not_found' });
}

// ---------- Přehled pro majitele (/admin) ----------
async function adminApi(req, res, url) {
  const https = appUrl(req).startsWith('https://');
  if (url.pathname === '/api/admin/login' && req.method === 'POST') {
    const body = await readJSON(req);
    const r = admin.login(body?.password, clientIp(req), https);
    if (!r.cookie) {
      log(`přehled: přihlášení se nepovedlo (${r.code})`);
      await new Promise((ok) => { setTimeout(ok, 400); });
      return sendJSON(res, r.code === 'too_many' ? 429 : 401, { code: r.code });
    }
    res.setHeader('Set-Cookie', r.cookie);
    return sendJSON(res, 200, { ok: true });
  }
  if (url.pathname === '/api/admin/logout' && req.method === 'POST') {
    res.setHeader('Set-Cookie', admin.logout(https));
    return sendJSON(res, 200, { ok: true });
  }
  if (!admin.ready) return sendJSON(res, 503, { code: admin.reason });
  if (!admin.signedIn(req)) return sendJSON(res, 401, { code: 'login' });
  const broken = (e) => {
    log(`přehled: ${e.message}`);
    if (res.headersSent) return res.destroy(); // rozestahovaný soubor: ať je poznat, že není celý
    return sendJSON(res, 502, { code: /codepsat_(souhrn|data)/.test(e.message) ? 'schema' : 'storage' });
  };
  if (url.pathname === '/api/admin/data' && req.method === 'GET') {
    try { return sendJSON(res, 200, await data.page(url.searchParams)); } catch (e) { return broken(e); }
  }
  const one = url.pathname.match(/^\/api\/admin\/data\/(\d{1,15})(\/snimek|\/clovek)?$/);
  if (one?.[2] === '/snimek' && req.method === 'GET') {
    try {
      const x = await data.picture(Number(one[1]));
      if (!x) return sendJSON(res, 404, { code: 'not_found' });
      res.writeHead(200, { 'Content-Type': x.type, 'Content-Length': x.bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(x.bytes);
    } catch (e) { return broken(e); }
  }
  // jméno člověka, kterému telefon patří, ať je v přehledu jasné, čí je která konverzace
  if (one?.[2] === '/clovek' && req.method === 'POST') {
    const body = await readJSON(req);
    try { return (await data.name(Number(one[1]), body?.name)) ? sendJSON(res, 200, { ok: true }) : sendJSON(res, 404, { code: 'not_found' }); } catch (e) { return broken(e); }
  }
  if (one && !one[2] && req.method === 'DELETE') {
    try { await data.remove(Number(one[1])); return sendJSON(res, 200, { ok: true }); } catch (e) { return broken(e); }
  }
  const type = url.pathname.match(/^\/api\/admin\/data\.(csv|jsonl)$/)?.[1];
  if (type && req.method === 'GET') {
    try {
      const file = data.file(type, url.searchParams, appUrl(req));
      const first = await file.next();
      const second = first.done ? first : await file.next(); // chyba databáze se musí ukázat dřív, než se začne stahovat
      res.writeHead(200, { 'Content-Type': type === 'csv' ? 'text/csv; charset=utf-8' : 'application/x-ndjson; charset=utf-8', 'Content-Disposition': `attachment; filename="blynkr-data-${today()}.${type}"`, 'Cache-Control': 'no-store' });
      for (const x of [first, second]) if (!x.done) res.write(x.value);
      for await (const part of file) {
        if (res.destroyed) return undefined;
        if (!res.write(part)) await new Promise((ok) => { res.once('drain', ok); res.once('close', ok); });
      }
      log(`přehled: stažená data (${type})`);
      return res.end();
    } catch (e) { return broken(e); }
  }
  if (url.pathname === '/api/admin/lide' && req.method === 'GET') {
    try {
      const [people, versions] = await Promise.all([cleanup.overview(), data.versions()]);
      return sendJSON(res, 200, { ...people, versions });
    } catch (e) { return broken(e); }
  }
  const tidy = url.pathname.match(/^\/api\/admin\/uklid(\/zpet)?$/);
  if (tidy && req.method === 'POST') {
    const body = await readJSON(req);
    try {
      await stats.flush(); // ať se odečítá z čísel, která už jsou v databázi
      const r = tidy[1] ? await cleanup.restore(body?.name) : await cleanup.clean(Number(body?.n));
      if (!r) return sendJSON(res, 404, { code: 'not_found' });
      return sendJSON(res, r.changed ? 409 : 200, r);
    } catch (e) { return broken(e); }
  }
  if (url.pathname === '/api/admin' && req.method === 'GET') {
    const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
    try {
      return sendJSON(res, 200, { ...await stats.overview({ days, free: FREE, model: ai.model, billing }), works: crowd.overview() });
    } catch (e) { return broken(e); }
  }
  return sendJSON(res, 404, { code: 'not_found' });
}

// ---------- Stránky a soubory ----------
/** Náhled odkazu od kamaráda v chatu: kolik odpovědí na toho druhého čeká. Kód bez zapnutých pozvánek ukáže obyčejný náhled. */
async function invitedCard() {
  if (!await invites.on()) return {};
  const n = FREE + invites.terms.friend;
  return { 'property="og:title" content="Odepiš, než se urazí"': `property="og:title" content="Máš tu ${n} ${odpovedi(n)} zadarmo"`, 'property="og:description" content="Podržíš': 'property="og:description" content="Od někoho, komu dlužíš odpověď. Podržíš' };
}
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Hra od kamaráda: v náhledu odkazu je jeho jméno a stránka dostane celou hru rovnou s sebou. */
const gameCard = (id, g) => ({ '%HRA%': g ? attr(JSON.stringify(gameView(id, g))) : id ? 'neni' : '', '%TY_TITUL%': g ? attr(`${g.jmeno}, nebo blynkr?`) : 'Poznají tě kamarádi?', '%TY_POPIS%': g ? 'Pět zpráv, na každou dvě odpovědi. Poznáš, kterou psal člověk a kterou AI?' : 'Odepiš na pět zpráv. blynkr odepíše taky, jako ty. Kamarádi hádají, kdo psal co.' });
async function serveStatic(req, res, url) {
  // zkratka: odkaz z iCloudu, jinak soubor
  if (url.pathname === '/zkratka') {
    stats.visit('stazeni', req, clientIp(req));
    const file = shortcutFile();
    const to = SHORTCUT_URL || (file ? `/${path.basename(file)}` : '/');
    res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
    return res.end();
  }
  // odkaz od kamaráda: kód si nechá cookie (viz lib/invites.mjs) a zůstane i v adrese, kvůli skoku z Instagramu do Safari
  const shared = url.pathname.match(/^\/p\/([^/]+)\/?$/);
  if (shared) {
    res.writeHead(302, { Location: validCode(shared[1]) ? `/?p=${shared[1]}` : '/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  // /tech2, /tech4 a /tech5 byly náčrty dnešní úvodní stránky; odkaz na ně vede na ni, i s kódem od kamaráda
  if (['/tech2', '/tech4', '/tech5'].includes(url.pathname)) {
    res.writeHead(302, { Location: `/${url.search}`, 'Cache-Control': 'no-store' });
    return res.end();
  }
  const code = validCode(url.searchParams.get('p')) ? url.searchParams.get('p') : null;
  // QR kód: s ?p= pozvánka od kamaráda, s &k=navod rovnou průvodce, bez nich průvodce bez pozvánky
  if (url.pathname === '/qr.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    const to = !code ? (url.searchParams.get('k') === 'web' ? '/' : '/navod') : url.searchParams.get('k') === 'navod' ? `/navod?p=${code}` : `/p/${code}`;
    return res.end(qrSvg(`${appUrl(req)}${to}`, { logo: QR_LOGO }));
  }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { rel = '/404.html'; } // adresa s překlepem
  if (['/nastaveni', '/predplatne', '/predplatne.html'].includes(rel)) rel = '/ucet';
  const gameId = rel.match(/^\/ty\/([^/]+)\/?$/)?.[1];
  const game = gameId && validGame(gameId) ? await games.open(gameId).catch((e) => { log(`hra (stránka): ${e.message}`); return null; }) : null;
  if (gameId) rel = '/ty'; // číslo, které neznáme, začne hru od začátku
  if (rel.endsWith('/')) rel += 'index.html';
  const isFile = async (f) => { try { return f.startsWith(`${PUBLIC}${path.sep}`) && !path.basename(f).startsWith('.') && (await fsp.stat(f)).isFile(); } catch { return false; } };
  const file = path.normalize(path.join(PUBLIC, rel));
  const fill = { '%APP_URL%': appUrl(req), ...(code && rel === '/index.html' ? await invitedCard() : {}), ...(rel === '/ty' ? gameCard(gameId, game) : {}) }; // náhled odkazu (og:image) potřebuje celou adresu
  const headers = {
    ...(fill['%APP_URL%'].startsWith('https://') ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    ...(code ? { 'Set-Cookie': `codepsat_p=${code}; Path=/; Max-Age=${60 * 86400}; SameSite=Lax${fill['%APP_URL%'].startsWith('https://') ? '; Secure' : ''}` } : {}),
    // název souboru je i název zkratky po přidání
    ...(path.extname(file) === '.shortcut' ? { 'Content-Disposition': `attachment; filename="${path.basename(file)}"` } : {}),
  };
  const version = url.searchParams.get('v');
  const page = { '/index.html': 'web', '/navod': 'navod', '/navod.html': 'navod', '/codepsat.shortcut': 'stazeni', '/blynkr.shortcut': 'stazeni' }[rel];
  if (page) stats.visit(page, req, clientIp(req));
  const missing = () => sendFile(req, res, path.join(PUBLIC, '404.html'), { status: 404, fill, headers });
  if (rel === '/404' || rel === '/404.html') return missing();
  if (await isFile(file)) return sendFile(req, res, file, { fill, headers, version });
  if (!path.extname(rel) && await isFile(`${file}.html`)) return sendFile(req, res, `${file}.html`, { fill, headers }); // /ucet → ucet.html
  if (path.extname(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nenalezeno'); }
  return missing();
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return sendJSON(res, 400, { code: 'bad_url' }); } // nesmyslná adresa
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return await serveStatic(req, res, url);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) log(`chyba ${req.method} ${url.pathname}: ${err.message}`);
    if (!res.headersSent) sendJSON(res, status, { code: status >= 500 ? 'internal' : err.message });
    else res.end();
  }
});

function lanAddress() {
  return Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address || null;
}

if (billing.enabled) learning.cleanup();
// Jedna nezachycená chyba (třeba zrušené volání modelu) nesmí shodit server všem ostatním.
process.on('unhandledRejection', (e) => { log(`nezachycená chyba: ${e?.stack || e}`); stats.error('internal'); });

// Stěhování zkratek: novou adresu dostanou, jen když na ní server opravdu odpovídá. Zkratka se zpátky vrátit neumí,
// takže překlep v CODEPSAT_SERVER_URL nebo doména, která ještě nefunguje, by ji odřízly natrvalo.
let serverReady = process.env.CODEPSAT_SERVER_CHECK === '0'; // 0 jen pro testy
let serverChecked = false;
async function checkServer() {
  let ok = false;
  try {
    const r = await fetch(`${SERVER_URL}/api/status`, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    ok = r.ok && (await r.json())?.ok === true;
  } catch { ok = false; }
  // do logu hned první výsledek, pak už jen změna
  if (ok !== serverReady || !serverChecked) log(ok ? `stěhování: ${SERVER_URL} odpovídá, zkratky od verze 4 se přesunou` : `stěhování: ${SERVER_URL} neodpovídá, zkratky zatím zůstávají tady`);
  serverReady = ok;
  serverChecked = true;
}
if (SERVER_URL && !serverReady) { checkServer(); setInterval(checkServer, 10 * 60 * 1000).unref(); }

// Šetrné vypnutí: při nasazení nové verze pošle Railway SIGTERM. Server už nebere nové požadavky, rozepsané odpovědi
// dopíše a pak skončí (nejvýš za 20 s). Na Railway k tomu patří RAILWAY_DEPLOYMENT_DRAINING_SECONDS=25, jinak ho hned zabije.
let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  log(`${signal}: končím, dopisuju rozepsané odpovědi`);
  const bye = () => stats.flush().catch(() => {}).finally(() => process.exit(0)); // čísla do přehledu se uloží až nakonec
  // po posledním požadavku ještě doběhne ukládání přepisů chatů (učení), nejvýš 15 s
  server.close(() => { Promise.race([learning.drain(), new Promise((ok) => { setTimeout(ok, 15000).unref(); })]).finally(bye); });
  // spojení, která se po dopsání odpovědi uvolní, hned zavřít (jinak by čekala, až je zavře klient)
  server.closeIdleConnections?.();
  setInterval(() => server.closeIdleConnections?.(), 250).unref();
  setTimeout(bye, 20000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Nečinné spojení držet déle než proxy před serverem (Node jinak zavírá po 5 s). Když ho zavře server ve chvíli,
// kdy ho proxy použije pro další požadavek, končí to chybou 502 a zkratka hlásí, že server neodpovídá.
server.keepAliveTimeout = 65000;
server.requestTimeout = 60000; // celý požadavek (i snímek z pomalých dat) musí dorazit do minuty
server.headersTimeout = 20000;
server.listen(PORT, () => {
  const lan = lanAddress();
  const store = phones.kind === 'supabase' ? 'Supabase' : 'soubor data/phones.json (jen na zkoušku)';
  console.log('');
  console.log('  blynkr běží');
  if (!process.env.RAILWAY_ENVIRONMENT) {
    console.log(`  počítač:   http://localhost:${PORT}`);
    if (lan) console.log(`  mobil:     http://${lan}:${PORT}  (stejná wifi)`);
  } else console.log(`  web:       ${APP_URL || RAILWAY_URL || '(adresa z požadavku)'}`);
  console.log(`  mozek:     ${ai.available ? `Claude (${ai.model}, úsilí ${process.env.CODEPSAT_EFFORT || 'low'})` : `vypnutý. ${ai.reason}`}`);
  console.log(`  placení:   ${billing.enabled ? `zapnuté, ${FREE} ${odpovedi(FREE)} zdarma, pak předplatné (Stripe)` : `vypnuté, všechno zdarma (${billing.reason})`}`);
  if (billing.enabled) console.log(`  úložiště:  ${store}`);
  if (billing.enabled) console.log(`  učení:     z přepisů chatů, ${CHAT_DAYS > 0 ? `po ${CHAT_DAYS} dnech se smažou` : 'bez omezení doby'}`);
  console.log(`  přehled:   ${admin.ready ? '/admin' : `vypnutý (CODEPSAT_ADMIN_PASSWORD ${admin.reason === 'short' ? 'musí mít aspoň 12 znaků' : 'není nastavené'})`}`);
  console.log(`  strop:     zdarma ${PER_IP || 'bez limitu'} na IP a ${DAILY_CAP || 'bez limitu'} celkem za den, s předplatným ${PLUS_DAILY || 'bez limitu'} na zkratku`);
  const file = shortcutFile();
  console.log(`  zkratka:   ${SHORTCUT_URL || (file ? `stáhne se soubor ${path.basename(file)} (odkaz z iCloudu chybí: SHORTCUT_ICLOUD_URL)` : 'chybí odkaz z iCloudu (SHORTCUT_ICLOUD_URL) i soubor zkratky v public/')}, nejnovější verze ${LATEST}`);
  if (SERVER_URL) console.log(`  stěhování: zkratky od verze 4 se přesunou na ${SERVER_URL}, jakmile tam server odpoví`);
  if (billing.enabled && !tokens.persistent) console.log('  pozor:     chybí CODEPSAT_SECRET, odkazy na předplatné přestanou platit po restartu');
  if (billing.enabled && phones.kind === 'file' && process.env.RAILWAY_ENVIRONMENT) console.log('  pozor:     bez Supabase se počty odpovědí po každém nasazení vynulují');
  // co ještě chybí nebo je dobré vědět (vidět v logu po každém nasazení)
  const warn = (t) => console.log(`  pozor:     ${t}`);
  if (!ai.available) warn('AI nejde, odpovědi se nebudou psát (viz „mozek“ výš)');
  if (billing.enabled && billing.test) warn('Stripe je v testovacím režimu, platby nejsou skutečné');
  if (billing.enabled) billing.canManage().then((can) => { if (!can && !billing.portalUrl) warn('ve Stripu není portál zákazníka: předplatné si lidé sami nezruší (Settings → Billing → Customer portal)'); }).catch(() => {});
  if (!admin.ready) warn('bez CODEPSAT_ADMIN_PASSWORD (aspoň 12 znaků) není přehled /admin');
  if (process.env.RAILWAY_ENVIRONMENT && !(Number(process.env.RAILWAY_DEPLOYMENT_DRAINING_SECONDS) >= 15)) warn('při nasazení se rozepsané odpovědi utnou: nastav RAILWAY_DEPLOYMENT_DRAINING_SECONDS=25');
  if (process.env.CODEPSAT_WARM === '0') console.log('  info:      zahřívání paměti vypnuté (CODEPSAT_WARM=0), první odpověď po pauze je pomalejší');
  console.log('');
});
