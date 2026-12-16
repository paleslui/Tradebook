-- Tradebook schema: every row belongs to one user; row-level security means
-- each user can only ever read and change their own rows.

create table public.trades (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  time        text,
  symbol      text not null,
  side        text not null check (side in ('long', 'short')),
  qty         numeric not null check (qty > 0),
  entry       numeric not null,
  exit        numeric not null,
  fees        numeric not null default 0,
  multiplier  numeric not null default 1,
  setup       text,
  notes       text,
  source      text not null default 'live' check (source in ('live', 'backtest')),
  session_id  text,
  entry_time  bigint,
  exit_time   bigint,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index trades_user_date on public.trades (user_id, date);
create index trades_user_session on public.trades (user_id, session_id);

create table public.notes (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  text        text not null default '',
  updated_at  timestamptz not null default now(),
  primary key (user_id, date)
);

-- Backtest sessions: settings, replay position and open position live in `data`.
create table public.sessions (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index sessions_user on public.sessions (user_id);

alter table public.trades   enable row level security;
alter table public.notes    enable row level security;
alter table public.sessions enable row level security;

create policy "own trades"   on public.trades   for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own notes"    on public.notes    for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own sessions" on public.sessions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Keep updated_at current.
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger trades_touch   before update on public.trades   for each row execute function public.touch_updated_at();
create trigger notes_touch    before update on public.notes    for each row execute function public.touch_updated_at();
create trigger sessions_touch before update on public.sessions for each row execute function public.touch_updated_at();
