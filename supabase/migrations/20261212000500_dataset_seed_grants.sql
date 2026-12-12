-- The dataset importer uses PostgREST with the service role. RLS bypass does
-- not grant table privileges, so explicitly allow its idempotent upserts.
grant select, insert, update on public.game_datasets, public.game_stations
  to service_role;
