-- Phase 10: many cities. Backward-compatible: the current Chicago site keeps working
-- before and after this runs (new parameters default to Chicago). Safe to run more than once.

-- 1) Cities, each with its own time zone. "live" = shown in the city picker.
create table if not exists public.cities (
    slug text primary key,
    name text not null,
    timezone text not null,
    live boolean not null default false
);
insert into public.cities (slug, name, timezone, live) values
    ('chicago', 'Chicago', 'America/Chicago', true),
    ('ny', 'New York', 'America/New_York', false)
on conflict (slug) do update set name = excluded.name, timezone = excluded.timezone;

alter table public.cities enable row level security;
drop policy if exists "anyone reads cities" on public.cities;
create policy "anyone reads cities" on public.cities for select to anon, authenticated using (true);
grant select on public.cities to anon, authenticated;

-- 2) Which city each source, classic and place belongs to. Events get theirs from the source.
alter table public.sources  add column if not exists city text not null default 'chicago' references public.cities (slug);
alter table public.classics add column if not exists city text not null default 'chicago' references public.cities (slug);
alter table public.places   add column if not exists city text not null default 'chicago' references public.cities (slug);
create index if not exists places_city on public.places (city);

-- 3) Upcoming events: same columns as before plus city at the end; local hour, weekday and
--    "all day" now use the event's own city's time zone.
create or replace view upcoming_events with (security_invoker = true) as
select e.id, e.title, e.start_at, e.end_at, e.venue_name, e.address, e.neighborhood,
       e.lat, e.lon, e.price_min, e.price_max, e.is_free, e.category, e.category_group,
       e.url, e.image_url, e.first_seen_at, e.last_seen_at, s.name as source_name,
       extract(hour from e.start_at at time zone c.timezone)::int as start_hour,   -- 0–23
       extract(isodow from e.start_at at time zone c.timezone)::int as start_dow,  -- 1=Mon … 7=Sun
       (date_trunc('day', e.start_at at time zone c.timezone) = e.start_at at time zone c.timezone
        and (e.end_at is null or e.end_at - e.start_at >= interval '20 hours')) as all_day,
       s.city
from events e
join sources s on s.id = e.source_id
join cities c on c.slug = s.city
where coalesce(e.end_at, e.start_at) > now()
  and e.start_at < now() + interval '60 days'
  and e.missed_runs < 2
  and e.duplicate_of is null;

drop view if exists upcoming_neighborhoods;
create view upcoming_neighborhoods with (security_invoker = true) as
select city, neighborhood, count(*) as events
from upcoming_events
where neighborhood is not null
group by city, neighborhood;
grant select on upcoming_neighborhoods to anon, authenticated;

-- 4) Day counts per city, in that city's time zone.
drop function if exists public.event_day_counts(date, date, text[], text, text[], text, int[], boolean);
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
           or (not e.all_day and e.start_hour = any (p_hours)))
    group by 1
    order by 1;
$$;
grant execute on function public.event_day_counts(date, date, text[], text, text[], text, int[], boolean, text) to anon, authenticated;

-- 5) Search suggestions per city.
drop function if exists public.search_suggestions(text);
create or replace function public.search_suggestions(p_q text, p_city text default 'chicago')
returns table (kind text, label text, events bigint)
language sql
stable
set search_path = public
as $$
    with q as (select lower(trim(p_q)) as q),
    ev as (select * from upcoming_events where city = p_city),
    candidates as (
        select 'venue' as kind, venue_name as label from ev where venue_name is not null
        union all
        select 'area', neighborhood from ev where neighborhood is not null
        union all
        select 'event', title from ev
    ),
    counted as (
        select kind, label, count(*) as events from candidates group by kind, label
    )
    select c.kind, c.label, c.events
    from counted c, q
    where length(q.q) >= 2
      and (lower(c.label) like '%' || q.q || '%' or word_similarity(q.q, lower(c.label)) > 0.45)
    order by (lower(c.label) like q.q || '%') desc,
             word_similarity(q.q, lower(c.label)) desc,
             c.events desc
    limit 8;
$$;
grant execute on function public.search_suggestions(text, text) to anon, authenticated;

-- 6) Places nearby stay distance-based (no city needed).

-- Check:
-- select city, count(*) from upcoming_events group by city;
-- select * from event_day_counts(current_date, current_date + 3, p_city => 'chicago');
