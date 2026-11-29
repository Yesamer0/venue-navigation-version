lock table public.favorites in share row exclusive mode;

with ranked as (
  select id, row_number() over (
    partition by user_id, venue_id order by created_at desc nulls last, id
  ) as duplicate_rank
  from public.favorites
)
delete from public.favorites f using ranked r
where f.id = r.id and r.duplicate_rank > 1;

alter table public.favorites
  add constraint favorites_user_venue_unique unique (user_id, venue_id);
