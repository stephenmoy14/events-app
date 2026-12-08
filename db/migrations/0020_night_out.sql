-- Phase 12: "Make it a night". Safe to run more than once. The site works before this runs:
-- counting and saving plans just do nothing until then.

-- 1) Counts, to see whether people use it. Only the action, the city and the time; nothing
--    about who. Anyone can add a row (the site does it for visitors); nobody can read rows
--    through the site. Look at them in the Table Editor or with the view below.
create table if not exists public.night_stats (
    id bigint generated always as identity primary key,
    action text not null check (action in (
        'eat_nearby_click', 'night_open_event', 'night_open_tab', 'night_open_classic',
        'pick_event', 'pick_eat', 'pick_do', 'ride_on', 'near_me',
        'plan_view', 'plan_view_shared', 'plan_share', 'plan_save',
        'dir_walking', 'dir_transit', 'dir_driving', 'dir_all')),
    city text references public.cities (slug),
    created_at timestamptz not null default now()
);
create index if not exists night_stats_created on public.night_stats (created_at);

alter table public.night_stats enable row level security;
drop policy if exists "anyone counts" on public.night_stats;
create policy "anyone counts" on public.night_stats for insert to anon, authenticated with check (true);
grant insert on public.night_stats to anon, authenticated;

-- Weekly totals per action, newest week first (not readable through the site).
create or replace view public.night_stats_weekly as
select date_trunc('week', created_at)::date as week, action, city, count(*) as times
from public.night_stats
group by 1, 2, 3
order by 1 desc, 2, 3;
revoke all on public.night_stats_weekly from anon, authenticated;

-- 2) Plans kept in an account. A plan is its address on the site (the part after "?").
create table if not exists public.saved_plans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    city text not null references public.cities (slug),
    plan_date date not null,
    query text not null check (length(query) <= 400),
    title text not null check (length(title) between 1 and 200),
    created_at timestamptz not null default now(),
    unique (user_id, city, query)
);
create index if not exists saved_plans_user on public.saved_plans (user_id, plan_date);

alter table public.saved_plans enable row level security;
drop policy if exists "own plans" on public.saved_plans;
create policy "own plans" on public.saved_plans for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "save own plans" on public.saved_plans;
create policy "save own plans" on public.saved_plans for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "remove own plans" on public.saved_plans;
create policy "remove own plans" on public.saved_plans for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.saved_plans to authenticated;
