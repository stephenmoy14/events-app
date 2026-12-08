/**
 * Groups (Phase 13): some people plus the events and plans they want to do together. Every
 * signed-in person also has "Just me", a private group the save star fills. Each item keeps a
 * small copy of the event, so Past survives after old events are cleaned out. Migration 0021.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { currentUser, supabaseForRequest } from "./supabase";

export type Answer = { user: string; name: string; going: boolean; went: boolean; note: string | null };
export type GroupItem = {
  id: string;
  kind: "event" | "plan";
  event_id: string | null;
  title: string;
  start_at: string | null;
  end_at: string | null;
  venue_name: string | null;
  city: string | null;
  url: string | null;
  plan_query: string | null;
  added_at: string;
  added_by: string | null;
  answers: Answer[];
};
export type Person = { id: string; name: string; avatar: string | null };
export type Group = {
  id: string; name: string; kind: "group" | "me"; code: string;
  isMember: boolean; isOwner: boolean; members: number; people: Person[]; items: GroupItem[];
};
export type GroupSummary = { id: string; name: string; share_code: string; items: number; owner: boolean; has?: boolean };

/** A group by its link code (Just me only for its owner). Null if there's no such group. */
export async function getGroup(code: string): Promise<Group | null> {
  if (!/^[0-9a-f]{12}$/.test(code)) return null;
  const supabase = await supabaseForRequest();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("group_page", { p_code: code });
  if (error || !data) return null;
  const g = data as Record<string, unknown>;
  return {
    id: g.id as string, name: g.name as string, kind: g.kind as "group" | "me", code,
    isMember: !!g.is_member, isOwner: !!g.is_owner, members: Number(g.members),
    people: (g.people ?? []) as Person[], items: (g.items ?? []) as GroupItem[],
  };
}

/** Your Just me group's id (made the first time), or null before migration 0021. */
export async function myGroupId(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.rpc("my_group");
  return error ? null : (data as string);
}

/** Your Just me group, ready to show. */
export async function getJustMe(): Promise<{ signedIn: boolean; group: Group | null }> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return { signedIn: false, group: null };
  const id = await myGroupId(supabase);
  if (!id) return { signedIn: true, group: null };
  const { data } = await supabase.from("lists").select("share_code").eq("id", id).single();
  return { signedIn: true, group: data ? await getGroup(data.share_code as string) : null };
}

/** Event ids in your Just me group (what the save star shows as saved). */
export async function savedEventIds(supabase: SupabaseClient): Promise<Set<string> | null> {
  const id = await myGroupId(supabase);
  if (!id) return null;
  const { data } = await supabase.from("list_items").select("event_id").eq("list_id", id).not("event_id", "is", null);
  return new Set((data ?? []).map((r) => r.event_id as string));
}

/** Your groups other than Just me (newest first); `has` says whether eventId is in each. */
export async function getMyGroups(eventId?: string): Promise<{ signedIn: boolean; ready: boolean; groups: GroupSummary[] }> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return { signedIn: false, ready: true, groups: [] };
  const { data, error } = await supabase
    .from("lists")
    .select("id,name,share_code,owner_id,created_at,list_items(count)")
    .eq("kind", "group")
    .order("created_at", { ascending: false });
  if (error) return { signedIn: true, ready: false, groups: [] }; // migration 0021 not run yet
  let onIt = new Set<string>();
  if (eventId && /^[0-9a-f-]{36}$/i.test(eventId)) {
    const { data: rows } = await supabase.from("list_items").select("list_id").eq("event_id", eventId);
    onIt = new Set((rows ?? []).map((r) => r.list_id as string));
  }
  const groups = (data ?? []).map((l) => ({
    id: l.id as string,
    name: l.name as string,
    share_code: l.share_code as string,
    items: Number((l.list_items as { count: number }[] | null)?.[0]?.count ?? 0),
    owner: l.owner_id === user.id,
    has: eventId ? onIt.has(l.id as string) : undefined,
  }));
  return { signedIn: true, ready: true, groups };
}

/** Upcoming until it has ended (plans: until the end of their day). */
export function isUpcoming(i: GroupItem, now = Date.now()): boolean {
  if (!i.start_at) return true;
  const end = i.end_at ? Date.parse(i.end_at) : Date.parse(i.start_at) + (i.kind === "plan" ? 12 : 3) * 3_600_000;
  return end > now;
}

/** "Sam", "Sam and Alex", "Sam, Alex and 2 more". */
export function names(list: string[], max = 2): string {
  if (list.length <= 1) return list[0] ?? "";
  if (list.length <= max) return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `${list.slice(0, max).join(", ")} and ${list.length - max} more`;
}

/** Inserting an item that's already there is fine. */
export const isDuplicate = (e: { code?: string } | null) => e?.code === "23505";
