create function public.list_venue_region_highlights(p_venue_id uuid)
returns table(kind text, event_id uuid, venue_id uuid, venue_name text, title text,
  starts_on date, ends_on date, starts_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with venue as (
    select v.id, v.name::text
    from public.venues v where v.id = p_venue_id and auth.uid() is not null
      and v.closed_at is null and lower(btrim(v.name)) is distinct from 'deneme'
      and v.latitude between -90 and 90 and v.longitude between -180 and 180
      and (v.latitude <> 0 or v.longitude <> 0)
  )
  select 'campaign'::text, null::uuid, v.id, v.name, c.title, c.starts_on, c.ends_on, null::timestamptz
  from venue v join public.venue_campaigns c on c.venue_id = v.id
  cross join (select (statement_timestamp() at time zone 'Europe/Istanbul')::date as today) clock
  where c.starts_on is null or clock.today between c.starts_on and c.ends_on
  union all
  select 'event', e.id, v.id, v.name, e.title, null::date, null::date, e.starts_at
  from venue v join public.venue_events e on e.venue_id = v.id
  where e.cancelled_at is null and e.starts_at > now()
  limit 20
$$;

revoke all on function public.list_venue_region_highlights(uuid) from public, anon, authenticated;
grant execute on function public.list_venue_region_highlights(uuid) to authenticated;
