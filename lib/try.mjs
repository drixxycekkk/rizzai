// Vyzkoušení na úvodní stránce: člověk napíše jednu zprávu po svém a codepsat za něj odepíše na další (scény v public/ukazky.js).
// Píše to Claude. Když zrovna nejde nebo je vyčerpaný strop, pošle se připravená odpověď převedená do jeho stylu
// a stránka u ní napíše, že je to ukázka. Nic z toho se neukládá.
import { fit } from './fit.mjs';
import { SCENES, sceneOf } from '../public/ukazky.js';

export const TRY_MAX = 160;
export const tryText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, TRY_MAX);

const plain = (t) => t.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
const SAD = /roz(?:esel|esla|esli|chod)|umrel|zemrel|nemocnic|pohreb|smutn|nic moc|je mi (?:blbe|spatne|zle|hrozne)|brec/;

/** Připravená odpověď ve stylu jeho zprávy: písmena, háčky, tečka a smích na konci. */
export function readyReply(text, tone, scene) {
  const { ready, mail } = SCENES[sceneOf(scene)];
  let out = (SAD.test(plain(text)) && (ready.sad || ready.auto)) || ready[tone] || ready.auto; // na smutnou zprávu žádný vtip
  if (mail) return /^ahoj/i.test(text) ? fit(out.replace('Dobrý den', 'Ahoj').replace('Vám hodí', 'ti hodí').replace('navrhujete', 'navrhuješ').replace('Děkuji', 'Díky').replace(' a přeji hezký den', ' a měj se'), [text]) : fit(out, [text]);
  const laugh = text.match(/(?:^|\s)(x+d+|:d+|:\)+|;\)|haha+h?|lol|\p{Extended_Pictographic}\uFE0F?)[\s.!]*$/iu)?.[1];
  if (laugh && !out.endsWith('?')) out = `${out.replace(/\.$/, '')} ${laugh}`;
  if (/^\p{Ll}/u.test(text)) out = out.replace(/(^|[.?!] )(\p{Lu})/gu, (_, a, b) => a + b.toLowerCase());
  return fit(out, [text]);
}
