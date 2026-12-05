// Chyby enginu s kódem, podle kterého obrazovka chyby ví, co ukázat.
export class EngineError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const MESSAGES = {
  network: 'Nejde se spojit se serverem. Zkontroluj připojení a zkus to znovu.',
  rate_limit: 'Teď je toho na mě moc naráz. Zkus to za chvilku.',
  auth: 'Přihlášení k AI na serveru neplatí. Je potřeba ho obnovit.',
  ai_unavailable: 'Živá AI teď neběží.',
  refusal: 'Tenhle chat zpracovat nemůžu.',
  max_tokens: 'Odpověď se nevešla. Zkus to znovu, případně s menším počtem screenshotů.',
  bad_json: 'Odpověď se nepovedla přečíst. Zkus to znovu.',
  bad_request: 'Tenhle požadavek server nepřijal. Zkus jiný screenshot.',
  too_large: 'Screenshoty jsou moc velké. Zkus jich poslat méně.',
  auth_required: 'Přihlas se a zkus to znovu.',
  internal: 'Na serveru se něco pokazilo. Zkus to znovu.',
};

export const friendly = (err) => MESSAGES[err?.code] || err?.message || 'Něco se pokazilo. Zkus to znovu.';

export const aborted = () => new EngineError('aborted', 'Zrušeno.');

/** Čekání, které jde zrušit přes AbortSignal. */
export function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(aborted()); return; }
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(aborted()); }, { once: true });
  });
}
