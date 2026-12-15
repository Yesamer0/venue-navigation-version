-- Retire verified same-location duplicate listings without removing linked history.
with duplicates(keep_id, duplicate_id) as (
  values
    ('006f49f8-279d-439f-a619-7d3d4ec6c4b3'::uuid, 'f9eba98a-3811-4670-bb11-ee20e3272486'::uuid),
    ('f39fa0ba-aa0f-49f2-a29a-878f6a55ae5c', 'cfa38211-baaa-4903-9317-5c76ebaf2367'),
    ('276506ed-4181-4fd4-97de-c39eb8813f46', '9200358a-5ecf-42cc-a307-194b87058348'),
    ('c4b07458-c6a2-4ba3-900b-fdb100b8136f', 'cfa19469-3b1a-48ef-9a1c-a018d557be72'),
    ('e0e152a3-9ee8-4e39-917e-b20de87d4380', '71f57add-bd7e-4909-9f40-48978c5143bd'),
    ('7b8f0204-ffdc-485b-923c-7318e799adb8', '69b1f3bb-22c4-41ac-a6b1-90bdea0ba7d4')
)
update public.venues duplicate
set closed_at = now()
from duplicates pair
join public.venues original on original.id = pair.keep_id and original.closed_at is null
where duplicate.id = pair.duplicate_id and duplicate.closed_at is null
  and duplicate.owner_id is null and original.owner_id is null
  and duplicate.catalog_order is null and duplicate.name = original.name
  and duplicate.latitude = original.latitude and duplicate.longitude = original.longitude;

-- Delete only the specifically requested, already closed cycling test listing.
delete from public.venues
where id = '9bdee80a-f853-4362-a14a-06f03c8c6ee3'
  and name = 'bisiklet sürme etkinliği' and closed_at is not null and owner_id is null;
