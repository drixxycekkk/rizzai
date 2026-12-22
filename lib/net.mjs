// Síť, ze které požadavek přišel, pro limity proti zneužití.
/**
 * Síť, ze které požadavek přišel: IPv4 celá, z IPv6 jen prvních 64 bitů. Telefon si zbytek IPv6 adresy
 * sám mění, takže by se limity na jednu adresu daly obejít obyčejným střídáním adres.
 */
export function netOf(ip) {
  const s = String(ip || '').trim().toLowerCase().replace(/%.*$/, '').replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '');
  if (!s) return 'unknown';
  if (!s.includes(':')) return s;
  const [head, tail = ''] = s.split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const full = [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}
