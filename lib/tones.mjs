// Tón odpovědí, který si člověk vybere v nastavení. Výchozí je „Podle chatu“: styl i nálada se berou ze snímku.
// prompt se přidá k požadavku na Claude, label a hint ukazuje web.
const KEEP_STYLE = 'Styl psaní (háčky, velká písmena, tečky, emoji, slang) pořád kopíruj podle jeho zpráv.';

export const TONES = {
  auto: {
    label: 'Podle chatu',
    hint: 'Drží se tvého stylu a nálady konverzace.',
    prompt: '',
  },
  flirt: {
    label: 'Víc flirtu',
    hint: 'Hravě a s jiskrou. V práci, v rodině a u nabídek se nepoužije.',
    prompt: `Uživatel chce odpovědi víc do flirtu: hravě, s jiskrou a sebevědomě, ale přirozeně a bez balicích frází. Když je konverzace vážná nebo smutná, druhá strana flirt neopětuje, nebo to není rande (kamarád, rodina, práce, obchod, cizí člověk), flirt úplně vynech. ${KEEP_STYLE}`,
  },
  humor: {
    label: 'Víc humoru',
    hint: 'Lehký vtip a nadsázka.',
    prompt: `Uživatel chce vtipnější odpovědi: lehký humor, nadsázka nebo vtipná narážka na něco z chatu, žádné trapné vtipy. Když je konverzace vážná nebo smutná, humor vynech. ${KEEP_STYLE}`,
  },
  short: {
    label: 'Stručně',
    hint: 'Co nejkratší, klidně pár slov.',
    prompt: `Uživatel chce co nejkratší odpovědi: jedna krátká věta, klidně jen pár slov. ${KEEP_STYLE}`,
  },
  warm: {
    label: 'Mile',
    hint: 'Vřele a se zájmem o druhou stranu.',
    prompt: `Uživatel chce vřelé a milé odpovědi: s pochopením a zájmem o druhou stranu, ale ne podlézavě. ${KEEP_STYLE}`,
  },
};

export const DEFAULT_TONE = 'auto';
export const validTone = (t) => typeof t === 'string' && Object.hasOwn(TONES, t);
export const toneOf = (t) => (validTone(t) ? t : DEFAULT_TONE);
/** Seznam pro web: [{ id, label, hint }]. */
export const toneList = () => Object.entries(TONES).map(([id, t]) => ({ id, label: t.label, hint: t.hint }));
