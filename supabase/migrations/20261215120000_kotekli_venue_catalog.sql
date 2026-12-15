alter table public.venues add column catalog_order integer;

with catalog(position, name, category, location, latitude, longitude, description) as (
  values
    (1, 'Değirmen Cafe', 'Kafe', '263. Sokak, Kötekli, Menteşe/Muğla', null, null, 'Değirmen Unlu Mamulleri’nin Kötekli pastane ve kafe kaydı.'),
    (2, 'Muğla Kötekli Coffy', 'Kafe', 'Kötekli, Menteşe/Muğla', null, null, null),
    (3, 'Bayramefendi Osmanlı Kahvecisi', 'Kafe', '263. Sokak No 34/A-B, Kötekli, Menteşe/Muğla', 37.168563, 28.381481, null),
    (4, 'Brew Mood Coffee & Tea', 'Kafe', '269. Sokak, Kötekli, Menteşe/Muğla', null, null, null),
    (5, 'Nazar Lugga', 'Restoran', '269. Sokak No 22, Kötekli, Menteşe/Muğla', null, null, null),
    (6, 'GOA Kötekli', 'Kafe', 'Sıtkı Koçman Caddesi No 54/A, Kötekli, Menteşe/Muğla', 37.1681755, 28.3826896, null),
    (7, 'Kukla Pub', 'Pub', 'Sıtkı Koçman Caddesi No 62, Kötekli, Menteşe/Muğla', 37.167619, 28.383114, null),
    (8, 'Roof Cafe', 'Kafe', 'Kötekli, Menteşe/Muğla', null, null, 'Güncel açık adres ve faaliyet durumu teyit bekliyor.'),
    (9, 'Ateş Döner Kötekli', 'Restoran', 'Sıtkı Koçman Caddesi No 97/A, Kötekli, Menteşe/Muğla', 37.168672, 28.382424, null),
    (10, 'Öncü Döner Kötekli', 'Restoran', 'Sıtkı Koçman Caddesi No 44/1B, Kötekli, Menteşe/Muğla', 37.168756, 28.381744, null),
    (11, 'Sostat Döner Kötekli', 'Restoran', '274. Sokak No 6, Kötekli, Menteşe/Muğla', 37.169962, 28.379645, null),
    (12, 'Komagene Kötekli', 'Restoran', 'Sıtkı Koçman Caddesi No 132/A, Kötekli, Menteşe/Muğla', null, null, 'Etsiz çiğ köfte şubesi.')
), existing as (
  select distinct on (c.position) c.*, v.id
  from catalog c
  join public.venues v on lower(btrim(v.name)) = lower(c.name)
  where v.closed_at is null and v.owner_id is null
  order by c.position, v.created_at asc nulls last, v.id
), updated as (
  update public.venues v
  set catalog_order = e.position,
      location = coalesce(e.location, v.location),
      latitude = coalesce(e.latitude, v.latitude),
      longitude = coalesce(e.longitude, v.longitude)
  from existing e
  where v.id = e.id
  returning e.position
)
insert into public.venues (catalog_order, name, category, location, latitude, longitude, description)
select c.position, c.name, c.category, c.location, c.latitude, c.longitude, c.description
from catalog c
where not exists (select 1 from updated u where u.position = c.position)
  and not exists (select 1 from public.venues v where lower(btrim(v.name)) = lower(c.name) and v.closed_at is null);
