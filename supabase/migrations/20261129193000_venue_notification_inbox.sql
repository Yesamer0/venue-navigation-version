drop policy if exists moment_likes_read on public.venue_moment_likes;
create policy moment_likes_read_own on public.venue_moment_likes for select to authenticated
  using (user_id = (select auth.uid()));

create index venue_moment_likes_recent on public.venue_moment_likes(moment_id, created_at desc);

create function public.list_venue_like_notifications()
returns table(moment_id uuid, actor_id uuid, username text, storage_path text, liked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.moment_id, l.user_id, coalesce(u.username::text, 'Gezgin'), m.storage_path, l.created_at
  from public.venue_moments m
  join public.venue_moment_likes l on l.moment_id = m.id
  join public.users u on u.id = l.user_id
  where m.user_id = (select auth.uid()) and l.user_id <> (select auth.uid())
    and public.can_see_venue_author(l.user_id)
  order by l.created_at desc, l.moment_id, l.user_id
  limit 60
$$;

create function public.list_venue_nearby_highlights()
returns table(kind text, event_id uuid, venue_id uuid, venue_name text, title text,
  starts_on date, ends_on date, starts_at timestamptz, latitude double precision, longitude double precision)
language sql stable security definer set search_path = '' as $$
  select h.kind, h.event_id, h.venue_id, h.venue_name, h.title, h.starts_on, c.ends_on,
    h.starts_at, v.latitude::double precision, v.longitude::double precision
  from public.list_discover_highlights() h
  join public.venues v on v.id = h.venue_id
  left join public.venue_campaigns c on h.kind = 'campaign' and c.venue_id = h.venue_id
  where auth.uid() is not null
    and (h.kind = 'event' or h.is_active)
    and v.closed_at is null and lower(btrim(v.name)) is distinct from 'deneme'
    and v.latitude between -90 and 90 and v.longitude between -180 and 180
    and (v.latitude <> 0 or v.longitude <> 0)
$$;

revoke all on function public.list_venue_like_notifications(), public.list_venue_nearby_highlights()
  from public, anon, authenticated;
grant execute on function public.list_venue_like_notifications(), public.list_venue_nearby_highlights() to authenticated;
