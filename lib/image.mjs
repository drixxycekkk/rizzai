// Screenshot ze zkratky v iPhonu. Zkratka ho pošle jako soubor (celé tělo požadavku),
// jako formulář, nebo jako JSON s base64. Ukládá se až po odpovědi (lib/learning.mjs).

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

// Odpověď se píše z ještě menšího snímku. AI účtuje čtverečky 28 × 28 px: 800 px na šířku je 1827 tokenů, 644 px (23 čtverečků) jen 1150,
// a snímek je většina ceny odpovědi. Písmo v chatu má na 644 px pořád přes 20 px. CODEPSAT_SIRKA=800 zmenšení vypne.
const FOR_REPLY = Number(process.env.CODEPSAT_SIRKA) || 644;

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
