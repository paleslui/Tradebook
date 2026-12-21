-- Defence in depth: RLS already protects every row, but the roles should not even hold
-- privileges they never need.

-- Visitors without a login (anon) get nothing at all.
revoke all on table public.trades, public.notes, public.sessions from anon;
-- Logged-in users keep exactly what the app uses; RLS still limits them to their own rows.
revoke truncate, references, trigger on table public.trades, public.notes, public.sessions from authenticated;
-- Trigger helpers are not meant to be called by anyone.
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
-- Future tables and functions in public start without grants for anon.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon, public;

-- Candle cache: only small JSON day files may ever be stored.
update storage.buckets
   set file_size_limit = 5242880, allowed_mime_types = array['application/json']
 where id = 'candles';

-- Monthly ledger of paid market-data spending (written only by the Edge Function).
create table public.api_spend (
  provider   text not null,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  usd        numeric not null default 0 check (usd >= 0),
  updated_at timestamptz not null default now(),
  primary key (provider, month)
);
alter table public.api_spend enable row level security; -- no policies: browsers can't read or write it
revoke all on table public.api_spend from anon, authenticated;

create function public.add_api_spend(p_provider text, p_month text, p_usd numeric) returns numeric
language sql security definer set search_path = '' as $$
  insert into public.api_spend (provider, month, usd) values (p_provider, p_month, greatest(p_usd, 0))
  on conflict (provider, month) do update set usd = public.api_spend.usd + excluded.usd, updated_at = now()
  returning usd;
$$;
revoke execute on function public.add_api_spend(text, text, numeric) from public, anon, authenticated;
grant execute on function public.add_api_spend(text, text, numeric) to service_role;
