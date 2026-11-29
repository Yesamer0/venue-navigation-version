create function public.list_discover_campaigns()
returns table(venue_id uuid, venue_name text, image_url text, title text, description text,
  starts_on date, ends_on date, is_active boolean)
language sql stable security definer set search_path = '' as $$
  select v.id, v.name::text, v.image_url::text, c.title, c.description, c.starts_on, c.ends_on,
    c.starts_on is null or clock.today between c.starts_on and c.ends_on
  from public.venue_campaigns c
  join public.venues v on v.id = c.venue_id
  cross join (select (statement_timestamp() at time zone 'Europe/Istanbul')::date as today) clock
  where v.closed_at is null
    and lower(btrim(v.name)) is distinct from 'deneme'
    and (c.ends_on is null or c.ends_on >= clock.today)
  order by (c.starts_on is null or clock.today between c.starts_on and c.ends_on) desc,
    case when c.starts_on > clock.today then c.starts_on end,
    c.ends_on nulls last, v.id
  limit 20
$$;

revoke all on function public.list_discover_campaigns() from public, anon, authenticated;
grant execute on function public.list_discover_campaigns() to anon, authenticated;
