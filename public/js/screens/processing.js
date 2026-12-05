// Zpracování (vějíř screenshotů, skenovací linka, kroky) a obrazovka chyby.
import { html, on, sleep } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { consumeCredit, addEntry, updateEntry, getEntry, uid, isPlus } from '../core/model.js';
import { chromik, setMood } from '../ui/chromik.js';
import { navBar } from '../ui/parts.js';
import { analyze } from '../engine/index.js';
import { friendly } from '../engine/errors.js';
import { cloudOn, refreshMe } from '../core/cloud.js';

const STEPS = {
  replies: ['Čtu screenshot', 'Zjišťuju, jak to myslí', 'Píšu odpovědi'],
  analysis: ['Čtu screenshot', 'Počítám zájem a red flagy', 'Píšu rady a odpovědi'],
  opener: ['Čtu profil', 'Hledám háčky', 'Píšu první zprávy'],
};
const FUN = [
  'Počítám smajlíky…', 'Měřím, jak rychle odpovídá…', 'Hledám skryté signály…', 'Kontroluju red flagy…',
  'Ladím tón…', 'Škrtám trapné věty…', 'Zkouším to říct líp…', 'Čtu mezi řádky…',
];

export const processing = {
  id: 'processing',
  render(p) {
    const job = p.job;
    const steps = STEPS[job.mode] || STEPS.replies;
    const shots = job.images.slice(0, 3);
    return html`<section class="screen proc">
      <div class="proc-stage">
        <div class="fan n${shots.length}">
          ${shots.map((im, i) => html`<div class="fan-card" style="--k:${i - (shots.length - 1) / 2}"><img src="${im.thumb}" alt="">${i === shots.length - 1 ? html`<span class="scan" aria-hidden="true"></span>` : ''}</div>`)}
        </div>
        ${chromik('premysli', { size: 78, float: true, cls: 'proc-ball' })}
      </div>
      <div class="proc-copy">
        <h1 class="display h-md" data-title>${steps[0]}…</h1>
        <ol class="steps">
          ${steps.map((t, i) => html`<li data-step="${i}" class="${i === 0 ? 'active' : ''}"><span class="st-dot" aria-hidden="true"></span><span>${t}</span></li>`)}
        </ol>
        <p class="small fun" data-fun aria-live="polite">${FUN[0]}</p>
      </div>
      <div class="dock"><button type="button" class="btn glass" data-act="cancel"><span class="btn-label">Zrušit</span></button></div>
    </section>`;
  },
  mount(node, p) {
    const job = p.job;
    const steps = STEPS[job.mode] || STEPS.replies;
    const ctrl = new AbortController();
    const title = node.querySelector('[data-title]');
    const fun = node.querySelector('[data-fun]');
    const ball = node.querySelector('.proc-ball');
    let stage = 0;
    let alive = true;
    let funIdx = Math.floor(Math.random() * FUN.length);

    const setStage = (sNew) => {
      if (sNew <= stage && sNew !== 0) return;
      stage = Math.max(stage, sNew);
      node.querySelectorAll('[data-step]').forEach((li) => {
        const i = Number(li.dataset.step);
        li.classList.toggle('done', i < stage);
        li.classList.toggle('active', i === stage);
      });
      title.textContent = `${steps[stage]}…`;
      setMood(ball, ['premysli', 'sibal', 'smich'][stage]);
    };
    const funTimer = setInterval(() => {
      funIdx = (funIdx + 1) % FUN.length;
      fun.classList.remove('rise');
      void fun.offsetWidth;
      fun.textContent = FUN[funIdx];
      fun.classList.add('rise');
    }, 2300);

    const cancel = () => { ctrl.abort(); nav.back(); };
    const offClick = on(node, 'click', '[data-act="cancel"]', cancel);

    (async () => {
      const t0 = performance.now();
      // screenshot, který jde poznat jako nečitelný, ani neposíláme
      const bad = job.images.find((im) => im.problems.length);
      if (bad) {
        await sleep(1100);
        if (!alive) return;
        nav.replace('error', { kind: 'unreadable', problems: bad.problems, thumb: bad.thumb, job });
        return;
      }
      const thread = job.thread ? getEntry(job.thread) : null;
      let res;
      try {
        res = await analyze({
          images: job.images,
          mode: job.mode,
          tone: job.tone,
          context: job.context,
          forceDemo: job.forceDemo,
          thread: thread ? {
            history: [...(thread.result.messages || []), ...(thread.sent ? [{ from: 'me', text: thread.sent.text }] : [])],
            prevInterest: thread.result.analysis?.interest,
            demo: thread.result.demo,
          } : null,
        }, { signal: ctrl.signal, onProgress: (s) => alive && setStage(s) });
      } catch (err) {
        if (!alive || err?.code === 'aborted') return;
        if (cloudOn() && ['limit', 'ip_cap', 'plus_cap'].includes(err?.code)) {
          await refreshMe();
          if (err.code === 'limit') { nav.replace('limit'); return; }
        }
        if (cloudOn() && err?.code === 'auth_required') { nav.replace('login', { after: 'analyze' }); return; }
        nav.replace('error', { kind: 'engine', code: err?.code, message: friendly(err), thumb: job.images[0]?.thumb, job });
        return;
      }
      if (!alive) return;
      if (!res.readable) {
        nav.replace('error', { kind: 'unreadable', problems: res.problems?.length ? res.problems : ['Tohle nevypadá jako chat.'], thumb: job.images[0]?.thumb, job });
        return;
      }
      // dojeď kroky, ať to nebliká
      setStage(2);
      const minTime = 1800 - (performance.now() - t0);
      if (minTime > 0) await sleep(minTime);
      await sleep(350);
      if (!alive) return;

      // v ostrém režimu analýzu odečetl server, jinak se počítá v zařízení
      const credit = res.credit || consumeCredit() || { full: isPlus() };
      if (res.credit) refreshMe();
      const now = new Date().toISOString();
      if (thread) {
        updateEntry(thread.id, (e) => {
          e.rounds = [...(e.rounds || []), {
            at: e.updatedAt || e.createdAt,
            interest: e.result.analysis?.interest ?? 0,
            lastMessage: e.result.lastMessage,
            sent: e.sent?.text || '',
            sentAt: e.sent?.at || null,
          }];
          e.result = res;
          e.engine = res.engine;
          e.sent = null;
          e.seen = {};
          e.edits = {};
          e.selected = { tone: e.tone, index: 0 };
          e.unlocked = e.unlocked || credit.full;
        });
        nav.remove('composer');
        nav.replace('thread', { id: thread.id, fresh: true }, { mode: 'push' });
        return;
      }
      const entry = addEntry({
        id: uid(),
        createdAt: now,
        updatedAt: now,
        mode: job.mode,
        tone: job.tone,
        context: job.context,
        engine: res.engine,
        unlocked: credit.full,
        them: res.them,
        result: res,
        rounds: [],
        seen: {},
        edits: {},
        selected: { tone: job.tone, index: 0 },
        sent: null,
      });
      nav.remove('composer');
      nav.replace(job.mode === 'analysis' ? 'analysis' : 'results', { id: entry.id, fresh: true }, { mode: 'push' });
    })();

    return () => {
      alive = false;
      ctrl.abort();
      clearInterval(funTimer);
      offClick();
    };
  },
};

export const error = {
  id: 'error',
  render(p) {
    const unreadable = p.kind === 'unreadable';
    const s = store.get();
    return html`<section class="screen err">
      ${navBar({ left: 'close', title: '' })}
      <div class="scroll has-dock">
        <div class="err-art">
          ${p.thumb ? html`<div class="err-shot"><img src="${p.thumb}" alt=""><span class="err-bang">!</span></div>` : ''}
          ${chromik('sok', { size: 72, cls: 'err-ball' })}
        </div>
        <div class="page-head center">
          <span class="label">${unreadable ? 'Screenshot' : 'Chyba'}</span>
          <h1 class="display h-lg">${unreadable ? html`Tohle<br>nepřečtu.` : html`Něco se<br>pokazilo.`}</h1>
        </div>
        ${unreadable ? html`
          <ul class="card err-list">${(p.problems || []).map((t) => html`<li><span class="err-x">!</span>${t}</li>`)}</ul>
          <div class="card soft tips">
            <span class="label">Co pomáhá</span>
            <ul>
              <li>Celý chat na výšku, bez oříznutí</li>
              <li>Ostrý screenshot, ne fotka obrazovky</li>
              <li>Ať je vidět, kdo co psal</li>
            </ul>
          </div>`
        : html`<p class="lead center err-msg">${p.message}</p>`}
        <p class="small center">Analýza se ti nepočítá.${s.dev.unlocked && p.code ? ` (${p.code})` : ''}</p>
      </div>
      <div class="dock">
        ${unreadable
          ? html`<button type="button" class="btn" data-act="back"><span class="btn-label">Nahrát jiný screenshot</span></button>`
          : html`<button type="button" class="btn" data-act="retry"><span class="btn-label">Zkusit znovu</span></button>
                 <button type="button" class="btn glass" data-act="demo"><span class="btn-label">Ukázat ukázkový výsledek</span></button>`}
      </div>
    </section>`;
  },
  mount(node, p) {
    return on(node, 'click', '[data-act]', (e, b) => {
      const act = b.dataset.act;
      if (act === 'retry') nav.replace('processing', { job: p.job });
      if (act === 'demo') nav.replace('processing', { job: { ...p.job, forceDemo: true } });
    });
  },
};
