-- Keep review authorship trustworthy when it controls deletion.
drop policy if exists "Herkes yorum yapabilsin" on public.reviews;

create policy reviews_insert_as_author on public.reviews as restrictive
for insert to public with check ((select auth.uid()) = user_id);

create policy reviews_delete_as_author on public.reviews
for delete to authenticated using ((select auth.uid()) = user_id);

revoke delete on public.reviews from public, anon;
grant delete on public.reviews to authenticated;
