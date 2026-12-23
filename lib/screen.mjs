// Porovnání dvou screenshotů bez AI: je to pořád stejný chat ve stejném stavu?
// Při dalším podržení do čtvrt hodiny se tak snímek nemusí znovu číst modelem (nic nestojí a nemůže se splést).
// Bere se jen střed obrazovky: horní lišta (hodiny, baterie, oznámení) a spodek (pole pro psaní, klávesnice) se vynechají,
// protože se mezi dvěma podrženími mění, i když chat zůstal stejný. Čte jen JPEG (posílá ho zkratka), jinak vrátí null.
import jpeg from 'jpeg-js';

let sharp; // načte se až při prvním použití

const COLS = 24;
const ROWS = 72;
const TOP = 0.22; // pod stavovou lištou, hlavičkou chatu a bannerem oznámení (i blynkr z minulého podržení, i víc pod sebou)
const BOTTOM = 0.8; // nad polem pro psaní

const BLOCK = 8; // čtverečky, po kterých obrázek ukládá JPEG
const RUN = 8; // tolik úplně stejných čtverečků vedle sebe už je bublina nebo pozadí
const FLAT = 0.1; // od jakého podílu takových ploch je to screenshot

/**
 * Jakou část středu obrazovky tvoří plochy úplně stejné barvy (bubliny, pozadí). Screenshot chatu jich je plný, i s tapetou.
 * Fotka displeje jiného telefonu skoro žádné nemá: světlo na ní slábne do stran a je v ní šum. Úplně černá a bílá se
 * nepočítají, ty má i přepálená fotka.
 */
function solidShare({ width: w, data, step = 4 }, y0, y1) {
  let smooth = 0;
  let solid = 0;
  for (let y = Math.ceil(y0 / BLOCK) * BLOCK; y + BLOCK <= y1; y += BLOCK) {
    let run = 0;
    let before = null;
    for (let x = 0; x + BLOCK <= w; x += BLOCK) {
      let min = 255;
      let max = 0;
      let sum = 0;
      for (let dy = 1; dy < BLOCK; dy += 2) {
        for (let dx = 1; dx < BLOCK; dx += 2) {
          const i = ((y + dy) * w + x + dx) * step;
          const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (v < min) min = v;
          if (v > max) max = v;
          sum += v;
        }
      }
      const tone = sum / 16;
      const mid = tone > 8 && tone < 247 && max - min <= 16;
      if (mid) smooth += 1;
      const now = mid && max - min <= 2.5 ? tone : null;
      run = now === null ? 0 : before !== null && Math.abs(now - before) <= 0.26 ? run + 1 : 1;
      if (run === RUN) solid += RUN; else if (run > RUN) solid += 1;
      before = now;
    }
  }
  return smooth ? solid / smooth : 0;
}

/** Otisk obrazovky: průměrný jas v mřížce COLS × ROWS a jestli je to obyčejný screenshot (flat). null, když to nejde přečíst. */
export function fingerprint(bytes, type) {
  if (type !== 'image/jpeg' || !bytes?.length) return null;
  try { return print(jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 40, maxMemoryUsageInMB: 256 })); } catch { return null; }
}

/**
 * Totéž, ale obrázek rozbalí nativní knihovna mimo hlavní vlákno: asi 3 ms místo 30 a ostatní odpovědi mezitím nestojí.
 * Kdyby na serveru chyběla, rozbalí ho pomalejší cesta.
 */
export async function screenOf(bytes, type) {
  if (type !== 'image/jpeg' || !bytes?.length) return null;
  try {
    sharp ??= (await import('sharp')).default;
    const { data, info } = await sharp(bytes, { failOn: 'none', limitInputPixels: 40e6 }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return print({ width: info.width, height: info.height, data, step: info.channels });
  } catch { return fingerprint(bytes, type); }
}

function print(img) {
  const { width: w, height: h, data, step = 4 } = img;
  if (!w || !h) return null;
  const y0 = Math.floor(h * TOP);
  const y1 = Math.floor(h * BOTTOM);
  const grid = new Float32Array(COLS * ROWS);
  const count = new Uint32Array(COLS * ROWS);
  for (let y = y0; y < y1; y += 2) {
    const r = Math.min(ROWS - 1, Math.floor(((y - y0) / (y1 - y0)) * ROWS));
    for (let x = 0; x < w; x += 2) {
      const c = Math.min(COLS - 1, Math.floor((x / w) * COLS));
      const i = (y * w + x) * step;
      grid[r * COLS + c] += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count[r * COLS + c] += 1;
    }
  }
  for (let k = 0; k < grid.length; k += 1) grid[k] = count[k] ? grid[k] / count[k] : 0;
  return { w, h, grid, flat: solidShare(img, y0, y1) >= FLAT };
}

/**
 * Jsou to dvě obrazovky stejného chatu ve stejném stavu? Radši „ne“, když si není jisté:
 * chybné „ne“ jen stojí jedno čtení navíc, chybné „ano“ by odepsalo do jiného chatu.
 */
export function sameScreen(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return false;
  let sum = 0;
  let big = 0;
  for (let k = 0; k < a.grid.length; k += 1) {
    const d = Math.abs(a.grid[k] - b.grid[k]);
    sum += d;
    if (d > 6) big += 1;
  }
  return sum / a.grid.length < 1.2 && big === 0;
}
