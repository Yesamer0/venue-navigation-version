with gallery(photos) as (
  values ('[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/7-1.jpg","source_url":"https://tr.restaurantguru.com/Kukla90s-PUB-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/7-2.jpg","source_url":"https://tr.restaurantguru.com/Kukla90s-PUB-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/7-3.jpg","source_url":"https://tr.restaurantguru.com/Kukla90s-PUB-Kotekli-Mahallesi"}]'::jsonb)
)
update public.venues v
set catalog_photos = g.photos,
    image_url = coalesce(nullif(btrim(v.image_url), ''), g.photos -> 0 ->> 'image_url')
from gallery g
where v.catalog_order = 7 and v.name = 'Kukla Pub'
  and v.owner_id is null and v.closed_at is null;
