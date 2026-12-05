-- codepsat: databáze v Supabase.
-- Spuštění: Supabase → SQL Editor → New query → vlož celý soubor → Run.
-- Jde spustit opakovaně (nic nesmaže).
--
-- Do tabulek smí jen server (service_role klíč). Prohlížeč do nich nevidí:
-- RLS je zapnuté a žádná pravidla pro anon/authenticated nejsou.

-- ---------- Pomocné ----------
create or replace function public.gen_code(n int default 6)
returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, n)
$$;

-- Den podle českého času (analýza zdarma se obnovuje o půlnoci).
create or replace function public.cz_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Prague')::date
$$;

-- ---------- Tabulky ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  invite_code text not null unique default public.gen_code(6),
  bonus int not null default 0 check (bonus >= 0),            -- analýzy navíc za pozvané kámoše
  bonus_full int not null default 0 check (bonus_full >= 0),  -- celé rozbory od kámoše
  invite_rewarded boolean not null default false,
  plan_tier text check (plan_tier in ('month', 'week')),
  plan_until timestamptz,
  plan_canceled boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text
);

create table if not exists public.usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  free_used int not null default 0,  -- analýzy zdarma
  total int not null default 0,      -- všechny analýzy (strop i pro Plus)
  extras int not null default 0,     -- další odpovědi a úpravy
  primary key (user_id, day)
);

create table if not exists public.ip_usage (
  ip text not null,
  day date not null,
  free_used int not null default 0,
  primary key (ip, day)
);

create table if not exists public.invite_joins (
  user_id uuid primary key references public.profiles (id) on delete cascade,  -- každý se přidá jen jednou
  code text not null references public.profiles (invite_code) on update cascade,
  created_at timestamptz not null default now()
);
create index if not exists invite_joins_code on public.invite_joins (code);

alter table public.profiles enable row level security;
alter table public.usage enable row level security;
alter table public.ip_usage enable row level security;
alter table public.invite_joins enable row level security;

-- ---------- Nový uživatel → profil ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Stav účtu pro appku ----------
create or replace function public.account_state(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  u public.usage;
  joined int;
begin
  insert into public.profiles (id) values (p_user) on conflict do nothing;
  select * into p from public.profiles where id = p_user;
  select * into u from public.usage where user_id = p_user and day = public.cz_today();
  select count(*) into joined from public.invite_joins where code = p.invite_code;
  return jsonb_build_object(
    'plus', p.plan_until is not null and p.plan_until > now(),
    'plan', case when p.plan_until is null then null else jsonb_build_object(
      'tier', p.plan_tier, 'until', p.plan_until, 'canceled', p.plan_canceled) end,
    'freeUsed', coalesce(u.free_used, 0),
    'bonus', p.bonus,
    'bonusFull', p.bonus_full,
    'invite', jsonb_build_object('code', p.invite_code, 'joined', joined, 'rewarded', p.invite_rewarded),
    'hasBilling', p.stripe_customer_id is not null
  );
end $$;

-- ---------- Odečtení analýzy (atomicky) ----------
-- Pořadí: Plus → celý rozbor od kámoše → denní zdarma → bonus za pozvánky.
-- Vrací { ok, kind, full } nebo { ok:false, reason }.
create or replace function public.consume_credit(
  p_user uuid, p_ip text, p_free_per_day int default 1, p_ip_cap int default 10, p_plus_cap int default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  d date := public.cz_today();
  u public.usage;
  ipu int;
begin
  insert into public.profiles (id) values (p_user) on conflict do nothing;
  select * into p from public.profiles where id = p_user for update;
  insert into public.usage (user_id, day) values (p_user, d) on conflict do nothing;
  select * into u from public.usage where user_id = p_user and day = d for update;

  if p.plan_until is not null and p.plan_until > now() then
    if p_plus_cap > 0 and u.total >= p_plus_cap then
      return jsonb_build_object('ok', false, 'reason', 'plus_cap');
    end if;
    update public.usage set total = total + 1 where user_id = p_user and day = d;
    return jsonb_build_object('ok', true, 'kind', 'plus', 'full', true);
  end if;

  if p.bonus_full > 0 then
    update public.profiles set bonus_full = bonus_full - 1 where id = p_user;
    update public.usage set total = total + 1 where user_id = p_user and day = d;
    return jsonb_build_object('ok', true, 'kind', 'bonus_full', 'full', true);
  end if;

  if u.free_used < p_free_per_day then
    if p_ip_cap > 0 and p_ip is not null then
      select free_used into ipu from public.ip_usage where ip = p_ip and day = d;
      if coalesce(ipu, 0) >= p_ip_cap then
        return jsonb_build_object('ok', false, 'reason', 'ip_cap');
      end if;
      insert into public.ip_usage (ip, day, free_used) values (p_ip, d, 1)
        on conflict (ip, day) do update set free_used = public.ip_usage.free_used + 1;
    end if;
    update public.usage set free_used = free_used + 1, total = total + 1 where user_id = p_user and day = d;
    return jsonb_build_object('ok', true, 'kind', 'free', 'full', false);
  end if;

  if p.bonus > 0 then
    update public.profiles set bonus = bonus - 1 where id = p_user;
    update public.usage set total = total + 1 where user_id = p_user and day = d;
    return jsonb_build_object('ok', true, 'kind', 'bonus', 'full', false);
  end if;

  return jsonb_build_object('ok', false, 'reason', 'limit');
end $$;

-- Vrácení analýzy, když AI selže.
create or replace function public.refund_credit(p_user uuid, p_kind text, p_ip text)
returns void language plpgsql security definer set search_path = '' as $$
declare d date := public.cz_today();
begin
  update public.usage set total = greatest(0, total - 1) where user_id = p_user and day = d;
  if p_kind = 'bonus_full' then
    update public.profiles set bonus_full = bonus_full + 1 where id = p_user;
  elsif p_kind = 'bonus' then
    update public.profiles set bonus = bonus + 1 where id = p_user;
  elsif p_kind = 'free' then
    update public.usage set free_used = greatest(0, free_used - 1) where user_id = p_user and day = d;
    if p_ip is not null then
      update public.ip_usage set free_used = greatest(0, free_used - 1) where ip = p_ip and day = d;
    end if;
  end if;
end $$;

-- Další odpovědi a úpravy: denní strop proti zneužití. Vrací true, když je ještě volno.
create or replace function public.bump_extra(p_user uuid, p_cap int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d date := public.cz_today(); n int;
begin
  insert into public.profiles (id) values (p_user) on conflict do nothing;
  insert into public.usage (user_id, day, extras) values (p_user, d, 1)
    on conflict (user_id, day) do update set extras = public.usage.extras + 1
    returning extras into n;
  return n <= p_cap;
end $$;

-- ---------- Pozvánky ----------
-- Nový účet se přidá ke kódu kámoše: dostane 1 celý rozbor; kámoš po p_goal lidech +p_reward analýz.
-- Platí jen pro účty mladší než 2 dny (ať si starý účet nepřidává bonusy).
create or replace function public.join_invite(p_user uuid, p_code text, p_goal int default 2, p_reward int default 3)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  owner public.profiles;
  joined int;
begin
  insert into public.profiles (id) values (p_user) on conflict do nothing;
  select * into me from public.profiles where id = p_user;
  select * into owner from public.profiles where invite_code = upper(p_code) for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'bad_code'); end if;
  if owner.id = p_user then return jsonb_build_object('ok', false, 'reason', 'own_code'); end if;
  if exists (select 1 from public.invite_joins where user_id = p_user) then
    return jsonb_build_object('ok', false, 'reason', 'already');
  end if;
  if me.created_at < now() - interval '2 days' then
    return jsonb_build_object('ok', false, 'reason', 'not_new');
  end if;

  insert into public.invite_joins (user_id, code) values (p_user, owner.invite_code);
  update public.profiles set bonus_full = bonus_full + 1 where id = p_user;

  select count(*) into joined from public.invite_joins where code = owner.invite_code;
  if joined >= p_goal and not owner.invite_rewarded then
    update public.profiles set bonus = bonus + p_reward, invite_rewarded = true where id = owner.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Funkce smí volat jen server.
revoke all on function public.account_state(uuid) from public, anon, authenticated;
revoke all on function public.consume_credit(uuid, text, int, int, int) from public, anon, authenticated;
revoke all on function public.refund_credit(uuid, text, text) from public, anon, authenticated;
revoke all on function public.bump_extra(uuid, int) from public, anon, authenticated;
revoke all on function public.join_invite(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.account_state(uuid) to service_role;
grant execute on function public.consume_credit(uuid, text, int, int, int) to service_role;
grant execute on function public.refund_credit(uuid, text, text) to service_role;
grant execute on function public.bump_extra(uuid, int) to service_role;
grant execute on function public.join_invite(uuid, text, int, int) to service_role;
