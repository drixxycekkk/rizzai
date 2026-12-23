// Paměť na rozjetý chat: na snímku je jen posledních pár zpráv, tady se k nim přidá, co z obrazovky mezitím odjelo.
import { similarity, isMark } from './learning.mjs';

export const TALK_KEEP = 40; // kolik zpráv jednoho chatu si server pamatuje
const same = (a, b) => a.from === b.from && ((isMark(a.text) && isMark(b.text)) || similarity(a.text, b.text, { start: true }) >= 0.8);

/** Spojí starší zprávy s novým snímkem stejného chatu. Když na sebe nenavazují, platí jen nový snímek. */
export function joinTalk(old, now) {
  if (!old?.length || !now?.length) return (now?.length ? now : old || []).slice(-TALK_KEEP);
  for (let from = 0; from < old.length; from += 1) {
    for (let skip = 0; skip <= Math.min(2, now.length - 1); skip += 1) { // zpráva úplně nahoře bývá useknutá
      const rest = old.length - from;
      const n = Math.min(rest, now.length - skip);
      let hits = 0;
      for (let k = 0; k < n; k += 1) if (same(old[from + k], now[skip + k])) hits += 1;
      if (hits < Math.ceil(n * 0.7) || (hits === 1 && old[from].text.length < 12)) continue;
      return (n < rest ? old : [...old.slice(0, from), ...now.slice(skip)]).slice(-TALK_KEEP);
    }
  }
  return now.slice(-TALK_KEEP);
}
