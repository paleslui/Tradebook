-- Private bucket for cached candles. Only the "api" Edge Function (service role) reads and writes it;
-- no storage policies are created, so browsers cannot access it directly.
insert into storage.buckets (id, name, public)
values ('candles', 'candles', false)
on conflict (id) do nothing;
