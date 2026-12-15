alter table public.venues add column catalog_photos jsonb not null default '[]'::jsonb;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('venue-catalog-photos', 'venue-catalog-photos', true, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

with catalog(position, photos) as (
  values
    (1, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/1-1.jpg","source_url":"https://tr.restaurantguru.com/DEGIRMEN-UNLU-MAMULLERI-Kotekli-Mahallesi"}]'::jsonb),
    (3, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/3-1.jpg","source_url":"https://yandex.com.tr/maps/org/bayramefendi_osmanli_kahvecisi/94791928486/gallery/"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/3-2.jpg","source_url":"https://yandex.com.tr/maps/org/bayramefendi_osmanli_kahvecisi/94791928486/gallery/"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/3-3.jpg","source_url":"https://yandex.com.tr/maps/org/bayramefendi_osmanli_kahvecisi/94791928486/gallery/"}]'::jsonb),
    (4, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/4-1.jpg","source_url":"https://tr.restaurantguru.com/Brew-Mood-Coffee-and-Tea-Kotekli-Mahallesi"}]'::jsonb),
    (5, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/5-1.jpg","source_url":"https://nazar.com.tr/sube/nazar-lugga"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/5-2.jpg","source_url":"https://nazar.com.tr/sube/nazar-lugga"}]'::jsonb),
    (9, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/9-1.jpg","source_url":"https://tr.restaurantguru.com/Ates-Doner-Kotekli-Mahallesi"}]'::jsonb),
    (10, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/10-1.jpg","source_url":"https://tr.restaurantguru.com/Oencu-Doner-Kotekli-Kotekli-Mahallesi"}]'::jsonb),
    (11, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/11-1.jpg","source_url":"https://restaurantguru.com/Sostat-Doner-Kotekli-Mugla"}]'::jsonb),
    (12, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/12-1.jpg","source_url":"https://yandex.com.tr/maps/org/komagene/18433719710/gallery/"},{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/12-2.jpg","source_url":"https://yandex.com.tr/maps/org/komagene/18433719710/gallery/"}]'::jsonb),
    (13, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/13-1.jpg","source_url":"https://tr.restaurantguru.com/Arabica-Coffee-House-Mugla-Kotekli-Kotekli-Mahallesi"}]'::jsonb),
    (15, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/15-1.jpg","source_url":"https://tr.restaurantguru.com/Akami-Sushi-Kotekli-Mahallesi"}]'::jsonb),
    (16, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/16-1.jpg","source_url":"https://mentese.bel.tr/kotekli-kent-lokantasi-acildi/"}]'::jsonb),
    (17, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/17-1.jpg","source_url":"https://tr.restaurantguru.com/Popeyes-Kotekli-Mahallesi"}]'::jsonb),
    (18, '[{"image_url":"https://rkqsobflqmkqzuzmiagn.supabase.co/storage/v1/object/public/venue-catalog-photos/kotekli/18-1.jpg","source_url":"https://tr.restaurantguru.com/Pasaport-Pizza-Kotekli-Kotekli-Mahallesi"}]'::jsonb)
)
update public.venues v
set catalog_photos = c.photos,
    image_url = coalesce(nullif(btrim(v.image_url), ''), c.photos -> 0 ->> 'image_url')
from catalog c
where v.catalog_order = c.position and v.owner_id is null and v.closed_at is null;
