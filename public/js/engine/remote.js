// Živá AI přes náš server (/api/*). Analýza se streamuje jako SSE, ať víme, v jaké je fázi.
import { EngineError } from './errors.js';
import { authHeaders } from '../core/cloud.js';

async function post(path, body, signal) {
  let res;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify(body), signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw new EngineError('aborted', 'Zrušeno.');
    throw new EngineError('network', 'Nejde se spojit se serverem.');
  }
  if (!res.ok) {
    let j = {};
    try { j = await res.json(); } catch { /* bez těla */ }
    if (res.status === 413) throw new EngineError('too_large', j.message || 'Moc velké.');
    throw new EngineError(j.code || 'api', j.message || `Server vrátil chybu ${res.status}.`);
  }
  return res;
}

export async function analyze(body, { signal, onProgress } = {}) {
  const res = await post('api/analyze', body, signal);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let result = null;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        let event = 'message';
        let data = '';
        chunk.split('\n').forEach((line) => {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data += line.slice(5).trim();
        });
        if (!data) continue;
        let payload;
        try { payload = JSON.parse(data); } catch { continue; }
        if (event === 'progress') onProgress?.(payload.stage);
        else if (event === 'result') result = payload;
        else if (event === 'error') throw new EngineError(payload.code || 'api', payload.message || 'Chyba serveru.');
      }
    }
  } catch (err) {
    if (err instanceof EngineError) throw err;
    if (err?.name === 'AbortError' || signal?.aborted) throw new EngineError('aborted', 'Zrušeno.');
    throw new EngineError('network', 'Spojení se přerušilo.');
  }
  if (!result) throw new EngineError('network', 'Spojení se přerušilo dřív, než přišel výsledek.');
  return result;
}

export async function replies(body, { signal } = {}) {
  const res = await post('api/replies', body, signal);
  const j = await res.json();
  return j.replies || [];
}

export async function rewrite(body, { signal } = {}) {
  const res = await post('api/rewrite', body, signal);
  const j = await res.json();
  return j.text || '';
}
