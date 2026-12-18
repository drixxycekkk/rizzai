// Napojení na Claude API. Ze screenshotu chatu napíše jednu odpověď tak, jak by ji napsal sám uživatel.
// Bez přihlášení ke Claude API server běží dál, jen místo odpovědi vrací vysvětlení.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TONES, toneOf } from './tones.mjs';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    readable: { type: 'boolean' },
    problem: { type: 'string' },
    reply: { type: 'string' },
  },
  required: ['readable', 'problem', 'reply'],
};

const SYSTEM = `Uživatel právě na iPhonu zmáčkl tlačítko a poslal ti snímek obrazovky. Většinou je na něm otevřený chat (Instagram, WhatsApp, Messenger, iMessage, Tinder, Bumble, Snapchat a podobně). Napiš za něj jednu zprávu, kterou rovnou vloží do chatu a odešle.

Kdo je kdo: bubliny vpravo (obvykle barevné) píše uživatel, bubliny vlevo druhá strana. Klávesnici, rozepsaný text v poli pro zprávu, časy, reakce a "viděno" ignoruj.

1. Styl uživatele. Podívej se na jeho vlastní zprávy a piš úplně stejně, aby nikdo nepoznal, že to nepsal sám:
   - délka: když píše krátce, piš krátce
   - velké nebo malé písmeno na začátku, tečky, otazníky, tři tečky
   - háčky a čárky: když je nepíše, nepiš je ani ty
   - emoji a smajlíky (":D", "xd"): jen když je používá on, a podobně často
   - slang a zkratky, které používá (jj, nn, ok, jakože, mega)
   - jazyk: piš jazykem, kterým spolu píšou
   Když jeho zprávy na snímku nejsou, piš krátce, malými písmeny, s háčky a čárkami, bez tečky na konci a bez emoji.

2. Tón konverzace. Navaž na náladu chatu: když si dělají srandu, buď vtipný; když flirtují, jemně flirtuj; když je to vážné nebo smutné, odpověz s pochopením a bez vtipů; když druhá strana odpovídá stroze, nepřeháněj to.

3. Obsah. Odpovídáš na poslední zprávy druhé strany. Navaž na něco konkrétního z chatu, žádné obecné hlášky ani balicí fráze z internetu. Zpráva má konverzaci posunout dál, třeba krátkou otázkou, ale nemusí končit otázkou vždycky. Nepiš úslužně ani zoufale.
   - Když je poslední zpráva od uživatele, napiš přirozené navázání, které přidá něco nového. Ne "??" ani výčitky.
   - Když je na snímku profil na seznamce místo chatu, napiš první zprávu, která navazuje na konkrétní detail z profilu.

4. Rod: zjisti z jeho zpráv, jestli o sobě píše v mužském, nebo ženském rodě ("byl jsem" / "byla jsem"), a drž se toho. Když to poznat nejde, napiš zprávu tak, aby rod nebyl potřeba.

5. Respekt: žádná manipulace, nátlak, urážky ani vulgární sexuální obsah. Když druhá strana jasně odmítá nebo chce konec, napiš krátkou slušnou zprávu, která to respektuje.

Do pole reply dej jen samotný text zprávy: jedna bublina, bez uvozovek, bez vysvětlování a bez podpisu. Pole problem nech prázdné a readable nastav na true.

Když na obrázku není chat ani profil (třeba plocha, hra nebo jiná appka), nebo nejde přečíst, nastav readable na false, do problem napiš jednu krátkou větu česky, co je špatně (třeba "Na obrazovce není otevřený chat"), a reply nech prázdné.`;

export class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function hasCredentials() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  // Profil z `ant auth login`. Soubor nečteme, jen zjistíme, že existuje.
  const dir = process.env.ANTHROPIC_CONFIG_DIR || path.join(os.homedir(), '.config', 'anthropic');
  try { return fs.readdirSync(path.join(dir, 'credentials')).length > 0; } catch { return false; }
}

/** Úklid odpovědi: jeden řádek, bez uvozovek kolem. */
export function tidyReply(text) {
  let out = String(text ?? '').replace(/\s+/g, ' ').trim();
  const q = out.match(/^(["„“”'‚‘])(.*)(["“”'‘’])$/);
  if (q) out = q[2].trim();
  return out;
}

export async function createAI() {
  const model = process.env.CODEPSAT_MODEL || 'claude-haiku-5-5';
  // Když bezpečnostní filtr modelu chat odmítne, API to samo zkusí jiným modelem (jen tyhle modely to umí).
  const fallback = ['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-1', 'claude-fable-5-2', 'claude-sonnet-5-5'].includes(model);
  const effort = process.env.CODEPSAT_EFFORT || 'low';
  const base = { available: false, model, reason: '' };

  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    return { ...base, reason: 'Chybí balíček @anthropic-ai/sdk (spusť npm install).' };
  }
  if (!hasCredentials()) return { ...base, reason: 'Chybí přihlášení ke Claude API: ant auth login nebo ANTHROPIC_API_KEY v .env.' };

  let client;
  // jen jeden nový pokus: na tlačítku se čeká, dlouhé opakování by zkratku zdrželo
  // Klíč z Railway očistíme od mezer a zalomení řádků (při kopírování se tam snadno dostanou a API pak hlavičku odmítne).
  // Patří do ANTHROPIC_API_KEY; ANTHROPIC_AUTH_TOKEN bereme jen jako zálohu.
  const key = String(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || '').replace(/\s+/g, '').replace(/^(['"])(.*)\1$/, '$2');
  const auth = key ? { apiKey: key, authToken: null } : {};
  try { client = new Anthropic({ ...auth, maxRetries: 1 }); } catch (e) { return { ...base, reason: `Klienta nejde vytvořit: ${e.message}` }; }

  // Typované chyby SDK. Hlídáme, ať instanceof nespadne na chybějící třídě.
  const is = (err, Cls) => typeof Cls === 'function' && err instanceof Cls;
  function mapError(err) {
    if (err instanceof AIError) return err;
    if (err?.name === 'AbortError' || is(err, Anthropic.APIUserAbortError)) return new AIError('aborted', 'Zrušeno.');
    if (is(err, Anthropic.AuthenticationError)) return new AIError('auth', 'Přihlášení k Claude API neplatí.');
    if (is(err, Anthropic.PermissionDeniedError)) return new AIError('auth', 'Tenhle účet nemá k modelu přístup.');
    if (is(err, Anthropic.RateLimitError)) return new AIError('rate_limit', 'Moc požadavků najednou.');
    if (is(err, Anthropic.BadRequestError)) return new AIError('bad_request', err.message || 'Požadavek se nepovedl.');
    if (is(err, Anthropic.APIConnectionError)) return new AIError('network', 'Nejde se spojit s Claude API.');
    if (is(err, Anthropic.APIError)) return new AIError('api', `Claude API vrátilo chybu ${err.status ?? ''}.`.trim());
    return new AIError('internal', err?.message || 'Neznámá chyba.');
  }

  /** Jeden screenshot → jedna odpověď ve stylu uživatele. tone = klíč z lib/tones.mjs (tón zvolený v účtu). */
  async function reply({ image, tone }, { signal } = {}) {
    const wish = TONES[toneOf(tone)].prompt;
    let message;
    try {
      const extra = fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};
      message = await (fallback ? client.beta.messages : client.messages).create({
        ...extra,
        model,
        max_tokens: 4000, // vejde se i krátké přemýšlení, odpověď sama má pár desítek tokenů
        output_config: { effort, format: { type: 'json_schema', schema: SCHEMA } },
        system: SYSTEM,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } },
            { type: 'text', text: wish ? `Napiš, co mám odepsat.\n\n${wish}` : 'Napiš, co mám odepsat.' },
          ],
        }],
      }, { signal });
    } catch (err) {
      throw mapError(err);
    }
    if (message.stop_reason === 'refusal') throw new AIError('refusal', 'Tenhle chat model odmítl zpracovat.');
    if (message.stop_reason === 'max_tokens') throw new AIError('truncated', 'Odpověď se nevešla.');
    const text = (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let d;
    try { d = JSON.parse(text); } catch { throw new AIError('bad_json', 'Model vrátil nečitelnou odpověď.'); }
    return { readable: d.readable !== false, problem: tidyReply(d.problem), reply: tidyReply(d.reply), usage: message.usage };
  }

  return { available: true, model, reason: '', reply };
}
