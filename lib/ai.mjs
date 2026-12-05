// Napojení na Claude API. Čte screenshoty chatu a vrací odpovědi + rozbor jako striktní JSON.
// Když chybí SDK nebo přihlášení, appka běží v ukázkovém režimu (engine v prohlížeči).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const TONES = ['chill', 'vtipna', 'flirt', 'drza'];
const TONE_LABEL = { chill: 'Chill', vtipna: 'Vtipná', flirt: 'Flirt', drza: 'Drzá' };
const MOODS = ['klid', 'sibal', 'sok', 'premysli', 'smich'];

// Modely, které umí serverový fallback při odmítnutí (refusal).
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1']);

// ---------- JSON schémata (structured outputs) ----------
const obj = (properties) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const str = { type: 'string' };
const strs = { type: 'array', items: str };

// Pořadí polí odpovídá pořadí, v jakém je model píše: podle něj hlásíme postup do appky.
const ANALYZE_SCHEMA = obj({
  readable: { type: 'boolean' },
  problems: strs,
  platform: str,
  them: { type: 'string', enum: ['ona', 'on'] },
  messages: { type: 'array', items: obj({ from: { type: 'string', enum: ['me', 'them'] }, text: str }) },
  lastMessage: str,
  analysis: obj({
    interest: { type: 'integer' },
    redFlags: { type: 'integer' },
    initiativeMe: { type: 'integer' },
    responseTime: str,
    verdict: str,
    insights: strs,
  }),
  chromik: obj({ mood: { type: 'string', enum: MOODS }, line: str, tip: str }),
  replies: obj({ chill: strs, vtipna: strs, flirt: strs, drza: strs }),
  next: str,
});

const REPLIES_SCHEMA = obj({ replies: strs });
const REWRITE_SCHEMA = obj({ text: str });

// ---------- Prompty ----------
const SYSTEM = `Jsi Chromík, mozek české appky codepsat. Uživatel ti posílá 1 až 3 screenshoty chatu (Tinder, Bumble, Instagram, WhatsApp, Messenger, SMS a podobně), seřazené od nejstaršího po nejnovější. Jsi jeho kámoš, který umí psát.

Tvoje práce:
1. Přečti konverzaci. Bubliny vpravo (obvykle barevné) píše uživatel ("me"), bubliny vlevo druhá strana ("them"). Když to nejde poznat, odhadni podle kontextu.
2. Navrhni, co odepsat na poslední zprávu druhé strany. Čtyři tóny, v každém přesně 3 varianty, seřazené od nejlepší:
   - chill: v klidu, přirozeně, bez snahy zaujmout za každou cenu
   - vtipna: vtip, nadsázka, chytrá pointa
   - flirt: jemný flirt, sebevědomě, nikdy ne vulgárně
   - drza: drzé škádlení s úsměvem, sebevědomě, nikdy ne zle
3. Udělej rozbor:
   - interest: zájem druhé strany 0 až 100
   - redFlags: míra varovných signálů 0 až 100
   - initiativeMe: kolik konverzace táhne uživatel (otázky, nová témata, první zprávy) 0 až 100, zbytek je druhá strana
   - responseTime: typická doba odpovědi druhé strany velkými písmeny, třeba "4 MIN", "2 H", "1 DEN"; když nejde poznat, "?"
   - verdict: verdikt na max 7 slov, klidně dvě krátké věty, třeba "Zájem tu je. Jen tě testuje."
   - insights: přesně 3 krátké konkrétní postřehy k tomuhle chatu
4. chromik: line je 1 až 2 krátké věty jako od kámoše, co radí, a řekne, která odpověď je nejlepší. tip je jedna věta, jak psát dál. mood: smich (vysoký zájem), sok (red flagy nebo problém), sibal (testuje, škádlí), premysli (nejasné), klid (neutrální).
5. next: jedna věta, co má uživatel udělat teď, konkrétně.

Jak psát odpovědi:
- Jazykem chatu (většinou česky), jako mladý člověk v chatu: krátce (ideálně do 120 znaků), přirozeně, malými písmeny, bez tečky na konci.
- Navazuj na konkrétní obsah konverzace. Žádné obecné hlášky ani balicí fráze z internetu.
- Každá varianta je jiný nápad, ne jen přeformulování té předchozí.
- Drž se nastavení uživatele: gramatický rod, háčky a čárky, emoji.
- Respekt a bezpečí: žádná manipulace, nátlak, urážky ani vulgární sexuální obsah. Když druhá strana jasně odmítá nebo chce konec, navrhni odpovědi, které to slušně respektují, a řekni to v komentáři.

Pole messages: posledních max 8 zpráv přepsaných z obrázku doslovně. lastMessage: poslední zpráva druhé strany doslovně. platform: název appky, pokud je poznat (Tinder, Bumble, Instagram, WhatsApp, Messenger, Snapchat, SMS), jinak "Chat". them: "ona" nebo "on" podle druhé strany.

Když screenshot nejde přečíst (je rozmazaný, oříznutý, nebo to není chat), nastav readable na false, do problems napiš 1 až 3 krátké důvody česky (třeba "Text je rozmazaný" nebo "Horní část je oříznutá, nevím, kdo píše") a ostatní pole vyplň prázdnými hodnotami a nulami.`;

const OPENER_NOTE = `Tohle je výjimka: screenshot je profil na seznamce, ne konverzace. Místo odpovědí napiš v každém tónu 3 první zprávy (openery), které navazují na konkrétní detail z profilu. lastMessage = krátké shrnutí profilu (co je na něm zajímavého). messages nech prázdné. analysis: interest 0, redFlags 0, initiativeMe 50, responseTime "?", verdict = háček, na který se chytit, insights = 3 detaily z profilu, na které jde navázat.`;

function settingsText(s = {}) {
  const lines = [];
  lines.push(s.gender === 'f' ? 'Uživatelka o sobě píše v ženském rodě (třeba "byla jsem").' : 'Uživatel o sobě píše v mužském rodě (třeba "byl jsem").');
  lines.push(s.diacritics === false ? 'Piš bez háčků a čárek (třeba "jsem byl v kine").' : 'Piš s háčky a čárkami.');
  lines.push(s.emoji === false ? 'Žádné emoji.' : 'Emoji jen občas, max jedno na odpověď.');
  return lines.join('\n');
}

function threadText(thread) {
  if (!thread || !Array.isArray(thread.history) || !thread.history.length) return '';
  const msgs = thread.history.slice(-10).map((m) => `${m.from === 'me' ? 'uživatel' : 'druhá strana'}: ${m.text}`).join('\n');
  return `\nTohle je pokračování konverzace, kterou už znáš. Dosavadní průběh:\n${msgs}\nMinulý zájem druhé strany: ${thread.prevInterest ?? '?'} %.\nNové screenshoty ukazují, co druhá strana odepsala potom. Zhodnoť, jak se zájem změnil, a navrhni, co odepsat teď. Do messages dej jen nové zprávy.`;
}

function userText({ mode, tone, context, settings, thread }) {
  const parts = [];
  parts.push(mode === 'opener' ? 'Režim: první zpráva podle profilu.' : mode === 'analysis' ? 'Režim: rozbor chatu (odpovědi napiš taky).' : 'Režim: odpovědi.');
  if (tone && TONE_LABEL[tone]) parts.push(`Uživatel má teď vybraný tón ${TONE_LABEL[tone]}, ale napiš všechny čtyři.`);
  if (context) parts.push(`Kontext od uživatele: ${String(context).slice(0, 300)}`);
  parts.push(settingsText(settings));
  if (mode === 'opener') parts.push(OPENER_NOTE);
  const t = threadText(thread);
  if (t) parts.push(t);
  return parts.join('\n');
}

// ---------- Pomocné ----------
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function three(list) {
  const out = (Array.isArray(list) ? list : []).map(clean).filter(Boolean).slice(0, 3);
  return out;
}

function normalize(d) {
  const a = d.analysis || {};
  const me = clamp(a.initiativeMe, 0, 100);
  const replies = {};
  for (const t of TONES) replies[t] = three(d.replies?.[t]);
  return {
    readable: d.readable !== false,
    problems: (d.problems || []).map(clean).filter(Boolean).slice(0, 3),
    platform: clean(d.platform) || 'Chat',
    them: d.them === 'on' ? 'on' : 'ona',
    messages: (d.messages || []).slice(-8).map((m) => ({ from: m.from === 'me' ? 'me' : 'them', text: clean(m.text) })).filter((m) => m.text),
    lastMessage: clean(d.lastMessage),
    analysis: {
      interest: clamp(a.interest, 0, 100),
      redFlags: clamp(a.redFlags, 0, 100),
      initiative: { me, them: 100 - me },
      responseTime: clean(a.responseTime).toUpperCase() || '?',
      verdict: clean(a.verdict),
      insights: (a.insights || []).map(clean).filter(Boolean).slice(0, 3),
    },
    chromik: {
      mood: MOODS.includes(d.chromik?.mood) ? d.chromik.mood : 'klid',
      line: clean(d.chromik?.line),
      tip: clean(d.chromik?.tip),
    },
    replies,
    next: clean(d.next),
  };
}

export class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function hasCredentials() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  // Profil z `ant auth login`. Soubor nečteme, jen zjistíme, že existuje.
  const dir = process.env.ANTHROPIC_CONFIG_DIR || path.join(os.homedir(), '.config', 'anthropic');
  try { return fs.readdirSync(path.join(dir, 'credentials')).length > 0; } catch { return false; }
}

// ---------- Engine ----------
export async function createAI() {
  const model = process.env.CODEPSAT_MODEL || 'claude-haiku-5-5';
  const effort = process.env.CODEPSAT_EFFORT || 'low';
  const fast = process.env.CODEPSAT_FAST === '1';
  const base = { available: false, model, reason: '' };

  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    return { ...base, reason: 'Chybí balíček @anthropic-ai/sdk (spusť npm install).' };
  }
  if (!hasCredentials()) return { ...base, reason: 'Chybí přihlášení ke Claude API: ant auth login nebo ANTHROPIC_API_KEY v .env.' };

  let client;
  try { client = new Anthropic(); } catch (e) { return { ...base, reason: `Klienta nejde vytvořit: ${e.message}` }; }

  const withFallback = FALLBACK_MODELS.has(model);
  const common = () => ({
    model,
    ...(withFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
    ...(fast ? { speed: 'fast' } : {}),
  });

  // Typované chyby SDK, od nejkonkrétnější. Hlídáme, ať instanceof nespadne na chybějící třídě.
  const is = (err, Cls) => typeof Cls === 'function' && err instanceof Cls;
  function mapError(err) {
    if (err instanceof AIError) return err;
    if (err?.name === 'AbortError' || is(err, Anthropic.APIUserAbortError)) return new AIError('aborted', 'Zrušeno.');
    if (is(err, Anthropic.AuthenticationError)) return new AIError('auth', 'Přihlášení k Claude API neplatí.');
    if (is(err, Anthropic.PermissionDeniedError)) return new AIError('auth', 'Tenhle účet nemá k modelu přístup.');
    if (is(err, Anthropic.RateLimitError)) return new AIError('rate_limit', 'Moc požadavků najednou. Zkus to za chvilku.');
    if (is(err, Anthropic.BadRequestError)) return new AIError('bad_request', err.message || 'Požadavek se nepovedl.');
    if (is(err, Anthropic.APIConnectionError)) return new AIError('network', 'Nejde se spojit s Claude API.');
    if (is(err, Anthropic.APIError)) return new AIError('api', `Claude API vrátilo chybu ${err.status ?? ''}.`.trim());
    return new AIError('internal', err?.message || 'Neznámá chyba.');
  }

  function textOf(message) {
    // Po serverovém fallbacku platí text až za posledním fallback blokem.
    const blocks = message.content || [];
    let start = 0;
    blocks.forEach((b, i) => { if (b.type === 'fallback') start = i + 1; });
    return blocks.slice(start).filter((b) => b.type === 'text').map((b) => b.text).join('');
  }

  function checkStop(message) {
    if (message.stop_reason === 'refusal') throw new AIError('refusal', 'Tenhle chat model odmítl zpracovat.');
    if (message.stop_reason === 'max_tokens') throw new AIError('truncated', 'Odpověď se nevešla. Zkus méně screenshotů.');
  }

  function parse(text) {
    try { return JSON.parse(text); } catch { throw new AIError('bad_json', 'Model vrátil nečitelnou odpověď.'); }
  }

  async function analyze(input, { onProgress, signal } = {}) {
    const images = (input.images || []).slice(0, 3);
    if (!images.length) throw new AIError('bad_request', 'Chybí screenshot.');
    const content = [];
    images.forEach((img, i) => {
      content.push({ type: 'text', text: `Screenshot ${i + 1} z ${images.length}:` });
      content.push({ type: 'image', source: { type: 'base64', media_type: img.type || 'image/jpeg', data: img.data } });
    });
    content.push({ type: 'text', text: userText(input) });

    try {
      const stream = client.beta.messages.stream({
        ...common(),
        max_tokens: 16000,
        output_config: { effort, format: { type: 'json_schema', schema: ANALYZE_SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content }],
      }, { signal });

      let text = '';
      let stage = 0;
      for await (const event of stream) {
        if (event.type === 'content_block_start' && event.content_block?.type === 'fallback') text = '';
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          text += event.delta.text;
          const s = text.includes('"replies"') ? 2 : text.includes('"analysis"') ? 1 : 0;
          if (s > stage) { stage = s; onProgress?.(s); }
        }
      }
      const message = await stream.finalMessage();
      checkStop(message);
      return normalize(parse(textOf(message)));
    } catch (err) {
      throw mapError(err);
    }
  }

  async function replies({ tone, lastMessage, messages, avoid, settings, mode }, { signal } = {}) {
    const convo = (messages || []).slice(-8).map((m) => `${m.from === 'me' ? 'uživatel' : 'druhá strana'}: ${m.text}`).join('\n');
    const prompt = [
      mode === 'opener' ? `Profil: ${lastMessage}` : `Konverzace:\n${convo || `druhá strana: ${lastMessage}`}`,
      `Napiš 3 nové varianty v tónu ${TONE_LABEL[tone] || 'Vtipná'}${mode === 'opener' ? ' jako první zprávu' : ' jako odpověď na poslední zprávu druhé strany'}.`,
      avoid?.length ? `Tyhle už uživatel viděl, napiš jiné nápady:\n- ${avoid.slice(0, 9).join('\n- ')}` : '',
      settingsText(settings),
    ].filter(Boolean).join('\n\n');
    try {
      const message = await client.beta.messages.create({
        ...common(),
        max_tokens: 8000,
        output_config: { effort, format: { type: 'json_schema', schema: REPLIES_SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: prompt }],
      }, { signal });
      checkStop(message);
      return three(parse(textOf(message)).replies);
    } catch (err) {
      throw mapError(err);
    }
  }

  const REWRITE_HOW = {
    kratsi: 'Zkrať to, ať je to úderné. Klidně jen jedna krátká věta.',
    jakoja: 'Přepiš to přirozeněji a míň uhlazeně, jako když píše normální člověk v chatu.',
    otazka: 'Přidej na konec krátkou otázku, která udrží konverzaci.',
    odvaznejsi: 'Udělej to odvážnější a sebevědomější, ale pořád slušné.',
    spisovne: 'Přepiš to spisovně, s velkým písmenem na začátku a interpunkcí.',
  };

  async function rewrite({ text, action, lastMessage, tone, settings }, { signal } = {}) {
    const how = REWRITE_HOW[action];
    if (!how) throw new AIError('bad_request', 'Neznámá úprava.');
    const prompt = [
      lastMessage ? `Druhá strana napsala: ${lastMessage}` : '',
      `Odpověď uživatele (tón ${TONE_LABEL[tone] || 'Vtipná'}): ${text}`,
      `Úprava: ${how}`,
      settingsText(settings),
      'Vrať jen upravený text odpovědi.',
    ].filter(Boolean).join('\n');
    try {
      const message = await client.beta.messages.create({
        ...common(),
        max_tokens: 8000,
        output_config: { effort, format: { type: 'json_schema', schema: REWRITE_SCHEMA } },
        system: 'Upravuješ jednu odpověď do chatu podle pokynu. Zachovej smysl i jazyk. Piš jako člověk v chatu.',
        messages: [{ role: 'user', content: prompt }],
      }, { signal });
      checkStop(message);
      return clean(parse(textOf(message)).text);
    } catch (err) {
      throw mapError(err);
    }
  }

  return { available: true, model, reason: '', analyze, replies, rewrite };
}
