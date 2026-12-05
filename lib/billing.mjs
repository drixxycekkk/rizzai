// Předplatné Plus přes Stripe: platba (Checkout), správa a zrušení (Customer Portal), webhooky.
// Bez STRIPE_SECRET_KEY a cen vrací { enabled: false } a appka ukazuje testovací platbu.

export async function createBilling(accounts) {
  const key = process.env.STRIPE_SECRET_KEY;
  const prices = { month: process.env.STRIPE_PRICE_MONTH, week: process.env.STRIPE_PRICE_WEEK };
  const hookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!accounts.enabled) return { enabled: false, reason: 'Platby potřebují účty (Supabase).' };
  if (!key || !prices.month || !prices.week || !hookSecret) {
    return { enabled: false, reason: 'Chybí STRIPE_SECRET_KEY, STRIPE_PRICE_MONTH, STRIPE_PRICE_WEEK nebo STRIPE_WEBHOOK_SECRET.' };
  }
  const { default: Stripe } = await import('stripe');
  const stripe = new Stripe(key);
  const tierOf = (priceId) => Object.keys(prices).find((t) => prices[t] === priceId) || null;

  async function customerFor(user) {
    const p = await accounts.profile(user.id);
    if (p.stripe_customer_id) return p.stripe_customer_id;
    const c = await stripe.customers.create({ email: user.email || undefined, metadata: { user_id: user.id } });
    await accounts.updateProfile({ id: user.id }, { stripe_customer_id: c.id });
    return c.id;
  }

  /** Odkaz na platební stránku Stripe. */
  async function checkout(user, tier, appUrl) {
    if (!prices[tier]) throw Object.assign(new Error('bad_tier'), { status: 400 });
    const customer = await customerFor(user);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      line_items: [{ price: prices[tier], quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      locale: 'cs',
      success_url: `${appUrl}?checkout=success`,
      cancel_url: `${appUrl}?checkout=cancel`,
    });
    return session.url;
  }

  /** Odkaz na správu předplatného (zrušení, karta, faktury). */
  async function portal(user, appUrl) {
    const p = await accounts.profile(user.id);
    if (!p.stripe_customer_id) throw Object.assign(new Error('no_customer'), { status: 404 });
    const s = await stripe.billingPortal.sessions.create({ customer: p.stripe_customer_id, return_url: appUrl, locale: 'cs' });
    return s.url;
  }

  // Nové verze API mají konec období na položce, starší přímo na předplatném.
  const periodEnd = (sub) => sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? null;

  async function syncSubscription(sub) {
    const userId = sub.metadata?.user_id;
    const match = userId ? { id: userId } : { stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id };
    const active = ['active', 'trialing', 'past_due'].includes(sub.status);
    const end = periodEnd(sub);
    await accounts.updateProfile(match, {
      stripe_subscription_id: sub.id,
      plan_tier: tierOf(sub.items?.data?.[0]?.price?.id) || 'month',
      plan_until: active && end ? new Date(end * 1000).toISOString() : new Date().toISOString(),
      plan_canceled: !active || !!sub.cancel_at_period_end || !!sub.cancel_at,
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
          await syncSubscription(await stripe.subscriptions.retrieve(o.subscription));
        }
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await syncSubscription(o);
        break;
      case 'invoice.paid':
        if (o.parent?.subscription_details?.subscription || o.subscription) {
          const id = o.parent?.subscription_details?.subscription || o.subscription;
          await syncSubscription(await stripe.subscriptions.retrieve(typeof id === 'string' ? id : id.id));
        }
        break;
      default:
        break;
    }
    return event.type;
  }

  return { enabled: true, checkout, portal, webhook };
}
