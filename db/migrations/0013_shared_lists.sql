-- Batch 5: shared lists. Anyone signed in can make a list ("Weekend with James"), add events,
-- and share its link. Anyone with the link can see it; signed-in people can join and then
-- add or remove events too. Safe to run more than once.

create table if not exists public.lists (
    id uuid primary key default gen_random_uuid(),
    name text not null check (length(trim(name)) between 1 and 60),
    owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    -- The link: 12 hex characters from a random UUID, hard to guess.
    share_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
    created_at timestamptz not null default now()
);

create table if not exists public.list_members (
    list_id uuid not null references public.lists (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    joined_at timestamptz not null default now(),
    primary key (list_id, user_id)
);

create table if not exists public.list_items (
    list_id uuid not null references public.lists (id) on delete cascade,
    event_id uuid not null references public.events (id) on delete cascade,
    added_by uuid default auth.uid() references auth.users (id) on delete set null,
    added_at timestamptz not null default now(),
    primary key (list_id, event_id)
);
create index if not exists list_members_user on public.list_members (user_id);

-- Membership check used by the row rules (definer, so it can read list_members itself).
create or replace function public.is_list_member(p_list uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from list_members where list_id = p_list and user_id = auth.uid());
$$;

-- Whoever makes a list is its first member.
create or replace function public.add_list_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into list_members (list_id, user_id) values (new.id, new.owner_id) on conflict do nothing;
    return new;
end $$;
drop trigger if exists lists_add_owner on public.lists;
create trigger lists_add_owner after insert on public.lists
    for each row execute function public.add_list_owner();

alter table public.lists enable row level security;
alter table public.list_members enable row level security;
alter table public.list_items enable row level security;

drop policy if exists "members see lists" on public.lists;
create policy "members see lists" on public.lists for select to authenticated
    using (owner_id = (select auth.uid()) or public.is_list_member(id));
drop policy if exists "make own lists" on public.lists;
create policy "make own lists" on public.lists for insert to authenticated
    with check (owner_id = (select auth.uid()));
drop policy if exists "owner renames or deletes" on public.lists;
create policy "owner renames or deletes" on public.lists for update to authenticated
    using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists "owner deletes" on public.lists;
create policy "owner deletes" on public.lists for delete to authenticated
    using (owner_id = (select auth.uid()));

drop policy if exists "members see members" on public.list_members;
create policy "members see members" on public.list_members for select to authenticated
    using (public.is_list_member(list_id));
drop policy if exists "leave a list" on public.list_members;
create policy "leave a list" on public.list_members for delete to authenticated
    using (user_id = (select auth.uid()));

drop policy if exists "members see items" on public.list_items;
create policy "members see items" on public.list_items for select to authenticated
    using (public.is_list_member(list_id));
drop policy if exists "members add items" on public.list_items;
create policy "members add items" on public.list_items for insert to authenticated
    with check (public.is_list_member(list_id) and added_by = (select auth.uid()));
drop policy if exists "members remove items" on public.list_items;
create policy "members remove items" on public.list_items for delete to authenticated
    using (public.is_list_member(list_id));

grant select, insert, update, delete on public.lists to authenticated;
grant select, delete on public.list_members to authenticated;
grant select, insert, delete on public.list_items to authenticated;

-- Joining by link (members can't be inserted directly).
create or replace function public.join_list(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_list uuid;
begin
    if auth.uid() is null then raise exception 'sign in first'; end if;
    select id into v_list from lists where share_code = p_code;
    if v_list is null then return null; end if;
    insert into list_members (list_id, user_id) values (v_list, auth.uid()) on conflict do nothing;
    return v_list;
end $$;
revoke all on function public.join_list(text) from public, anon;
grant execute on function public.join_list(text) to authenticated;

-- Viewing by link, signed in or not: the list's name, size and event ids.
create or replace function public.shared_list(p_code text)
returns table (list_id uuid, name text, members bigint, event_ids uuid[], is_member boolean, is_owner boolean)
language sql stable security definer set search_path = public as $$
    select l.id, l.name,
           (select count(*) from list_members m where m.list_id = l.id),
           coalesce((select array_agg(i.event_id order by i.added_at) from list_items i where i.list_id = l.id), '{}'),
           exists (select 1 from list_members m where m.list_id = l.id and m.user_id = auth.uid()),
           l.owner_id = auth.uid()
    from lists l
    where l.share_code = p_code;
$$;
grant execute on function public.shared_list(text) to anon, authenticated;
