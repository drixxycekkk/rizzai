// Účty, limity a pozvánky přes Supabase. Server používá service_role klíč (jen na serveru, nikdy v prohlížeči).
// Bez SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY vrací { enabled: false } a appka jede po staru (vše v zařízení).

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));

export const LIMITS = {
  freePerDay: num(process.env.CODEPSAT_FREE_PER_DAY, 1),
  ipCap: num(process.env.CODEPSAT_IP_CAP, 10), // analýz zdarma z jedné IP adresy denně (0 = vypnuto)
  plusCap: num(process.env.CODEPSAT_PLUS_CAP, 100), // strop pro Plus denně, proti zneužití
  extrasCap: num(process.env.CODEPSAT_EXTRAS_CAP, 150), // další odpovědi a úpravy denně
  inviteGoal: 2,
  inviteReward: 3,
};

export async function createAccounts() {
  // hodnoty mohou přijít s mezerami nebo uvozovkami z kopírování
  const clean = (v) => String(v || '').trim().replace(/^['"]|['"]$/g, '').trim().replace(/\/+$/, '');
  const url = clean(process.env.SUPABASE_URL);
  const service = clean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anon = clean(process.env.SUPABASE_ANON_KEY);
  if (!url || !service || !anon) {
    return { enabled: false, reason: 'Chybí SUPABASE_URL, SUPABASE_ANON_KEY nebo SUPABASE_SERVICE_ROLE_KEY.' };
  }
  if (!/^https?:\/\/\S+$/.test(url)) {
    return { enabled: false, reason: 'SUPABASE_URL nevypadá jako adresa (má být https://….supabase.co).' };
  }
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  async function rpc(fn, args) {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw Object.assign(new Error(`db ${fn}: ${error.message}`), { status: 500, code: 'db' });
    return data;
  }

  /** Ověří přihlášení z hlavičky Authorization: Bearer <jwt>. Vrací uživatele nebo null. */
  async function userFrom(req) {
    const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
    if (!m) return null;
    const { data, error } = await db.auth.getUser(m[1]);
    if (error || !data?.user) return null;
    return data.user;
  }

  return {
    enabled: true,
    db,
    publicConfig: {
      supabaseUrl: url,
      supabaseAnonKey: anon,
      providers: (process.env.AUTH_PROVIDERS || 'email,google').split(',').map((s) => s.trim()).filter(Boolean),
    },
    userFrom,
    state: (userId) => rpc('account_state', { p_user: userId }),
    consume: (userId, ip) => rpc('consume_credit', {
      p_user: userId, p_ip: ip, p_free_per_day: LIMITS.freePerDay, p_ip_cap: LIMITS.ipCap, p_plus_cap: LIMITS.plusCap,
    }),
    refund: (userId, kind, ip) => rpc('refund_credit', { p_user: userId, p_kind: kind, p_ip: ip }),
    bumpExtra: (userId) => rpc('bump_extra', { p_user: userId, p_cap: LIMITS.extrasCap }),
    joinInvite: (userId, code) => rpc('join_invite', {
      p_user: userId, p_code: code, p_goal: LIMITS.inviteGoal, p_reward: LIMITS.inviteReward,
    }),
    async profile(userId) {
      const { data, error } = await db.from('profiles').select('*').eq('id', userId).single();
      if (error) throw Object.assign(new Error(`db profile: ${error.message}`), { status: 500 });
      return data;
    },
    async updateProfile(match, patch) {
      const { error } = await db.from('profiles').update(patch).match(match);
      if (error) throw Object.assign(new Error(`db update: ${error.message}`), { status: 500 });
    },
  };
}
