create table public.venue_user_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table public.venue_content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references auth.users(id) on delete set null,
  kind text not null,
  content_id text not null,
  reason text not null check (reason in ('spam', 'abuse', 'other')),
  venue_id text,
  excerpt text,
  image_ref text,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed')),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  unique (reporter, kind, content_id)
);
create index venue_content_reports_queue on public.venue_content_reports(status, created_at desc, id desc);
alter table public.venue_user_blocks enable row level security;
alter table public.venue_content_reports enable row level security;
revoke all on public.venue_user_blocks, public.venue_content_reports from public, anon, authenticated;

create function public.can_see_venue_author(p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.venue_user_blocks b
    where b.blocker = (select auth.uid()) and b.blocked = p_author
  )
$$;

create function public.set_venue_user_block(p_target uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare viewer uuid := auth.uid();
begin
  if viewer is null or p_target is null or p_target = viewer or p_blocked is null then
    raise exception 'Bu hesap için işlem yapılamıyor.' using errcode = '22023';
  end if;
  if p_blocked then
    insert into public.venue_user_blocks(blocker, blocked)
    select viewer, u.id from public.users u where u.id = p_target
    on conflict do nothing;
  else
    delete from public.venue_user_blocks b where b.blocker = viewer and b.blocked = p_target;
  end if;
end
$$;

create function public.list_venue_user_blocks()
returns table(user_id uuid, username text)
language sql stable security definer set search_path = '' as $$
  select b.blocked, coalesce(u.username::text, 'Kullanıcı')
  from public.venue_user_blocks b left join public.users u on u.id = b.blocked
  where b.blocker = (select auth.uid())
  order by b.created_at desc, b.blocked
$$;

create function public.report_venue_content(p_kind text, p_content_id text, p_reason text)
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
          and vp.user_id = viewer and vp.last_seen_at > now() - interval '10 minutes');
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

create function public.list_venue_content_reports(p_pending boolean default true, p_offset integer default 0)
returns table(id uuid, kind text, reason text, excerpt text, image_ref text, venue_name text,
  status text, created_at timestamptz, reviewed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_application_admin() then raise exception 'Yetkin yok.' using errcode = '42501'; end if;
  return query
    select r.id, r.kind, r.reason, r.excerpt, r.image_ref, v.name::text, r.status, r.created_at, r.reviewed_at
    from public.venue_content_reports r left join public.venues v on v.id::text = r.venue_id
    where (r.status = 'pending') = p_pending
    order by r.created_at desc, r.id desc limit 30 offset greatest(coalesce(p_offset, 0), 0);
end
$$;

create function public.review_venue_content_report(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_application_admin() then raise exception 'Yetkin yok.' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('reviewed', 'dismissed') then
    raise exception 'Geçersiz karar.' using errcode = '22023';
  end if;
  update public.venue_content_reports r set status = p_status, reviewed_at = now(), reviewed_by = auth.uid()
  where r.id = p_id and r.status = 'pending';
  if not found then raise exception 'Şikâyet daha önce sonuçlandırılmış veya kaldırılmış.'; end if;
end
$$;

revoke all on function public.can_see_venue_author(uuid), public.set_venue_user_block(uuid,boolean),
  public.list_venue_user_blocks(), public.report_venue_content(text,text,text),
  public.list_venue_content_reports(boolean,integer), public.review_venue_content_report(uuid,text)
  from public, anon, authenticated;
grant execute on function public.can_see_venue_author(uuid) to anon, authenticated;
grant execute on function public.set_venue_user_block(uuid,boolean), public.list_venue_user_blocks(),
  public.report_venue_content(text,text,text), public.list_venue_content_reports(boolean,integer),
  public.review_venue_content_report(uuid,text) to authenticated;

create policy hide_blocked_reviews on public.reviews as restrictive for select to authenticated
  using (public.can_see_venue_author(user_id));
create policy hide_blocked_venue_photos on public.venue_photos as restrictive for select to authenticated
  using (public.can_see_venue_author(coalesce(user_id, (
    select v.owner_id from public.venues v where v.id = venue_photos.venue_id
  ))));
create policy hide_blocked_account_photos on public.venue_account_photos as restrictive for select to authenticated
  using (public.can_see_venue_author(user_id));
create policy hide_blocked_moments on public.venue_moments as restrictive for select to authenticated
  using (public.can_see_venue_author(user_id));
create policy hide_blocked_comments on public.venue_moment_comments as restrictive for select to authenticated
  using (public.can_see_venue_author(user_id) and exists (
    select 1 from public.venue_moments m where m.id = venue_moment_comments.moment_id
  ));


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
          and vp.user_id = (select auth.uid()) and vp.last_seen_at > now() - interval '10 minutes'
      )
    order by created_at desc, id desc
    limit 500
  ) m
  left join public.users u on u.id = m.user_id and m.is_anonymous is false
  order by m.created_at, m.id
$$;

create or replace function public.list_venue_moments(
  p_venue_id text default null, p_user_id uuid default null,
  p_offset integer default 0, p_limit integer default 20
) returns table (
  id uuid, venue_id text, user_id uuid, username text, venue_name text,
  storage_path text, caption text, created_at timestamptz,
  like_count bigint, liked_by_me boolean, is_mine boolean
) language sql stable security definer set search_path = pg_catalog
as $$
  select m.id, m.venue_id::text, m.user_id, coalesce(u.username::text, 'Gezgin'),
    v.name::text, m.storage_path, m.caption, m.created_at,
    (select count(*) from public.venue_moment_likes l where l.moment_id = m.id),
    exists(select 1 from public.venue_moment_likes l where l.moment_id = m.id and l.user_id = auth.uid()),
    coalesce(m.user_id = auth.uid(), false)
  from public.venue_moments m
    join public.venues v on v.id = m.venue_id
    left join public.users u on u.id::text = m.user_id::text
  where (auth.uid() is not null
    or (p_venue_id is not null and public.can_view_public_venue(p_venue_id)))
    and public.can_see_venue_author(m.user_id)
    and (v.closed_at is null or (p_user_id is not null and p_venue_id is null))
    and (p_venue_id is null or m.venue_id::text = p_venue_id)
    and (p_user_id is null or m.user_id = p_user_id)
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limit,20),1),50) offset greatest(coalesce(p_offset,0),0)
$$;

create or replace function public.list_venue_moment_comments(p_moment_id uuid,p_offset integer default 0,p_limit integer default 20)
returns table(id uuid,user_id uuid,username text,body text,created_at timestamptz,is_mine boolean)
language sql stable security definer set search_path=pg_catalog as $$
 select c.id,c.user_id,coalesce(u.username,'Gezgin')::text,c.body,c.created_at,coalesce(c.user_id=auth.uid(), false)
 from public.venue_moment_comments c left join public.users u on u.id=c.user_id
 where c.moment_id=p_moment_id and public.can_see_venue_author(c.user_id)
 and exists (select 1 from public.venue_moments m where m.id=c.moment_id and public.can_see_venue_author(m.user_id))
 and (
   auth.uid() is not null or exists (
     select 1 from public.venue_moments m
     where m.id=c.moment_id and public.can_view_public_venue(m.venue_id::text)
   )
 )
 order by c.created_at desc,c.id desc limit least(greatest(coalesce(p_limit,20),1),50) offset greatest(coalesce(p_offset,0),0)
$$;
