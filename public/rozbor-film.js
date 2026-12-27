// Nahrávka obrazovky (nebo pár snímků) → obrázky chatu pro AI, seřazené a bez opakování.
// Všechno se děje v prohlížeči: samotné video telefon neopustí, posílají se jen složené kusy chatu.
//
// Jak to jde: z videa se berou snímky tak, jak jdou za sebou. U každého se zjistí, o kolik se chat proti minulému posunul,
// a z těch nejklidnějších se skládá jeden dlouhý chat. Ten se řeže v mezerách mezi bublinami na kusy vysoké jako obrazovka.

const WIDE = 402; // svislé míry se počítají v bodech iPhonu (šířka obrazovky = 402)
const COLS = 48; // na hledání posunu stačí hrubý obrázek: 48 sloupců, ale každý řádek
const PIECE_W = 800; // šířka kusu v pixelech; menší písmo už AI plete
const PIECE_H = 868; // nejvyšší kus v bodech, asi jedna obrazovka
const PIECE_MIN = 480;
const REST = 290; // tolik chatu zbude i na poslední kus: samotný proužek s hlavičkou by AI vzala, že na něm chat není, a přišlo by se o jméno
const TOP = 0.18; // pás obrazovky, ve kterém určitě není hlavička ani psací pole
const BOTTOM = 0.86;
const K = PIECE_W / WIDE;

/* ---------- MP4: kde v souboru leží jednotlivé snímky ---------- */

const str = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));

/** Kousky (boxy) mezi pozicemi from a to: { typ: [{ at, end }] } */
function boxes(d, from, to) {
  const out = {};
  for (let o = from; o + 8 <= to;) {
    let n = d.getUint32(o);
    let head = 8;
    if (n === 1) { n = Number(d.getBigUint64(o + 8)); head = 16; }
    if (n === 0) n = to - o;
    if (n < head || o + n > to) break;
    (out[str(d, o + 4)] ||= []).push({ at: o + head, end: o + n });
    o += n;
  }
  return out;
}

async function moovOf(file) {
  for (let o = 0; o + 8 <= file.size;) {
    const d = new DataView(await file.slice(o, o + 16).arrayBuffer());
    if (d.byteLength < 8) return null;
    let n = d.getUint32(0);
    let head = 8;
    if (n === 1 && d.byteLength >= 16) { n = Number(d.getBigUint64(8)); head = 16; }
    if (n === 0) n = file.size - o;
    if (n < head) return null;
    if (str(d, 4) === 'moov') return n > 60e6 ? null : new DataView(await file.slice(o + head, o + n).arrayBuffer());
    o += n;
  }
  return null;
}

const hex = (n) => n.toString(16).toUpperCase();
/** Přesný název kodeku, jak ho chce dekodér. */
function codecName(kind, d, at) {
  if (/^avc/.test(kind)) return `${kind}.${[1, 2, 3].map((i) => hex(d.getUint8(at + i)).padStart(2, '0')).join('')}`;
  const b = d.getUint8(at + 1);
  let compat = d.getUint32(at + 2);
  let back = 0;
  for (let i = 0; i < 32; i += 1) { back = (back * 2) + (compat & 1); compat >>>= 1; } // bity se píšou pozpátku
  const limits = [];
  for (let i = 0; i < 6; i += 1) limits.push(d.getUint8(at + 6 + i));
  while (limits.length && !limits.at(-1)) limits.pop();
  return [kind, `${['', 'A', 'B', 'C'][b >> 6]}${b & 31}`, hex(back), `${b & 32 ? 'H' : 'L'}${d.getUint8(at + 12)}`, ...limits.map(hex)].join('.');
}

/** Rozebere MP4 nebo MOV: { codec, description, width, height, turn, seconds, samples: [{ o, n, t, key }] }, nebo null, když mu nerozumí. */
export async function parseMovie(file) {
  const d = await moovOf(file);
  if (!d) return null;
  const top = boxes(d, 0, d.byteLength);
  if (top.mvex) return null; // sekané video (živý přenos) umí přehrát jen prohlížeč
  for (const trak of top.trak || []) {
    const t = boxes(d, trak.at, trak.end);
    const mdia = t.mdia && boxes(d, t.mdia[0].at, t.mdia[0].end);
    if (!mdia?.hdlr || str(d, mdia.hdlr[0].at + 8) !== 'vide') continue;
    const minf = boxes(d, mdia.minf[0].at, mdia.minf[0].end);
    const s = boxes(d, minf.stbl[0].at, minf.stbl[0].end);
    const v = d.getUint8(mdia.mdhd[0].at);
    const scale = d.getUint32(mdia.mdhd[0].at + (v ? 20 : 12));
    const entry = s.stsd[0].at + 8;
    const kind = str(d, entry + 4);
    if (!/^(avc[13]|hvc1|hev1)$/.test(kind)) return null;
    const inner = boxes(d, entry + 86, entry + d.getUint32(entry));
    const conf = (inner.avcC || inner.hvcC)?.[0];
    if (!conf || !s.stsz || !(s.stco || s.co64)) return null;
    const list = (box, size) => { const at = box[0].at; const n = d.getUint32(at + 4); return Array.from({ length: n }, (_, i) => at + 8 + i * size); };
    // velikosti
    const fixed = d.getUint32(s.stsz[0].at + 4);
    const count = d.getUint32(s.stsz[0].at + 8);
    const sizes = Array.from({ length: count }, (_, i) => fixed || d.getUint32(s.stsz[0].at + 12 + i * 4));
    // kde začínají skupiny snímků a kolik jich v které je
    const starts = s.stco ? list(s.stco, 4).map((a) => d.getUint32(a)) : list(s.co64, 8).map((a) => Number(d.getBigUint64(a)));
    const runs = list(s.stsc, 12).map((a) => [d.getUint32(a) - 1, d.getUint32(a + 4)]);
    const samples = [];
    for (let c = 0, r = 0; c < starts.length && samples.length < count; c += 1) {
      while (r + 1 < runs.length && runs[r + 1][0] <= c) r += 1;
      let o = starts[c];
      for (let i = 0; i < runs[r][1] && samples.length < count; i += 1) { const n = sizes[samples.length]; samples.push({ o, n, t: 0, key: !s.stss }); o += n; }
    }
    // časy: kdy se snímek dekóduje a o kolik později se ukáže
    let i = 0;
    let at = 0;
    for (const a of list(s.stts, 8)) { const n = d.getUint32(a); const step = d.getUint32(a + 4); for (let j = 0; j < n && i < samples.length; j += 1) { samples[i].t = at; at += step; i += 1; } }
    if (s.ctts) { i = 0; for (const a of list(s.ctts, 8)) { const n = d.getUint32(a); const late = d.getInt32(a + 4); for (let j = 0; j < n && i < samples.length; j += 1) { samples[i].t += late; i += 1; } } }
    for (const x of samples) x.t = Math.round((x.t / scale) * 1e6);
    if (s.stss) for (const a of list(s.stss, 4)) { const x = samples[d.getUint32(a) - 1]; if (x) x.key = true; }
    // otočení (telefon na šířku)
    const m = t.tkhd[0].at + (d.getUint8(t.tkhd[0].at) ? 52 : 40);
    const a = d.getInt32(m) / 65536;
    const b = d.getInt32(m + 4) / 65536;
    return {
      codec: codecName(kind, d, conf.at),
      description: new Uint8Array(d.buffer, d.byteOffset + conf.at, conf.end - conf.at).slice(),
      width: d.getUint16(entry + 32), height: d.getUint16(entry + 34),
      turn: ((Math.round(Math.atan2(b, a) / (Math.PI / 2)) % 4) + 4) % 4,
      seconds: at / scale, samples,
    };
  }
  return null;
}

const tick = (ms = 0) => new Promise((ok) => { setTimeout(ok, ms); });
const cancelled = () => Object.assign(new Error('zrušeno'), { code: 'aborted' });

/** Rychlá cesta: snímky vydá přímo dekodér telefonu, bez přehrávání. onFrame(obrázek, čas v s) musí doběhnout hned. false = neumí to. */
async function decodeAll(file, onFrame, { signal, limit }) {
  if (!('VideoDecoder' in globalThis)) return false;
  const movie = await parseMovie(file).catch(() => null);
  if (!movie || movie.turn || !movie.samples.length) return false;
  const config = { codec: movie.codec, codedWidth: movie.width, codedHeight: movie.height, description: movie.description };
  const ok = await VideoDecoder.isConfigSupported(config).catch(() => null);
  if (!ok?.supported) return false;
  let failed = null;
  let seen = 0;
  const decoder = new VideoDecoder({
    output: (frame) => { try { if (!failed && !signal?.aborted) onFrame(frame, frame.timestamp / 1e6, movie.seconds); seen += 1; } catch (e) { failed = e; } finally { frame.close(); } },
    error: (e) => { failed = e; },
  });
  try {
    decoder.configure(config);
    const list = movie.samples;
    let bytes = null;
    let from = 0;
    for (let i = 0; i < list.length; i += 1) {
      const x = list[i];
      if (x.t / 1e6 > limit) break;
      if (!bytes || x.o < from || x.o + x.n > from + bytes.byteLength) {
        // číst po větších kusech: snímky jdou v souboru za sebou, jen mezi nimi bývá zvuk
        from = x.o;
        bytes = await file.slice(from, Math.max(from + 4e6, from + x.n)).arrayBuffer();
      }
      while (decoder.decodeQueueSize > 8 && !failed) await tick(1);
      if (failed || signal?.aborted) break;
      decoder.decode(new EncodedVideoChunk({ type: x.key ? 'key' : 'delta', timestamp: x.t, data: new Uint8Array(bytes, x.o - from, x.n) }));
    }
    if (!failed && !signal?.aborted) await decoder.flush();
  } catch (e) { failed ||= e; } finally { if (decoder.state !== 'closed') decoder.close(); }
  if (signal?.aborted) throw cancelled();
  if (failed && !seen) return false; // hned na začátku: zkusí se přehrávání
  if (failed && failed.code) throw failed;
  if (failed && !(failed instanceof DOMException)) throw failed;
  return true;
}

/** Pomalá cesta: video se přehraje a berou se snímky, které prohlížeč ukáže. */
async function playAll(file, onFrame, { signal, limit }) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const url = URL.createObjectURL(file);
  try {
    v.src = url;
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(Object.assign(new Error('video nejde otevřít'), { code: 'video' })); setTimeout(() => no(Object.assign(new Error('video se nenačetlo'), { code: 'video' })), 20000); });
    const total = Math.min(v.duration || limit, limit);
    if (v.requestVideoFrameCallback) {
      await new Promise((ok, no) => {
        let quiet = setInterval(() => { if (signal?.aborted) stop(no, cancelled()); }, 200);
        const stop = (how, x) => { clearInterval(quiet); quiet = 0; v.pause(); how(x); };
        const next = (_, info) => {
          if (!quiet) return;
          try { onFrame(v, info.mediaTime, total); } catch (e) { stop(no, e); return; }
          if (info.mediaTime >= total - 0.02) stop(ok); else v.requestVideoFrameCallback(next);
        };
        v.requestVideoFrameCallback(next);
        v.onended = () => { if (quiet) stop(ok); };
        v.onerror = () => { if (quiet) stop(no, Object.assign(new Error('video'), { code: 'video' })); };
        v.play().catch(() => { if (quiet) stop(no, Object.assign(new Error('video nejde přehrát'), { code: 'video' })); });
      });
    } else {
      for (let t = 0; t < total; t += 1 / 24) {
        if (signal?.aborted) throw cancelled();
        await new Promise((ok) => { v.onseeked = ok; v.currentTime = t; setTimeout(ok, 1500); });
        onFrame(v, t, total);
      }
    }
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

/* ---------- posun mezi dvěma snímky ---------- */

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const sizeOf = (s) => [s.displayWidth || s.videoWidth || s.naturalWidth || s.width, s.displayHeight || s.videoHeight || s.naturalHeight || s.height];

/** Zmenší snímek na COLS sloupců a přečte z něj body. Přes grafiku je to v Safari čtyřikrát rychlejší než přes obyčejné plátno. */
function plainReader(rows) {
  const ctx = canvas(COLS, rows).getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'medium';
  return (source) => { ctx.drawImage(source, 0, 0, COLS, rows); return new Uint32Array(ctx.getImageData(0, 0, COLS, rows).data.buffer); };
}

function quickReader(rows, w, h) {
  const gl = canvas(COLS, rows).getContext('webgl', { antialias: false, depth: false, alpha: false });
  if (!gl) return null;
  const make = (type, code) => { const x = gl.createShader(type); gl.shaderSource(x, code); gl.compileShader(x); return x; };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main() { v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }'));
  // průměr z 8 × 2 míst v každém políčku, ať v něm nezůstane náhodný kousek písmene
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, `precision highp float; varying vec2 v; uniform sampler2D t; void main() { vec4 s = vec4(0.0);
    for (int x = 0; x < 8; x++) for (int y = 0; y < 2; y++) s += texture2D(t, v + vec2((float(x) - 3.5) / ${(COLS * 8).toFixed(1)}, (float(y) - 0.5) / ${(rows * 2).toFixed(1)})); gl_FragColor = s / 16.0; }`));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(p, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
  gl.viewport(0, 0, COLS, rows);
  const px = new Uint8Array(COLS * rows * 4);
  return (source) => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, COLS, rows, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (gl.isContextLost() || gl.getError()) return null;
    return new Uint32Array(px.buffer);
  };
}

/** Čtečka bodů. Rychlá se použije, jen když na prvním snímku vidí to samé co obyčejná. */
function readerFor(source, rows, w, h) {
  const plain = plainReader(rows);
  let quick = null;
  try {
    quick = quickReader(rows, w, h);
    const a = quick?.(source);
    const b = a && plain(source);
    if (!a) quick = null;
    else {
      let off = 0;
      for (let i = 0; i < a.length; i += 1) off += Math.abs(((a[i] >> 8) & 255) - ((b[i] >> 8) & 255));
      if (off / a.length > 14) quick = null;
    }
  } catch { quick = null; }
  return (x) => {
    if (quick) { try { const px = quick(x); if (px) return px; } catch { /* grafika vypověděla, dál se čte obyčejně */ } quick = null; }
    return plain(x);
  };
}

/** Hrubý obrázek snímku: gray = jas po řádcích, edge = kde se jas svisle mění (hrany bublin a řádky textu; pozadí ani přechody barev v něm nejsou). */
class Look {
  constructor(source, { rows, read }) {
    const px = read(source);
    const n = (rows * COLS) | 0;
    const gray = new Uint8Array(n);
    for (let i = 0; i < n; i = (i + 1) | 0) { const v = px[i]; gray[i] = ((v & 255) * 150 + ((v >> 16) & 255) * 106) >> 8; } // červená a modrá: zelená bublina ve WhatsAppu má jinak stejný jas jako pozadí
    const edge = new Int8Array(n);
    const rough = new Int16Array(rows * 12);
    const last = (n - COLS) | 0;
    for (let i = COLS, r = 12, x = 0; i < last; i = (i + 1) | 0) {
      const e = (gray[i + COLS] - gray[i - COLS]) >> 1;
      edge[i] = e;
      rough[r + (x >> 2)] += e;
      x += 1;
      if (x === COLS) { x = 0; r += 12; }
    }
    this.gray = gray;
    this.edge = edge;
    this.rough = rough;
  }
}

/* Průměrný rozdíl dvou snímků, když se druhý vezme o s řádků níž. Dvakrát totéž pro dva druhy čísel: Safari pak počítá několikrát rychleji. */
function roughDiff(a, b, s, from, to, step) {
  let sum = 0;
  let n = 0;
  for (let y = s < 0 ? from - s : from; y < to && y + s < to; y = (y + step) | 0) {
    let i = (y * 12) | 0;
    let j = ((y + s) * 12) | 0;
    for (const end = i + 12; i < end; i = (i + 1) | 0, j = (j + 1) | 0) { const e = (a[i] - b[j]) | 0; sum = (sum + (e < 0 ? -e : e)) | 0; }
    n = (n + 12) | 0;
  }
  return n ? sum / n : Infinity;
}
function edgeDiff(a, b, s, from, to) {
  let sum = 0;
  let n = 0;
  for (let y = s < 0 ? from - s : from; y < to && y + s < to; y = (y + 1) | 0) {
    let i = (y * COLS) | 0;
    let j = ((y + s) * COLS) | 0;
    for (const end = i + COLS; i < end; i = (i + 1) | 0, j = (j + 1) | 0) { const e = (a[i] - b[j]) | 0; sum = (sum + (e < 0 ? -e : e)) | 0; }
    n = (n + COLS) | 0;
  }
  return n ? sum / n : Infinity;
}

/** Přesný posun: vyzkouší pár řádků kolem odhadu na jemném obrázku. */
function exact(a, b, near, around, from, to) {
  let best = Infinity;
  let s = near;
  for (let k = near - around; k <= near + around; k += 1) { const e = edgeDiff(a.edge, b.edge, k, from, to); if (e < best) { best = e; s = k; } }
  return s;
}

/**
 * O kolik řádků se obsah posunul dolů (kladné = ukázaly se starší zprávy). { s, sure }: sure = je to pořád ten samý chat, jen posunutý.
 * most = nejdál, kam se hledá. last = minulý výsledek: chat jede plynule, takže se nejdřív zkusí jeho okolí a celé hledání jen, když to nesedí.
 */
export function shiftOf(a, b, { from, to, most, last = null }) {
  if (last?.sure && last.usual > 1) {
    let best = Infinity;
    let s = 0;
    const lo = Math.max(-most, Math.min(last.s, 0) - 44);
    const hi = Math.min(most, Math.max(last.s, 0) + 44);
    for (let k = lo; k <= hi; k += 1) { const e = roughDiff(a.rough, b.rough, k, from, to, 4); if (e < best) { best = e; s = k; } }
    if (s > lo && s < hi) {
      const e = roughDiff(a.rough, b.rough, s, from, to, 1);
      if (e < last.usual * 0.3) return { s: exact(a, b, s, 2, from, to), sure: true, e, usual: last.usual };
    }
  }
  const all = [];
  let best = Infinity;
  let s = 0;
  for (let k = -most; k <= most; k += 1) {
    const e = roughDiff(a.rough, b.rough, k, from, to, 3);
    all.push(e);
    const w = e * (1 + Math.abs(k) / 4000); // blízký posun má při stejné shodě přednost před dalekým
    if (w < best) { best = w; s = k; }
  }
  all.sort((x, y) => x - y);
  const usual = all[all.length >> 1];
  const e = roughDiff(a.rough, b.rough, s, from, to, 1);
  return { s: exact(a, b, s, 2, from, to), sure: usual < 0.6 || e < usual * 0.62, e, usual };
}

/* ---------- skládání ---------- */

/**
 * Jak moc řádek vadí na řez. V mezeře mezi bublinami má celý řádek barvu okraje, přes bublinu je dlouhý souvislý kus jiné barvy.
 * Drobnosti v obrázku na pozadí (WhatsApp) jsou krátké, takže nevadí.
 */
function busy(gray, y) {
  const at = y * COLS;
  const side = (gray[at] + gray[at + COLS - 1]) / 2;
  let run = 0;
  let longest = 0;
  let sum = 0;
  for (let x = 1; x < COLS - 1; x += 1) {
    const e = Math.abs(gray[at + x] - side);
    sum += e;
    run = e > 8 ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  return (longest > 2 ? longest * 3 : longest) + sum / COLS / 6;
}

/** O kolik se na stejném místě změnil jas (průměr na políčko). */
function change(a, b, from, to) {
  const x = a.gray;
  const y = b.gray;
  let sum = 0;
  let n = 0;
  for (let i = from * COLS; i < to * COLS; i += 5) { const d = x[i] - y[i]; sum += d < 0 ? -d : d; n += 1; }
  return sum / n;
}

/**
 * Na které straně jsou bubliny v hotovém kusu, shora dolů: P vpravo, L vlevo. AI strany občas v celém kusu prohodí,
 * podle tohohle se to pozná (lib/rozbor.mjs).
 */
export function sidesOf(piece) {
  const rows = Math.round(piece.height / K);
  const ctx = canvas(COLS, rows).getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(piece, 0, 0, COLS, rows);
  const px = ctx.getImageData(0, 0, COLS, rows).data;
  const last = COLS - 1;
  let out = '';
  let side = '';
  let long = 0;
  const close = () => { if (side && long >= 14) out += side; side = ''; long = 0; };
  for (let y = 0; y < rows; y += 1) {
    const at = y * COLS * 4;
    let run = 0; let best = 0; let end = 0;
    for (let x = 1; x < last; x += 1) {
      let d = 0;
      for (let c = 0; c < 3; c += 1) d = Math.max(d, Math.abs(px[at + x * 4 + c] - (px[at + c] + px[at + last * 4 + c]) / 2));
      run = d > 12 ? run + 1 : 0;
      if (run > best) { best = run; end = x; }
    }
    const start = end - best + 1;
    const now = best < 3 ? '' : end >= 44 && start >= 8 ? 'P' : start <= 8 && end <= 42 ? 'L' : '';
    if (now !== side) { close(); side = now; }
    if (now) long += 1;
  }
  close();
  return out;
}

/**
 * Jeden konec skládaného chatu. Pásy na něj přirůstají jedním směrem (up = nahoru ke starším zprávám), a jak je jich dost,
 * odchází z něj hotový kus. Míra u roste vždycky od začátku pryč.
 */
class End {
  constructor(up, start, emit) { this.up = up; this.start = start; this.from = 0; this.to = 0; this.strips = []; this.calm = []; this.emit = emit; }

  /** Přidá řádky y0 až y1 (v míře chatu) ze snímku, na kterém začínají na řádku at. */
  add(source, look, y0, y1, at, pxPerRow, width) {
    const rows = y1 - y0;
    if (rows < 1) return;
    const c = canvas(PIECE_W, Math.max(1, Math.round(rows * K)));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, at * pxPerRow, width, rows * pxPerRow, 0, 0, c.width, c.height);
    const calm = [];
    for (let i = 0; i < rows; i += 1) calm.push(busy(look.gray, at + i));
    if (this.up) calm.reverse();
    this.strips.push({ from: this.to, to: this.to + rows, c });
    this.calm.push(...calm);
    this.to += rows;
    while (this.to - this.from > PIECE_H + REST) this.cut();
  }

  /** Uřízne kus vysoký nejvýš most, a to v nejklidnějším místě, tedy v mezeře mezi bublinami. */
  cut(most = PIECE_H) {
    let best = Infinity;
    let at = most;
    for (let i = PIECE_MIN; i <= most; i += 1) {
      let e = 0;
      for (let k = -1; k <= 1; k += 1) e = Math.max(e, this.calm[i + k] ?? 99);
      e += (most - i) * 0.004; // z podobně klidných míst to nejvzdálenější, ať je kusů míň
      if (e < best) { best = e; at = i; }
    }
    this.send(at);
  }

  send(rows) {
    if (rows < 1) return;
    const a = this.from;
    const b = a + rows;
    const c = canvas(PIECE_W, Math.round(rows * K));
    const g = c.getContext('2d');
    for (const p of this.strips) {
      if (p.to <= a || p.from >= b) continue;
      const y = this.up ? b - p.to : p.from - a; // kde v kusu pás začíná
      // okraje pásů se zaokrouhlují stejně, ať mezi nimi nezůstane proužek
      const y0 = Math.round(y * K);
      g.drawImage(p.c, 0, y0, PIECE_W, Math.round((y + p.to - p.from) * K) - y0);
    }
    this.strips = this.strips.filter((p) => { if (p.to > b) return true; p.c.width = 0; p.c.height = 0; return false; });
    this.calm.splice(0, rows);
    this.from = b;
    // y = kde kus v chatu začíná (podle toho se pak seřadí)
    this.emit(c, this.up ? this.start - b : this.start + a, rows);
  }

  finish() {
    for (let rest = this.to - this.from; rest > PIECE_H; rest = this.to - this.from) this.cut(Math.min(PIECE_H, rest - REST));
    this.send(this.to - this.from);
  }
}

/** Souvislý kus chatu: snímky, které na sebe navazují. */
class Run {
  constructor(tools, first) {
    Object.assign(this, { tools, pos: 0, lo: 0, hi: tools.band, moved: 0, frames: 0, ends: null, best: { up: null, down: null }, pieces: [], order: first });
  }
}

export class Glue {
  /** onPiece({ run, y, rows, canvas }) dostane hotový kus, onMove(rows) kolik chatu už je složeno. */
  constructor({ onPiece, onMove } = {}) {
    this.onPiece = onPiece || (() => {});
    this.onMove = onMove || (() => {});
    this.runs = [];
    this.run = null;
    this.tools = null;
    this.prev = null;
    this.last = null;
    this.still = 0;
    this.frames = 0;
  }

  setup(source) {
    const [w, h] = sizeOf(source);
    const rows = Math.round((h / w) * WIDE);
    const from = Math.round(rows * TOP);
    const to = Math.round(rows * BOTTOM);
    this.tools = { w, h, rows, read: readerFor(source, rows, w, h), from, to, band: to - from, px: h / rows, most: Math.round((to - from) * 0.68) };
  }

  /** Další snímek videa. */
  push(source) {
    if (!this.tools) this.setup(source);
    const t = this.tools;
    const look = new Look(source, t);
    this.frames += 1;
    if (!this.run) return this.open(source, look);
    const m = shiftOf(this.prev, look, { from: t.from, to: t.to, most: t.most, last: this.last });
    this.last = m;
    if (m.sure) { this.step(source, look, m.s); return undefined; }
    // obraz nenavazuje: přechod mezi obrazovkami, oznámení, dočtené starší zprávy
    const last = this.run;
    const back = this.lost && this.frames - this.lost.at < 40 ? this.lost : null;
    if (back) {
      const again = shiftOf(back.look, look, { from: t.from, to: t.to, most: t.most });
      if (again.sure && again.e < again.usual * 0.5) { this.drop(last); this.run = back.run; this.lost = null; this.prev = back.look; this.step(source, look, again.s); return undefined; }
    }
    if (!back || last !== back.next) this.lost = { run: last, look: this.prev, at: this.frames, next: null };
    this.open(source, look);
    if (this.lost) this.lost.next = this.run;
    return undefined;
  }

  /** Obrázek (snímek obrazovky): na minulý může navazovat i jen malým kouskem. */
  pushStill(source) {
    if (!this.tools) this.setup(source);
    const [w, h] = sizeOf(source);
    if (w !== this.tools.w || h !== this.tools.h) { this.closeRun(); this.setup(source); this.prev = null; this.run = null; }
    const t = this.tools;
    const look = new Look(source, t);
    if (!this.run) { this.open(source, look); return; }
    const m = shiftOf(this.prev, look, { from: t.from, to: t.to, most: t.band - 80 });
    if (m.sure && m.e < m.usual * 0.42) { this.step(source, look, m.s, true); return; }
    this.open(source, look);
  }

  open(source, look) {
    this.closeRun();
    const t = this.tools;
    const run = new Run(t, this.runs.length);
    run.first = { look, c: this.copy(source) };
    this.runs.push(run);
    this.run = run;
    this.prev = look;
    this.still = 0;
  }

  /** Celý snímek stranou, zmenšený na šířku kusu. */
  copy(source) {
    const t = this.tools;
    const c = canvas(PIECE_W, Math.round(t.rows * K));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, c.width, c.height);
    return c;
  }

  step(source, look, s, now = false) {
    const t = this.tools;
    const run = this.run;
    run.frames += 1;
    run.moved += Math.abs(s);
    run.pos -= s; // obsah jede dolů = pás ukazuje starší řádky
    if (!run.moved && !now) this.settle(run, source, look, change(this.prev, look, t.from, t.to) < 0.5);
    this.prev = look;
    this.still = s === 0 ? this.still + 1 : 0;
    const quality = Math.min(this.still, 6) * 3 - Math.abs(s);
    for (const up of [true, false]) {
      const more = up ? run.lo - run.pos : run.pos + t.band - run.hi;
      const key = up ? 'up' : 'down';
      if (more < 8) continue;
      const best = run.best[key];
      if (!best || quality > best.quality + (more > best.more ? -2 : 4)) {
        // z nejklidnějšího snímku se vezme pás; ať se nekopíruje každý, stačí výrazně lepší nebo dál posunutý
        if (!best || more > best.more + 24 || quality > best.quality + 4) run.best[key] = { quality, more, pos: run.pos, look, c: this.reuse(best?.c, source) };
      }
      if (now || more > t.band * 0.62) this.commit(run, up);
    }
  }

  /** Dokud se chat nehýbe, platí za první obrazovku ta, která se ustálila naposled: předtím na ni chat teprve přijíždí. */
  settle(run, source, look, quiet) {
    run.calm = quiet ? (run.calm || 0) + 1 : 0;
    if (run.calm > 4) { run.first.n = run.calm; return; }
    if (!quiet && run.first.n > 4 && run.first.n > (run.longest?.n || 0)) { run.longest = run.first; run.first = {}; }
    run.first = { look, c: this.reuse(run.first.c, source), n: run.calm };
  }

  reuse(c, source) {
    if (!c) return this.copy(source);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    return c;
  }

  /** Nejlepší snímek z posledního úseku se přilepí ke složenému chatu. */
  commit(run, up) {
    const key = up ? 'up' : 'down';
    const best = run.best[key];
    run.best[key] = null;
    if (!best) return;
    const t = this.tools;
    this.begin(run, up);
    // přesný posun proti minulému přilepenému snímku, ať se malé chyby nesčítají
    const old = run.edge[key];
    const guess = up ? old.pos - best.pos : best.pos - old.pos;
    let more = best.more;
    if (guess < t.band - 60) {
      const s = exact(old.look, best.look, up ? guess : -guess, 9, t.from, t.to);
      const fix = (up ? s : -s) - guess;
      best.pos += up ? -fix : fix;
      more = up ? run.lo - best.pos : best.pos + t.band - run.hi;
      if (run.pos !== undefined) run.pos += up ? -fix : fix;
    }
    if (more < 1) return;
    const px = best.c.height / t.rows;
    if (up) {
      run.ends.up.add(best.c, best.look, best.pos, run.lo, t.from, px, best.c.width);
      run.lo = best.pos;
    } else {
      run.ends.down.add(best.c, best.look, run.hi, best.pos + t.band, t.to - more, px, best.c.width);
      run.hi = best.pos + t.band;
    }
    run.edge[key] = { pos: best.pos, look: best.look, c: best.c };
    this.onMove(this.length());
  }

  /** Až je jasné, kterým směrem se jede, začne se skládat: první snímek celý i s krajem, od kterého se odjíždí. */
  begin(run, up) {
    if (run.ends) return;
    const t = this.tools;
    const emit = (c, y, rows) => { run.pieces.push({ run: run.order, y, rows }); this.onPiece({ run: run.order, y, rows, canvas: c }); };
    const f = run.first;
    const px = f.c.height / t.rows;
    const under = t.rows - t.to; // spodní kraj obrazovky (poslední zprávy a psací pole)
    run.ends = { up: new End(true, up ? t.band + under : 0, emit), down: new End(false, up ? t.band + under : 0, emit) };
    run.edge = { up: { pos: 0, look: f.look, c: f.c }, down: { pos: 0, look: f.look, c: f.c } };
    if (up) {
      run.ends.up.add(f.c, f.look, 0, t.band + under, t.from, px, f.c.width);
      run.tail = true; // spodní kraj už je přilepený
    } else {
      run.ends.down.start = -t.from;
      run.ends.down.add(f.c, f.look, -t.from, t.band, 0, px, f.c.width);
      run.ends.up.start = -t.from;
      run.head = true;
    }
  }

  length() { return this.runs.reduce((n, r) => n + (r.ends ? r.hi - r.lo : 0), 0); }

  closeRun() {
    const run = this.run;
    if (!run || run.closed) return;
    run.closed = true;
    const t = this.tools;
    for (const up of [true, false]) { const b = run.best[up ? 'up' : 'down']; if (b && (run.ends || b.more > 30)) this.commit(run, up); }
    if (run.ends) {
      if (!run.head) { const e = run.edge.up; run.ends.up.add(e.c, e.look, run.lo - t.from, run.lo, 0, e.c.height / t.rows, e.c.width); }
      if (!run.tail) { const e = run.edge.down; const under = t.rows - t.to; run.ends.down.add(e.c, e.look, run.hi, run.hi + under, t.to, e.c.height / t.rows, e.c.width); }
      run.ends.up.finish();
      run.ends.down.finish();
    }
  }

  /** Úsek, ze kterého nic nebylo (přechod mezi obrazovkami). */
  drop(run) { run.closed = true; run.dropped = true; }

  /** Konec. Vrátí { runs, up }: které úseky se počítají a jestli se jelo ke starším zprávám. */
  finish() {
    this.closeRun();
    let runs = this.runs.filter((r) => r.pieces.length);
    if (!runs.length) {
      // nikde se neposouvalo (krátký chat na jednu obrazovku): vezme se obrazovka, která byla vidět nejdéle
      const r = this.runs.filter((x) => !x.dropped).sort((a, b) => b.frames - a.frames)[0];
      if (r) {
        const best = (r.longest?.n || 0) > (r.first.n || 0) ? r.longest : r.first;
        const whole = { run: r.order, y: 0, rows: this.tools.rows, canvas: best.c };
        r.pieces.push(whole);
        this.onPiece(whole);
        runs = [r];
      }
    }
    const up = runs.reduce((n, r) => n + (-r.lo) - (r.hi - this.tools.band), 0) >= 0;
    return { runs: runs.map((r) => ({ id: r.order, rows: r.hi - r.lo })), up };
  }
}

/** Video → kusy chatu. onPiece viz Glue; onFrame(obrázek, podíl hotového) na ukázku v průběhu. */
export async function readMovie(file, { onPiece, onMove, onFrame, signal, limit = 300 } = {}) {
  const glue = new Glue({ onPiece, onMove });
  let last = -1;
  let n = 0;
  const take = (source, at, total) => {
    n += 1;
    // z 60 snímků za sekundu stačí 30
    if (at - last < 0.0245 && at > last) return;
    last = at;
    glue.push(source);
    onFrame?.(source, Math.min(1, at / Math.max(0.1, Math.min(total, limit))));
  };
  let fast = true;
  if (!await decodeAll(file, take, { signal, limit })) { fast = false; await playAll(file, take, { signal, limit }); }
  return { ...glue.finish(), frames: n, used: glue.frames, fast };
}

/** Pár snímků obrazovky → kusy chatu. */
export async function readStills(files, { onPiece, onMove, onFrame, signal } = {}) {
  const glue = new Glue({ onPiece, onMove });
  for (let i = 0; i < files.length; i += 1) {
    if (signal?.aborted) throw cancelled();
    const url = URL.createObjectURL(files[i]);
    try {
      const im = new Image();
      im.src = url;
      await im.decode().catch(() => { throw Object.assign(new Error('obrázek nejde otevřít'), { code: 'obrazek' }); });
      glue.pushStill(im);
      onFrame?.(im, (i + 1) / files.length);
    } finally { URL.revokeObjectURL(url); }
  }
  return { ...glue.finish(), frames: files.length, used: files.length, fast: true };
}
