// Jeden vstup pro obrazovky: živá AI, když je k dispozici, jinak ukázkový režim.
import { store } from '../core/store.js';
import * as demo from './demo.js';
import * as remote from './remote.js';
import { applySettings, genderize, localRewrite } from './text.js';
import { EngineError, wait } from './errors.js';

let status = { checked: false, ai: false, model: null, reason: null, offline: false, lan: null, cloud: null };

export async function initEngine() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch('api/status', { signal: ctrl.signal, cache: 'no-store' });
    const j = await r.json();
    status = { checked: true, ai: !!j.ai, model: j.model || null, reason: j.reason || null, offline: false, lan: j.lan || null, cloud: j.cloud || null };
  } catch {
    status = { checked: true, ai: false, model: null, reason: null, offline: true, lan: null, cloud: null };
  } finally {
    clearTimeout(t);
  }
  return status;
}

export function engineMode() {
  if (store.get().dev.engine === 'demo') return 'demo';
  return status.ai ? 'live' : 'demo';
}

export const engineStatus = () => ({ ...status, mode: engineMode() });

const userSettings = () => {
  const s = store.get().settings;
  return { gender: s.gender, diacritics: s.diacritics, emoji: s.emoji };
};

function finalize(r, settings) {
  const G = (x) => genderize(x, settings.gender);
  const a = r.analysis || {};
  const replies = {};
  Object.entries(r.replies || {}).forEach(([k, list]) => { replies[k] = (list || []).map((t) => applySettings(t, settings)); });
  return {
    ...r,
    messages: (r.messages || []).map((m) => ({ ...m, text: G(m.text) })),
    lastMessage: G(r.lastMessage),
    analysis: { ...a, verdict: G(a.verdict), insights: (a.insights || []).map(G) },
    chromik: { ...r.chromik, line: G(r.chromik?.line), tip: G(r.chromik?.tip) },
    next: G(r.next),
    replies,
  };
}

/**
 * Rozbor screenshotů.
 * input: { images, mode, tone, context, thread?: { history, prevInterest, demo }, forceDemo? }
 */
export async function analyze(input, { signal, onProgress } = {}) {
  const s = store.get();
  const settings = userSettings();
  const them = settings.gender === 'f' ? 'on' : 'ona';

  if (s.dev.failNext) {
    store.update((x) => { x.dev.failNext = false; });
    onProgress?.(0);
    await wait(1500, signal);
    return { readable: false, problems: ['Text je rozmazaný', 'Horní část je oříznutá, nevím, kdo píše'], engine: 'demo' };
  }

  const useDemo = input.forceDemo || engineMode() === 'demo';
  let res;
  if (useDemo) {
    res = await demo.analyze({
      mode: input.mode,
      hash: input.images?.[0]?.hash || 0,
      forced: s.dev.scenario !== 'auto' ? s.dev.scenario : null,
      hint: input.thread ? (input.thread.demo || { round: 0 }) : null,
      them,
    }, { signal, onProgress });
  } else {
    res = await remote.analyze({
      images: input.images.map((i) => ({ type: i.type, data: i.data })),
      mode: input.mode,
      tone: input.tone,
      context: input.context || '',
      settings,
      thread: input.thread ? { history: input.thread.history, prevInterest: input.thread.prevInterest } : undefined,
    }, { signal, onProgress });
  }
  if (res.readable === false) return { ...res, engine: useDemo ? 'demo' : 'live' };
  return { ...finalize(res, settings), engine: useDemo ? 'demo' : 'live' };
}

/** Nová trojice odpovědí v daném tónu. */
export async function moreReplies(entry, tone, { signal } = {}) {
  const settings = userSettings();
  const seen = [...(entry.seen?.[tone] || []), ...(entry.result.replies[tone] || [])];
  if (entry.engine === 'demo') {
    const out = await demo.replies({
      tone, demo: entry.result.demo, avoid: seen, seed: seen.length,
      resolve: (t) => applySettings(t, settings),
    }, { signal });
    return out.map((t) => applySettings(t, settings));
  }
  if (engineMode() !== 'live') throw new EngineError('ai_unavailable', 'Živá AI teď neběží.');
  const out = await remote.replies({
    tone, mode: entry.mode, lastMessage: entry.result.lastMessage, messages: entry.result.messages, avoid: seen, settings,
  }, { signal });
  return out.map((t) => applySettings(t, settings));
}

/** Rychlá úprava jedné odpovědi (Kratší, Víc jako já…). */
export async function rewrite({ text, action, entry, tone, seed = 0 }, { signal } = {}) {
  const settings = userSettings();
  const local = async () => {
    await wait(380, signal);
    return applySettings(localRewrite(text, action, seed), settings);
  };
  if (action === 'bezemoji' || entry?.engine === 'demo' || engineMode() !== 'live') return local();
  try {
    const out = await remote.rewrite({ text, action, lastMessage: entry?.result?.lastMessage, tone, settings }, { signal });
    return out ? applySettings(out, settings) : local();
  } catch (err) {
    if (err?.code === 'aborted') throw err;
    return local(); // drobná úprava nesmí spadnout kvůli výpadku
  }
}

export { EngineError };
