/**
 * Last Minute Planners Wrapped: your year, across every city, from the things you marked
 * "I went" in your groups (and Just me), plus what you starred and planned. Migration 0022.
 */
import { cityOf, tzOf } from "./cities";
import { category } from "./categories";
import { chicagoDate } from "./dates";
import type { EventRow } from "./events";
import { classicMatcher, getClassics } from "./classics";
import { myGroupId } from "./groups";
import { currentUser } from "./supabase";

type ItemRow = {
  id: string; list_id: string; kind: string; title: string; start_at: string | null; venue_name: string | null;
  city: string | null; lat: number | null; lon: number | null; neighborhood: string | null; category_group: string | null;
};

export type Wrapped = {
  year: number;
  went: { title: string; when: string | null; city: string | null }[];
  busiestMonth: { month: string; n: number } | null;
  categories: { label: string; n: number }[];
  neighborhood: { name: string; n: number } | null;
  venue: { name: string; n: number } | null;
  classics: string[];
  cities: string[];
  friends: { name: string; n: number }[];
  starred: number;
  plans: number;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function top<T extends string>(values: (T | null | undefined)[]): { name: T; n: number }[] {
  const m = new Map<T, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

const yearOf = (iso: string, city: string | null) => Number(chicagoDate(new Date(iso), tzOf(city)).slice(0, 4));

/** Your Wrapped for a year. ready=false before migrations 0021/0022 run. */
export async function getWrapped(year: number): Promise<{ signedIn: boolean; ready: boolean; w: Wrapped | null }> {
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return { signedIn: false, ready: true, w: null };

  const { data, error } = await supabase
    .from("list_item_people")
    .select("item:list_items(id,list_id,kind,title,start_at,venue_name,city,lat,lon,neighborhood,category_group)")
    .eq("user_id", user.id)
    .eq("went", true);
  if (error) return { signedIn: true, ready: false, w: null };
  const items = (data ?? [])
    .map((r) => (Array.isArray(r.item) ? r.item[0] : r.item) as ItemRow | null)
    .filter((i): i is ItemRow => !!i && !!i.start_at && yearOf(i.start_at, i.city) === year)
    .sort((a, b) => (a.start_at ?? "").localeCompare(b.start_at ?? ""));

  // Who went with you: others who marked "I went" on the same items.
  let friends: { name: string; n: number }[] = [];
  if (items.length) {
    const { data: others } = await supabase
      .from("list_item_people").select("item_id,user_id")
      .in("item_id", items.map((i) => i.id)).eq("went", true).neq("user_id", user.id);
    const ids = [...new Set((others ?? []).map((o) => o.user_id as string))];
    if (ids.length) {
      const { data: people } = await supabase.from("profiles").select("id,name").in("id", ids);
      const nameOf = new Map((people ?? []).map((p) => [p.id as string, p.name as string]));
      friends = top((others ?? []).map((o) => nameOf.get(o.user_id as string))).slice(0, 3);
    }
  }

  // Starred and planned this year.
  const from = `${year}-01-01T00:00:00Z`, to = `${year + 1}-01-01T00:00:00Z`;
  const me = await myGroupId(supabase);
  const [starred, plans, classics] = await Promise.all([
    me ? supabase.from("list_items").select("id", { count: "exact", head: true }).eq("list_id", me).eq("kind", "event").gte("added_at", from).lt("added_at", to) : null,
    supabase.from("list_items").select("id", { count: "exact", head: true }).eq("kind", "plan").eq("added_by", user.id).gte("added_at", from).lt("added_at", to),
    getClassics(),
  ]);

  const events = items.filter((i) => i.kind === "event");
  const match = classicMatcher(classics);
  const classicNames = [...new Set(events
    .map((i) => match({ ...i, id: i.id, end_at: null } as unknown as EventRow)?.name)
    .filter((x): x is string => !!x))];
  const months = top(items.map((i) => MONTHS[Number(chicagoDate(new Date(i.start_at!), tzOf(i.city)).slice(5, 7)) - 1]));

  return {
    signedIn: true,
    ready: true,
    w: {
      year,
      went: items.map((i) => ({ title: i.title, when: i.start_at, city: i.city })),
      busiestMonth: months[0] && months[0].n > 1 ? { month: months[0].name, n: months[0].n } : null,
      categories: top(events.map((i) => (i.category_group ? category(i.category_group)?.label ?? null : null))).slice(0, 3)
        .map((c) => ({ label: c.name, n: c.n })),
      neighborhood: top(events.map((i) => i.neighborhood))[0] ?? null,
      venue: (() => { const v = top(events.map((i) => i.venue_name))[0]; return v && v.n > 1 ? v : null; })(),
      classics: classicNames,
      cities: [...new Set(items.map((i) => (i.city ? cityOf(i.city).name : null)).filter((x): x is string => !!x))],
      friends,
      starred: starred?.count ?? 0,
      plans: plans.count ?? 0,
    },
  };
}

/** This year in the user's own city's terms (Chicago time is close enough for a year). */
export const thisYear = () => Number(chicagoDate(new Date()).slice(0, 4));
