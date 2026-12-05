// Screenshoty: načtení, zmenšení pro AI, náhled a kontrola kvality (malé, prázdné, rozmazané).
// Obrázky žijí jen v paměti. Neukládají se nikam.

export const MAX_IMAGES = 3;
const LONG_EDGE = 1568;

export class ImageError extends Error {}

async function decode(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new ImageError(/hei[cf]/i.test(file.type + file.name)
        ? 'HEIC fotku tenhle prohlížeč neotevře. Pošli screenshot jako PNG nebo JPG.'
        : 'Tenhle soubor neumím otevřít. Pošli PNG nebo JPG.');
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

function canvasOf(src, w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Kvalita: rozptyl jasu (prázdný obrázek) a rozptyl Laplaciánu (rozmazání). Hodně opatrné prahy. */
function inspect(src, w, h) {
  const k = Math.min(1, 400 / Math.max(w, h));
  const c = canvasOf(src, w * k, h * k);
  const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  const n = width * height;
  const g = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    g[i] = v;
    sum += v;
  }
  const mean = sum / n;
  let varSum = 0;
  for (let i = 0; i < n; i++) varSum += (g[i] - mean) ** 2;
  const std = Math.sqrt(varSum / n);

  let lapSum = 0;
  let lapSq = 0;
  let cnt = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - width] - g[i + width];
      lapSum += l;
      lapSq += l * l;
      cnt++;
    }
  }
  const lapMean = lapSum / Math.max(1, cnt);
  const lapVar = lapSq / Math.max(1, cnt) - lapMean * lapMean;

  // otisk obrázku (stejný screenshot = stejný ukázkový scénář)
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(n / 256));
  for (let i = 0; i < n; i += step) {
    hash ^= Math.round(g[i] / 16);
    hash = Math.imul(hash, 16777619);
  }
  return { std, lapVar, hash: hash >>> 0 };
}

let counter = 0;

/** Načte jeden soubor. Vrací { id, name, w, h, type, data (base64), thumb (dataURL), problems, hash }. */
export async function loadImage(file) {
  if (!file || !(file.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(file.name || ''))) {
    throw new ImageError('Tohle není obrázek. Pošli screenshot chatu.');
  }
  if (file.size > 30 * 1024 * 1024) throw new ImageError('Obrázek je moc velký (víc než 30 MB).');
  const src = await decode(file);
  const w = src.width;
  const h = src.height;
  const k = Math.min(1, LONG_EDGE / Math.max(w, h));
  const big = canvasOf(src, w * k, h * k);
  const dataUrl = big.toDataURL('image/jpeg', 0.85);
  const tk = Math.min(1, 420 / Math.max(w, h));
  const thumb = canvasOf(src, w * tk, h * tk).toDataURL('image/jpeg', 0.82);
  const q = inspect(src, w, h);
  src.close?.();

  const problems = [];
  if (Math.min(w, h) < 240) problems.push('Obrázek je moc malý, text na něm nepřečtu.');
  if (q.std < 4) problems.push('Na obrázku skoro nic není.');
  else if (q.lapVar < 10) problems.push('Text je rozmazaný.');

  counter += 1;
  return {
    id: `img${Date.now().toString(36)}${counter}`,
    name: file.name || 'screenshot',
    w, h,
    type: 'image/jpeg',
    data: dataUrl.slice(dataUrl.indexOf(',') + 1),
    thumb,
    problems,
    hash: q.hash,
  };
}

/** Obrázky ze schránky nebo z přetažení. */
export function filesFrom(dt) {
  if (!dt) return [];
  const out = [];
  if (dt.items?.length) {
    [...dt.items].forEach((it) => {
      if (it.kind === 'file') {
        const f = it.getAsFile();
        if (f && (f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name))) out.push(f);
      }
    });
  } else if (dt.files?.length) {
    [...dt.files].forEach((f) => { if (f.type.startsWith('image/')) out.push(f); });
  }
  return out;
}

// Výběr z galerie mezi obrazovkami (domov → nahrání) si předáváme tady, ne v URL.
let handoff = [];
export const setHandoff = (files) => { handoff = files || []; };
export const takeHandoff = () => { const f = handoff; handoff = []; return f; };
