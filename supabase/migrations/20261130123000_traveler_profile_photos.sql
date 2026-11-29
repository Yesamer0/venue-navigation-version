insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('traveler-avatars', 'traveler-avatars', false, 8388608, array['image/jpeg']);

create function public.can_upload_traveler_avatar(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_path = auth.uid()::text || '/avatar.jpg'
    and exists (select 1 from public.users u where u.id = auth.uid() and u.is_venue is false)
$$;
revoke all on function public.can_upload_traveler_avatar(text) from public, anon;
grant execute on function public.can_upload_traveler_avatar(text) to authenticated;

create policy traveler_avatar_read on storage.objects for select to authenticated
using (bucket_id = 'traveler-avatars' and name = owner_id || '/avatar.jpg'
  and public.can_see_venue_author(owner_id::uuid));

create policy traveler_avatar_insert on storage.objects for insert to authenticated
with check (bucket_id = 'traveler-avatars' and public.can_upload_traveler_avatar(name));

create policy traveler_avatar_update on storage.objects for update to authenticated
using (bucket_id = 'traveler-avatars' and owner_id = auth.uid()::text and public.can_upload_traveler_avatar(name))
with check (bucket_id = 'traveler-avatars' and owner_id = auth.uid()::text and public.can_upload_traveler_avatar(name));

create policy traveler_avatar_delete on storage.objects for delete to authenticated
using (bucket_id = 'traveler-avatars' and owner_id = auth.uid()::text and name = auth.uid()::text || '/avatar.jpg');
