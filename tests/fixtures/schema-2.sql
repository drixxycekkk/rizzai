-- codepsat: odpovědi zdarma a předplatné pro každou zkratku.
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
  tone text                               -- tón odpovědí zvolený v účtu (auto, flirt, humor, short, warm); prázdné = podle chatu
);
-- starší tabulka sloupec tone ještě nemá
alter table public.codepsat_phones add column if not exists tone text;
create index if not exists codepsat_phones_subscription on public.codepsat_phones (stripe_subscription);

-- k tabulce smí jen server (service_role), z prohlížeče nikdo
alter table public.codepsat_phones enable row level security;
revoke all on table public.codepsat_phones from anon, authenticated;
grant select, insert, update, delete on table public.codepsat_phones to service_role;

-- Odečte jednu odpověď: s předplatným vždycky projde, zdarma jen do p_free. Vrátí i zvolený tón.
create or replace function public.codepsat_take(p_id text, p_free integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.codepsat_phones;
begin
  insert into public.codepsat_phones (id) values (p_id) on conflict (id) do nothing;
  select * into r from public.codepsat_phones where id = p_id for update;
  if r.plus_until is not null and r.plus_until > now() then
    update public.codepsat_phones set replies = replies + 1, last_used_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'plus', true, 'left', null, 'tone', r.tone);
  end if;
  if r.free_used >= p_free then
    update public.codepsat_phones set last_used_at = now() where id = p_id;
    return jsonb_build_object('ok', false, 'plus', false, 'left', 0, 'tone', r.tone);
  end if;
  update public.codepsat_phones
     set free_used = free_used + 1, replies = replies + 1, last_used_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true, 'plus', false, 'left', p_free - r.free_used - 1, 'tone', r.tone);
end;
$$;

-- Vrátí odpověď, která se nepovedla (na obrazovce nebyl chat, chyba AI).
create or replace function public.codepsat_refund(p_id text, p_plus boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.codepsat_phones
     set free_used = case when p_plus then free_used else greatest(free_used - 1, 0) end,
         replies = greatest(replies - 1, 0)
   where id = p_id;
$$;

revoke execute on function public.codepsat_take(text, integer) from public, anon, authenticated;
revoke execute on function public.codepsat_refund(text, boolean) from public, anon, authenticated;
grant execute on function public.codepsat_take(text, integer) to service_role;
grant execute on function public.codepsat_refund(text, boolean) to service_role;
