-- Raw sender IDs remain available to server-side account deletion and notifications.
revoke select on public.messages from public, anon, authenticated;
revoke select (user_id, venue_id, display_name, is_anonymous, message, created_at)
  on public.messages from public, anon, authenticated;
grant select (id) on public.messages to authenticated;

drop policy if exists "Giris yapanlar mesajlari gorebilir" on public.messages;
do $$
begin
  if exists (select from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime drop table public.messages;
  end if;
end $$;

create function public.list_venue_chat_messages(p_venue_id text)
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

revoke all on function public.list_venue_chat_messages(text) from public, anon;
grant execute on function public.list_venue_chat_messages(text) to authenticated;
