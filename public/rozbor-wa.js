// Export chatu z WhatsAppu: z iPhonu .zip s _chat.txt, z Androidu .txt → zprávy s časem a tím, kdo je psal.
// Všechno se čte v telefonu. Dál jde jen přepis posledních zpráv, celý soubor nikdy.

const fail = (code) => Object.assign(new Error(code), { code });
const NEJVIC = 60e6; // víc textu už není chat, ale bomba v ZIPu

/** Text z exportu. Ze ZIPu bere jen seznam souborů a ten jeden s chatem, ať se fotky z archivu nečtou do paměti. */
export async function textZ(file) {
  const cti = async (from, to) => new DataView(await file.slice(from, to).arrayBuffer());
  const head = await cti(0, 4);
  if (head.byteLength < 4 || head.getUint16(0) !== 0x504b) { if (file.size > NEJVIC) throw fail('export'); return file.text(); }
  const tail = await cti(Math.max(0, file.size - 65557), file.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at -= 1;
  if (at < 0) throw fail('export');
  const start = tail.getUint32(at + 16, true);
  const dir = await cti(start, start + tail.getUint32(at + 12, true));
  let best = null;
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const n = dir.getUint16(p + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n));
    const full = dir.getUint32(p + 24, true);
    if (/\.txt$/i.test(name) && !name.startsWith('__MACOSX') && (!best || full > best.full)) best = { full, how: dir.getUint16(p + 10, true), packed: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) };
    p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  if (!best || best.full > NEJVIC || ![0, 8].includes(best.how)) throw fail('export');
  const local = await cti(best.at, best.at + 30);
  const from = best.at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  const data = file.slice(from, from + best.packed);
  return best.how ? new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : data.text();
}

// „[27.12.2026 14:03:22] Bára: ahoj“ (iPhone), „27.12.2026, 14:03 - Bára: ahoj“ (Android), a totéž s lomítky a AM/PM
const RADEK = /^(\u200e?)\[?(\d{1,4})([./-])\s?(\d{1,2})\3\s?(\d{2,4})\.?,?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([ap])\.?\s?m\.?)?(\]\s?|\s+[-–]\s+)/i;
const NEVIDET = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

// Co WhatsApp píše místo přílohy. Věta je v jazyce telefonu, proto se hledá jen podle slova uvnitř.
const PRILOHY = [
  [/šifrov|encrypt|bezpečnostní kód|security code/i, null],
  [/smaz|odstran|delet/i, '[smazaná zpráva]'],
  [/hovor|volán|\bcall\b/i, '[hovor]'],
  [/nálep|samolep|sticker/i, '[nálepka]'],
  [/\bgif/i, '[gif]'],
  [/video|\.(mp4|mov)\b/i, '[video]'],
  [/hlas|audio|voice|\bptt|\.(opus|m4a)\b/i, '[hlasovka]'],
  [/foto|photo|obráz|image|\.(jpe?g|png|heic|webp)\b/i, '[fotka]'],
  [/kontakt|contact|\.vcf\b/i, '[kontakt]'],
  [/dokument|document|\.(pdf|docx?|xlsx?|pptx?)\b/i, '[soubor]'],
  [/poloh|location/i, '[poloha]'],
  [/anket|\bpoll\b/i, '[anketa]'],
  [/médi|media/i, '[příloha]'],
];
const prilohaZ = (t) => { const x = PRILOHY.find(([re]) => re.test(t)); return x ? x[1] : null; };

const SOUBOR = /^[^\n]{1,120}\.(?:jpe?g|png|heic|webp|gif|mp4|mov|opus|m4a|mp3|aac|pdf|docx?|xlsx?|pptx?|vcf|zip|txt) \([^)\n]{4,40}\)/i; // „IMG-20261227-WA0001.jpg (soubor byl přiložen)“ na Androidu

function obsahZ(raw) {
  const t = raw
    .replace(/\s*\u200e?<[^<>\n]*(?:upraven|edited)[^<>\n]*>\s*$/i, '') // „<Tato zpráva byla upravena>“ na konci je poznámka appky, ne text
    .replace(/\u200e?<[^<>\n]{3,160}\.\w{2,5}>/g, (x) => ` ${prilohaZ(x) || '[příloha]'} `); // „popisek <přiloženo: …-PHOTO-….jpg>“
  const text = t.replace(NEVIDET, '').trim();
  if (!text || text === 'null') return null;
  if (/^\u200e/.test(t) || /^<[^<>\n]{4,120}>$/.test(text) || SOUBOR.test(text)) {
    const rest = text.split('\n').slice(1).join(' ').trim(); // popisek pod fotkou
    const what = prilohaZ(text.split('\n')[0]);
    return what ? `${what}${rest ? ` ${rest}` : ''}` : null;
  }
  if (/^(tato zpráva byla (smazána|odstraněna)|this message was deleted)\.?$/i.test(text)) return '[smazaná zpráva]';
  return text.replace(/https?:\/\/\S+/g, '[odkaz]').replace(/\s+/g, ' ').trim();
}

/**
 * Text exportu → { zpravy: [[kolikátý ze jmen, čas v ms, text]], jmena: [a, b], skupina, druhy }.
 * druhy = kolikátý ze jmen je druhá strana, když to jde poznat z názvu souboru („WhatsApp Chat - Bára.zip“), jinak −1.
 */
export function exportZ(text, file = '') {
  const rows = [];
  let last = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = RADEK.exec(line);
    if (!m) { if (last) last.t += `\n${line}`; continue; }
    const rest = line.slice(m[0].length);
    const who = /^([^:\n]{1,80}?): ?/.exec(rest);
    last = { d: [Number(m[2]), Number(m[4]), Number(m[5])], h: Number(m[6]), min: Number(m[7]), s: Number(m[8] || 0), half: m[9]?.toLowerCase(), slash: m[3] === '/', who: who ? who[1].replace(NEVIDET, '').replace(/^~\s*/, '').trim() : null, t: who ? rest.slice(who[0].length) : rest };
    rows.push(last);
  }
  if (!rows.length) throw fail('export');
  // Den, nebo měsíc první? Pozná se podle čísla nad 12, jinak podle toho, při čem jde čas dopředu.
  const year = rows[0].d[0] > 31;
  const a = Math.max(...rows.slice(0, 20000).map((r) => r.d[0])); const b = Math.max(...rows.slice(0, 20000).map((r) => r.d[1]));
  const cas = (r, monthFirst) => {
    const [y, mo, d] = year ? r.d : monthFirst ? [r.d[2], r.d[0], r.d[1]] : [r.d[2], r.d[1], r.d[0]];
    const h = r.half ? (r.h % 12) + (r.half === 'p' ? 12 : 0) : r.h;
    return Date.UTC(y < 100 ? 2000 + y : y, mo - 1, d, h, r.min, r.s);
  };
  const back = (mf) => { let n = 0; for (let i = 1; i < rows.length; i += 1) if (cas(rows[i], mf) < cas(rows[i - 1], mf) - 60e3) n += 1; return n; };
  const lip = year || a > 12 || b > 12 ? 0 : back(false) - back(true);
  const monthFirst = !year && a <= 12 && (b > 12 || lip > 0 || (lip === 0 && rows[0].slash && rows.some((r) => r.half)));

  const count = new Map();
  const said = rows.filter((r) => r.who).map((r) => ({ who: r.who, at: cas(r, monthFirst), t: obsahZ(r.t) })).filter((r) => r.t);
  for (const r of said) count.set(r.who, (count.get(r.who) || 0) + 1);
  // Systémová hláška s dvojtečkou se umí tvářit jako jméno. Jednou dvě zprávy z tisíce proto ještě nedělají třetího člověka.
  const jmena = [...count].sort((x, y) => y[1] - x[1]);
  const skupina = jmena.filter(([, n]) => n > 2 && n > said.length * 0.002).length > 2;
  const dva = jmena.slice(0, 2).map(([n]) => n);
  const slova = (x) => ` ${String(x).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const name = slova(String(file).replace(/\.(zip|txt)$/i, '').replace(/whatsapp|chat/gi, ' '));
  const inFile = dva.map((n) => slova(n).trim() !== '' && name.includes(slova(n))); // celá slova: „Jan“ není v „Jana“
  return {
    zpravy: said.filter((r) => dva.includes(r.who)).map((r) => [dva.indexOf(r.who), r.at, r.t]),
    jmena: dva, skupina, druhy: inFile[0] === inFile[1] ? -1 : inFile[0] ? 0 : 1,
  };
}

const H = 3600e3;
const stred = (list) => { const s = [...list].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };

/** Co jde spočítat bez AI: kolik kdo píše, kdo se ozve první po delším tichu a za jak dlouho kdo odepisuje. ja = kolikátý ze jmen je uživatel. */
export function cisla(zpravy, ja) {
  const pocet = [0, 0]; const prvni = [0, 0]; const ceka = [[], []];
  for (let i = 0; i < zpravy.length; i += 1) {
    const [who, at] = zpravy[i];
    pocet[who] += 1;
    const before = zpravy[i - 1];
    const gap = before ? at - before[1] : Infinity;
    if (gap >= 8 * H) prvni[who] += 1;
    else if (before[0] !== who && gap >= 0) ceka[who].push(gap);
  }
  const on = 1 - ja;
  const dost = prvni[0] + prvni[1] >= 6 && ceka[0].length >= 10 && ceka[1].length >= 10; // z pár chvil by to nic neříkalo
  return {
    ja: pocet[ja], oni: pocet[on], od: zpravy[0]?.[1] ?? null, do: zpravy.at(-1)?.[1] ?? null,
    prvni: dost ? [prvni[ja], prvni[on]] : null,
    odpoved: dost ? [stred(ceka[ja]), stred(ceka[on])].map((x) => Math.round(x / 60e3)) : null, // v minutách
  };
}

const den = (at) => { const d = new Date(at); return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}`; };
const hodin = (at) => { const d = new Date(at); return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

/** Konec chatu jako řádky pro rozbor ([P | L | T, text]), nejvýš tolik znaků. Čas se píše jen po pauze, ať nežere místo. */
export function konecZ(zpravy, ja, znaku = 58000) {
  const out = [];
  let size = 0;
  let i = zpravy.length;
  while (i > 0) {
    const [who, at, text] = zpravy[i - 1];
    const t = text.slice(0, 2000);
    const pause = i === 1 || at - zpravy[i - 2][1] >= 3 * H || den(at) !== den(zpravy[i - 2][1]);
    if (size + t.length + 4 + (pause ? 20 : 0) > znaku) break;
    out.push([who === ja ? 'P' : 'L', t]);
    if (pause) out.push(['T', `${den(at)} ${hodin(at)}`]);
    size += t.length + 4 + (pause ? 20 : 0);
    i -= 1;
  }
  return { radky: out.reverse(), left: i };
}
