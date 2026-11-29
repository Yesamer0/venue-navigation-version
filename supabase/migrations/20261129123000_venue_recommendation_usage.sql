create table public.venue_recommendation_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usage_day date not null,
  requests integer not null
);
alter table public.venue_recommendation_usage enable row level security;
revoke all on public.venue_recommendation_usage from public, anon, authenticated;

create function public.reserve_venue_recommendation(p_user_id uuid)
returns boolean
language sql security definer set search_path = pg_catalog as $$
  with reserved as (
    insert into public.venue_recommendation_usage as usage (user_id, usage_day, requests)
    values (p_user_id, (now() at time zone 'Europe/Istanbul')::date, 1)
    on conflict (user_id) do update
    set usage_day = excluded.usage_day,
        requests = case when usage.usage_day = excluded.usage_day then usage.requests + 1 else 1 end
    where usage.usage_day <> excluded.usage_day or usage.requests < 10
    returning 1
  )
  select exists (select from reserved)
$$;
revoke all on function public.reserve_venue_recommendation(uuid) from public, anon, authenticated;
grant execute on function public.reserve_venue_recommendation(uuid) to service_role;
