import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSavedEvents } from "@/lib/account";
import { isDuplicate, myGroupId } from "@/lib/groups";
import { currentUser, safeBack } from "@/lib/supabase";

const UUID = /^[0-9a-f-]{36}$/i;

/** GET: the signed-in person's upcoming saved events. */
export async function GET() {
  const { user, events } = await getSavedEvents();
  if (!user) return NextResponse.json({ error: "Sign in to see saved events." }, { status: 401 });
  return NextResponse.json({ events });
}

/**
 * Saving = putting the event in your Just me group (migration 0021). Before that migration
 * runs, saves go to saved_events as they used to.
 */
async function store(supabase: SupabaseClient, userId: string) {
  const me = await myGroupId(supabase);
  if (!me) {
    return {
      has: async (id: string) => !!(await supabase.from("saved_events").select("event_id").eq("event_id", id).maybeSingle()).data,
      add: async (ids: string[]) => (await supabase.from("saved_events").upsert(ids.map((event_id) => ({ user_id: userId, event_id })), { onConflict: "user_id,event_id", ignoreDuplicates: true })).error,
      remove: async (id: string) => (await supabase.from("saved_events").delete().eq("event_id", id)).error,
    };
  }
  return {
    has: async (id: string) => !!(await supabase.from("list_items").select("id").eq("list_id", me).eq("event_id", id).maybeSingle()).data,
    add: async (ids: string[]) => {
      const { data } = await supabase.from("list_items").select("event_id").eq("list_id", me).in("event_id", ids);
      const there = new Set((data ?? []).map((r) => r.event_id as string));
      const rows = ids.filter((id) => !there.has(id)).map((event_id) => ({ list_id: me, event_id, added_by: userId }));
      if (!rows.length) return null;
      const { error } = await supabase.from("list_items").insert(rows);
      return isDuplicate(error) ? null : error;
    },
    remove: async (id: string) => (await supabase.from("list_items").delete().eq("list_id", me).eq("event_id", id)).error,
  };
}

/**
 * POST: save or unsave one event. Accepts a form (event_id, back) and redirects back to the
 * page, or JSON {event_id, saved} and answers with JSON. JSON {event_ids} saves many at once
 * (moving device saves into the account after sign-in).
 */
export async function POST(request: Request) {
  const isJson = request.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await request.json() : Object.fromEntries((await request.formData()).entries());

  if (isJson && Array.isArray(body.event_ids)) {
    const { supabase, user } = await currentUser();
    if (!supabase || !user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const ids = (body.event_ids as unknown[]).filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 500);
    if (!ids.length) return NextResponse.json({ saved: 0 });
    // Only events that still exist (old device saves may point at removed listings).
    const { data: existing } = await supabase.from("events").select("id").in("id", ids);
    const keep = (existing ?? []).map((r) => r.id as string);
    if (keep.length) {
      const error = await (await store(supabase, user.id)).add(keep);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ saved: keep.length });
  }

  const eventId = String(body.event_id ?? "");
  const origin = new URL(request.url).origin;
  const back = safeBack(body.back as string);

  const { supabase, user } = await currentUser();
  if (!supabase || !user) {
    return isJson
      ? NextResponse.json({ error: "Sign in to save events." }, { status: 401 })
      : NextResponse.redirect(`${origin}/login?next=${encodeURIComponent(back)}`, 303);
  }
  if (!UUID.test(eventId)) return NextResponse.json({ error: "Unknown event." }, { status: 400 });

  const s = await store(supabase, user.id);
  // Explicit target state for JSON; a form toggles.
  const save = isJson && typeof body.saved === "boolean" ? body.saved : !(await s.has(eventId));
  const error = save ? await s.add([eventId]) : await s.remove(eventId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return isJson
    ? NextResponse.json({ event_id: eventId, saved: save })
    : NextResponse.redirect(`${origin}${back}#ev-${eventId}`, 303);
}
