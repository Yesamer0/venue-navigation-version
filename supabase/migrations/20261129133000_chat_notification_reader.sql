-- The notification function verifies ownership with service_role.
grant select (id, venue_id, user_id) on public.messages to service_role;
