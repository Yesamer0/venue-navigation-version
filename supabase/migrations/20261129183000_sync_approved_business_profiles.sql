-- Auth can write trusted application metadata after inserting its user row.
create function public.sync_venue_business_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare approved boolean := coalesce(new.raw_app_meta_data->>'venue_business_approved' = 'true', false);
begin
  update public.users set is_venue = approved
  where id = new.id and is_venue is distinct from approved;
  return new;
end
$$;

revoke all on function public.sync_venue_business_profile() from public, anon, authenticated;

create trigger sync_venue_business_profile_after_approval
after update of raw_app_meta_data on auth.users
for each row
when ((old.raw_app_meta_data->>'venue_business_approved')
  is distinct from (new.raw_app_meta_data->>'venue_business_approved'))
execute function public.sync_venue_business_profile();

update public.users u
set is_venue = true
from auth.users a
where a.id = u.id and a.deleted_at is null
  and a.raw_app_meta_data->>'venue_business_approved' = 'true'
  and u.is_venue is distinct from true;
