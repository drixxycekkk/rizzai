// Soubory webu. Text posílá zabalený (brotli nebo gzip) a k obrázkům, stylům a skriptům přidá do adresy otisk obsahu
// (site.css?v=…). Takovou adresu si prohlížeč nechá napořád, a když se soubor změní, změní se i adresa.
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.shortcut': 'application/octet-stream',
};
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt']);
// odkazy na vlastní soubory uvnitř stránek, stylů a skriptů
const REF = /(["'(])((?:\.?\/)?(?:(?:img|icons)\/)?[\w-]+\.(?:webp|png|css|js))(?=["')])/g;

// Stránka smí načítat jen věci z vlastní adresy. Cizí skript se na ni nedostane.
const CSP = ["default-src 'self'", "img-src 'self' data: blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

/** frozen = soubory se za běhu nemění (ostrý server), takže se nemusí kontrolovat. */
export function createAssets({ dir, frozen = false }) {
  const files = new Map();

  async function load(file, seen = []) {
    const old = files.get(file);
    if (old && frozen) return old;
    const st = await fsp.stat(file);
    const ext = path.extname(file).toLowerCase();
    let body = old && old.stamp === `${st.size}-${st.mtimeMs}` ? old.source : await fsp.readFile(file);
    const source = body;
    if (['.html', '.css', '.js'].includes(ext)) {
      const text = source.toString('utf8');
      const tags = new Map();
      for (const [, , ref] of text.matchAll(REF)) {
        if (tags.has(ref)) continue;
        const target = path.join(dir, ref);
        if (target === file || seen.includes(target)) continue;
        try { tags.set(ref, (await load(target, [...seen, file])).hash); } catch { tags.set(ref, null); } // soubor, který tu není
      }
      body = Buffer.from(text.replace(REF, (all, before, ref) => (tags.get(ref) ? `${before}${ref}?v=${tags.get(ref)}` : all)));
    }
    const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 10);
    if (old?.hash === hash) { old.source = source; old.stamp = `${st.size}-${st.mtimeMs}`; return old; }
    const entry = { source, body, ext, hash, stamp: `${st.size}-${st.mtimeMs}`, packed: new Map() };
    files.set(file, entry);
    return entry;
  }

  async function pack(req, entry, body) {
    if (!TEXT.has(entry.ext) || body.length < 600) return { body };
    const accept = String(req.headers['accept-encoding'] || '');
    const kind = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
    if (!kind) return { body };
    const squeeze = () => (kind === 'br' ? brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } }) : gzip(body));
    if (body !== entry.body) return { body: await squeeze(), kind };
    if (!entry.packed.has(kind)) entry.packed.set(kind, await squeeze());
    return { body: entry.packed.get(kind), kind };
  }

  /** Pošle soubor. fill = co se má v HTML doplnit (třeba adresa webu), headers = hlavičky navíc. */
  return async function send(req, res, file, { status = 200, fill = null, headers = {}, version = null } = {}) {
    const entry = await load(file);
    const { ext, hash } = entry;
    let { body } = entry;
    if (fill && ext === '.html') {
      let text = body.toString('utf8');
      for (const [key, value] of Object.entries(fill)) text = text.replaceAll(key, () => value); // funkce: „$&“ v textu od lidí by jinak něco znamenalo
      body = Buffer.from(text);
    }
    const etag = `W/"${hash}"`;
    const head = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': version === hash ? 'public, max-age=31536000, immutable' : ['.png', '.webp', '.jpg'].includes(ext) ? 'public, max-age=3600' : 'no-cache',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      ...(ext === '.html' ? { 'Content-Security-Policy': CSP, 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' } : {}),
      ...(TEXT.has(ext) ? { Vary: 'Accept-Encoding' } : {}),
      ...headers,
    };
    if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
    const out = await pack(req, entry, body);
    if (out.kind) head['Content-Encoding'] = out.kind;
    head['Content-Length'] = out.body.length;
    res.writeHead(status, head);
    return res.end(req.method === 'HEAD' ? undefined : out.body);
  };
}
