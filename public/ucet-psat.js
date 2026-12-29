// Společné kousky pro nastavení: prvek, pevné mezery a černá bublina, do které se píše (ucet.js, ucet-cile.js).
export const el = (tag, name, text) => { const e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; };
/** Pevné mezery: po jednopísmenných slovech a po číslech, ať nezůstanou na konci řádku. */
export const nbsp = (s) => s.replace(/(^|\s)(\S) /g, '$1$2\u00a0').replace(/(\d\.?) (?=\S)/g, '$1\u00a0');

/** Pole, které roste s textem. */
export function growing(hint, label, most) {
  const text = el('textarea');
  text.rows = 1; text.maxLength = most; text.placeholder = hint;
  text.setAttribute('aria-label', label);
  const grow = () => { text.style.height = 'auto'; text.style.height = `${text.scrollHeight}px`; };
  text.addEventListener('input', grow);
  return text;
}

/**
 * Černá bublina, do které se píše. save(text, copied) vrací, jestli se to povedlo.
 * copy = zpráva se rovnou zkopíruje, most = nejvíc znaků, ready = smí se už odeslat?
 */
export function writer(hint, label, save, { copy = true, most = 200, ready = () => true } = {}) {
  const box = el('form', 'psat');
  const text = growing(hint, label, most);
  text.enterKeyHint = 'send';
  const go = el('button', 'poslat');
  go.type = 'submit'; go.disabled = true;
  go.setAttribute('aria-label', copy ? 'Uložit a zkopírovat' : 'Uložit');
  go.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5.5M5.8 11.4 12 5.2l6.200 6.200" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const fit = () => { go.disabled = !text.value.trim() || !ready(); };
  text.addEventListener('input', fit);
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!go.disabled) box.requestSubmit(); } });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const said = text.value.replace(/\s+/g, ' ').trim();
    if (!said || !ready() || box.classList.contains('jede')) return;
    // kopírovat jde jen hned při klepnutí, po odpovědi serveru už by to Safari nedovolilo
    const copied = copy ? navigator.clipboard?.writeText(said).then(() => true, () => false) ?? Promise.resolve(false) : Promise.resolve(false);
    box.classList.add('jede');
    text.readOnly = true; go.disabled = true;
    if (!await save(said, copied)) { box.classList.remove('jede'); text.readOnly = false; fit(); }
  });
  box.append(text, go);
  /** Napíše do bubliny text, jako by ho napsal člověk. */
  box.fill = (v) => { text.value = v; text.dispatchEvent(new Event('input', { bubbles: true })); };
  box.check = fit;
  return box;
}
