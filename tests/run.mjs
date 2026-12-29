// Spustí všechny testy (npm test). Nic nevolá skutečné Claude API, Stripe ani Supabase: všechno jsou napodobeniny.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = ['cile.test.mjs', 'vzory.test.mjs', 'ty.test.mjs', 'fit.test.mjs', 'spice.test.mjs', 'screen.test.mjs', 'net.test.mjs', 'ukazky.test.mjs', 'zkratka.test.mjs', 'uceni.test.mjs', 'lide.test.mjs', 'podobni.test.mjs', 'model.test.mjs', 'penize.test.mjs', 'snimky.test.mjs', 'rozbor.test.mjs', 'uklid.test.mjs', 'server.test.mjs'];
let failed = 0;
for (const f of files) {
  const r = spawnSync('node', [path.join(dir, f)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout}${r.stderr}`;
  const errors = out.split('\n').filter((l) => /^CHYBA|PÁD TESTU|neshod [1-9]/.test(l));
  const bad = r.status !== 0 || errors.length > 0;
  if (bad) failed += 1;
  const oks = (out.match(/^ok\b/gm) || []).length;
  console.log(`${bad ? 'CHYBA' : 'ok   '} ${f}: ${oks} kontrol v pořádku${errors.length ? `, ${errors.length} chyb` : ''}`);
  for (const l of errors.slice(0, 20)) console.log(`      ${l.slice(0, 240)}`);
}
console.log(failed ? `\n${failed} souborů s chybou` : '\nVšechny testy prošly');
process.exit(failed ? 1 : 0);
