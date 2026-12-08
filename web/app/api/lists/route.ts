import { NextResponse } from "next/server";
import { cityOf, isCitySlug } from "@/lib/cities";
import { chicagoMidnight } from "@/lib/dates";
import { getMyGroups, isDuplicate, myGroupId } from "@/lib/groups";
import { parseNight, planQuery } from "@/lib/night";
import { currentUser, safeBack } from "@/lib/supabase";

const UUID = /^[0-9a-f-]{36}$/i;

/** GET ?event=<id>: your groups, and whether that event is in each. */
export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("event") ?? undefined;
  const { signedIn, ready, groups } = await getMyGroups(eventId);
  return NextResponse.json({ signedIn, ready, lists: groups }, { status: signedIn ? 200 : 401 });
}

/**
 * POST, as JSON (from the event menu) or a form (from group pages, redirects to `back`):
 *   create {name, event_id?}   toggle {list_id, event_id, on}   add_plan {list_id | "me", city, query, title}
 *   save_plan {city, query, title, item?} (Just me; item = the saved plan being changed)
 *   toggle_plan {list_id | "me", city, query, title, on}
 *   remove_item {item_id}   answer {item_id, going? | went?, note?}
 *   join {code}   leave {list_id}   delete {list_id}   rename {list_id, name}
 */
export async function POST(request: Request) {
  const isJson = request.headers.get("content-type")?.includes("application/json");
  const body: Record<string, unknown> = isJson ? await request.json() : Object.fromEntries((await request.formData()).entries());
  const origin = new URL(request.url).origin;
  let back = safeBack(body.back as string, "/groups");
  const reply = (json: Record<string, unknown>, status = 200) =>
    isJson ? NextResponse.json(json, { status }) : NextResponse.redirect(`${origin}${back}`, 303);

  const { supabase, user } = await currentUser();
  const planCity = String(body.city ?? "");
  if ((!supabase || !user) && !isJson && body.action === "save_plan" && isCitySlug(planCity)) {
    // Signed out: nothing to save to, so just open the plan (it can still be shared by link).
    const p = parseNight(Object.fromEntries(new URLSearchParams(String(body.query ?? "").slice(0, 400))), cityOf(planCity));
    return NextResponse.redirect(`${origin}/${planCity}/plan?${planQuery(planCity, p)}`, 303);
  }
  if (!supabase || !user) {
    return isJson
      ? NextResponse.json({ error: "Sign in to use groups." }, { status: 401 })
      : NextResponse.redirect(`${origin}/login?next=${encodeURIComponent(back)}`, 303);
  }
  const action = String(body.action ?? "");
  const listId = String(body.list_id ?? "");
  const eventId = String(body.event_id ?? "");
  const itemId = String(body.item_id ?? "");

  switch (action) {
    case "create": {
      const name = String(body.name ?? "").trim().slice(0, 60);
      if (!name) return reply({ error: "Give the group a name." }, 400);
      // Our own id, so we don't need to read the row back before the owner is a member.
      const id = crypto.randomUUID();
      const { error } = await supabase.from("lists").insert({ id, name, owner_id: user.id });
      if (error) return reply({ error: error.message }, 500);
      if (UUID.test(eventId)) await supabase.from("list_items").insert({ list_id: id, event_id: eventId, added_by: user.id });
      const { data } = await supabase.from("lists").select("share_code").eq("id", id).single();
      if (!isJson && data) back = `/l/${data.share_code}`;
      return reply({ id, name, share_code: data?.share_code, has: UUID.test(eventId) });
    }
    case "rename": {
      const name = String(body.name ?? "").trim().slice(0, 60);
      if (!UUID.test(listId) || !name) return reply({ error: "Give the group a name." }, 400);
      await supabase.from("lists").update({ name }).eq("id", listId).eq("kind", "group");
      return reply({ list_id: listId, name });
    }
    case "toggle": {
      if (!UUID.test(listId) || !UUID.test(eventId)) return reply({ error: "Unknown group or event." }, 400);
      const { error } = body.on
        ? await supabase.from("list_items").insert({ list_id: listId, event_id: eventId, added_by: user.id })
        : await supabase.from("list_items").delete().eq("list_id", listId).eq("event_id", eventId);
      if (error && !isDuplicate(error)) return reply({ error: error.message }, 500);
      return reply({ list_id: listId, event_id: eventId, on: !!body.on });
    }
    case "add_plan":
    case "toggle_plan":
    case "save_plan": {
      const city = String(body.city ?? "");
      if (!isCitySlug(city)) return reply({ error: "Unknown city." }, 400);
      // Normalize the plan, so every saved copy of it has the same address.
      const p = parseNight(Object.fromEntries(new URLSearchParams(String(body.query ?? "").slice(0, 400))), cityOf(city));
      const q = planQuery(city, p);
      const planPage = `/${city}/plan?${q}`;
      const title = String(body.title ?? "").trim().slice(0, 200) || "Plan";
      const startAt = new Date(chicagoMidnight(p.date, cityOf(city).tz).getTime() + 12 * 3_600_000).toISOString();
      const target = listId === "me" || action === "save_plan" ? await myGroupId(supabase) : UUID.test(listId) ? listId : null;
      if (!target) return reply({ error: "Unknown group." }, 400);
      const row = { list_id: target, kind: "plan", title, start_at: startAt, city, plan_query: q, added_by: user.id };

      if (action === "save_plan") {
        // "Save and share": keep it in Just me (changing a saved plan updates it everywhere).
        const item = String(body.item ?? "");
        let replaced = 0;
        if (UUID.test(item)) {
          const { data } = await supabase.rpc("replace_plan", { p_item: item, p_query: q, p_title: title, p_start: startAt });
          replaced = Number(data ?? 0);
        }
        if (!replaced) {
          const { error } = await supabase.from("list_items").insert(row);
          if (error && !isDuplicate(error)) return reply({ error: error.message }, 500);
        }
        back = `${planPage}&saved=1`;
        return reply({ saved: true, query: q });
      }
      if (action === "toggle_plan" && !(String(body.on) === "1" || body.on === true)) {
        await supabase.from("list_items").delete().eq("list_id", target).eq("kind", "plan").eq("city", city).eq("plan_query", q);
        back = planPage;
        return reply({ removed: true });
      }
      const { error } = await supabase.from("list_items").insert(row);
      if (error && !isDuplicate(error)) return reply({ error: error.message }, 500);
      back = action === "toggle_plan" ? planPage : `${back}${back.includes("?") ? "&" : "?"}added=1`;
      return reply({ added: true });
    }
    case "remove_item": {
      if (!UUID.test(itemId)) return reply({ error: "Unknown item." }, 400);
      await supabase.from("list_items").delete().eq("id", itemId);
      return reply({ removed: itemId });
    }
    case "answer": {
      if (!UUID.test(itemId)) return reply({ error: "Unknown item." }, 400);
      const { data: was } = await supabase.from("list_item_people").select("going,went,note").eq("item_id", itemId).eq("user_id", user.id).maybeSingle();
      const flag = (k: "going" | "went") => (k in body ? String(body[k]) === "1" || body[k] === true : !!was?.[k]);
      const note = "note" in body ? String(body.note ?? "").trim().slice(0, 280) || null : (was?.note ?? null);
      const row = { item_id: itemId, user_id: user.id, going: flag("going"), went: flag("went"), note, updated_at: new Date().toISOString() };
      const { error } = !row.going && !row.went && !row.note
        ? await supabase.from("list_item_people").delete().eq("item_id", itemId).eq("user_id", user.id)
        : await supabase.from("list_item_people").upsert(row, { onConflict: "item_id,user_id" });
      if (error) return reply({ error: error.message }, 500);
      if (!isJson) back = `${back}#i-${itemId}`;
      return reply({ item_id: itemId, going: row.going, went: row.went, note });
    }
    case "join": {
      const code = String(body.code ?? "");
      const { data, error } = await supabase.rpc("join_list", { p_code: code });
      if (error || !data) return reply({ error: error?.message ?? "No such group." }, 404);
      return reply({ list_id: data });
    }
    case "leave": {
      if (!UUID.test(listId)) return reply({ error: "Unknown group." }, 400);
      await supabase.from("list_members").delete().eq("list_id", listId).eq("user_id", user.id);
      back = "/groups";
      return reply({ left: listId });
    }
    case "delete": {
      if (!UUID.test(listId)) return reply({ error: "Unknown group." }, 400);
      const { error } = await supabase.from("lists").delete().eq("id", listId).eq("owner_id", user.id).eq("kind", "group");
      if (error) return reply({ error: error.message }, 500);
      back = "/groups";
      return reply({ deleted: listId });
    }
  }
  return reply({ error: "Unknown action." }, 400);
}
