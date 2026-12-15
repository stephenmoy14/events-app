import type { User } from "@supabase/supabase-js";
import type { EventRow } from "./events";
import { savedEventIds } from "./groups";
import { currentUser } from "./supabase";

export type Account = {
  user: User | null;
  savedIds: Set<string>;
  defaultFilters: string | null; // query string, e.g. "when=week&time=evening"
};

const EVENT_COLUMNS =
  "id,title,start_at,end_at,venue_name,neighborhood,price_min,price_max,is_free,category_group,url,source_name";

/** The signed-in visitor (if any), their saved event ids and default filters. */
export async function getAccount(): Promise<Account> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return { user: null, savedIds: new Set(), defaultFilters: null };
  const [mine, prefs] = await Promise.all([
    savedEventIds(supabase),
    supabase.from("user_preferences").select("filters").maybeSingle(),
  ]);
  // Before migration 0021, saves are still in saved_events.
  const ids = mine ?? new Set(((await supabase.from("saved_events").select("event_id")).data ?? []).map((r) => r.event_id as string));
  return {
    user,
    savedIds: ids,
    defaultFilters: prefs.data?.filters || null,
  };
}

/** Saved events that are still upcoming, soonest first. */
export async function getSavedEvents(): Promise<{ user: User | null; events: EventRow[]; savedCount: number }> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return { user: null, events: [], savedCount: 0 };
  const { data: saved } = await supabase.from("saved_events").select("event_id");
  const ids = (saved ?? []).map((r) => r.event_id as string);
  if (!ids.length) return { user, events: [], savedCount: 0 };
  const { data } = await supabase
    .from("upcoming_events")
    .select(EVENT_COLUMNS)
    .in("id", ids)
    .order("start_at", { ascending: true });
  return { user, events: (data ?? []) as EventRow[], savedCount: ids.length };
}

/** Keep only the filter parts of a query string (not the day or paging). */
export function filtersQuery(params: URLSearchParams): string {
  const keep = new URLSearchParams();
  for (const [k, v] of params) {
    if (["city", "when", "from", "to", "cat", "price", "time", "wkend", "region", "hood", "q", "pop"].includes(k) && v) keep.append(k, v);
  }
  return keep.toString();
}


export type SavedPlan = { id: string; city: string; plan_date: string; query: string; title: string };

/** Plans kept from "Make it a night", soonest first (empty before migration 0020). */
export async function getSavedPlans(): Promise<SavedPlan[]> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return [];
  const { data, error } = await supabase
    .from("saved_plans")
    .select("id,city,plan_date,query,title")
    .order("plan_date", { ascending: true })
    .limit(50);
  return error ? [] : ((data ?? []) as SavedPlan[]);
}
