alter table public.users enable row level security;
revoke select, insert, update, delete on public.users from public, anon, authenticated;
revoke select (id, username, name, email, password, is_venue) on public.users from public, anon, authenticated;
grant select (id, username, is_venue) on public.users to authenticated;

-- Realtime events previously exposed who was present at each venue.
alter table public.venue_presence enable row level security;
drop policy if exists "Giris yapanlar canli durumu gorebilir" on public.venue_presence;
create policy venue_presence_read_own on public.venue_presence as restrictive for select to authenticated
  using (user_id = (select auth.uid()));
create policy venue_presence_read_own_allowed on public.venue_presence for select to authenticated
  using (user_id = (select auth.uid()));
revoke select, insert, update, delete on public.venue_presence from public, anon, authenticated;
revoke select (venue_id, user_id, last_seen_at) on public.venue_presence from public, anon, authenticated;
grant select, delete on public.venue_presence to authenticated;
alter table public.venue_presence add column gps_checked boolean not null default false;

do $$
begin
  if exists (select from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'venue_presence') then
    alter publication supabase_realtime drop table public.venue_presence;
  end if;
  if exists (select from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
    alter publication supabase_realtime drop table public.profiles;
  end if;
end $$;

create function public.check_in_venue(
  p_venue_id uuid, p_latitude double precision, p_longitude double precision,
  p_accuracy double precision, p_refresh boolean default false, p_photo_test boolean default false
) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  venue_lat double precision;
  venue_lon double precision;
  distance_m double precision;
  seen_at timestamptz;
  photo_test boolean := coalesce(p_photo_test, false);
begin
  if account is null then raise exception 'Check-in için giriş yapmalısın.' using errcode = '42501'; end if;
  select v.latitude, v.longitude into venue_lat, venue_lon
  from public.venues v
  where v.id = p_venue_id and v.closed_at is null
    and (lower(btrim(v.name)) is distinct from 'deneme' or (v.owner_id = account and public.can_use_demo_cafe()))
  for share;
  if not found then raise exception 'Mekân bulunamadı.' using errcode = '42501'; end if;

  if photo_test then
    if coalesce(p_refresh, false) or not public.has_photo_test_access(p_venue_id::text) then
      raise exception 'Fotoğraf test izni bulunamadı.' using errcode = '42501';
    end if;
  else
    if p_latitude is null or p_longitude is null or p_accuracy is null
      or p_latitude not between -90 and 90 or p_longitude not between -180 and 180
      or p_accuracy not between 0 and 50 or venue_lat is null or venue_lon is null
      or (venue_lat = 0 and venue_lon = 0) then
      raise exception 'Geçerli ve yeterince doğru GPS konumu gerekli.' using errcode = '22023';
    end if;
    distance_m := 6371000 * 2 * asin(sqrt(least(1,
      power(sin(radians(venue_lat - p_latitude) / 2), 2)
      + cos(radians(p_latitude)) * cos(radians(venue_lat))
      * power(sin(radians(venue_lon - p_longitude) / 2), 2))));
    if distance_m + p_accuracy > 100 then
      raise exception 'Check-in için mekâna daha yakın olmalısın.' using errcode = '42501';
    end if;
  end if;

  if coalesce(p_refresh, false) then
    update public.venue_presence
    set last_seen_at = now(), gps_checked = true
    where venue_id = p_venue_id and user_id = account and last_seen_at >= now() - interval '30 minutes'
    returning last_seen_at into seen_at;
  else
    insert into public.venue_presence(venue_id, user_id, last_seen_at, gps_checked)
    values (p_venue_id, account, now(), not photo_test)
    on conflict (venue_id, user_id) do update
      set last_seen_at = excluded.last_seen_at, gps_checked = excluded.gps_checked
    returning last_seen_at into seen_at;
  end if;
  return seen_at;
end
$$;

create function public.list_venue_chat_push_recipients(p_message_id text)
returns table(user_id uuid)
language sql stable security definer set search_path = '' as $$
  select vp.user_id from public.messages m
  join public.venue_presence vp on vp.venue_id = m.venue_id
  where m.id::text = p_message_id and vp.gps_checked
    and vp.user_id <> m.user_id and vp.last_seen_at > now() - interval '10 minutes'
    and (m.is_anonymous is distinct from false or not exists (
      select from public.venue_user_blocks b where b.blocker = vp.user_id and b.blocked = m.user_id
    ))
$$;

revoke all on function public.check_in_venue(uuid,double precision,double precision,double precision,boolean,boolean),
  public.list_venue_chat_push_recipients(text) from public, anon, authenticated;
grant execute on function public.check_in_venue(uuid,double precision,double precision,double precision,boolean,boolean) to authenticated;
grant execute on function public.list_venue_chat_push_recipients(text) to service_role;

create or replace function public.get_venue_moment_profile(p_user_id uuid)
returns table(id uuid, username text)
language sql stable security definer set search_path = '' as $$
  select u.id, coalesce(u.username::text, 'Gezgin')
  from public.users u
  where u.id = p_user_id and auth.uid() is not null
    and public.can_see_venue_author(u.id)
    and not exists (
      select from auth.users a where a.id = u.id and a.raw_app_meta_data->>'venue_applications_admin' = 'true'
    )
$$;


create or replace function public.list_venue_chat_messages(p_venue_id text)
returns setof jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'id', m.id,
    'author_id', case when m.is_anonymous is false then m.user_id end,
    'display_name', case when m.is_anonymous is false then coalesce(u.username::text, 'Gezgin')
      when m.display_name ~ '^Anonim (Gizemli|Sessiz|Meraklı|Neşeli|Uykulu|Hızlı|Tembel|Cesur) (Kedi|Baykuş|Tilki|Panda|Yunus|Kaplan|Tavşan|Kartal)[0-9]{2}$'
      then m.display_name else 'Anonim' end,
    'is_anonymous', m.is_anonymous is distinct from false,
    'is_mine', m.user_id = auth.uid(),
    'message', m.message,
    'created_at', m.created_at
  )
  from (
    select * from public.messages
    where venue_id::text = p_venue_id
      and created_at >= now() - interval '3 hours'
      and (is_anonymous is distinct from false or public.can_see_venue_author(user_id))
      and exists (
        select from public.venue_presence vp where vp.venue_id = messages.venue_id
          and vp.user_id = (select auth.uid()) and vp.gps_checked and vp.last_seen_at > now() - interval '10 minutes'
      )
    order by created_at desc, id desc
    limit 500
  ) m
  left join public.users u on u.id = m.user_id and m.is_anonymous is false
  order by m.created_at, m.id
$$;

create or replace function public.send_venue_chat_message(
  p_venue_id text, p_message text, p_is_anonymous boolean, p_alias text
)
returns text
language plpgsql security definer set search_path = pg_catalog as $$
declare
  sender uuid := auth.uid();
  saved_id text;
begin
  if sender is null then
    raise exception 'Mesaj göndermek için giriş yapmalısın.' using errcode = '42501';
  end if;
  if nullif(btrim(p_message), '') is null or length(p_message) > 4000 then
    raise exception 'Mesaj 1–4000 karakter arasında olmalı.' using errcode = '22023';
  end if;
  insert into public.messages (venue_id, user_id, display_name, is_anonymous, message)
  select vp.venue_id, sender,
    case when p_is_anonymous is true then
      case when p_alias ~ '^Anonim (Gizemli|Sessiz|Meraklı|Neşeli|Uykulu|Hızlı|Tembel|Cesur) (Kedi|Baykuş|Tilki|Panda|Yunus|Kaplan|Tavşan|Kartal)[0-9]{2}$'
        then p_alias else 'Anonim' end
    else coalesce(u.username::text, 'Gezgin') end,
    coalesce(p_is_anonymous, false), btrim(p_message)
  from public.venue_presence vp
  join public.venues v on v.id = vp.venue_id and v.closed_at is null
  left join public.users u on u.id = sender
  where vp.user_id = sender and vp.venue_id::text = p_venue_id
    and vp.gps_checked and vp.last_seen_at > now() - interval '10 minutes'
  returning id::text into saved_id;
  if saved_id is null then
    raise exception 'Mesaj göndermek için mekânda aktif check-in yapmalısın.' using errcode = '42501';
  end if;
  return saved_id;
end;
$$;

create or replace function public.report_venue_content(p_kind text, p_content_id text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  author uuid;
  venue text;
  content_excerpt text;
  photo_ref text;
  anonymous_message boolean := false;
begin
  if viewer is null then raise exception 'Giriş yapmalısın.' using errcode = '42501'; end if;
  if p_reason is null or p_reason not in ('spam', 'abuse', 'other') or
     coalesce(length(p_content_id), 0) not between 1 and 80 then
    raise exception 'Geçersiz şikâyet.' using errcode = '22023';
  end if;
  case p_kind
    when 'message' then
      select m.user_id, m.venue_id::text, m.message, m.is_anonymous is distinct from false
        into author, venue, content_excerpt, anonymous_message
      from public.messages m where m.id::text = p_content_id
        and m.created_at >= now() - interval '3 hours'
        and exists (select from public.venue_presence vp where vp.venue_id = m.venue_id
          and vp.user_id = viewer and vp.gps_checked and vp.last_seen_at > now() - interval '10 minutes');
    when 'comment' then
      select c.user_id, m.venue_id::text, c.body into author, venue, content_excerpt
      from public.venue_moment_comments c join public.venue_moments m on m.id = c.moment_id
      where c.id::text = p_content_id and public.can_see_venue_author(m.user_id);
    when 'review' then
      select r.user_id, r.venue_id::text, r.comment into author, venue, content_excerpt
      from public.reviews r where r.id::text = p_content_id and public.can_view_public_venue(r.venue_id::text);
    when 'moment' then
      select m.user_id, m.venue_id::text, m.caption, m.storage_path into author, venue, content_excerpt, photo_ref
      from public.venue_moments m where m.id::text = p_content_id;
    when 'account_photo' then
      select p.user_id, p.venue_id::text, p.caption, p.storage_path into author, venue, content_excerpt, photo_ref
      from public.venue_account_photos p where p.id::text = p_content_id
        and public.can_view_public_venue(p.venue_id::text);
    when 'venue_photo' then
      select coalesce(p.user_id, v.owner_id), p.venue_id::text, p.caption, p.image_url
        into author, venue, content_excerpt, photo_ref
      from public.venue_photos p join public.venues v on v.id = p.venue_id
      where p.id::text = p_content_id and public.can_view_public_venue(p.venue_id::text);
    else raise exception 'Geçersiz içerik türü.' using errcode = '22023';
  end case;
  if venue is null or author is not distinct from viewer or
    (not anonymous_message and not public.can_see_venue_author(author)) then
    raise exception 'Bu içerik için şikâyet gönderilemiyor.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(viewer::text, 127));
  if exists (select 1 from public.venue_content_reports
    where reporter = viewer and kind = p_kind and content_id = p_content_id) then return; end if;
  if (select count(*) from public.venue_content_reports where reporter = viewer
    and created_at >= now() - interval '1 hour') >= 20 then
    raise exception 'Saatlik şikâyet sınırına ulaştın. Daha sonra yeniden dene.';
  end if;
  insert into public.venue_content_reports(reporter, kind, content_id, reason, venue_id, excerpt, image_ref)
  values (viewer, p_kind, p_content_id, p_reason, venue, left(content_excerpt, 4000), left(photo_ref, 2048));
end
$$;

create or replace function public.submit_business_application(p_email text, p_details jsonb, p_receipt uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(p_email));
  result uuid;
begin
  if address is null or length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or jsonb_typeof(p_details) is distinct from 'object' or length(p_details::text) > 3000 then
    raise exception 'invalid_application';
  end if;
  if exists (
    select 1 from jsonb_each(p_details) as field(key, value)
    where field.key not in ('sign_name','owner_name','legal_name','tax_office','tax_number','business_type','branch_count','employee_count','phone','address')
  ) or exists (
    select 1 from unnest(array['sign_name','owner_name','legal_name','tax_office','tax_number','business_type','branch_count','phone','address']) as required(key)
    where nullif(btrim(p_details->>required.key),'') is null
  ) or (p_details->>'tax_number') !~ '^[0-9]{10}$'
    or (p_details->>'business_type') not in ('Kafe','Restoran','Bar','Pub','Etkinlik')
    or (p_details->>'phone') !~ '^\+?[0-9]{10,15}$'
    or (p_details->>'branch_count') !~ '^[1-9][0-9]{0,5}$'
    or (p_details ? 'employee_count' and coalesce(p_details->>'employee_count','') !~ '^[0-9]{1,6}$') then
    raise exception 'invalid_application';
  end if;

  if exists (
    select from jsonb_object_keys(p_details) as keys(key)
    where key not in ('sign_name','owner_name','legal_name','tax_office','tax_number',
      'business_type','branch_count','employee_count','phone','address')
  ) then
    raise exception 'invalid_application';
  end if;

  if p_receipt is null then
    perform pg_advisory_xact_lock(hashtextextended(address, 710));
    if exists (select 1 from public.business_applications where email = address and created_at > now() - interval '10 minutes') then
      raise exception 'application_rate_limit';
    end if;
    insert into public.business_applications(email, details) values (address, p_details)
    returning receipt into result;
  else
    update public.business_applications set details = p_details, status = 'pending'
    where receipt = p_receipt and email = address and status = 'changes'
    returning receipt into result;
    if result is null then raise exception 'application_not_editable'; end if;
  end if;
  return result;
end;
$$;
