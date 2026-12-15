-- Popular: a "Popular only" switch on the Events page. There's no attendance number in the
-- sources (Ticketmaster's API doesn't publish capacity or tickets sold), so "popular" means
-- the well-known stuff: anything sold on Ticketmaster, plus events at big-name venues listed
-- below (arenas, big theaters, major museums, famous clubs). Add or remove venues here; each
-- pattern is a case-insensitive regular expression matched against the venue name.
--
-- Adds `popular` to upcoming_events and a `p_popular` switch to event_day_counts.
-- Run this before merging the website change that uses it. Safe to run more than once.

create table if not exists public.popular_venues (
    city text not null,
    pattern text not null,
    primary key (city, pattern)
);
alter table public.popular_venues enable row level security;
drop policy if exists "popular venues are public" on public.popular_venues;
create policy "popular venues are public" on public.popular_venues for select using (true);
grant select on public.popular_venues to anon, authenticated;

insert into public.popular_venues (city, pattern) values
    ('chicago', '^united center'),
    ('chicago', '^soldier field'),
    ('chicago', '^wrigley field'),
    ('chicago', '^(guaranteed rate|rate) field'),
    ('chicago', '^wintrust arena'),
    ('chicago', '^allstate arena'),
    ('chicago', '^(the )?chicago theatre'),
    ('chicago', '^auditorium theatre'),
    ('chicago', '^(lyric opera|civic opera house)'),
    ('chicago', '^symphony center'),
    ('chicago', '^navy pier'),
    ('chicago', '^(the )?art institute'),
    ('chicago', '^(the )?field museum'),
    ('chicago', '^shedd aquarium'),
    ('chicago', '^adler planetarium'),
    ('chicago', '^museum of science (and|&) industry'),
    ('chicago', '^riviera theatre'),
    ('chicago', 'aragon ballroom'),
    ('chicago', '^(the )?salt shed'),
    ('chicago', '^metro( chicago)?$'),
    ('chicago', '^thalia hall'),
    ('chicago', '^house of blues'),
    ('chicago', 'huntington bank pavilion'),
    ('chicago', '^(the )?vic theatre'),
    ('chicago', '^park west'),
    ('chicago', '^(the )?second city'),
    ('chicago', '^steppenwolf'),
    ('chicago', '^goodman theatre'),
    ('chicago', '^cadillac palace'),
    ('chicago', '^(cibc|ncb|nederlander|james m\.? nederlander) theatre'),
    ('chicago', '^broadway playhouse'),
    ('chicago', '^chicago shakespeare'),
    ('chicago', 'pritzker pavilion'),
    ('chicago', '^millennium park'),
    ('chicago', '^grant park'),
    ('chicago', '^mccormick place'),
    ('chicago', '^lincoln park zoo'),
    ('chicago', 'garfield park conservatory'),
    ('chicago', '^(the )?green mill'),
    ('chicago', '^byline bank aragon'),
    ('chicago', '^radius chicago'),
    ('chicago', '^credit union 1 arena'),
    ('chicago', '^(the )?music box theatre'),
    ('ny', '^madison square garden'),
    ('ny', '^barclays center'),
    ('ny', '^radio city'),
    ('ny', '^carnegie hall'),
    ('ny', 'lincoln center'),
    ('ny', '^(the )?metropolitan opera'),
    ('ny', '^beacon theatre'),
    ('ny', '^brooklyn steel'),
    ('ny', '^terminal 5'),
    ('ny', '^(the )?apollo theater'),
    ('ny', '^yankee stadium'),
    ('ny', '^citi field'),
    ('ny', '^kings theatre'),
    ('ny', '^webster hall'),
    ('ny', '^brooklyn bowl'),
    ('ny', '^bowery ballroom'),
    ('ny', '^irving plaza'),
    ('ny', '^forest hills stadium'),
    ('ny', '^(the )?museum of modern art|^moma\y'),
    ('ny', '^(the )?metropolitan museum'),
    ('ny', '^(solomon r\.? )?guggenheim'),
    ('ny', '^american museum of natural history'),
    ('ny', '^(the )?whitney museum'),
    ('ny', '^brooklyn museum'),
    ('ny', 'summerstage'),
    ('ny', '^javits'),
    ('ny', '^(the )?town hall$'),
    ('ny', '^(the )?blue note'),
    ('ny', '^village vanguard'),
    ('ny', '^comedy cellar'),
    ('ny', '^ubs arena'),
    ('ny', '^(the )?shed\y'),
    ('ny', '^brooklyn academy of music|^bam\y'),
    ('rochester', '^mayo civic center'),
    ('rochester', '^rochester civic theatre'),
    ('rochester', '^(the )?castle community'),
    ('rochester', '^peace plaza')
on conflict do nothing;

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
       end as hours,
       (s.name like '%ticketmaster'
        or exists (select 1 from popular_venues v
                   where v.city = s.city and e.venue_name ~* v.pattern)) as popular
from events e
join sources s on s.id = e.source_id
join cities c on c.slug = s.city
where coalesce(e.end_at, e.start_at) > now()
  and e.start_at < now() + interval '60 days'
  and e.missed_runs < 2
  and e.duplicate_of is null;

-- Day counts: same rules, plus the Popular switch.
drop function if exists public.event_day_counts(date, date, text[], text, text[], text, int[], boolean, text);
create or replace function public.event_day_counts(
    p_from date,
    p_to date,                        -- exclusive
    p_cats text[] default null,
    p_price text default null,
    p_hoods text[] default null,
    p_q text default null,
    p_hours int[] default null,
    p_weekend_any boolean default false,
    p_city text default 'chicago',
    p_popular boolean default false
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
      and (not coalesce(p_popular, false) or e.popular)
      and (p_hours is null or cardinality(p_hours) = 0
           or (coalesce(p_weekend_any, false) and extract(isodow from d) in (6, 7))
           or e.hours && p_hours)
    group by 1
    order by 1;
$$;
grant execute on function public.event_day_counts(date, date, text[], text, text[], text, int[], boolean, text, boolean) to anon, authenticated;

-- Check: how many upcoming events count as popular, per city.
-- select city, popular, count(*) from upcoming_events group by 1, 2 order by 1, 2;
