-- Size and count limits, so no single account can fill the database (free plan: 500 MB).

alter table public.trades
  add constraint trades_id_len      check (char_length(id) between 1 and 64),
  add constraint trades_symbol_len  check (char_length(symbol) between 1 and 20),
  add constraint trades_time_len    check (time is null or char_length(time) <= 8),
  add constraint trades_setup_len   check (setup is null or char_length(setup) <= 100),
  add constraint trades_notes_len   check (notes is null or char_length(notes) <= 5000),
  add constraint trades_session_len check (session_id is null or char_length(session_id) <= 64),
  add constraint trades_numbers     check (qty <= 1e9 and abs(entry) <= 1e12 and abs(exit) <= 1e12
                                           and fees >= 0 and fees <= 1e9 and multiplier > 0 and multiplier <= 1e7);

alter table public.notes
  add constraint notes_text_len check (char_length(text) <= 20000);

alter table public.sessions
  add constraint sessions_id_len   check (char_length(id) between 1 and 64),
  add constraint sessions_data_len check (pg_column_size(data) <= 20000);

-- Per-user row caps (generous for real use, small enough to stop abuse).
create function public.enforce_row_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cap int := tg_argv[0]::int;
  n int;
begin
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into n using new.user_id;
  if n >= cap then
    raise exception 'Limit reached: at most % rows in % per account', cap, tg_table_name using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_row_cap() from public, anon, authenticated;

create trigger trades_cap   before insert on public.trades   for each row execute function public.enforce_row_cap('100000');
create trigger notes_cap    before insert on public.notes    for each row execute function public.enforce_row_cap('5000');
create trigger sessions_cap before insert on public.sessions for each row execute function public.enforce_row_cap('500');
