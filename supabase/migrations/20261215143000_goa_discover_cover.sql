with gallery(photos) as (
  values ('[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/goa-2.jpg","source_url":"https://restaurantguru.com/GOA-Kotekli-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/goa-1.jpg","source_url":"https://restaurantguru.com/GOA-Kotekli-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/goa-3.jpg","source_url":"https://restaurantguru.com/GOA-Kotekli-Kotekli-Mahallesi"}]'::jsonb)
)
update public.venues v
set catalog_photos = g.photos, image_url = g.photos -> 0 ->> 'image_url'
from gallery g
where v.catalog_order = 6 and v.name = 'GOA Kötekli'
  and v.owner_id is null and v.closed_at is null;
