with gallery(venue_id, photos) as (
  values
    ('6ae6ba0b-cb80-4dd4-aca1-746a9ef63631'::uuid, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/latife-4.jpg","source_url":"https://tr.restaurantguru.com/Latife-Turk-Kahvesi-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/latife-0.jpg","source_url":"https://tr.restaurantguru.com/Latife-Turk-Kahvesi-Kotekli-Mahallesi"}]'::jsonb),
    ('f39fa0ba-aa0f-49f2-a29a-878f6a55ae5c'::uuid, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/coffee-3.jpg","source_url":"https://restaurantguru.com/CoffeeandStuff-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/coffee-1.jpg","source_url":"https://restaurantguru.com/CoffeeandStuff-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/coffee-2.jpg","source_url":"https://restaurantguru.com/CoffeeandStuff-Kotekli-Mahallesi"}]'::jsonb),
    ('276506ed-4181-4fd4-97de-c39eb8813f46'::uuid, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/galata-1.jpg","source_url":"https://tr.restaurantguru.com/Tika-Bassa-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/galata-2.jpg","source_url":"https://tr.restaurantguru.com/Tika-Bassa-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/galata-3.jpg","source_url":"https://tr.restaurantguru.com/Tika-Bassa-Kotekli-Mahallesi"}]'::jsonb),
    ('e0e152a3-9ee8-4e39-917e-b20de87d4380'::uuid, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/turkevi-1.jpg","source_url":"https://tr.restaurantguru.com/Mugla-Sitki-Kocman-Universitesi-Turk-Evi-Ogrenci-Kafeteryasi-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/turkevi-2.jpg","source_url":"https://tr.restaurantguru.com/Mugla-Sitki-Kocman-Universitesi-Turk-Evi-Ogrenci-Kafeteryasi-Kotekli-Mahallesi"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/turkevi-4.jpg","source_url":"https://tr.restaurantguru.com/Mugla-Sitki-Kocman-Universitesi-Turk-Evi-Ogrenci-Kafeteryasi-Kotekli-Mahallesi"}]'::jsonb)
)
update public.venues v
set catalog_photos = g.photos, image_url = g.photos -> 0 ->> 'image_url'
from gallery g
where v.id = g.venue_id and v.closed_at is null;

delete from public.venues
where id in ('006f49f8-279d-439f-a619-7d3d4ec6c4b3', 'f9eba98a-3811-4670-bb11-ee20e3272486')
  and name = 'Cafe De Son' and owner_id is null;
