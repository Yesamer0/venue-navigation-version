with catalog(position, name, category, location, description) as (
  values
    (13, 'Arabica Coffee House Kötekli', 'Kafe', 'Sıtkı Koçman Caddesi No 81/A, Kötekli, Menteşe/Muğla', 'Kahve dükkânı.'),
    (14, 'Wut’s Coffee Co.', 'Kafe', 'Sıtkı Koçman Caddesi No 71/B, Kötekli, Menteşe/Muğla', 'Kahve dükkânı.'),
    (15, 'Akami Sushi', 'Restoran', 'Sıtkı Koçman Caddesi No 99/A, Gülperi Apartmanı, Kötekli, Menteşe/Muğla', 'Sushi restoranı.'),
    (16, 'Kötekli Kent Lokantası', 'Restoran', '272. Sokak No 1/1, Kötekli, Menteşe/Muğla', 'Menteşe Belediyesi kent lokantası.'),
    (17, 'Popeyes Kötekli', 'Restoran', '292. Sokak No 18/A, Kötekli, Menteşe/Muğla', 'Hızlı servis tavuk restoranı.'),
    (18, 'Pasaport Pizza Kötekli', 'Restoran', 'Sıtkı Koçman Caddesi No 137/C, Hıra Apartmanı, Kötekli, Menteşe/Muğla', 'Pizza restoranı.')
)
insert into public.venues (catalog_order, name, category, location, description)
select c.position, c.name, c.category, c.location, c.description
from catalog c
where not exists (
  select 1 from public.venues v
  where v.closed_at is null and lower(btrim(v.name)) = lower(c.name)
);
