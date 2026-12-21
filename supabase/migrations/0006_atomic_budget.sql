-- Paid market data: check the monthly budget and book the cost in one locked step.
-- Before, the Edge Function read the month's spending and booked the cost in two calls, so
-- several requests at once could each see room left and together go over the budget.

create function public.reserve_api_spend(p_provider text, p_month text, p_usd numeric, p_budget numeric)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  spent numeric;
begin
  if p_usd is null or p_usd < 0 or p_budget is null or p_budget < 0 then
    raise exception 'invalid amount' using errcode = 'check_violation';
  end if;
  insert into public.api_spend (provider, month) values (p_provider, p_month) on conflict do nothing;
  select usd into spent from public.api_spend
   where provider = p_provider and month = p_month
   for update; -- concurrent reservations for the same month wait here
  if spent + p_usd > p_budget then
    return false;
  end if;
  update public.api_spend set usd = usd + p_usd, updated_at = now()
   where provider = p_provider and month = p_month;
  return true;
end $$;
revoke execute on function public.reserve_api_spend(text, text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.reserve_api_spend(text, text, numeric, numeric) to service_role;

-- The old unchecked booking function is no longer used.
drop function public.add_api_spend(text, text, numeric);
