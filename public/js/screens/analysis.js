// Rozbor (zájem, red flagy, iniciativa, postřehy), kartička na story a vlákno konverzace.
import { html, el, on, countUp, sleep } from '../core/dom.js';
import { store } from '../core/store.js';
import { nav } from '../core/router.js';
import { getEntry, isUnlocked, themUpper, stamp, g } from '../core/model.js';
import { chromik, faceSVG } from '../ui/chromik.js';
import { icon } from '../ui/icons.js';
import { navBar, meter, say, toggle, bindSwitches, shareOrCopy } from '../ui/parts.js';
import { toast } from '../ui/toast.js';
import { openPaywall } from './paywall.js';
import { demoChip } from '../ui/demo.js';

function ring(v, size = 188) {
  return html`<div class="ring big" style="--v:${v}; width:${size}px; height:${size}px">
    <svg viewBox="0 0 120 120"><circle class="ring-bg" cx="60" cy="60" r="52"/><circle class="ring-fg" cx="60" cy="60" r="52" pathLength="100"/></svg>
    <div class="ring-in"><b class="num" data-count="${v}">0 %</b><span class="label">zájem</span></div>
  </div>`;
}

async function reveal(node, delay) {
  await sleep(delay);
  node.querySelectorAll('.ring').forEach((r) => r.classList.add('go'));
  node.querySelectorAll('[data-count]').forEach((n) => countUp(n, Number(n.dataset.count), { suffix: ' %', duration: 1300 }));
  node.querySelectorAll('.meter').forEach((m) => m.classList.add('go'));
  node.querySelectorAll('.split-bar').forEach((m) => m.classList.add('go'));
}

function goReplies(id) {
  const prev = nav.find('results');
  if (prev && prev.params.id === id) nav.popTo('results');
  else nav.push('results', { id });
}

export const analysis = {
  id: 'analysis',
  render(p) {
    const entry = getEntry(p.id);
    if (!entry) return html`<section class="screen">${navBar({ title: 'Rozbor' })}<div class="empty"><p class="lead">Tenhle rozbor už neexistuje.</p></div></section>`;
    const r = entry.result;
    const a = r.analysis;
    const unlocked = isUnlocked(entry);
    const s = store.get();
    const who = themUpper(entry);
    return html`<section class="screen ana">
      ${navBar({ left: 'back', title: 'Rozbor', right: html`<button type="button" class="nav-btn icon-only" data-act="story" aria-label="Sdílet jako story">${icon.share()}</button>` })}
      <div class="scroll has-dock">
        <div class="ana-hero">
          ${ring(a.interest)}
          <div class="badge-row"><span class="badge"><span class="dot"></span>${r.platform} · ${who}</span>${demoChip(entry)}</div>
          <h1 class="display h-md center ana-verdict">${a.verdict}</h1>
        </div>
        ${unlocked ? html`
          <div class="wrap ana-grid">
            <div class="card metric rise" style="--i:0">
              <span class="label">Red flagy</span>
              <b class="num m-big" data-count="${a.redFlags}">0 %</b>
              ${meter(a.redFlags, a.redFlags >= 40 ? 'warn' : '')}
            </div>
            <div class="card metric rise" style="--i:1">
              <span class="label">Odpovídá za</span>
              <b class="m-big">${a.responseTime}</b>
              <span class="small">${/MIN/.test(a.responseTime) && parseInt(a.responseTime, 10) <= 10 ? 'Rychle. Dobrý znak.' : /H/.test(a.responseTime) ? 'Dává si na čas.' : 'Normální tempo.'}</span>
            </div>
          </div>
          <div class="card mx split rise" style="--i:2">
            <div class="split-top"><span class="label">Kdo víc píše</span><span class="small">${a.initiative.me > 65 ? 'Táhneš to ty.' : a.initiative.me < 45 ? `Víc se snaží ${who.toLowerCase()}.` : 'Vyrovnané.'}</span></div>
            <div class="split-bar" style="--me:${a.initiative.me}"><i class="me"></i><i class="them"></i></div>
            <div class="split-legend"><span><b class="num">${a.initiative.me} %</b> ty</span><span>${who.toLowerCase()} <b class="num">${a.initiative.them} %</b></span></div>
          </div>
          <span class="label section-label">Čeho si všímám</span>
          <ol class="card list mx insights">
            ${a.insights.map((t, i) => html`<li class="row tall rise" style="--i:${i + 3}"><span class="ins-n">${i + 1}</span><span class="grow">${t}</span></li>`)}
          </ol>
          ${s.settings.chromik && (r.chromik?.line || r.chromik?.tip) ? html`<div class="wrap ana-say">${say(r.chromik.mood, html`${r.chromik.line}${r.chromik.tip ? html`<span class="say-tip"><b>Tip:</b> ${r.chromik.tip}</span>` : ''}`, { size: 48 })}</div>` : ''}
        ` : html`
          <div class="locked-ana">
            <div class="ghost-grid" aria-hidden="true">
              <div class="card metric"><span class="label">Red flagy</span><span class="skel" style="width:60%;height:26px"></span><span class="skel"></span></div>
              <div class="card metric"><span class="label">Odpovídá za</span><span class="skel" style="width:50%;height:26px"></span><span class="skel" style="width:70%"></span></div>
              <div class="card metric wide"><span class="label">Kdo víc píše</span><span class="skel" style="height:14px"></span></div>
              <div class="card metric wide"><span class="label">Čeho si všímám</span><span class="skel"></span><span class="skel" style="width:80%"></span><span class="skel" style="width:65%"></span></div>
            </div>
            <div class="card lock-over">
              ${chromik('sibal', { size: 52 })}
              <b class="display h-xs">Zbytek je v Plus</b>
              <p class="small">Red flagy, kdo víc píše, rychlost odpovědí a co dělat dál.</p>
              <button type="button" class="btn sm" data-act="unlock">${icon.lock('')}<span class="btn-label">Odemknout rozbor</span></button>
            </div>
          </div>`}
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="replies"><span class="btn-label">${entry.mode === 'opener' ? 'Ukázat zprávy' : 'Co odepsat'}</span></button>
        <button type="button" class="btn glass sm" data-act="story">${icon.share()}<span class="btn-label">Sdílet jako story</span></button>
      </div>
    </section>`;
  },
  mount(node, p) {
    if (!getEntry(p.id)) return null;
    reveal(node, p.fresh ? 260 : 120);
    return on(node, 'click', '[data-act]', (e, b) => {
      const act = b.dataset.act;
      if (act === 'replies') goReplies(p.id);
      if (act === 'story') nav.push('story', { id: p.id });
      if (act === 'unlock') openPaywall({ reason: 'analysis' });
    });
  },
  resume(node, p) {
    // po koupi Plus překreslíme, ať se rozbor odemkne
    const entry = getEntry(p.id);
    if (!entry || !node.querySelector('.locked-ana') || !isUnlocked(entry)) return;
    const fresh = el(analysis.render(p));
    node.querySelector('.scroll').replaceWith(fresh.querySelector('.scroll'));
    reveal(node, 450);
  },
};

// ---------- Story (9:16 obrázek) ----------
function chromikSVG(mood) {
  const defs = document.querySelector('.svg-defs defs')?.innerHTML || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="600" height="600"><defs>${defs}</defs><circle cx="60" cy="60" r="58" fill="url(#cp-chrome)"/><g clip-path="url(#cp-clip)"><ellipse cx="60" cy="76" rx="74" ry="8" fill="url(#cp-band)" transform="rotate(-14 60 76)"/><ellipse cx="37" cy="30" rx="21" ry="12" fill="url(#cp-spec)" transform="rotate(-30 37 30)"/></g><circle cx="60" cy="60" r="57.3" fill="none" stroke="url(#cp-rim)" stroke-width="1.4"/><g fill="#0B0C0E" stroke-linecap="round">${faceSVG(mood)}</g></svg>`;
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function wrapLines(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach((w) => {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  });
  if (line) lines.push(line);
  return lines;
}

async function drawStory(canvas, entry, { anonymous }) {
  const W = 1080;
  const H = 1920;
  const M = 90;
  const ctx = canvas.getContext('2d');
  const r = entry.result;
  const a = r.analysis;
  const unlocked = isUnlocked(entry);
  const D = 'Archivo, "Arial Black", sans-serif';
  const T = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  try {
    await Promise.all([document.fonts.load('800 expanded 100px Archivo'), document.fonts.load('700 expanded 40px Archivo')]);
  } catch { /* systémové písmo */ }
  // `ctx.font` resetuje šířku písma, proto ji píšeme přímo do zkratky
  const font = (w, px, track = 0, wide = true) => {
    ctx.font = `${w} ${wide ? 'expanded ' : ''}${px}px ${wide ? D : T}`;
    ctx.letterSpacing = `${track}px`;
  };
  const fit = (text, w, max, min, weight, track = 0) => {
    let px = max;
    font(weight, px, track);
    while (px > min && ctx.measureText(text).width > w) { px -= 2; font(weight, px, track); }
    return px;
  };

  ctx.clearRect(0, 0, W, H);
  // pozadí: chrom + ledová záře
  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H);
  bg.addColorStop(0, '#EEF0F3'); bg.addColorStop(0.38, '#C7CCD3'); bg.addColorStop(0.56, '#F6F7F9'); bg.addColorStop(0.82, '#B4BAC3'); bg.addColorStop(1, '#DADDE2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.82, H * 0.14, 0, W * 0.82, H * 0.14, W * 0.9);
  glow.addColorStop(0, 'rgba(79,195,247,0.55)'); glow.addColorStop(1, 'rgba(79,195,247,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const glow2 = ctx.createRadialGradient(W * 0.1, H * 0.9, 0, W * 0.1, H * 0.9, W * 0.8);
  glow2.addColorStop(0, 'rgba(79,195,247,0.35)'); glow2.addColorStop(1, 'rgba(79,195,247,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // hlavička
  ctx.fillStyle = '#0B0C0E';
  font(800, 40, 12);
  ctx.fillText('CODEPSAT', M, 168);
  ctx.fillStyle = '#3E434B';
  font(700, 24, 5);
  ctx.fillText(`ROZBOR CHATU · ${String(r.platform || 'CHAT').toUpperCase()}`, M, 218);

  // Chromík vpravo nahoře
  try {
    const url = URL.createObjectURL(new Blob([chromikSVG(r.chromik?.mood || 'klid')], { type: 'image/svg+xml' }));
    const img = await loadImg(url);
    ctx.save();
    ctx.shadowColor = 'rgba(43,47,54,0.32)';
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 36;
    ctx.drawImage(img, W - M - 236, 84, 236, 236);
    ctx.restore();
    URL.revokeObjectURL(url);
  } catch { /* bez Chromíka */ }

  // připravíme bloky, ať se dají vystředit
  const verdict = String(a.verdict || '').toUpperCase();
  let vPx = 88;
  let vLines = [];
  for (const px of [88, 78, 68, 60]) {
    vPx = px;
    font(800, px, -1);
    vLines = wrapLines(ctx, verdict, W - M * 2);
    if (vLines.length <= 3) break;
  }
  vLines = vLines.slice(0, 4);
  const vLead = Math.round(vPx * 1.06);

  const showMsg = !anonymous && r.lastMessage && entry.mode !== 'opener';
  let mLines = [];
  if (showMsg) {
    font(500, 44, 0, false);
    mLines = wrapLines(ctx, r.lastMessage, W - M * 2 - 90).slice(0, 3);
  }

  const hInterest = 34 + 40 + 230;
  const hBar = 26;
  const hVerdict = vLines.length * vLead;
  const hStats = unlocked ? 200 : 0;
  const hMsg = showMsg ? 24 + 26 + 44 + mLines.length * 58 : 0;
  const gaps = 64 + 76 + (unlocked ? 64 : 0) + (showMsg ? 72 : 0);
  const total = hInterest + hBar + hVerdict + hStats + hMsg + gaps;
  const top = 380;
  const bottom = H - 300;
  let y = top + Math.max(0, (bottom - top - total) * 0.42);

  // zájem
  ctx.fillStyle = '#3E434B';
  font(700, 30, 6);
  ctx.fillText('ZÁJEM', M, y + 30);
  y += 34 + 40;
  ctx.fillStyle = '#0B0C0E';
  font(800, 300, -14);
  ctx.fillText(`${a.interest}`, M - 12, y + 216);
  const numW = ctx.measureText(`${a.interest}`).width;
  font(800, 110, 0);
  ctx.fillText('%', M - 12 + numW + 16, y + 216);
  y += 230 + 64;

  // pruh zájmu
  ctx.fillStyle = 'rgba(11,12,14,0.1)';
  ctx.beginPath(); ctx.roundRect(M, y, W - M * 2, hBar, 13); ctx.fill();
  const lg = ctx.createLinearGradient(M, 0, W - M, 0);
  lg.addColorStop(0, '#8FD9FA'); lg.addColorStop(1, '#1B9BD4');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.roundRect(M, y, Math.max(hBar, (W - M * 2) * (a.interest / 100)), hBar, 13); ctx.fill();
  y += hBar + 76;

  // verdikt
  ctx.fillStyle = '#0B0C0E';
  font(800, vPx, -1);
  vLines.forEach((l, i) => ctx.fillText(l, M, y + Math.round(vPx * 0.74) + i * vLead));
  y += hVerdict;

  // čísla
  if (unlocked) {
    y += 64;
    const stats = [['RED FLAGY', `${a.redFlags} %`], ['ODPOVÍDÁ', String(a.responseTime || '?')], ['PÍŠEŠ', `${a.initiative.me} %`]];
    const gap = 20;
    const cw = (W - M * 2 - gap * 2) / 3;
    stats.forEach(([lab, val], i) => {
      const x = M + i * (cw + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.beginPath(); ctx.roundRect(x, y, cw, 200, 40); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#3E434B';
      fit(lab, cw - 64, 22, 16, 700, 3);
      ctx.fillText(lab, x + 32, y + 64);
      ctx.fillStyle = '#0B0C0E';
      fit(val, cw - 64, 64, 34, 800, -1);
      ctx.fillText(val, x + 32, y + 156);
    });
    y += 200;
  }

  // poslední zpráva
  if (showMsg) {
    y += 72;
    ctx.fillStyle = '#3E434B';
    font(700, 22, 5);
    ctx.fillText(r.them === 'on' ? 'NAPSAL' : 'NAPSALA', M, y + 22);
    y += 24 + 26;
    font(500, 44, 0, false);
    const bh = 44 + mLines.length * 58;
    const bw = Math.min(W - M * 2, Math.max(...mLines.map((l) => ctx.measureText(l).width)) + 84);
    ctx.save();
    ctx.shadowColor = 'rgba(43,47,54,0.12)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.roundRect(M, y, bw, bh, [44, 44, 44, 14]); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#0B0C0E';
    mLines.forEach((l, i) => ctx.fillText(l, M + 42, y + 68 + i * 58));
  }

  // patička
  ctx.fillStyle = '#0B0C0E';
  ctx.beginPath(); ctx.roundRect(M, H - 230, W - M * 2, 120, 60); ctx.fill();
  ctx.fillStyle = '#F6F7F9';
  ctx.textAlign = 'center';
  fit('ZJISTI TO TAKY NA CODEPSAT', W - M * 2 - 120, 32, 22, 700, 6);
  ctx.fillText('ZJISTI TO TAKY NA CODEPSAT', W / 2, H - 158);
  ctx.textAlign = 'left';
  ctx.letterSpacing = '0px';
}

export const story = {
  id: 'story',
  presentation: 'modal',
  render() {
    return html`<section class="screen story">
      ${navBar({ left: 'close', title: 'Story' })}
      <div class="story-stage"><canvas class="story-canvas" width="1080" height="1920" aria-label="Náhled story"></canvas></div>
      <div class="card list mx story-opts">
        <div class="row" data-row-switch><span class="grow">Bez zprávy<span class="sub">Na obrázku nebude text z chatu.</span></span>${toggle('anon', false, 'Bez zprávy')}</div>
      </div>
      <div class="dock">
        <button type="button" class="btn" data-act="share">${icon.share()}<span class="btn-label">Sdílet</span></button>
        <button type="button" class="btn glass sm" data-act="save">${icon.download()}<span class="btn-label">Uložit obrázek</span></button>
      </div>
    </section>`;
  },
  mount(node, p) {
    const entry = getEntry(p.id);
    if (!entry) return null;
    const canvas = node.querySelector('canvas');
    let anonymous = false;
    const paint = () => drawStory(canvas, entry, { anonymous });
    paint();
    const blob = () => new Promise((res) => canvas.toBlob(res, 'image/png'));
    const name = `codepsat-rozbor-${entry.result.analysis.interest}.png`;
    const offSw = bindSwitches(node, (n, v) => { anonymous = v; paint(); });
    const offClick = on(node, 'click', '[data-act]', async (e, b) => {
      const act = b.dataset.act;
      if (act === 'save') {
        const bl = await blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(bl);
        a.download = name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast('Obrázek uložen');
      }
      if (act === 'share') {
        const bl = await blob();
        const file = new File([bl], name, { type: 'image/png' });
        const res = await shareOrCopy({ title: 'Můj rozbor z codepsat', text: `Zájem ${entry.result.analysis.interest} %. ${entry.result.analysis.verdict}`, files: [file] });
        if (res === 'copied') toast('Text zkopírován, obrázek si ulož', { kind: 'plain', ms: 2400 });
      }
    });
    return () => { offSw(); offClick(); };
  },
};

// ---------- Vlákno ----------
function sparkline(points) {
  const W = 300; const H = 96; const pad = 14;
  const n = points.length;
  const xs = points.map((_, i) => (n === 1 ? W / 2 : pad + (i * (W - pad * 2)) / (n - 1)));
  // osa podle dat (ne 0–100), ať je vidět i změna o pár procent
  let lo = Math.max(0, Math.min(...points) - 12);
  let hi = Math.min(100, Math.max(...points) + 12);
  if (hi - lo < 30) { const mid = (hi + lo) / 2; lo = Math.max(0, mid - 15); hi = Math.min(100, lo + 30); lo = hi - 30; }
  const ys = points.map((v) => H - pad - ((v - lo) / (hi - lo)) * (H - pad * 2));
  const d = xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
  const area = `${d} L${xs[n - 1].toFixed(1)} ${H} L${xs[0].toFixed(1)} ${H} Z`;
  return html`<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="spk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4FC3F7" stop-opacity="0.45"/><stop offset="1" stop-color="#4FC3F7" stop-opacity="0"/></linearGradient></defs>
    <path class="spark-area" d="${area}" fill="url(#spk)"/>
    <path class="spark-line" d="${d}" pathLength="100"/>
    ${xs.map((x, i) => html`<circle class="spark-dot${i === n - 1 ? ' last' : ''}" cx="${x.toFixed(1)}" cy="${ys[i].toFixed(1)}" r="${i === n - 1 ? 6 : 4}"/>`)}
  </svg>`;
}

export const thread = {
  id: 'thread',
  render(p) {
    const entry = getEntry(p.id);
    if (!entry) return html`<section class="screen">${navBar({ title: 'Vlákno' })}<div class="empty"><p class="lead">Tohle vlákno už neexistuje.</p></div></section>`;
    const r = entry.result;
    const rounds = entry.rounds || [];
    const prev = rounds[rounds.length - 1];
    const now = r.analysis.interest;
    const was = prev?.interest ?? now;
    const delta = now - was;
    const pts = [...rounds.map((x) => x.interest), now];
    const s = store.get();
    return html`<section class="screen thr">
      ${navBar({ left: 'back', title: 'Vlákno' })}
      <div class="scroll has-dock">
        <div class="thr-hero">
          <span class="label">Zájem</span>
          <div class="delta"><span class="from num">${was} %</span><span class="arrow">${icon.arrowUR()}</span><b class="to num" data-count="${now}">${was} %</b></div>
          <div class="badge-row"><span class="badge ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : '−'}${Math.abs(delta)} %${delta >= 8 ? ' · roste' : delta <= -8 ? ' · klesá' : ''}</span>${demoChip(entry)}</div>
          <h1 class="display h-sm center">${r.analysis.verdict}</h1>
        </div>
        <div class="card mx spark-card">
          ${sparkline(pts)}
          <div class="spark-legend">${pts.map((v, i) => html`<span>${i + 1}. kolo <b class="num">${v} %</b></span>`)}</div>
        </div>
        <span class="label section-label">Jak to šlo</span>
        <div class="card mx timeline">
          ${prev ? html`
            <div class="chat-bubble in">${prev.lastMessage}</div>
            ${prev.sent ? html`<span class="chat-meta">${prev.sentAt ? stamp(prev.sentAt) : ''} · ${g('poslal', 'poslala')} jsi</span><div class="chat-bubble out">${prev.sent}</div>` : ''}
            <span class="chat-meta">Teď · ${r.them === 'on' ? 'odepsal' : 'odepsala'}</span>` : ''}
          ${(r.messages || []).filter((m) => m.from === 'them').slice(-2).map((m) => html`<div class="chat-bubble in new">${m.text}</div>`)}
        </div>
        ${s.settings.chromik ? html`<div class="wrap ana-say">${say(r.chromik.mood, html`${r.chromik.line}${r.chromik.tip ? html`<span class="say-tip"><b>Tip:</b> ${r.chromik.tip}</span>` : ''}`, { size: 48 })}</div>` : ''}
        ${r.next ? html`<div class="card soft next-card mx"><span class="label">Další krok</span><p>${r.next}</p></div>` : ''}
      </div>
      <div class="dock"><button type="button" class="btn" data-act="replies"><span class="btn-label">Co odepsat teď</span></button></div>
    </section>`;
  },
  mount(node, p) {
    const entry = getEntry(p.id);
    if (!entry) return null;
    setTimeout(() => {
      node.querySelector('.spark')?.classList.add('go');
      const to = node.querySelector('[data-count]');
      const prev = entry.rounds?.[entry.rounds.length - 1];
      if (to) countUp(to, Number(to.dataset.count), { from: prev?.interest ?? 0, suffix: ' %', duration: 1200 });
    }, 300);
    return on(node, 'click', '[data-act="replies"]', () => nav.push('results', { id: p.id }));
  },
};
