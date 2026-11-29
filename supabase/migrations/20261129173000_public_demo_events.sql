create or replace function public.set_venue_event_application(p_event_id uuid, p_apply boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  event public.venue_events%rowtype;
  host uuid;
begin
  if viewer is null or p_apply is null then raise exception 'Başvuru için giriş yapmalısın.' using errcode = '42501'; end if;
  if not p_apply then
    delete from public.venue_event_applications a where a.event_id = p_event_id and a.user_id = viewer;
    return;
  end if;

  select e.* into event from public.venue_events e
  join public.venues v on v.id = e.venue_id
  where e.id = p_event_id and e.starts_at > now() and e.cancelled_at is null and v.closed_at is null
    and public.can_view_public_venue(v.id::text)
  for share of v, e;
  if not found then raise exception 'Bu etkinlik başvuruya açık değil.' using errcode = '42501'; end if;
  select v.owner_id into host from public.venues v where v.id = event.venue_id;
  if host is null or host = viewer then raise exception 'Bu etkinliğe başvuramazsın.' using errcode = '42501'; end if;

  insert into public.venue_event_applications(event_id, user_id) values (p_event_id, viewer)
  on conflict do nothing;
end
$$;

create or replace function public.list_venue_events(p_venue_id uuid, p_manage boolean default false)
returns table(id uuid, title text, description text, starts_at timestamptz, cancelled boolean, applied boolean)
language sql stable security definer set search_path = '' as $$
  select e.id, e.title, e.description, e.starts_at, e.cancelled_at is not null,
    exists (select from public.venue_event_applications a where a.event_id = e.id and a.user_id = auth.uid())
  from public.venue_events e
  join public.venues v on v.id = e.venue_id
  where v.id = p_venue_id and v.closed_at is null and (
    (p_manage and public.can_manage_venue_menu(v.id::text)) or
    (not p_manage and public.can_view_public_venue(v.id::text) and e.starts_at > now() and
      (e.cancelled_at is null or exists (
        select from public.venue_event_applications a where a.event_id = e.id and a.user_id = auth.uid()
      )))
  )
  order by case when p_manage then e.starts_at end desc, e.starts_at, e.id
  limit 60
$$;

create or replace function public.list_discover_highlights()
returns table(kind text, event_id uuid, venue_id uuid, venue_name text, image_url text, title text,
  description text, starts_on date, starts_at timestamptz, is_active boolean)
language sql stable security definer set search_path = '' as $$
  select 'campaign'::text, null::uuid, c.venue_id, c.venue_name, c.image_url,
    c.title, c.description, c.starts_on, null::timestamptz, c.is_active
  from public.list_discover_campaigns() c
  union all
  select 'event', upcoming.id, upcoming.venue_id, upcoming.name, upcoming.image_url,
    upcoming.title, upcoming.description, null::date, upcoming.starts_at, false
  from (
    select e.id, e.venue_id, v.name::text, v.image_url::text, e.title, e.description, e.starts_at
    from public.venue_events e join public.venues v on v.id = e.venue_id
    where e.starts_at > now() and e.cancelled_at is null and v.closed_at is null and v.owner_id is not null
      and public.can_view_public_venue(v.id::text)
    order by e.starts_at, e.id limit 20
  ) upcoming
$$;
