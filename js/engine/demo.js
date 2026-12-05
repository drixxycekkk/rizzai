// Ukázkový engine: bez AI, s realistickým časováním. Text obsahuje {kluk|holka}, rod doplní index.js.
import { SCENARIOS, SCENARIO_IDS, replySets } from './content.js';
import { localRewrite } from './text.js';
import { wait } from './errors.js';

const TONES = ['chill', 'vtipna', 'flirt', 'drza'];

export function pickScenario({ mode, hash = 0, forced }) {
  if (mode === 'opener') return 'O';
  if (forced && SCENARIOS[forced] && forced !== 'O') return forced;
  return SCENARIO_IDS[Math.abs(hash) % SCENARIO_IDS.length];
}

function build(id, round, them) {
  const sc = SCENARIOS[id];
  const isFollow = round > 0 && sc.follow;
  const src = isFollow ? sc.follow : sc;
  const replies = {};
  TONES.forEach((t) => { replies[t] = replySets(src.replies[t])[0]; });
  const a = src.analysis;
  // každé další kolo trochu posune zájem, ať graf vlákna žije
  const bump = round > 1 ? Math.min(6, round * 2) : 0;
  return {
    readable: true,
    problems: [],
    platform: sc.platform,
    them,
    messages: isFollow ? [{ from: 'them', text: sc.follow.them }] : sc.messages,
    lastMessage: isFollow ? sc.follow.them : sc.opener ? sc.profile : sc.messages.filter((m) => m.from === 'them').pop()?.text || '',
    analysis: {
      interest: Math.min(97, a.interest + bump),
      redFlags: Math.max(2, a.redFlags - bump),
      initiative: { ...a.initiative },
      responseTime: a.responseTime,
      verdict: a.verdict,
      insights: [...a.insights],
    },
    chromik: { ...src.chromik },
    replies,
    next: src.next,
    demo: { scenario: id, round },
  };
}

/** Analýza. stage 0 = čtení, 1 = rozbor, 2 = psaní odpovědí. */
export async function analyze({ mode, hash, forced, hint, them }, { signal, onProgress } = {}) {
  const round = hint ? (hint.round ?? 0) + 1 : 0;
  const id = hint?.scenario && SCENARIOS[hint.scenario] ? hint.scenario : pickScenario({ mode, hash, forced });
  onProgress?.(0);
  await wait(1250 + Math.random() * 400, signal);
  onProgress?.(1);
  await wait(1300 + Math.random() * 500, signal);
  onProgress?.(2);
  await wait(1100 + Math.random() * 400, signal);
  return build(id, round, them);
}

/** Další sada odpovědí v jednom tónu. avoid = co už uživatel viděl (už s doplněným rodem). */
export async function replies({ tone, demo, avoid = [], resolve = (s) => s, seed = 0 }, { signal } = {}) {
  await wait(800 + Math.random() * 500, signal);
  const sc = SCENARIOS[demo?.scenario] || SCENARIOS.A;
  const src = (demo?.round ?? 0) > 0 && sc.follow ? sc.follow : sc;
  const pool = src.replies[tone] || [];
  const seen = new Set(avoid.map((s) => resolve(s)));
  const fresh = pool.filter((r) => !seen.has(resolve(r)));
  if (fresh.length >= 3) return fresh.slice(0, 3);
  // došly nové nápady: obměníme ty, co už byly
  const actions = ['otazka', 'odvaznejsi', 'jakoja', 'kratsi'];
  const base = [...fresh, ...pool].slice(0, 3);
  return base.map((r, i) => localRewrite(resolve(r), actions[(seed + i) % actions.length], seed + i));
}
