-- codepsat: odpovědi zdarma, předplatné a nastavení pro každou zkratku a přepisy chatů, ze kterých se učí.
-- Supabase → SQL Editor → New query → vlož celý soubor → Run. Jde spustit opakovaně, nic nesmaže.

create table if not exists public.codepsat_phones (
  id text primary key,                    -- otisk SHA-256 čísla zkratky (samotné číslo zná jen iPhone)
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  free_used integer not null default 0,   -- kolik odpovědí zdarma už zkratka použila
  replies integer not null default 0,     -- všechny hotové odpovědi
  stripe_customer text,
  stripe_subscription text,
  sub_status text,                        -- stav předplatného ve Stripu (active, past_due, canceled…)
  plus_until timestamptz,                 -- do kdy platí předplatné; prázdné = žádné
  tone text,                              -- tón odpovědí zvolený v nastavení (auto, flirt, humor, short, warm); prázdné = podle chatu
  learn boolean,                          -- učení z chatů: true zapnuté, false vypnuté, prázdné = zatím jen stará zkratka (nic se neukládá)
  learn_at timestamptz,                   -- odkdy je učení zapnuté
  style jsonb                             -- co se codepsat naučil: popis stylu a poslední vlastní zprávy člověka
);
-- starší tabulka tyhle sloupce ještě nemá
alter table public.codepsat_phones add column if not exists tone text;
alter table public.codepsat_phones add column if not exists learn boolean;
alter table public.codepsat_phones add column if not exists learn_at timestamptz;
alter table public.codepsat_phones add column if not exists style jsonb;
alter table public.codepsat_phones add column if not exists about text; -- pár věcí o sobě z nastavení (auto, škola, co má rád); AI je použije v odpovědích
-- pozvánky: kdo koho pozval a jestli už za to dostal odměnu
alter table public.codepsat_phones add column if not exists invited_by text references public.codepsat_phones (id) on delete set null;
alter table public.codepsat_phones add column if not exists invite_paid boolean not null default false;
create index if not exists codepsat_phones_invited on public.codepsat_phones (invited_by);
create index if not exists codepsat_phones_subscription on public.codepsat_phones (stripe_subscription);

-- k tabulce smí jen server (service_role), z prohlížeče nikdo
alter table public.codepsat_phones enable row level security;
revoke all on table public.codepsat_phones from anon, authenticated;
grant select, insert, update, delete on table public.codepsat_phones to service_role;

-- Přepisy chatů. Jeden řádek = jedno podržení tlačítka. Text je celý i se jmény, nahoře s kým a z jakého zařízení. Snímek je v úložišti snimky (lib/pictures.mjs)
-- a citlivé chaty se sem nedostanou vůbec. Když člověk učení vypne, jeho řádky se smažou.
create table if not exists public.codepsat_chats (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  phone text not null references public.codepsat_phones (id) on delete cascade,
  app text,                               -- ve které appce (instagram, whatsapp, messenger…)
  kind text,                              -- chat, nebo skupina
  chat text not null,                     -- přepis, na každém řádku jedna zpráva: „já: …“ nebo „protějšek: …“
  reply text,                             -- co codepsat navrhl
  sent text,                              -- co pak člověk opravdu poslal (pozná se z dalšího snímku stejného chatu)
  outcome text,                           -- sent = poslal návrh, edited = upravil si ho, own = napsal něco jiného, again = chtěl jiný návrh, prázdné = nevíme
  tone text,                              -- zvolený tón
  sides_ok boolean,                       -- sedělo rychlé čtení „kdo co napsal“ s pečlivým přepisem
  model text,
  prompt text                             -- verze zadání (lib/prompt.mjs)
);
alter table public.codepsat_chats add column if not exists whom text; -- komu se píše (kamarad, rande, prace, obchod…), pozná to AI
-- jak AI chat pochopila a kudy odpověď šla: situace, tah, odkud, jazyk, na_rade, kolikátý návrh to byl, cesta, ms, verze zkratky
alter table public.codepsat_chats add column if not exists info jsonb;
create index if not exists codepsat_chats_phone on public.codepsat_chats (phone, created_at desc);
create index if not exists codepsat_chats_created on public.codepsat_chats (created_at);
alter table public.codepsat_chats enable row level security;
revoke all on table public.codepsat_chats from anon, authenticated;
grant select, insert, update, delete on table public.codepsat_chats to service_role;

-- Přehled po týdnech: jestli lidi návrhy opravdu posílají a jestli se to zlepšuje.
create or replace view public.codepsat_prehled with (security_invoker = true) as
select
  date_trunc('week', created_at)::date as tyden_od,
  count(*) as chatu,
  count(*) filter (where outcome in ('sent', 'edited', 'own')) as vime_co_poslali,
  count(*) filter (where outcome = 'sent') as poslali_navrh,
  count(*) filter (where outcome = 'edited') as upravili_si_ho,
  count(*) filter (where outcome = 'own') as napsali_neco_jineho,
  round(100.0 * count(*) filter (where outcome in ('sent', 'edited')) / nullif(count(*) filter (where outcome in ('sent', 'edited', 'own')), 0)) as pouzili_navrh_procent,
  round(100.0 * count(*) filter (where sides_ok) / nullif(count(sides_ok), 0)) as kdo_co_napsal_sedi_procent,
  count(*) filter (where outcome = 'again') as chteli_jiny_navrh
from public.codepsat_chats
group by 1
order by 1 desc;
revoke all on table public.codepsat_prehled from anon, authenticated;
grant select on table public.codepsat_prehled to service_role;

-- Odečte jednu odpověď: s předplatným vždycky projde, zdarma jen do p_free. Vrátí i nastavení a naučený styl.
create or replace function public.codepsat_take(p_id text, p_free integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.codepsat_phones;
  settings jsonb;
begin
  insert into public.codepsat_phones (id) values (p_id) on conflict (id) do nothing;
  select * into r from public.codepsat_phones where id = p_id for update;
  settings := jsonb_build_object('tone', r.tone, 'learn', r.learn, 'style', r.style, 'about', r.about);
  if r.plus_until is not null and r.plus_until > now() then
    update public.codepsat_phones set replies = replies + 1, last_used_at = now() where id = p_id;
    return settings || jsonb_build_object('ok', true, 'plus', true, 'left', null);
  end if;
  if r.free_used >= p_free then
    update public.codepsat_phones set last_used_at = now() where id = p_id;
    return settings || jsonb_build_object('ok', false, 'plus', false, 'left', 0);
  end if;
  update public.codepsat_phones
     set free_used = free_used + 1, replies = replies + 1, last_used_at = now()
   where id = p_id;
  return settings || jsonb_build_object('ok', true, 'plus', false, 'left', p_free - r.free_used - 1);
end;
$$;

-- Pozvánky. Odpovědi navíc se odečítají z free_used, takže může být i pod nulou.
-- claim: přiřadí nováčka k tomu, kdo ho pozval (p_code = začátek jeho otisku), a dá mu odpovědi navíc. Jde to jen jednou,
-- jen do 30 dní od prvního použití, bez předplatného a jen k někomu, kdo tu byl dřív (dva lidé se tak nepozvou navzájem).
create or replace function public.codepsat_claim(p_id text, p_code text, p_bonus integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  host public.codepsat_phones;
begin
  if p_code !~ '^[0-9a-f]{10}$' then return false; end if;
  select * into host from public.codepsat_phones where left(id, 10) = p_code and id <> p_id order by created_at limit 1;
  if not found then return false; end if;
  update public.codepsat_phones
     set invited_by = host.id, free_used = free_used - p_bonus
   where id = p_id and invited_by is null and stripe_subscription is null
     and created_at > now() - interval '30 days' and created_at > host.created_at;
  return found;
end;
$$;
create index if not exists codepsat_phones_code on public.codepsat_phones (left(id, 10));

-- settle: připíše odměnu za kamarády, kteří už mají aspoň p_after odpovědí (každý jednou, nejvýš p_max lidí).
create or replace function public.codepsat_settle(p_id text, p_after integer, p_bonus integer, p_max integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  before integer;
  added integer;
  waiting integer;
begin
  perform 1 from public.codepsat_phones where id = p_id for update; -- dva požadavky naráz nepřipíšou odměnu dvakrát
  select count(*) into before from public.codepsat_phones where invited_by = p_id and invite_paid;
  update public.codepsat_phones set invite_paid = true where id in (
    select id from public.codepsat_phones where invited_by = p_id and not invite_paid and replies >= p_after
    order by created_at limit greatest(p_max - before, 0));
  get diagnostics added = row_count;
  if added > 0 then
    update public.codepsat_phones set free_used = free_used - added * p_bonus where id = p_id;
  end if;
  select count(*) into waiting from public.codepsat_phones where invited_by = p_id and not invite_paid;
  return jsonb_build_object('added', added, 'done', before + added, 'waiting', waiting);
end;
$$;
revoke execute on function public.codepsat_claim(text, text, integer) from public, anon, authenticated;
revoke execute on function public.codepsat_settle(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.codepsat_claim(text, text, integer) to service_role;
grant execute on function public.codepsat_settle(text, integer, integer, integer) to service_role;

-- Vrátí odpověď, která se nepovedla (na obrazovce nebyl chat, chyba AI).
create or replace function public.codepsat_refund(p_id text, p_plus boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.codepsat_phones
     set free_used = case when p_plus then free_used else free_used - 1 end,
         replies = greatest(replies - 1, 0)
   where id = p_id;
$$;

revoke execute on function public.codepsat_take(text, integer) from public, anon, authenticated;
revoke execute on function public.codepsat_refund(text, boolean) from public, anon, authenticated;
grant execute on function public.codepsat_take(text, integer) to service_role;
grant execute on function public.codepsat_refund(text, boolean) to service_role;

-- Čísla pro přehled na /admin: kolikrát se co který den stalo. Nic o jednotlivých lidech.
create table if not exists public.codepsat_dny (
  day date not null,
  key text not null,                      -- web, navod, stazeni, zkouska, odpoved, chyba, v_kamarad…
  n bigint not null default 0,
  primary key (day, key)
);
alter table public.codepsat_dny enable row level security;
revoke all on table public.codepsat_dny from anon, authenticated;
grant select, insert, update, delete on table public.codepsat_dny to service_role;

create or replace function public.codepsat_count(p_day date, p_counts jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.codepsat_dny (day, key, n)
  select p_day, e.key, e.value::bigint from jsonb_each_text(p_counts) e
  on conflict (day, key) do update set n = codepsat_dny.n + excluded.n;
$$;

-- Souhrn za posledních p_days dní. Dny jsou podle pražského času.
create or replace function public.codepsat_souhrn(p_days integer, p_free integer)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with mez as (select (now() at time zone 'Europe/Prague')::date - (p_days - 1) as od),
  lide as (
    select p.*, (p.created_at at time zone 'Europe/Prague')::date as den,
           coalesce(p.plus_until > now(), false) as platici
      from public.codepsat_phones p
  ),
  nove as (select * from lide, mez where replies > 0 and den >= mez.od),
  starsi as (select * from lide where replies > 0 and created_at < now() - interval '14 days' and created_at >= now() - interval '90 days')
  select jsonb_build_object(
    'od', (select min(day) from public.codepsat_dny),
    'dny', (select coalesce(jsonb_agg(jsonb_build_object('d', day, 'k', key, 'n', n)), '[]') from public.codepsat_dny, mez where day >= mez.od),
    'nove', (select coalesce(jsonb_agg(x), '[]') from (select den as d, count(*) as n from nove group by den) x),
    'lide', (select jsonb_build_object(
      'celkem', count(*) filter (where replies > 0),
      'aktivni', count(*) filter (where replies > 0 and last_used_at > now() - interval '7 days'),
      'plati', count(*) filter (where platici),
      'dluh', count(*) filter (where platici and sub_status = 'past_due')) from lide),
    'cesta', (select jsonb_build_object(
      'prvni', count(*),
      'dosly', count(*) filter (where free_used >= p_free),
      'plati', count(*) filter (where platici)) from nove),
    'vraci', (select jsonb_build_object('z', count(*), 'zpet', count(*) filter (where last_used_at >= created_at + interval '7 days')) from starsi),
    'navrhy', (select jsonb_build_object(
      'sent', count(*) filter (where outcome = 'sent'),
      'edited', count(*) filter (where outcome = 'edited'),
      'own', count(*) filter (where outcome = 'own'),
      'again', count(*) filter (where outcome = 'again')) from public.codepsat_chats, mez where (created_at at time zone 'Europe/Prague')::date >= mez.od),
    'pozvanky', (select jsonb_build_object('prislo', count(*) filter (where invited_by is not null), 'odmeneno', count(*) filter (where invite_paid)) from lide)
  );
$$;
revoke execute on function public.codepsat_count(date, jsonb) from public, anon, authenticated;
revoke execute on function public.codepsat_souhrn(integer, integer) from public, anon, authenticated;
grant execute on function public.codepsat_count(date, jsonb) to service_role;
grant execute on function public.codepsat_souhrn(integer, integer) to service_role;

-- Data na /admin: uložené konverzace od nejnovější, s hledáním a filtry. p_before = číslo řádku, od kterého pokračovat.
create or replace function public.codepsat_data(p_filter jsonb, p_before bigint, p_limit integer)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with vyber as (
    select c.* from public.codepsat_chats c
     where (p_filter->>'whom' is null or coalesce(c.whom, 'nejasne') = p_filter->>'whom')
       and (p_filter->>'outcome' is null or coalesce(c.outcome, 'nevime') = p_filter->>'outcome')
       and (p_filter->>'app' is null or c.app = p_filter->>'app')
       and (p_filter->>'q' is null or strpos(lower(concat_ws(E'\n', c.chat, c.reply, c.sent)), lower(p_filter->>'q')) > 0)
  )
  select jsonb_build_object(
    'celkem', (select count(*) from public.codepsat_chats),
    'lidi', (select count(distinct phone) from public.codepsat_chats),
    'od', (select min(created_at) from public.codepsat_chats),
    'nalezeno', (select count(*) from vyber),
    'appky', (select coalesce(jsonb_agg(distinct app) filter (where app is not null), '[]') from public.codepsat_chats),
    'radky', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]')
                from (select * from vyber where p_before is null or id < p_before order by id desc limit least(p_limit, 500)) r)
  );
$$;
revoke execute on function public.codepsat_data(jsonb, bigint, integer) from public, anon, authenticated;
grant execute on function public.codepsat_data(jsonb, bigint, integer) to service_role;

-- ať nové sloupce a tabulku hned vidí i API, přes které sem server chodí
notify pgrst, 'reload schema';
