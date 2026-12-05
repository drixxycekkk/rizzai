// Ikony ve stylu SF Symbols (tah 1.8–2.2). Vrací raw SVG pro šablony.
import { raw } from '../core/dom.js';

const s = (body, { w = 24, sw = 2, fill = 'none', cls = '' } = {}) =>
  raw(`<svg class="${cls}" viewBox="0 0 24 24" width="${w}" height="${w}" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`);

export const icon = {
  back: () => s('<path d="M15 5l-7 7 7 7"/>', { sw: 2.2 }),
  close: () => s('<path d="M6 6l12 12M18 6L6 18"/>', { sw: 2.2 }),
  share: () => s('<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/>', { sw: 1.8 }),
  plus: () => s('<path d="M12 5v14"/><path d="M5 12h14"/>', { sw: 1.9 }),
  check: () => s('<path d="M5 12.5l4.5 4.5L19 7.5"/>', { sw: 3 }),
  checkBold: () => s('<path d="M5 12l5 5 9-10"/>', { sw: 3 }),
  lock: (cls = 'lock-ico') => s('<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', { sw: 2, cls }),
  chev: () => s('<path d="M9 5l7 7-7 7"/>', { sw: 2.2, cls: 'chev' }),
  chevDown: () => s('<path d="M6 9l6 6 6-6"/>', { sw: 2.2 }),
  refresh: () => s('<path d="M20 11a8 8 0 0 0-14.6-4.3L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.3L20 16"/><path d="M20 20v-4h-4"/>', { sw: 2 }),
  pencil: () => s('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', { sw: 1.9 }),
  copy: () => s('<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', { sw: 1.9 }),
  arrowUR: () => s('<path d="M7 17L17 7"/><path d="M8 7h9v9"/>', { sw: 2.2 }),
  gear: () => s('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', { sw: 1.7 }),
  trash: () => s('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>', { sw: 1.9 }),
  download: () => s('<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>', { sw: 2 }),
  image: () => s('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', { sw: 1.8 }),
  link: () => s('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', { sw: 1.9 }),
  sparkle: () => s('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>', { sw: 1.8 }),
  bang: () => raw('<span class="bang">!</span>'),
  addSquare: () => s('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>', { sw: 1.8 }),
  apple: () => raw('<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9-1.8 0-3.4 1-4.3 2.6-1.8 3.2-.5 7.9 1.3 10.5.9 1.3 1.9 2.7 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.6-1-2.6-4.2zM13.9 5c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3-1.5z"/></svg>'),
  google: () => raw('<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.5z"/><path fill="#34A853" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.4 1.1-3.9 1.1-3 0-5.5-2-6.4-4.8H1.8v3A11.5 11.5 0 0 0 12 23.5z"/><path fill="#FBBC05" d="M5.6 14.1a6.9 6.9 0 0 1 0-4.3v-3H1.8a11.5 11.5 0 0 0 0 10.3z"/><path fill="#EA4335" d="M12 4.7c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 0 0 1.8 6.8l3.8 3c.9-2.8 3.4-5.1 6.4-5.1z"/></svg>'),
  mail: () => s('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/>', { sw: 1.8 }),
  bolt: () => s('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', { sw: 1.8 }),
  flag: () => s('<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>', { sw: 1.9 }),
  clock: () => s('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', { sw: 2 }),
  paste: () => s('<rect x="6" y="5" width="12" height="16" rx="2.5"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/>', { sw: 1.8 }),
};
