-- Keep legacy venue records and their content, but remove those pages from publication.
with retired as (
  update public.venues
  set closed_at = now()
  where closed_at is null and lower(btrim(category)) = 'etkinlik'
  returning id
)
delete from public.venue_presence
where venue_id in (select id from retired);

alter table public.venues add constraint open_venue_is_not_event
  check (closed_at is not null or lower(btrim(category)) is distinct from 'etkinlik');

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
    or (p_details->>'business_type') not in ('Kafe','Restoran','Bar','Pub')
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
