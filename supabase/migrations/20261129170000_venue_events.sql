create table public.venue_events (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text not null check (char_length(description) between 1 and 600),
  starts_at timestamptz not null,
  cancelled_at timestamptz
);

create table public.venue_event_applications (
  event_id uuid not null references public.venue_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create unique index venue_events_unique_publication on public.venue_events(venue_id, lower(title), starts_at)
  where cancelled_at is null;
create index venue_events_upcoming on public.venue_events(venue_id, starts_at) where cancelled_at is null;
alter table public.venue_events enable row level security;
alter table public.venue_event_applications enable row level security;
revoke all on public.venue_events, public.venue_event_applications from public, anon, authenticated;

create function public.publish_venue_event(p_venue_id uuid, p_title text, p_description text, p_date date, p_time time)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  saved_id uuid;
  starts timestamptz := (p_date + p_time) at time zone 'Europe/Istanbul';
begin
  perform 1 from public.venues v where v.id = p_venue_id and v.closed_at is null
    and public.can_manage_venue_menu(v.id::text) for share;
  if not found then raise exception 'Yalnızca mekân sahibi etkinlik yayımlayabilir.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 80
    or char_length(btrim(coalesce(p_description, ''))) not between 1 and 600
    or starts is null or not isfinite(starts) or starts <= now() or starts > now() + interval '2 years' then
    raise exception 'Başlık, açıklama ve önümüzdeki iki yıl içinde geçerli bir etkinlik zamanı gir.' using errcode = '22023';
  end if;
  insert into public.venue_events(venue_id, title, description, starts_at)
  values (p_venue_id, btrim(p_title), btrim(p_description), starts)
  on conflict (venue_id, lower(title), starts_at) where cancelled_at is null do nothing
  returning id into saved_id;
  if saved_id is null then
    select e.id into saved_id from public.venue_events e where e.venue_id = p_venue_id
      and lower(e.title) = lower(btrim(p_title)) and e.starts_at = starts and e.cancelled_at is null;
  end if;
  return saved_id;
end
$$;

create function public.cancel_venue_event(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.venue_events e set cancelled_at = now()
  where e.id = p_event_id and e.cancelled_at is null and e.starts_at > now()
    and public.can_manage_venue_menu(e.venue_id::text);
  if not found then raise exception 'Etkinlik iptal edilemedi.' using errcode = '42501'; end if;
end
$$;

create function public.set_venue_event_application(p_event_id uuid, p_apply boolean)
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
    and lower(btrim(v.name)) is distinct from 'deneme'
  for share of v, e;
  if not found then raise exception 'Bu etkinlik başvuruya açık değil.' using errcode = '42501'; end if;
  select v.owner_id into host from public.venues v where v.id = event.venue_id;
  if host is null or host = viewer then raise exception 'Bu etkinliğe başvuramazsın.' using errcode = '42501'; end if;

  insert into public.venue_event_applications(event_id, user_id) values (p_event_id, viewer)
  on conflict do nothing;
end
$$;

create function public.list_venue_events(p_venue_id uuid, p_manage boolean default false)
returns table(id uuid, title text, description text, starts_at timestamptz, cancelled boolean, applied boolean)
language sql stable security definer set search_path = '' as $$
  select e.id, e.title, e.description, e.starts_at, e.cancelled_at is not null,
    exists (select from public.venue_event_applications a where a.event_id = e.id and a.user_id = auth.uid())
  from public.venue_events e
  join public.venues v on v.id = e.venue_id
  where v.id = p_venue_id and v.closed_at is null and (
    (p_manage and public.can_manage_venue_menu(v.id::text)) or
    (not p_manage and lower(btrim(v.name)) is distinct from 'deneme' and e.starts_at > now() and
      (e.cancelled_at is null or exists (
        select from public.venue_event_applications a where a.event_id = e.id and a.user_id = auth.uid()
      )))
  )
  order by case when p_manage then e.starts_at end desc, e.starts_at, e.id
  limit 60
$$;

create function public.list_venue_event_applicants(p_event_id uuid, p_offset integer default 0)
returns table(user_id uuid, username text, applied_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select from public.venue_events e where e.id = p_event_id
    and public.can_manage_venue_menu(e.venue_id::text)) then
    raise exception 'Başvuruları yalnızca mekân sahibi görebilir.' using errcode = '42501';
  end if;
  return query
    select a.user_id, coalesce(u.username::text, 'Gezgin'), a.created_at
    from public.venue_event_applications a left join public.users u on u.id = a.user_id
    where a.event_id = p_event_id
    order by a.created_at, a.user_id limit 30 offset greatest(coalesce(p_offset,0),0);
end
$$;

create function public.list_discover_highlights()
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
      and lower(btrim(v.name)) is distinct from 'deneme'
    order by e.starts_at, e.id limit 20
  ) upcoming
$$;

revoke all on function public.publish_venue_event(uuid,text,text,date,time), public.cancel_venue_event(uuid),
  public.set_venue_event_application(uuid,boolean), public.list_venue_events(uuid,boolean),
  public.list_venue_event_applicants(uuid,integer), public.list_discover_highlights() from public, anon, authenticated;
grant execute on function public.publish_venue_event(uuid,text,text,date,time), public.cancel_venue_event(uuid),
  public.set_venue_event_application(uuid,boolean), public.list_venue_event_applicants(uuid,integer) to authenticated;
grant execute on function public.list_venue_events(uuid,boolean), public.list_discover_highlights() to anon, authenticated;
