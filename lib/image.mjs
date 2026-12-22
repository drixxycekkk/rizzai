// Screenshot ze zkratky v iPhonu. Zkratka ho pošle jako soubor (celé tělo požadavku),
// jako formulář, nebo jako JSON s base64. Zůstává jen v paměti a nikam se neukládá.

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
// Odeslání do AI je tak rychlejší. Na 640 px by se ušetřilo pár desetin centu, ale hůř by se četla fotka cizího telefonu.
// Malé obrázky a to, co nejde přečíst, zůstávají beze změny.
const PORTRAIT = 800; // šířka snímku z telefonu: zkratka posílá 800 px, víc netřeba; menší by zhoršilo čtení fotky cizího telefonu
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
