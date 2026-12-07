-- Time of day: an event matches a slot when it's *happening* then, not only when it starts.
-- A 4–10 pm festival now counts for Afternoon, Evening and Late night; an all-day exhibition or
-- market counts for every slot.
--
-- Adds `hours` to upcoming_events: the local hours of the day (0–23) the event covers.
--   all day, or 20+ hours long  → every hour
--   no end time                 → just its start hour
--   otherwise                   → each hour from the start up to the end (wrapping past
--                                 midnight), e.g. 4:30–7:00 pm → {16,17,18}
-- The site filters with `hours && <slot hours>`.
--
-- Run this before merging the website change that uses it. Safe to run more than once.

create or replace view upcoming_events with (security_invoker = true) as
select e.id, e.title, e.start_at, e.end_at, e.venue_name, e.address, e.neighborhood,
       e.lat, e.lon, e.price_min, e.price_max, e.is_free, e.category, e.category_group,
       e.url, e.image_url, e.first_seen_at, e.last_seen_at, s.name as source_name,
       extract(hour from e.start_at at time zone c.timezone)::int as start_hour,   -- 0–23
       extract(isodow from e.start_at at time zone c.timezone)::int as start_dow,  -- 1=Mon … 7=Sun
       (date_trunc('day', e.start_at at time zone c.timezone) = e.start_at at time zone c.timezone
        and (e.end_at is null or e.end_at - e.start_at >= interval '20 hours')) as all_day,
       s.city,
       case
         when (date_trunc('day', e.start_at at time zone c.timezone) = e.start_at at time zone c.timezone
               and (e.end_at is null or e.end_at - e.start_at >= interval '20 hours'))
              or e.end_at - e.start_at >= interval '20 hours'
           then array(select generate_series(0, 23))
         when e.end_at is null or e.end_at <= e.start_at
           then array[extract(hour from e.start_at at time zone c.timezone)::int]
         else array(
           select distinct extract(hour from h)::int
           from generate_series(date_trunc('hour', e.start_at at time zone c.timezone),
                                (e.end_at at time zone c.timezone) - interval '1 second',
                                interval '1 hour') as h)
       end as hours
from events e
join sources s on s.id = e.source_id
join cities c on c.slug = s.city
where coalesce(e.end_at, e.start_at) > now()
  and e.start_at < now() + interval '60 days'
  and e.missed_runs < 2
  and e.duplicate_of is null;

-- Day counts use the same rule.
create or replace function public.event_day_counts(
    p_from date,
    p_to date,                        -- exclusive
    p_cats text[] default null,
    p_price text default null,
    p_hoods text[] default null,
    p_q text default null,
    p_hours int[] default null,
    p_weekend_any boolean default false,
    p_city text default 'chicago'
)
returns table (day date, events bigint)
language sql
stable
set search_path = public
as $$
    with tz as (select timezone from cities where slug = p_city)
    select d::date as day, count(e.id) as events
    from tz, generate_series(p_from::timestamp, (p_to - 1)::timestamp, interval '1 day') as d
    join upcoming_events e
      on e.city = p_city
     and e.start_at < ((d + interval '1 day') at time zone (select timezone from tz))
     and coalesce(e.end_at, e.start_at) >= greatest(d at time zone (select timezone from tz), now())
    where (p_cats is null or cardinality(p_cats) = 0 or e.category_group = any (p_cats))
      and (p_price is null or p_price in ('', 'any')
           or (p_price = 'free' and e.is_free)
           or (p_price ~ '^[0-9]+$' and (e.is_free or e.price_min < p_price::numeric)))
      and (p_hoods is null or cardinality(p_hoods) = 0 or e.neighborhood = any (p_hoods))
      and (p_q is null or p_q = ''
           or e.title ilike '%' || p_q || '%'
           or e.venue_name ilike '%' || p_q || '%'
           or e.neighborhood ilike '%' || p_q || '%')
      and (p_hours is null or cardinality(p_hours) = 0
           or (coalesce(p_weekend_any, false) and extract(isodow from d) in (6, 7))
           or e.hours && p_hours)
    group by 1
    order by 1;
$$;
grant execute on function public.event_day_counts(date, date, text[], text, text[], text, int[], boolean, text) to anon, authenticated;

-- Check: a few events and the hours they cover.
-- select title, start_at, end_at, all_day, hours from upcoming_events order by start_at limit 20;
