create function public.can_upload_venue_account_photo(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and split_part(p_path, '/', 1) = auth.uid()::text
    and array_length(string_to_array(p_path, '/'), 1) = 3
    and p_path ~ '\.(jpg|png)$'
    and exists (
      select from public.venues v where v.id::text = split_part(p_path, '/', 2)
        and v.closed_at is null and public.can_manage_venue_menu(v.id::text)
    )
$$;
revoke all on function public.can_upload_venue_account_photo(text) from public, anon, authenticated;
grant execute on function public.can_upload_venue_account_photo(text) to authenticated;

alter policy account_storage_insert on storage.objects to authenticated
  with check (bucket_id = 'venue-account' and public.can_upload_venue_account_photo(name));

create or replace function public.publish_venue_account_photo(p_venue_id text, p_path text, p_caption text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid; author_name text;
begin
  perform 1 from public.venues v where v.id::text = p_venue_id and v.closed_at is null
    and v.owner_id = auth.uid() for update;
  if not found or not coalesce(public.can_upload_venue_account_photo(p_path), false)
    or split_part(p_path, '/', 2) <> p_venue_id then
    raise exception 'Fotoğrafı yalnızca bu mekânın sahibi paylaşabilir.' using errcode = '42501';
  end if;
  if p_caption is null or char_length(p_caption) > 500 then
    raise exception 'Açıklama en fazla 500 karakter olabilir.' using errcode = '22023';
  end if;
  if not exists (select from storage.objects o where o.bucket_id = 'venue-account' and o.name = p_path) then
    raise exception 'Fotoğraf yüklenemedi. Yeniden seç.';
  end if;
  select nullif(btrim(u.username), '') into author_name from public.users u where u.id = auth.uid();
  insert into public.venue_account_photos(venue_id, storage_path, caption, user_id, username)
    values (p_venue_id, p_path, btrim(p_caption), auth.uid(), author_name)
    on conflict (storage_path) do update set caption = excluded.caption returning id into result;
  return result;
end $$;

create or replace function public.can_upload_venue_moment(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and exists (select from public.users u where u.id = auth.uid() and u.is_venue is false)
    and exists (select from public.venues v where v.id::text = split_part(p_name, '/', 2) and v.closed_at is null)
    and split_part(p_name, '/', 1) = auth.uid()::text
    and array_length(string_to_array(p_name, '/'), 1) = 3
    and p_name ~ '\.(jpg|png)$'
    and exists (
      select from public.venue_presence p
      where p.user_id = auth.uid() and p.venue_id::text = split_part(p_name, '/', 2)
        and p.last_seen_at >= now() - interval '30 minutes'
        and p.last_seen_at <= now() + interval '1 minute'
        and (p.gps_checked or public.has_photo_test_access(p.venue_id::text))
    )
$$;
