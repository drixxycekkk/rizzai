// Z jakého zařízení podržení přišlo. Zkratka model iPhonu neposílá. Pozná se podle tvaru obrazovky a verze iOS podle jádra systému
// (Darwin), které je v hlavičce User-Agent. Rozměry jsou z Xcode 26; stejnou obrazovku má víc modelů, proto „asi“.
const SCREENS = { // výška snímku při šířce 800 bodů
  1739: 'iPhone 16 Pro, 17 nebo 17 Pro',
  1738: 'iPhone 16 Pro Max nebo 17 Pro Max',
  1737: 'iPhone Air',
  1734: 'iPhone 15, 16 nebo 14 Pro',
  1733: 'iPhone 15, 16 nebo 14 Pro',
  1732: 'iPhone X, 11 Pro, 12 mini nebo 13 mini',
  1731: 'iPhone 11, 12, 13, 14 nebo 16e',
  1730: 'iPhone 11, 12, 13, 14 nebo 16e',
  1423: 'iPhone SE nebo 8',
  1422: 'iPhone SE nebo 8',
};
const WEB = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Macintosh/, 'Mac'], [/Windows/, 'Windows']];

/** agent = hlavička User-Agent, screen = rozměry snímku { w, h } (u snímku nahraného na webu se neznají). */
export function deviceOf(agent, screen) {
  const ua = String(agent || '');
  if (ua.startsWith('Mozilla')) return ['web', WEB.find(([re]) => re.test(ua))?.[1]].filter(Boolean).join(', ');
  const model = screen && SCREENS[Math.round((screen.h / screen.w) * 800)];
  const [, major, minor] = ua.match(/Darwin\/(\d+)\.(\d+)/) || [];
  // Darwin 24.5 = iOS 18.5, Darwin 25.6 = iOS 26.6, Darwin 27.3 = iOS 27.3: Apple systémy přečísloval podle roku a od iOS 27 sedí i Darwin
  const n = Number(major);
  const ios = major && `iOS ${n >= 27 ? n : n >= 25 ? n + 1 : n - 6}.${minor}`;
  return [model ? `asi ${model}` : 'iPhone nebo iPad', ios].filter(Boolean).join(', ');
}
