-- Changing a saved plan updates it everywhere you keep it (Just me and your groups) instead of
-- adding a second copy. Safe to run more than once. Run after 0023.
create or replace function public.replace_plan(p_item uuid, p_query text, p_title text, p_start timestamptz)
returns int language plpgsql security definer set search_path = public as $$
declare old list_items; n int;
begin
    if auth.uid() is null then raise exception 'sign in first'; end if;
    if length(p_query) > 400 or length(p_title) not between 1 and 200 then raise exception 'bad plan'; end if;
    select * into old from list_items where id = p_item and kind = 'plan';
    if old.id is null or not exists (select 1 from list_members where list_id = old.list_id and user_id = auth.uid()) then
        return 0;
    end if;
    -- In each of your lists that has the old plan, drop a copy of the new one if it's already there.
    delete from list_items d
    where d.kind = 'plan' and d.city = old.city and d.plan_query = p_query and d.plan_query <> old.plan_query
      and d.list_id in (select i.list_id from list_items i join list_members m on m.list_id = i.list_id and m.user_id = auth.uid()
                        where i.kind = 'plan' and i.city = old.city and i.plan_query = old.plan_query);
    update list_items i set plan_query = p_query, title = p_title, start_at = p_start
    where i.kind = 'plan' and i.city = old.city and i.plan_query = old.plan_query
      and i.list_id in (select list_id from list_members where user_id = auth.uid());
    get diagnostics n = row_count;
    return n;
end $$;
revoke all on function public.replace_plan(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.replace_plan(uuid, text, text, timestamptz) to authenticated;
