const A = new URL('../lib/', import.meta.url).href;
const { examples } = await import(A + 'ukazky.mjs'); const { fit, uncommit } = await import(A + 'fit.mjs'); const { REPLY, REPLY_MINE } = await import(A + 'prompt.mjs');
let n = 0, bad = 0;
for (const s of ['moje']) for (const e of examples(s)) {
  n++; const me = e.messages.filter((m) => m.from === 'me').map((m) => m.text), all = [...me, ...e.messages.map((m) => m.text), e.reply].join(' ');
  const lang = /\b(the|im|ur|be my)\b/.test(all) ? 'en' : 'cs';
  const out = fit(uncommit(e.reply), me, [], lang);
  const last = e.messages.at(-1).from; if ((s === 'moje') !== (last === 'me')) if (s !== 'zkouska') { bad++; console.log('ŠPATNÝ ODDÍL', s, e); }
  if (out !== e.reply) { bad++; console.log(`[${s}] ${me.join(' / ')}\n   chci:   ${e.reply}\n   server: ${out}`); }
}
console.log('ukázek', n, 'neshod', bad, '| zadání', REPLY.system.length, 'znaků, druhé kolo', REPLY_MINE.system.length);
