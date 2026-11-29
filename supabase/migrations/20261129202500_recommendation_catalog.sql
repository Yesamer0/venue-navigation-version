create function public.get_venue_recommendation_catalog()
returns table(id uuid, name text, category text, location text, description text, price_level text,
  has_wifi boolean, is_outdoor boolean, managed boolean, rating numeric, review_count bigint, menu jsonb)
language sql stable security invoker set search_path = '' as $$
  select v.id, v.name::text, v.category::text, v.location::text, left(v.description, 600),
    v.price_level::text, v.has_wifi, v.is_outdoor, v.owner_id is not null,
    ratings.rating, ratings.review_count, coalesce(menu.items, '[]'::jsonb)
  from public.venues v
  cross join lateral (
    select round(avg(r.rating),1) as rating, count(*) as review_count
    from public.reviews r where r.venue_id = v.id and r.rating between 1 and 5
  ) ratings
  cross join lateral (
    select jsonb_agg(jsonb_build_object('name', item.name, 'category', item.category, 'price', item.price)) as items
    from (
      select m.name, m.category, case when m.price > 0 and m.price < 100000 then m.price end as price
      from public.menu_items m where m.venue_id = v.id and nullif(btrim(m.name), '') is not null
      order by m.price asc nulls last, m.id limit 200
    ) item
  ) menu
  where v.closed_at is null
    and lower(btrim(v.name)) is distinct from 'deneme'
    and coalesce(v.location,'') !~* '(gps test|test location)'
    and coalesce(v.description,'') !~* '(temporary venue for|deneme ocr)'
  order by v.id
$$;

revoke all on function public.get_venue_recommendation_catalog() from public, anon, authenticated;
grant execute on function public.get_venue_recommendation_catalog() to authenticated;
