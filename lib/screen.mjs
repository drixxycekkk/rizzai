// Porovnání dvou screenshotů bez AI: je to pořád stejný chat ve stejném stavu?
// Při dalším podržení do čtvrt hodiny se tak snímek nemusí znovu číst modelem (nic nestojí a nemůže se splést).
// Stavová lišta (hodiny, baterie) a úplný spodek (pole pro psaní) se vynechají, protože se mezi dvěma podrženími mění, i když
// chat zůstal stejný. Hlavička se jménem musí sedět, nebo být překrytá oznámením a pod ním dost textu, podle kterého se chat
// pozná: krátké chaty mají prostředek obrazovky prázdný a vypadaly by všechny stejně.
// Čte jen JPEG (posílá ho zkratka), jinak vrátí null.
import jpeg from 'jpeg-js';

let sharp; // načte se až při prvním použití

const COLS = 24;
const ROWS = 72;
const TOP = 0.22; // pod stavovou lištou, hlavičkou chatu a bannerem oznámení (i blynkr z minulého podržení, i víc pod sebou)
const BOTTOM = 0.8; // nad polem pro psaní
const OVER = [0.06, TOP]; // hlavička chatu se jménem a co je hned pod ní, bez hodin
const UNDER = [BOTTOM, 0.89]; // poslední zprávy těsně nad polem pro psaní
const FIELD = [0.885, 0.975]; // pole pro psaní, když je klávesnice schovaná
const FIELD_TO = 0.8; // napravo od něj bývají jen ikony
const BOLD = 155; // rozdíl jasu černého (nebo bílého) textu proti poli; šedý zástupný text a rámeček mají nejvýš 120
const LETTER = 0.0157; // kolik z šířky obrazovky zabere v průměru jedno písmeno bez mezer kolem
const TILE = 8; // hlavička a spodek se porovnávají po malých čtverečcích, aby se poznalo i jediné jiné písmeno ve jménu
const TILE_OFF = 8; // o kolik se smí lišit jas jednoho z nich (různá komprese dělá nejvýš 2)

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
    // ignoreIcc: převod z barev displeje iPhonu by trval déle než samotné rozbalení a na porovnání nemá vliv
    const { data, info } = await sharp(bytes, { failOn: 'none', limitInputPixels: 40e6, ignoreIcc: true }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return print({ width: info.width, height: info.height, data, step: info.channels });
  } catch { return fingerprint(bytes, type); }
}

export { print as screenFromRaw };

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
  return { w, h, grid, flat: solidShare(img, y0, y1) >= FLAT, ink: inkOf(img, INK), head: inkOf(img, HEAD), over: tilesOf(img, OVER), under: tilesOf(img, UNDER), field: fieldOf(img) };
}

/** Kde je v poli pro psaní napsaný text: 1 za každý sloupec obrazu, ve kterém je kus písmena. */
function fieldOf({ width: w, height: h, data, step = 4 }) {
  const out = new Uint8Array(Math.floor(w * FIELD_TO));
  const y1 = Math.floor(h * FIELD[1]);
  for (let x = 0; x < out.length; x += 1) {
    let min = 255;
    let max = 0;
    for (let y = Math.floor(h * FIELD[0]); y < y1; y += 1) {
      const i = (y * w + x) * step;
      const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    out[x] = max - min >= BOLD ? 1 : 0;
  }
  return out;
}

/** Průměrný jas po čtverečcích TILE × TILE v části obrazovky. */
function tilesOf({ width: w, height: h, data, step = 4 }, [from, to]) {
  const top = Math.floor(h * from);
  const cols = Math.floor(w / TILE);
  const rows = Math.floor((h * (to - from)) / TILE);
  const out = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let sum = 0;
      for (let y = 0; y < TILE; y += 2) for (let x = 0; x < TILE; x += 2) { const i = ((top + r * TILE + y) * w + c * TILE + x) * step; sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; }
      out[r * cols + c] = Math.round(sum / (TILE / 2) ** 2);
    }
  }
  return out;
}
const alike = (a, b) => Boolean(a && b) && a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) <= TILE_OFF);

// ---------- pokračování stejného chatu ----------
// Když v chatu něco přibude, starší bubliny se posunou nahoru, ale jejich text zůstane na bod stejný. Každý řádek obrazu má
// proto otisk: kolik hran písma je ve kterém sloupci. Na barvě bublin nezáleží, ta se na Instagramu mění podle výšky.
const INK = [0.125, 0.9]; // v jaké části výšky se text bere
const HEAD = [0.06, 0.135]; // hlavička chatu se jménem, bez hodin a výřezu nahoře
const NAME = 18; // tolik řádků otisku od prvního písmene je jméno
const NEW_TO = 0.56; // na novém snímku se hledá jen nahoře: starší zprávy jsou tam a klávesnice, která je všude stejná, ne
const BLANK = 14; // míň hran má řádek bez textu (jen okraje bubliny)
const LINES = 3; // tolik samostatných řádků textu musí sedět
const MATCH = 54; // a tolik otisků (jeden = 2 body výšky)
const RICH = 4; // tolik řádků textu stačí na poznání chatu, i když není vidět jméno

function inkOf({ width: w, height: h, data, step = 4 }, [from, to]) {
  const top = Math.floor(h * from);
  const n = Math.floor((h * (to - from)) / 2);
  const raw = new Uint8Array(n * COLS);
  const cell = Uint8Array.from({ length: w }, (_, x) => Math.min(COLS - 1, Math.floor((x / w) * COLS)));
  for (let y = 0; y < n * 2; y += 1) {
    const r = (y >> 1) * COLS;
    let i = ((top + y) * w) * step + 1; // zelená složka stačí
    let before = data[i];
    for (let x = 1; x < w; x += 1) {
      i += step;
      const v = data[i];
      const d = v - before;
      if (d > 20 || d < -20) raw[r + cell[x]] += 1;
      before = v;
    }
  }
  const ink = new Uint8Array(n * COLS); // průměr se sousedy, ať nevadí posun o zlomek bodu
  for (let k = 0; k < ink.length; k += 1) ink[k] = raw[k] + (raw[k - COLS] || 0) + (raw[k + COLS] || 0);
  return ink;
}

const sums = (ink) => { const s = new Uint16Array(ink.length / COLS); for (let k = 0; k < ink.length; k += 1) s[Math.floor(k / COLS)] += ink[k]; return s; };

/** Kolik samostatných řádků textu je na obrazovce pod oznámením a nad klávesnicí. */
function textLines(ink) {
  const t = sums(ink);
  const at = (share) => Math.floor((t.length * (share - INK[0])) / (INK[1] - INK[0]));
  let lines = 0;
  let run = 0;
  for (let k = at(TOP); k < at(NEW_TO); k += 1) { if (t[k] >= BLANK) run += 1; else { if (run > 5) lines += 1; run = 0; } }
  return lines + (run > 5 ? 1 : 0);
}

/** Je na řádku i v a a j v b stejné písmo? x, y = kolik hran na nich je celkem. */
function rowOk(a, i, b, j, x, y, slack = 0.2) {
  if (Math.abs(x - y) > 6 + 0.22 * Math.max(x, y)) return false;
  let off = 0;
  for (let c = 0; c < COLS; c += 1) off += Math.abs(a[i * COLS + c] - b[j * COLS + c]);
  return off <= 6 + slack * (x + y);
}

/** Stejné jméno v hlavičce? Rozhoduje první řádek textu. „Aktivní před 5 min“ nebo datum pod ním se měnit smí a stejné být nestačí. */
function sameHead(a, b) {
  const ta = sums(a); const tb = sums(b);
  let seen = 0; let good = 0;
  for (let k = 0; k < ta.length && seen < NAME; k += 1) {
    if (ta[k] < BLANK && tb[k] < BLANK) continue;
    seen += 1;
    if (rowOk(a, k, b, k, ta[k], tb[k], 0.12)) good += 1; // jméno stojí pořád na stejném místě, tak musí sedět přesněji než text
  }
  return seen >= 9 && good >= seen * 0.75;
}

/** Kolik řádků textu z minulé obrazovky je vidět i na nové, jen posunutých. { score, lines, mass } nejlepšího posunu. */
export function overlap(prev, now) {
  const none = { score: 0, lines: 0, rest: 0, mass: 0 };
  if (!prev?.ink || !now?.ink || prev.w !== now.w || prev.h !== now.h) return none;
  const a = prev.ink; const b = now.ink; const ta = sums(a); const tb = sums(b);
  const n = ta.length; const m = Math.floor((n * (NEW_TO - INK[0])) / (INK[1] - INK[0]));
  let best = none;
  for (let shift = -Math.floor(n / 2); shift < n - 20; shift += 1) {
    let run = 0; let lines = 0; let line = 0; let longest = 0; let mass = 0;
    for (let k = Math.max(0, -shift); k < m && k + shift < n; k += 1) {
      const x = ta[k + shift]; const y = tb[k];
      if (x < BLANK && y < BLANK) { if (line > 5) { lines += 1; if (line > longest) longest = line; } line = 0; continue; }
      if (rowOk(a, k + shift, b, k, x, y)) { run += 1; line += 1; mass += y; } else run -= 2;
      if (run <= 0) { run = 0; lines = 0; line = 0; longest = 0; mass = 0; }
      const all = lines + (line > 5 ? 1 : 0);
      if (run > best.score) best = { score: run, lines: all, rest: run - Math.max(longest, line), mass, shift };
    }
  }
  return best;
}

/**
 * Je na nové obrazovce vidět kus té minulé? Pak je to jistě stejný chat a platí i to, co z obrazovky mezitím odjelo.
 * Nestačí jeden velký kus (stejná fotka poslaná dvěma lidem), musí sedět víc řádků textu pod sebou. A musí sedět i jméno
 * v hlavičce, jinak by se spletl chat, kam člověk poslal stejnou zkopírovanou zprávu.
 */
export function continues(prev, now) {
  if (!prev?.head || !now?.head || prev.w !== now.w || prev.h !== now.h || !sameHead(prev.head, now.head)) return false;
  const o = overlap(prev, now);
  return o.score >= MATCH && o.lines >= LINES && o.rest >= MATCH / 2 && o.mass >= 1500;
}

/** Je rozdíl v hlavičce jen oznámení přes celou šířku, ne jiné jméno nebo nová zpráva? */
function hasBanner(a, b) {
  if (!a.over || !b.over || a.over.length !== b.over.length) return false;
  const cols = Math.floor(a.w / TILE);
  const rows = cols ? a.over.length / cols : 0;
  if (!cols || rows < 2) return false;
  const full = [];
  const part = [];
  for (let r = 0; r < rows; r += 1) {
    let n = 0; let left = cols; let right = -1;
    for (let c = 0; c < cols; c += 1) {
      if (Math.abs(a.over[r * cols + c] - b.over[r * cols + c]) > TILE_OFF) {
        n += 1;
        if (c < left) left = c;
        if (c > right) right = c;
      }
    }
    if (n >= cols * 0.7 && left <= cols * 0.15 && right >= cols * 0.85) full.push(r);
    else if (n > 0) part.push(r);
  }
  return full.length >= 2 && full[0] <= rows * 0.3 && part.every((r) => full.some((f) => Math.abs(r - f) <= 2));
}

/** Patří oba snímky ke stejnému chatu (stejná hlavička se jménem, nebo jen oznámení přes ni)? */
export function sameChat(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return false;
  return alike(a.over, b.over) || (Boolean(a.head && b.head) && sameHead(a.head, b.head)) || hasBanner(a, b);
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
  if (sum / a.grid.length >= 1.2 || big > 0 || !alike(a.under, b.under)) return false;
  // Stejná hlavička = stejný člověk. Jiné jméno nesmí projít, jen oznámení přes hlavičku a dost textu pod ním.
  return alike(a.over, b.over) || (hasBanner(a, b) && textLines(b.ink) >= RICH);
}

/**
 * Napsal si člověk mezi dvěma podrženími něco do pole sám? Obrazovka je jinak stejná a klávesnice schovaná, takže by se text v poli
 * přehlédl a místo toho, co chce říct („7“, „odmitni to“), by přišel druhý nápad. Náš vložený návrh se pozná podle šířky:
 * ours = co od nás v tomhle chatu dostal. Když si to není jisté, řekne „ano“, to stojí jen jedno čtení navíc.
 */
export function typedOwn(a, b, ours = []) {
  if (!a?.field || !b?.field || a.w !== b.w || a.field.length !== b.field.length) return false;
  const fresh = b.field.reduce((n, v, k) => n + (v && !a.field[k] ? 1 : 0), 0) / (b.w * LETTER);
  if (fresh < 0.5) return false; // v poli nic nepřibylo
  return !ours.some((t) => {
    const n = Math.min(26, String(t || '').replace(/\s/g, '').length);
    return n > 0 && Math.abs(fresh - n) <= Math.max(2, n * 0.35);
  });
}
