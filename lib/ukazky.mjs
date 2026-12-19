// Vzorové chaty s odpovědí (ukazky.txt). Model z nich pozná tón líp než z pravidel: krátce, věcně k poslední zprávě a bez vymýšlení.
import fs from 'node:fs';

const lines = fs.readFileSync(new URL('./ukazky.txt', import.meta.url), 'utf8').split('\n');

/** Ukázky z jednoho oddílu: [{ messages: [{ from, text }], reply }] */
export function examples(section) {
  const out = [];
  let on = false;
  for (const line of lines) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (line.startsWith('[')) { on = line.trim() === `[${section}]`; continue; }
    if (!on) continue;
    const cut = line.lastIndexOf(' → ');
    out.push({
      messages: line.slice(0, cut).split(' / ').map((m) => ({ from: m.startsWith('m ') ? 'me' : 'them', text: m.slice(2) })),
      reply: line.slice(cut + 3),
    });
  }
  return out;
}

export const samples = (section, me, them) => examples(section)
  .map(({ messages, reply }) => `- ${messages.map((m) => `${m.from === 'me' ? me : them}: ${m.text}`).join(' | ')} → ${reply}`).join('\n');
