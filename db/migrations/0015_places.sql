-- Eat nearby (Phase 9): restaurants, cafés and bars from OpenStreetMap, refreshed monthly by
-- the "Places refresh" workflow. Data © OpenStreetMap contributors (ODbL); the site credits it
-- wherever it's shown. Safe to run more than once.

create table if not exists public.places (
    osm_id text primary key,              -- e.g. node/123, way/456
    name text not null,
    kind text not null,                   -- restaurant, cafe, bar, pub, ice_cream, fast_food
    cuisine text,
    lat double precision not null,
    lon double precision not null,
    address text,
    website text,
    refreshed_at timestamptz not null default now()
);
create index if not exists places_lat_lon on public.places (lat, lon);

alter table public.places enable row level security;
drop policy if exists "anyone reads places" on public.places;
create policy "anyone reads places" on public.places for select to anon, authenticated using (true);
grant select on public.places to anon, authenticated;

-- Places within p_miles of a point, nearest first. A box filter first, then the distance.
create or replace function public.places_near(p_lat double precision, p_lon double precision,
                                              p_miles double precision default 1, p_limit int default 40)
returns table (osm_id text, name text, kind text, cuisine text, lat double precision, lon double precision,
               address text, website text, miles double precision)
language sql stable set search_path = public as $$
    select * from (
        select p.osm_id, p.name, p.kind, p.cuisine, p.lat, p.lon, p.address, p.website,
               3958.8 * sqrt(power(radians(p.lat - p_lat), 2)
                             + power(cos(radians(p_lat)) * radians(p.lon - p_lon), 2)) as miles
        from places p
        where p.lat between p_lat - p_miles / 69.0 and p_lat + p_miles / 69.0
          and p.lon between p_lon - p_miles / 51.5 and p_lon + p_miles / 51.5
    ) x
    where x.miles <= p_miles
    order by x.miles
    limit greatest(1, least(p_limit, 100));
$$;
grant execute on function public.places_near(double precision, double precision, double precision, int) to anon, authenticated;
