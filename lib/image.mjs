// Screenshot ze zkratky v iPhonu. Zkratka ho pošle jako soubor (celé tělo požadavku),
// jako formulář, nebo jako JSON s base64. Ukládá se až po odpovědi (lib/learning.mjs).
import { screenOf, screenFromRaw } from './screen.mjs';

/** Vrací bajty obrázku, nebo null. */
export async function imageFrom(raw, contentType = '') {
  const type = String(contentType).toLowerCase();
  try {
    if (type.includes('application/json')) {
      const j = JSON.parse(raw.toString('utf8'));
      const b64 = String(j.image ?? j.screenshot ?? j.file ?? '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
      return b64 ? Buffer.from(b64, 'base64') : null;
    }
    if (type.includes('multipart/form-data')) {
      const form = await new Request('http://zkratka.local/', { method: 'POST', headers: { 'content-type': contentType }, body: raw }).formData();
      for (const v of form.values()) {
        if (typeof v === 'object' && typeof v?.arrayBuffer === 'function') return Buffer.from(await v.arrayBuffer());
      }
      return null;
    }
  } catch {
    return null;
  }
  return raw.length ? raw : null;
}

/** Formát podle prvních bajtů. Claude čte PNG, JPG, WebP a GIF (HEIC ne). */
export function imageType(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  return null;
}

// Zmenšení před odesláním AI: velký snímek (PNG z webu, 2–3 MB) se zmenší na šířku 800 px jako JPEG, asi 150 kB.
// Odeslání do AI je tak rychlejší. Malé obrázky a to, co nejde přečíst, zůstávají beze změny.
const PORTRAIT = 800; // šířka snímku z telefonu: zkratka posílá 800 px, víc netřeba; z tohohle se dělá i přepis na učení
const LANDSCAPE = 1400; // šířka snímku z počítače (text je menší, AI ho stejně zmenší nejvýš na 1,15 Mpx)
let sharp; // načte se až při prvním použití

const MAX_PIXELS = 40e6; // obrovský obrázek (třeba malý soubor, který se rozbalí do gigapixelů) by zahltil server

/** Vrací { data, type } menšího JPEG, nebo původní obrázek. tooBig = má přes 40 Mpx a nemá se vůbec zpracovat. */
export async function shrink(image, type) {
  try {
    sharp ??= (await import('sharp')).default;
    // rozměry jen z hlavičky souboru, nic se nerozbaluje
    const { width, height } = await sharp(image, { failOn: 'none', limitInputPixels: false }).metadata();
    if (width * height > MAX_PIXELS) return { data: image, type, tooBig: true };
    const img = sharp(image, { failOn: 'none', limitInputPixels: MAX_PIXELS });
    const max = height >= width ? PORTRAIT : LANDSCAPE;
    if (!width || width <= max * 1.1) return { data: image, type };
    const data = await img.rotate().resize({ width: max }).flatten({ background: '#ffffff' }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    return data.length < image.length ? { data, type: 'image/jpeg' } : { data: image, type };
  } catch {
    return { data: image, type };
  }
}

// Odpověď se píše z ještě menšího snímku. AI účtuje čtverečky 28 × 28 px: 800 px na šířku je 1827 tokenů, 448 px (16 čtverečků) jen 560,
// a snímek byl čtvrtina ceny odpovědi. Na 16 hustých chatech s drobným písmem přečetla všech 149 zpráv bez chyby na 448 i na 392 px,
// první spletený smajlík přišel až na 336 px. Přepis na učení se dělá dál z 800 px: levný model si na menším plete smajlíky.
// CODEPSAT_SIRKA=800 zmenšení vypne.
const FOR_REPLY = Number(process.env.CODEPSAT_SIRKA) || 448;

/**
 * Menší snímek pro odpověď, nebo null, když se má poslat původní (je malý, na šířku, nebo nejde přečíst).
 * Volá se jen pro obyčejný screenshot (flat v lib/screen.mjs). Na fotce displeje je písmo menší a rozmazané, ta zůstává velká.
 */
export async function smaller(image, type) {
  try {
    sharp ??= (await import('sharp')).default;
    const { width, height } = await sharp(image, { failOn: 'none', limitInputPixels: MAX_PIXELS }).metadata();
    if (!width || height < width || width <= FOR_REPLY * 1.1) return null;
    // iPhone fotí obrazovku v širší paletě barev. Její převod zabral víc než polovinu času a AI pozná strany i písmo stejně dobře bez něj.
    const data = await sharp(image, { failOn: 'none', limitInputPixels: MAX_PIXELS, ignoreIcc: true }).rotate().resize({ width: FOR_REPLY }).jpeg({ quality: 88 }).toBuffer();
    return { data, type: 'image/jpeg' };
  } catch {
    return null;
  }
}

/** Orientace z EXIF/TIFF bloku (1 = bez otočení), null když je hlavička poškozená. */
function exifOrientation(tiff) {
  if (tiff.length < 8) return null;
  const order = tiff.toString('ascii', 0, 2);
  const le = order === 'II';
  if (!le && order !== 'MM') return null;
  const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd < 8 || ifd + 2 > tiff.length) return null;
  const entries = u16(ifd);
  if (ifd + 2 + entries * 12 > tiff.length) return null;
  for (let k = 0; k < entries; k += 1) {
    const e = ifd + 2 + k * 12;
    if (u16(e) !== 0x0112) continue;
    if (u16(e + 2) !== 3 || u32(e + 4) !== 1) return null;
    return u16(e + 8);
  }
  return 1;
}

/**
 * Rozměry běžného 8bitového RGB/YCbCr JPEG z hlavičky v paměti bez otevírání sharp.
 * Vrací null pro EXIF otočení, CMYK, poškozený nebo příliš velký snímek (ty jdou dnešní cestou).
 */
export function jpegHeader(bytes) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  let size = null;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    while (i < bytes.length && bytes[i] === 0xff) i += 1;
    if (i >= bytes.length) return null;
    const marker = bytes[i];
    i += 1;
    if (marker === 0x00 || marker === 0xd9) return null;
    if (marker === 0xda) return size;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 2 > bytes.length) return null;
    const len = bytes.readUInt16BE(i);
    if (len < 2 || i + len > bytes.length) return null;
    if (marker === 0xe1 && len >= 8 && bytes.toString('ascii', i + 2, i + 8) === 'Exif\0\0') {
      const ori = exifOrientation(bytes.subarray(i + 8, i + len));
      if (ori !== 1) return null;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (size || ![0xc0, 0xc1, 0xc2].includes(marker) || len < 8) return null;
      const precision = bytes[i + 2];
      const height = bytes.readUInt16BE(i + 3);
      const width = bytes.readUInt16BE(i + 5);
      const components = bytes[i + 7];
      if (precision !== 8 || components !== 3 || !width || !height || width * height > MAX_PIXELS) return null;
      size = { width, height };
    }
    i += len;
  }
  return null;
}

/**
 * Připraví snímek k odeslání AI: zmenšení, otisk obrazovky a menší verzi pro odpověď.
 * U JPEG ze zkratky (šířka do 800 px, nebo celý snímek na výšku širší než 880 px) dekóduje obrázek jen jednou.
 */
export async function prepare(image, type, { wide = false, maxBytes = 5 * 1024 * 1024 } = {}) {
  const head = type === 'image/jpeg' ? jpegHeader(image) : null;
  if (head && head.width <= PORTRAIT) {
    const small = { data: image, type };
    if (wide || image.length > maxBytes) return { small, fp: null, lighter: null };
    try {
      sharp ??= (await import('sharp')).default;
      const { data, info } = await sharp(image, { failOn: 'none', limitInputPixels: MAX_PIXELS, ignoreIcc: true })
        .raw().toBuffer({ resolveWithObject: true });
      if (info.width === head.width && info.height === head.height && info.channels === 3) {
        const needSmall = info.height >= info.width && info.width > FOR_REPLY * 1.1;
        // Zmenšení běží ve vlákně sharp zároveň s výpočtem otisku v JS.
        const resizing = needSmall
          ? sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).resize({ width: FOR_REPLY }).jpeg({ quality: 88 }).toBuffer().catch(() => null)
          : null;
        const fp = screenFromRaw({ width: info.width, height: info.height, data, step: info.channels });
        let lighter = null;
        if (resizing && fp?.flat) {
          const out = await resizing;
          if (out) lighter = { data: out, type: 'image/jpeg' };
        }
        return { small, fp, lighter };
      }
    } catch { /* poškozený snímek: nech dnešní cestu */ }
  } else if (head && !wide && head.height >= head.width && head.width > PORTRAIT * 1.1) {
    try {
      sharp ??= (await import('sharp')).default;
      // Celý snímek z nové zkratky: jedno dekódování rovnou se zmenšením na 800 px do surových bodů.
      const { data, info } = await sharp(image, { failOn: 'none', limitInputPixels: MAX_PIXELS, ignoreIcc: true })
        .resize({ width: PORTRAIT, kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
      if (info.width === PORTRAIT && info.height > 0 && info.channels === 3) {
        const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
        const needSmall = info.height >= info.width && info.width > FOR_REPLY * 1.1;
        // Obě uložení běží ve vláknech sharp zároveň s výpočtem otisku v JS.
        const saving = sharp(data, raw).jpeg({ quality: 85 }).toBuffer().catch(() => null);
        const resizing = needSmall
          ? sharp(data, raw).resize({ width: FOR_REPLY }).jpeg({ quality: 88 }).toBuffer().catch(() => null)
          : null;
        const fp = screenFromRaw({ width: info.width, height: info.height, data, step: info.channels });
        const [smallData, lightData] = await Promise.all([saving, resizing && fp?.flat ? resizing : null]);
        if (smallData) {
          const small = { data: smallData, type: 'image/jpeg' };
          if (small.data.length > maxBytes) return { small, fp: null, lighter: null };
          return { small, fp, lighter: lightData ? { data: lightData, type: 'image/jpeg' } : null };
        }
      }
    } catch { /* poškozený snímek: nech dnešní cestu */ }
  }
  const small = await shrink(image, type);
  if (small.tooBig || small.data.length > maxBytes) return { small, fp: null, lighter: null };
  const [fp, lighter] = wide ? [null, null] : await Promise.all([screenOf(small.data, small.type), smaller(small.data, small.type)]);
  return { small, fp, lighter };
}
