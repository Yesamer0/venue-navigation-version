create or replace function public.ensure_current_profile()
returns table(id uuid, username text, is_venue boolean)
language plpgsql security definer set search_path = '' as $$
declare
  account auth.users%rowtype;
  preferred text;
  candidate text;
  attempt integer := 0;
begin
  if auth.uid() is null then raise exception 'Giriş yapmalısın.' using errcode = '42501'; end if;
  select a.* into account from auth.users a where a.id = auth.uid() and a.deleted_at is null;
  if not found then raise exception 'Oturum bulunamadı.' using errcode = '42501'; end if;

  if not exists (select from public.users p where p.id = account.id) then
    preferred := nullif(btrim(account.raw_user_meta_data->>'username'), '');
    if preferred is null or char_length(preferred) not between 3 and 30 then
      preferred := 'gezgin_' || left(replace(account.id::text, '-', ''), 23);
    end if;
    candidate := preferred;

    -- Auth owns the login email. A legacy profile with that email must not be claimed or overwritten.
    while not exists (select from public.users p where p.id = account.id) loop
      insert into public.users (id, username, name)
        values (account.id, candidate, preferred) on conflict do nothing;
      attempt := attempt + 1;
      if attempt >= 5 and not exists (select from public.users p where p.id = account.id) then
        raise exception 'Profil hazırlanamadı. Yeniden dene.';
      end if;
      candidate := 'gezgin_' || left(replace(gen_random_uuid()::text, '-', ''), 23);
    end loop;
  end if;

  return query
    select p.id, p.username, coalesce(p.is_venue, false)
    from public.users p where p.id = account.id;
end
$$;
