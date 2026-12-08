-- Phase 13, part 3: profiles page and Wrapped. Group items keep a little more of the event
-- (where it was and what kind it was) so Wrapped can count neighborhoods, categories and classics
-- after old events are cleaned out. Safe to run more than once. Run after 0021.

alter table public.list_items add column if not exists neighborhood text;
alter table public.list_items add column if not exists category_group text;
alter table public.list_items add column if not exists lat double precision;
alter table public.list_items add column if not exists lon double precision;

create or replace function public.list_item_copy()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.event_id is not null then
        select e.title, e.start_at, e.end_at, e.venue_name, s.city, e.url, e.neighborhood, e.category_group, e.lat, e.lon
        into new.title, new.start_at, new.end_at, new.venue_name, new.city, new.url, new.neighborhood, new.category_group, new.lat, new.lon
        from events e join sources s on s.id = e.source_id where e.id = new.event_id;
    end if;
    if new.title is null then raise exception 'unknown event'; end if;
    return new;
end $$;

update public.list_items i
set neighborhood = e.neighborhood, category_group = e.category_group, lat = e.lat, lon = e.lon
from public.events e
where i.event_id = e.id and i.category_group is null;
