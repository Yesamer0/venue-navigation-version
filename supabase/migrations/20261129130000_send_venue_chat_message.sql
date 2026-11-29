-- The RPC returns only the inserted ID and derives the author from the JWT.
create function public.send_venue_chat_message(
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
    and vp.last_seen_at > now() - interval '10 minutes'
  returning id::text into saved_id;
  if saved_id is null then
    raise exception 'Mesaj göndermek için mekânda aktif check-in yapmalısın.' using errcode = '42501';
  end if;
  return saved_id;
end;
$$;

revoke all on function public.send_venue_chat_message(text,text,boolean,text) from public, anon;
grant execute on function public.send_venue_chat_message(text,text,boolean,text) to authenticated;
revoke insert, select on public.messages from public, anon, authenticated;
revoke select (id) on public.messages from public, anon, authenticated;
