-- Opening hours for places (from OpenStreetMap's opening_hours tag), and a monthly cleanup of
-- old events. Safe to run more than once. Run after 0022.

-- 1) Hours, as OSM writes them ("Mo-Fr 11:00-22:00; Sa,Su 10:00-23:00"). The site reads them to
--    leave out places that are closed at the time of a plan; a place with no hours is kept.
alter table public.places add column if not exists opening_hours text;

drop function if exists public.places_near(double precision, double precision, double precision, int);
create function public.places_near(p_lat double precision, p_lon double precision,
                                   p_miles double precision default 1, p_limit int default 40)
returns table (osm_id text, name text, kind text, cuisine text, lat double precision, lon double precision,
               address text, website text, opening_hours text, miles double precision)
language sql stable set search_path = public as $$
    select * from (
        select p.osm_id, p.name, p.kind, p.cuisine, p.lat, p.lon, p.address, p.website, p.opening_hours,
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

-- 2) Cleanup: delete events that ended more than `p_days` days ago. Groups and Just me keep their
--    own copy of each event (0021), so nothing anyone saved is lost; their link to the event just
--    goes away. Called monthly by the "Cleanup" workflow; returns how many were deleted.
create or replace function public.prune_old_events(p_days int default 90)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
    if p_days < 30 then raise exception 'keep at least 30 days'; end if;
    create temp table doomed on commit drop as
        select id from events where coalesce(end_at, start_at) < now() - make_interval(days => p_days);
    update events set duplicate_of = null where duplicate_of in (select id from doomed);
    delete from events where id in (select id from doomed);
    get diagnostics n = row_count;
    return n;
end $$;
revoke all on function public.prune_old_events(int) from public, anon, authenticated;
