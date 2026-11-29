-- Batch 4: the website covers the next 60 days (was 30), so Christmas and New Year's
-- show up from early November. The pipeline now fetches 65 days ahead.
-- Same columns as 0008, only the window changes. Safe to run more than once.

create or replace view upcoming_events with (security_invoker = true) as
select e.id, e.title, e.start_at, e.end_at, e.venue_name, e.address, e.neighborhood,
       e.lat, e.lon, e.price_min, e.price_max, e.is_free, e.category, e.category_group,
       e.url, e.image_url, e.first_seen_at, e.last_seen_at, s.name as source_name,
       extract(hour from e.start_at at time zone 'America/Chicago')::int as start_hour,   -- 0–23
       extract(isodow from e.start_at at time zone 'America/Chicago')::int as start_dow,  -- 1=Mon … 7=Sun
       (date_trunc('day', e.start_at at time zone 'America/Chicago') = e.start_at at time zone 'America/Chicago'
        and (e.end_at is null or e.end_at - e.start_at >= interval '20 hours')) as all_day
from events e
join sources s on s.id = e.source_id
where coalesce(e.end_at, e.start_at) > now()
  and e.start_at < now() + interval '60 days'
  and e.missed_runs < 2
  and e.duplicate_of is null;

-- Check: the last day should be ~60 days out once the next scrapes have run.
-- select max(start_at at time zone 'America/Chicago')::date as last_day, count(*) from upcoming_events;
