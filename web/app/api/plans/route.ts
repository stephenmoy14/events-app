import { NextResponse } from "next/server";
import { cityOf, isCitySlug } from "@/lib/cities";
import { parseNight, WALK_MI } from "@/lib/night";
import { currentUser, safeBack } from "@/lib/supabase";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * POST, as a form: save {city, query, title} or remove {id}. Redirects to `back`.
 * Signed-out visitors are sent to sign in first, then back to the plan.
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const origin = new URL(request.url).origin;
  const back = safeBack(form.get("back"), "/saved");
  const go = (path: string) => NextResponse.redirect(`${origin}${path}`, 303);

  const { supabase, user } = await currentUser();
  if (!supabase || !user) return go(`/login?next=${encodeURIComponent(back)}`);

  const action = String(form.get("action") ?? "");
  if (action === "remove") {
    const id = String(form.get("id") ?? "");
    if (UUID.test(id)) await supabase.from("saved_plans").delete().eq("id", id).eq("user_id", user.id);
    return go(back);
  }
  if (action === "save") {
    const city = String(form.get("city") ?? "");
    if (!isCitySlug(city)) return go(back);
    // Keep only the parts a plan understands, in a fixed order.
    const raw = Object.fromEntries(new URLSearchParams(String(form.get("query") ?? "").slice(0, 400)));
    const p = parseNight(raw, cityOf(city));
    const q = new URLSearchParams({ date: p.date });
    if (p.e) q.set("e", p.e);
    if (p.eat) q.set("eat", p.eat);
    if (p.do) q.set("do", p.do);
    if (raw.at && p.at) q.set("at", String(raw.at));
    if (p.r !== WALK_MI) q.set("r", String(p.r));
    if (p.t) q.set("t", p.t);
    const title = String(form.get("title") ?? "").trim().slice(0, 200) || "Plan";
    await supabase.from("saved_plans").upsert(
      { user_id: user.id, city, plan_date: p.date, query: q.toString(), title },
      { onConflict: "user_id,city,query", ignoreDuplicates: true },
    );
    const sep = back.includes("?") ? "&" : "?";
    return go(`${back}${sep}saved=1`);
  }
  return go(back);
}
