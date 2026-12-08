-- Phase 13: Groups. Shared lists become groups; Saved becomes "Just me", a private group each
-- person gets. Group items keep a small copy of the event so Past survives after old events are
-- cleaned out; plans can be added too; each person can say "I'm in" and later "We went" (with
-- a note). Profiles hold the name and picture people see in their groups.
-- Safe to run more than once. Run after 0020.

-- 1) Profiles: name and picture from sign-in (Google gives both; email sign-ins get the part
--    before the @). Visible to yourself and to people you share a group with.
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    name text not null check (length(name) between 1 and 80),
    avatar_url text,
    home_city text references public.cities (slug),
    created_at timestamptz not null default now()
);

create or replace function public.profile_name(u auth.users) returns text language sql immutable as $$
    select left(coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), nullif(u.raw_user_meta_data ->> 'name', ''),
                         split_part(coalesce(u.email, 'Someone'), '@', 1)), 80);
$$;

create or replace function public.make_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into profiles (id, name, avatar_url)
    values (new.id, profile_name(new), coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'))
    on conflict (id) do nothing;
    return new;
end $$;
drop trigger if exists users_make_profile on auth.users;
create trigger users_make_profile after insert on auth.users for each row execute function public.make_profile();

insert into public.profiles (id, name, avatar_url)
select u.id, public.profile_name(u), coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture')
from auth.users u
on conflict (id) do nothing;

-- 2) Groups: lists get a kind. "me" = your private Just me group (one each, can't be joined).
alter table public.lists add column if not exists kind text not null default 'group' check (kind in ('group', 'me'));
create unique index if not exists lists_one_me on public.lists (owner_id) where kind = 'me';

-- Your Just me group, made the first time it's needed.
create or replace function public.my_group()
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
    if auth.uid() is null then raise exception 'sign in first'; end if;
    select id into v from lists where owner_id = auth.uid() and kind = 'me';
    if v is null then
        insert into lists (name, owner_id, kind) values ('Just me', auth.uid(), 'me')
        on conflict do nothing returning id into v;
        if v is null then select id into v from lists where owner_id = auth.uid() and kind = 'me'; end if;
    end if;
    return v;
end $$;
revoke all on function public.my_group() from public, anon;
grant execute on function public.my_group() to authenticated;

-- 3) Items: events or plans, each with a small copy of what it was.
alter table public.list_items add column if not exists id uuid not null default gen_random_uuid();
alter table public.list_items add column if not exists kind text not null default 'event' check (kind in ('event', 'plan'));
alter table public.list_items add column if not exists title text;
alter table public.list_items add column if not exists start_at timestamptz;
alter table public.list_items add column if not exists end_at timestamptz;
alter table public.list_items add column if not exists venue_name text;
alter table public.list_items add column if not exists city text;
alter table public.list_items add column if not exists url text;
alter table public.list_items add column if not exists plan_query text check (plan_query is null or length(plan_query) <= 400);

-- New key (plans have no event), and keep the item when its event is cleaned out.
do $$
begin
    if not exists (
        select 1 from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.conrelid = 'public.list_items'::regclass and c.contype = 'p' and a.attname = 'id'
    ) then
        alter table public.list_items drop constraint if exists list_items_pkey;
        alter table public.list_items add primary key (id);
    end if;
end $$;
alter table public.list_items alter column event_id drop not null;
alter table public.list_items drop constraint if exists list_items_event_id_fkey;
alter table public.list_items add constraint list_items_event_id_fkey
    foreign key (event_id) references public.events (id) on delete set null;
create unique index if not exists list_items_one_event on public.list_items (list_id, event_id) where event_id is not null;
create unique index if not exists list_items_one_plan on public.list_items (list_id, city, plan_query) where kind = 'plan';
create index if not exists list_items_list_start on public.list_items (list_id, start_at);

-- Fill in the copy when an event is added.
create or replace function public.list_item_copy()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.event_id is not null then
        select e.title, e.start_at, e.end_at, e.venue_name, s.city, e.url
        into new.title, new.start_at, new.end_at, new.venue_name, new.city, new.url
        from events e join sources s on s.id = e.source_id where e.id = new.event_id;
    end if;
    if new.title is null then raise exception 'unknown event'; end if;
    return new;
end $$;
drop trigger if exists list_items_copy on public.list_items;
create trigger list_items_copy before insert on public.list_items for each row execute function public.list_item_copy();

update public.list_items i
set title = e.title, start_at = e.start_at, end_at = e.end_at, venue_name = e.venue_name, city = s.city, url = e.url
from public.events e join public.sources s on s.id = e.source_id
where i.event_id = e.id and i.title is null;

-- 4) Saved events and saved plans move into each person's Just me group.
insert into public.lists (name, owner_id, kind)
select distinct 'Just me', u, 'me' from (
    select user_id as u from public.saved_events
    union select user_id from public.saved_plans
) x
on conflict do nothing;

insert into public.list_items (list_id, event_id, added_by, added_at)
select l.id, s.event_id, s.user_id, s.created_at
from public.saved_events s join public.lists l on l.owner_id = s.user_id and l.kind = 'me'
on conflict do nothing;

insert into public.list_items (list_id, kind, title, start_at, city, plan_query, added_by, added_at)
select l.id, 'plan', p.title, (p.plan_date::timestamp + interval '12 hours') at time zone c.timezone, p.city, p.query, p.user_id, p.created_at
from public.saved_plans p
join public.lists l on l.owner_id = p.user_id and l.kind = 'me'
join public.cities c on c.slug = p.city
on conflict do nothing;

-- 5) "I'm in" and "We went", per person, with an optional note.
create table if not exists public.list_item_people (
    item_id uuid not null references public.list_items (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    going boolean not null default false,
    went boolean not null default false,
    note text check (note is null or length(note) <= 280),
    updated_at timestamptz not null default now(),
    primary key (item_id, user_id)
);
create index if not exists list_item_people_user on public.list_item_people (user_id);

create or replace function public.is_item_member(p_item uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from list_items i join list_members m on m.list_id = i.list_id
                   where i.id = p_item and m.user_id = auth.uid());
$$;

alter table public.list_item_people enable row level security;
drop policy if exists "members see who's in" on public.list_item_people;
create policy "members see who's in" on public.list_item_people for select to authenticated
    using (public.is_item_member(item_id));
drop policy if exists "say you're in" on public.list_item_people;
create policy "say you're in" on public.list_item_people for insert to authenticated
    with check (user_id = (select auth.uid()) and public.is_item_member(item_id));
drop policy if exists "change your answer" on public.list_item_people;
create policy "change your answer" on public.list_item_people for update to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "take back your answer" on public.list_item_people;
create policy "take back your answer" on public.list_item_people for delete to authenticated
    using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.list_item_people to authenticated;

-- 6) Profiles: see your own and your groupmates'; change your own.
create or replace function public.shares_group_with(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from list_members a join list_members b on a.list_id = b.list_id
                   where a.user_id = auth.uid() and b.user_id = p_user);
$$;
alter table public.profiles enable row level security;
drop policy if exists "see groupmates" on public.profiles;
create policy "see groupmates" on public.profiles for select to authenticated
    using (id = (select auth.uid()) or public.shares_group_with(id));
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated
    using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select, update (name, home_city) on public.profiles to authenticated;

-- 7) Just me can't be joined or opened by link.
create or replace function public.join_list(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_list uuid;
begin
    if auth.uid() is null then raise exception 'sign in first'; end if;
    select id into v_list from lists where share_code = p_code and kind = 'group';
    if v_list is null then return null; end if;
    insert into list_members (list_id, user_id) values (v_list, auth.uid()) on conflict do nothing;
    return v_list;
end $$;

-- The old list-by-link lookup: never for Just me.
create or replace function public.shared_list(p_code text)
returns table (list_id uuid, name text, members bigint, event_ids uuid[], is_member boolean, is_owner boolean)
language sql stable security definer set search_path = public as $$
    select l.id, l.name,
           (select count(*) from list_members m where m.list_id = l.id),
           coalesce((select array_agg(i.event_id order by i.added_at) from list_items i where i.list_id = l.id and i.event_id is not null), '{}'),
           exists (select 1 from list_members m where m.list_id = l.id and m.user_id = auth.uid()),
           l.owner_id = auth.uid()
    from lists l
    where l.share_code = p_code and l.kind = 'group';
$$;

-- 8) A group by its link: who's in it (names only for members) and its items with everyone's answers.
create or replace function public.group_page(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l lists; me uuid := auth.uid(); member boolean;
begin
    select * into l from lists where share_code = p_code;
    if l.id is null then return null; end if;
    member := exists (select 1 from list_members m where m.list_id = l.id and m.user_id = me);
    if l.kind = 'me' and not member then return null; end if;
    return jsonb_build_object(
        'id', l.id, 'name', l.name, 'kind', l.kind, 'is_member', member, 'is_owner', l.owner_id = me,
        'members', (select count(*) from list_members m where m.list_id = l.id),
        'people', case when member then coalesce((
            select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar_url) order by m.joined_at)
            from list_members m join profiles p on p.id = m.user_id where m.list_id = l.id), '[]') else '[]' end,
        'items', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', i.id, 'kind', i.kind, 'event_id', i.event_id, 'title', i.title, 'start_at', i.start_at,
                'end_at', i.end_at, 'venue_name', i.venue_name, 'city', i.city, 'url', i.url, 'plan_query', i.plan_query,
                'added_at', i.added_at,
                'added_by', case when member then (select p.name from profiles p where p.id = i.added_by) end,
                'answers', case when member then coalesce((
                    select jsonb_agg(jsonb_build_object('user', a.user_id, 'name', p.name, 'going', a.going, 'went', a.went, 'note', a.note)
                                     order by a.updated_at)
                    from list_item_people a join profiles p on p.id = a.user_id where a.item_id = i.id), '[]') else '[]' end
            ) order by i.start_at nulls last, i.added_at)
            from list_items i where i.list_id = l.id), '[]')
    );
end $$;
grant execute on function public.group_page(text) to anon, authenticated;
