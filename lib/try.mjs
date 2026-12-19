// Vyzkoušení na úvodní stránce: člověk napíše Saše jednu zprávu po svém a codepsat za něj odepíše na další.
// Píše to Claude. Když zrovna nejde nebo je vyčerpaný strop, pošle se připravená odpověď převedená do jeho stylu
// a stránka u ní napíše, že je to ukázka. Nic z toho se neukládá.
import { fit } from './fit.mjs';

export const TRY_MAX = 160;
export const tryText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, TRY_MAX);

const READY = {
  auto: 'Zatím nic, ale jestli máš tip, nechám se přemluvit.',
  flirt: 'Zatím mám volno. Čekám, jestli mě někam nevezmeš.',
  humor: 'V plánu mám gauč, ale ten počká.',
  short: 'Zatím nic, a ty?',
  warm: 'Zatím nic, ale s tebou klidně něco vymyslím.',
};

/** Připravená odpověď ve stylu jeho zprávy: písmena, háčky, tečka a smích na konci. */
export function readyReply(text, tone) {
  let out = READY[tone] || READY.auto;
  const laugh = text.match(/(?:^|\s)(x+d+|:d+|:\)+|;\)|haha+h?|lol|\p{Extended_Pictographic}\uFE0F?)[\s.!]*$/iu)?.[1];
  if (laugh && !out.endsWith('?')) out = `${out.replace(/\.$/, '')} ${laugh}`;
  if (/^\p{Ll}/u.test(text)) out = out.replace(/(^|[.?!] )(\p{Lu})/gu, (_, a, b) => a + b.toLowerCase());
  return fit(out, [text]);
}
