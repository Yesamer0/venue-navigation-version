alter table public.venue_event_applications
  add column status text not null default 'pending'
  check (status in ('pending', 'approved', 'rejected'));

create table public.venue_event_decision_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null,
  venue_id uuid not null,
  title text not null,
  status text not null check (status in ('approved', 'rejected')),
  created_at timestamptz not null default now()
);
alter table public.venue_event_decision_notifications enable row level security;
revoke all on public.venue_event_decision_notifications from public, anon, authenticated;
create index venue_event_decisions_recipient
  on public.venue_event_decision_notifications(user_id, created_at desc, id);

create function public.list_venue_events_with_status(p_venue_id uuid, p_manage boolean)
returns table(id uuid, title text, description text, starts_at timestamptz,
  cancelled boolean, applied boolean, application_status text)
language sql stable security definer set search_path = '' as $$
  select e.*, a.status
  from public.list_venue_events(p_venue_id, p_manage) e
  left join public.venue_event_applications a on a.event_id = e.id and a.user_id = auth.uid()
  order by case when p_manage then e.starts_at end desc, e.starts_at, e.id
$$;

create function public.list_venue_event_applicants_with_status(p_event_id uuid, p_offset integer)
returns table(user_id uuid, username text, applied_at timestamptz, status text)
language sql stable security definer set search_path = '' as $$
  select applicant.*, a.status
  from public.list_venue_event_applicants(p_event_id, p_offset) applicant
  join public.venue_event_applications a on a.event_id = p_event_id and a.user_id = applicant.user_id
  order by applicant.applied_at, applicant.user_id
$$;

create function public.decide_venue_event_application(p_event_id uuid, p_user_id uuid, p_status text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  event public.venue_events%rowtype;
  current_status text;
begin
  if p_status is null or p_status not in ('approved', 'rejected') then
    raise exception 'Geçersiz başvuru kararı.' using errcode = '22023';
  end if;

  select e.* into event
  from public.venue_events e join public.venues v on v.id = e.venue_id
  where e.id = p_event_id and v.owner_id = auth.uid() and v.closed_at is null
    and public.can_manage_venue_menu(v.id::text)
  for share of v, e;
  if not found then
    raise exception 'Başvuruyu yalnızca mekân sahibi sonuçlandırabilir.' using errcode = '42501';
  end if;

  select a.status into current_status from public.venue_event_applications a
  where a.event_id = p_event_id and a.user_id = p_user_id for update;
  if not found then raise exception 'Bu başvuru artık mevcut değil.'; end if;
  if current_status = p_status then return current_status; end if;
  if current_status <> 'pending' then raise exception 'Bu başvuru zaten sonuçlandı.'; end if;
  if event.cancelled_at is not null or event.starts_at <= now() then
    raise exception 'Bu etkinlik artık başvuru kararı almıyor.';
  end if;

  update public.venue_event_applications a set status = p_status
  where a.event_id = p_event_id and a.user_id = p_user_id;
  insert into public.venue_event_decision_notifications(user_id, event_id, venue_id, title, status)
  values (p_user_id, event.id, event.venue_id, event.title, p_status);
  return p_status;
end
$$;

create function public.list_venue_event_decision_notifications()
returns table(id uuid, event_id uuid, venue_id uuid, title text, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.event_id, n.venue_id, n.title, n.status, n.created_at
  from public.venue_event_decision_notifications n
  where n.user_id = auth.uid()
  order by n.created_at desc, n.id limit 60
$$;

revoke all on function public.list_venue_events_with_status(uuid, boolean),
  public.list_venue_event_applicants_with_status(uuid, integer),
  public.decide_venue_event_application(uuid, uuid, text),
  public.list_venue_event_decision_notifications() from public, anon, authenticated;
grant execute on function public.list_venue_events_with_status(uuid, boolean) to anon, authenticated;
grant execute on function public.list_venue_event_applicants_with_status(uuid, integer),
  public.decide_venue_event_application(uuid, uuid, text),
  public.list_venue_event_decision_notifications() to authenticated;
