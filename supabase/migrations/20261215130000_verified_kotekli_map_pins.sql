-- Business pins from branch pages or named map listings matched to the Kötekli addresses.
with verified(name, catalog_order, latitude, longitude) as (
  values
    ('Değirmen Cafe', 1, 37.1683535, 28.3809258),
    ('Brew Mood Coffee & Tea', 4, 37.1685396, 28.3820830),
    ('Nazar Lugga', 5, 37.1684264, 28.3821957),
    ('Komagene Kötekli', 12, 37.163071, 28.387041),
    ('Arabica Coffee House Kötekli', 13, 37.1694036, 28.3811426),
    ('Wut’s Coffee Co.', 14, 37.1699247, 28.3804912),
    ('Akami Sushi', 15, 37.1685889, 28.3825373),
    ('Kötekli Kent Lokantası', 16, 37.1685979, 28.3802859),
    ('Popeyes Kötekli', 17, 37.16800, 28.38020),
    ('Pasaport Pizza Kötekli', 18, 37.1653798, 28.3856857),
    ('Burger King', null, 37.168013, 28.380207)
)
update public.venues v
set latitude = p.latitude, longitude = p.longitude,
    location = case when p.name = 'Burger King' and v.location = 'Muğla'
      then '263. Sokak No 14, Kötekli, Menteşe/Muğla' else v.location end
from verified p
where v.name = p.name and v.catalog_order is not distinct from p.catalog_order
  and v.closed_at is null and v.owner_id is null
  and (v.latitude is null or v.longitude is null);
