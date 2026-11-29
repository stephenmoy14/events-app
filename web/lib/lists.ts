import { type EventRow, getEventsByIds } from "./events";
import { currentUser, supabaseForRequest } from "./supabase";

export type ListSummary = { id: string; name: string; share_code: string; items: number; owner: boolean; has?: boolean };

/** The signed-in person's lists (newest first); `has` says whether eventId is on each. */
export async function getMyLists(eventId?: string): Promise<{ signedIn: boolean; ready: boolean; lists: ListSummary[] }> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return { signedIn: false, ready: true, lists: [] };
  const { data, error } = await supabase
    .from("lists")
    .select("id,name,share_code,owner_id,created_at,list_items(count)")
    .order("created_at", { ascending: false });
  if (error) return { signedIn: true, ready: false, lists: [] }; // migration 0013 not run yet
  let onIt = new Set<string>();
  if (eventId && /^[0-9a-f-]{36}$/i.test(eventId)) {
    const { data: rows } = await supabase.from("list_items").select("list_id").eq("event_id", eventId);
    onIt = new Set((rows ?? []).map((r) => r.list_id as string));
  }
  const lists = (data ?? []).map((l) => ({
    id: l.id as string,
    name: l.name as string,
    share_code: l.share_code as string,
    items: Number((l.list_items as { count: number }[] | null)?.[0]?.count ?? 0),
    owner: l.owner_id === user.id,
    has: eventId ? onIt.has(l.id as string) : undefined,
  }));
  return { signedIn: true, ready: true, lists };
}

export type SharedList = {
  id: string; name: string; members: number; isMember: boolean; isOwner: boolean;
  events: EventRow[]; total: number;
};

/** A list by its link code, for anyone (signed in or not). Null if there's no such list. */
export async function getSharedList(code: string): Promise<SharedList | null> {
  if (!/^[0-9a-f]{12}$/.test(code)) return null;
  const supabase = await supabaseForRequest();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("shared_list", { p_code: code });
  if (error || !data?.length) return null;
  const row = data[0] as { list_id: string; name: string; members: number; event_ids: string[]; is_member: boolean; is_owner: boolean };
  const events = await getEventsByIds(row.event_ids ?? []);
  return {
    id: row.list_id, name: row.name, members: Number(row.members),
    isMember: !!row.is_member, isOwner: !!row.is_owner,
    events, total: (row.event_ids ?? []).length,
  };
}
