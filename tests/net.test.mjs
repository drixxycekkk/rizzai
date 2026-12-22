// Síť pro limity (lib/net.mjs): IPv6 se bere po /64, ať se limity nedají obejít střídáním adres.
import { netOf } from '../lib/net.mjs';

let bad = 0;
const ok = (label, cond, got) => { if (!cond) bad += 1; console.log(cond ? 'ok   ' : 'CHYBA', label, cond ? '' : JSON.stringify(got)); };

ok('IPv4 zůstane celá', netOf('203.0.113.5') === '203.0.113.5', netOf('203.0.113.5'));
ok('IPv4 zabalená v IPv6 → IPv4', netOf('::ffff:203.0.113.5') === '203.0.113.5', netOf('::ffff:203.0.113.5'));
ok('IPv6 → prvních 64 bitů', netOf('2001:db8:1:2:3:4:5:6') === '2001:db8:1:2::/64', netOf('2001:db8:1:2:3:4:5:6'));
ok('IPv6 s nulami a zkratkou → stejná síť', netOf('2001:0db8:0001:0002::a') === '2001:db8:1:2::/64', netOf('2001:0db8:0001:0002::a'));
ok('dvě adresy ze stejné /64 → stejná síť', netOf('2001:db8:1:2::a') === netOf('2001:db8:1:2:ffff::b'));
ok('jiná /64 → jiná síť', netOf('2001:db8:1:2::a') !== netOf('2001:db8:1:3::a'));
ok('krátký zápis 2001:db8::1', netOf('2001:db8::1') === '2001:db8:0:0::/64', netOf('2001:db8::1'));
ok('zóna za % se zahodí', netOf('fe80::1%en0') === 'fe80:0:0:0::/64', netOf('fe80::1%en0'));
ok('velká písmena', netOf('2001:DB8:1:2::A') === '2001:db8:1:2::/64', netOf('2001:DB8:1:2::A'));
ok('prázdná adresa → unknown', netOf('') === 'unknown' && netOf(undefined) === 'unknown');

console.log(bad ? `\n${bad} CHYB` : '\nSítě v pořádku');
process.exit(bad ? 1 : 0);
