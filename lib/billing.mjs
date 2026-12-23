// Předplatné přes Stripe: platba (Checkout), webhooky, které zapisují, do kdy má zkratka předplatné,
// a zákaznický portál Stripe, kde si člověk předplatné zruší nebo změní kartu.
// Cena se nastavuje ve Stripu (STRIPE_PRICE je ID ceny), v kódu žádná není.
// Bez STRIPE_SECRET_KEY, STRIPE_PRICE a STRIPE_WEBHOOK_SECRET je placení vypnuté a odpovědi jsou zdarma (jen se stropy).
import { validPhoneKey } from './ids.mjs';

const clean = (v) => String(v ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
const GRACE = 86400; // den navíc, kdyby se obnovení předplatného o chvilku opozdilo
const idOf = (x) => (typeof x === 'string' ? x : x?.id || null);
// Nové verze API mají konec období na položce předplatného, starší přímo na předplatném.
const periodEnd = (sub) => sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? null;

const EVERY = { day: 'denně', week: 'týdně', month: 'měsíčně', year: 'ročně' };
const UNITS = { day: ['den', 'dny', 'dní'], week: ['týden', 'týdny', 'týdnů'], month: ['měsíc', 'měsíce', 'měsíců'], year: ['rok', 'roky', 'let'] };

/** „199 Kč měsíčně“, „49 Kč týdně“, „999 Kč každé 3 měsíce“. */
function priceLabel(p) {
  const fraction = p.unit_amount % 100 ? 2 : 0;
  const amount = new Intl.NumberFormat('cs-CZ', {
    style: 'currency', currency: String(p.currency || 'czk').toUpperCase(), minimumFractionDigits: fraction, maximumFractionDigits: fraction,
  }).format(p.unit_amount / 100);
  const r = p.recurring;
  if (!r) return amount;
  const n = r.interval_count || 1;
  if (n === 1) return `${amount} ${EVERY[r.interval] || ''}`.trim();
  const unit = UNITS[r.interval] || ['', '', ''];
  return n < 5 ? `${amount} každé ${n} ${unit[1]}` : `${amount} každých ${n} ${unit[2]}`;
}

// Jen pro automatické testy: STRIPE_API_BASE pošle volání na napodobeninu Stripe místo skutečného API.
function testHost() {
  const base = clean(process.env.STRIPE_API_BASE);
  if (!base) return {};
  const u = new URL(base);
  return { host: u.hostname, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), protocol: u.protocol.replace(':', '') };
}

/** trouble(kód, text) = problém, který má majitel vidět v přehledu a v logu. */
export async function createBilling({ phones, trouble = () => {} }) {
  const key = clean(process.env.STRIPE_SECRET_KEY);
  const price = clean(process.env.STRIPE_PRICE);
  const hookSecret = clean(process.env.STRIPE_WEBHOOK_SECRET);
  // přihlašovací odkaz do portálu Stripe přes e-mail (pro lidi, kteří nemají po ruce iPhone se zkratkou)
  const loginLink = clean(process.env.STRIPE_PORTAL_URL);
  const portalUrl = /^https:\/\/\S+$/.test(loginLink) ? loginLink : null;
  if (!key || !price || !hookSecret) {
    return { enabled: false, portalUrl, reason: 'chybí STRIPE_SECRET_KEY, STRIPE_PRICE nebo STRIPE_WEBHOOK_SECRET' };
  }
  const { default: Stripe } = await import('stripe');
  const stripe = new Stripe(key, { maxNetworkRetries: 1, timeout: 15000, ...testHost() });

  let cached = null;
  /** Cena tak, jak ji ukazuje web. Bere se ze Stripu a 10 minut se pamatuje. */
  async function plan() {
    if (cached && cached.until > Date.now()) return cached.value;
    const p = await stripe.prices.retrieve(price);
    const r = p.recurring;
    const months = r ? { month: 1, year: 12, week: 12 / 52, day: 12 / 365 }[r.interval] * (r.interval_count || 1) : null;
    // monthly = kolik je to za měsíc, jen pro přehled majitele
    const value = { label: priceLabel(p), monthly: months ? p.unit_amount / 100 / months : null, currency: String(p.currency || 'czk').toUpperCase() };
    cached = { value, until: Date.now() + 10 * 60 * 1000 };
    return value;
  }

  let portalReady = null;
  /**
   * Je ve Stripu nastavený zákaznický portál? (Stripe → Settings → Billing → Customer portal → Save.)
   * Bez něj nejde předplatné zrušit z webu, takže web zrušení neslibuje. Pamatuje se 10 minut.
   */
  async function canManage() {
    if (portalReady && portalReady.until > Date.now()) return portalReady.value;
    let value = false;
    let ttl = 10 * 60 * 1000;
    // výpadek Stripu se pamatuje jen minutu: jinak by web 10 minut tvrdil, že předplatné nejde zrušit
    try { value = (await stripe.billingPortal.configurations.list({ limit: 1 })).data.length > 0; } catch { value = false; ttl = 60 * 1000; }
    portalReady = { value, until: Date.now() + ttl };
    return value;
  }

  /** Platební stránka Stripe pro jednu zkratku: { id, url }. customer = zákazník z dřívějšího předplatného. */
  async function checkout(phone, backToken, appUrl, customer) {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      client_reference_id: phone,
      metadata: { phone },
      subscription_data: { metadata: { phone } },
      ...(customer ? { customer } : {}),
      locale: 'cs',
      success_url: `${appUrl}/ucet?hotovo=1#t=${backToken}`,
      cancel_url: `${appUrl}/ucet#t=${backToken}`,
      // Server si rozdělanou platbu pamatuje hodinu. Stránka otevřená déle by šla zaplatit vedle novější a běžela by dvě předplatná.
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    });
    return { id: session.id, url: session.url };
  }

  /**
   * Stav rozdělané platby: { status: open | complete | expired, url, active = předplatné z ní běží }.
   * save = zaplacené předplatné rovnou zapsat. Po návratu z platby se tak zapne hned, i když webhook ze Stripu mešká
   * (nebo je ve Stripu špatně nastavený).
   */
  async function checkoutState(id, { save = false } = {}) {
    const session = await stripe.checkout.sessions.retrieve(id);
    let active = false;
    if (session.status === 'complete' && session.subscription) {
      const sub = await stripe.subscriptions.retrieve(idOf(session.subscription));
      active = ['active', 'trialing', 'past_due'].includes(sub.status);
      if (save) await sync(sub, session.client_reference_id || session.metadata?.phone);
    }
    return { status: session.status, url: session.url || null, active };
  }

  /** Odkaz do zákaznického portálu Stripe pro zákazníka jedné zkratky (zrušení, karta, faktury). */
  async function portal(customer, returnUrl) {
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl, locale: 'cs' });
    return session.url;
  }

  /** Živý stav předplatného ze Stripu. save = rovnou ho i zapsat, když zpráva ze Stripu nedorazila. */
  async function subscription(id, { save = false } = {}) {
    const sub = await stripe.subscriptions.retrieve(id);
    if (save) await sync(sub);
    const end = periodEnd(sub);
    return {
      status: sub.status,
      periodEnd: end ? new Date(end * 1000).toISOString() : null,
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end || sub.cancel_at),
    };
  }

  /** Sleva za pozvání kamaráda: kredit u zákazníka ve Stripu, sám se odečte z další platby. share = část ceny (0.5 = půlka). */
  async function credit(customer, share, once) {
    const p = await stripe.prices.retrieve(price);
    await stripe.customers.createBalanceTransaction(customer, {
      amount: -Math.round(p.unit_amount * share), currency: p.currency, description: 'Sleva za pozvání kamaráda',
    }, { idempotencyKey: `pozvanka-${once}` });
  }

  async function sync(sub, hint) {
    const meta = sub.metadata?.phone;
    const phone = validPhoneKey(meta) ? meta : validPhoneKey(hint) ? hint : null;
    const active = ['active', 'trialing', 'past_due'].includes(sub.status);
    const end = periodEnd(sub);
    const row = phone ? await phones.get(phone) : null;
    if (row?.stripe_subscription && row.stripe_subscription !== sub.id && row.plus_until && new Date(row.plus_until) > new Date()) {
      // Konec starého předplatného nesmí vypnout jiné, které běží (předplatné obnovené po zrušení, nebo dvě najednou).
      if (!active) return;
      // Dvě běžící naráz: člověk by platil dvakrát. Zrušit a vrátit peníze musí majitel, tak ať to vidí.
      if (['active', 'trialing', 'past_due'].includes(row.sub_status)) trouble('dve_predplatna', `Stripe: jeden člověk má dvě běžící předplatná (${row.stripe_subscription} a ${sub.id}). Jedno ve Stripu zruš a peníze za něj vrať.`);
    }
    await phones.setPlan(phone ? { phone } : { subscription: sub.id }, {
      stripe_customer: idOf(sub.customer),
      stripe_subscription: sub.id,
      sub_status: sub.status,
      plus_until: active && end ? new Date((end + GRACE) * 1000).toISOString() : null,
    });
  }

  /** Webhook ze Stripe. raw = přesné bajty těla (kvůli podpisu). */
  async function webhook(raw, signature) {
    let event;
    try {
      event = await stripe.webhooks.constructEventAsync(raw, signature, hookSecret);
    } catch {
      throw Object.assign(new Error('bad_signature'), { status: 400 });
    }
    const o = event.data.object;
    switch (event.type) {
      case 'checkout.session.completed':
        if (o.mode === 'subscription' && o.subscription) {
          await sync(await stripe.subscriptions.retrieve(idOf(o.subscription)), o.client_reference_id || o.metadata?.phone);
        }
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        // Stripe neposílá události popořadě a po výpadku je posílá znovu: stará „created“ (ještě nezaplaceno) by přišla po
        // „zaplaceno“ a vzala předplatné tomu, kdo zaplatil. Proto vždy aktuální stav přímo ze Stripu.
        await sync(await stripe.subscriptions.retrieve(o.id));
        break;
      case 'invoice.paid': {
        const id = o.parent?.subscription_details?.subscription || o.subscription;
        if (id) await sync(await stripe.subscriptions.retrieve(idOf(id)));
        break;
      }
      default:
        break;
    }
    return event.type;
  }

  return { enabled: true, test: /^[rs]k_test_/.test(key), portalUrl, plan, canManage, checkout, checkoutState, portal, subscription, credit, webhook };
}
