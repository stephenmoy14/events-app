import { NextResponse } from "next/server";
import { getMyLists } from "@/lib/lists";
import { currentUser, safeBack } from "@/lib/supabase";

const UUID = /^[0-9a-f-]{36}$/i;

/** GET ?event=<id>: your lists, and whether that event is on each. */
export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("event") ?? undefined;
  const result = await getMyLists(eventId);
  return NextResponse.json(result, { status: result.signedIn ? 200 : 401 });
}

/**
 * POST, as JSON (from the event menu) or a form (from the list pages, redirects to `back`):
 *   create {name, event_id?}   toggle {list_id, event_id, on}
 *   join {code}   leave {list_id}   delete {list_id}
 */
export async function POST(request: Request) {
  const isJson = request.headers.get("content-type")?.includes("application/json");
  const body: Record<string, unknown> = isJson ? await request.json() : Object.fromEntries((await request.formData()).entries());
  const origin = new URL(request.url).origin;
  let back = safeBack(body.back as string, "/lists");
  const reply = (json: Record<string, unknown>, status = 200) =>
    isJson ? NextResponse.json(json, { status }) : NextResponse.redirect(`${origin}${back}`, 303);

  const { supabase, user } = await currentUser();
  if (!supabase || !user) {
    return isJson
      ? NextResponse.json({ error: "Sign in to use lists." }, { status: 401 })
      : NextResponse.redirect(`${origin}/login?next=${encodeURIComponent(back)}`, 303);
  }
  const action = String(body.action ?? "");
  const listId = String(body.list_id ?? "");
  const eventId = String(body.event_id ?? "");

  switch (action) {
    case "create": {
      const name = String(body.name ?? "").trim().slice(0, 60);
      if (!name) return reply({ error: "Give the list a name." }, 400);
      // Our own id, so we don't need to read the row back before the owner is a member.
      const id = crypto.randomUUID();
      const { error } = await supabase.from("lists").insert({ id, name, owner_id: user.id });
      if (error) return reply({ error: error.message }, 500);
      if (UUID.test(eventId)) await supabase.from("list_items").insert({ list_id: id, event_id: eventId, added_by: user.id });
      const { data } = await supabase.from("lists").select("share_code").eq("id", id).single();
      if (!isJson && data) back = `/l/${data.share_code}`;
      return reply({ id, name, share_code: data?.share_code, has: UUID.test(eventId) });
    }
    case "toggle": {
      if (!UUID.test(listId) || !UUID.test(eventId)) return reply({ error: "Unknown list or event." }, 400);
      const { error } = body.on
        ? await supabase.from("list_items").upsert({ list_id: listId, event_id: eventId, added_by: user.id }, { onConflict: "list_id,event_id", ignoreDuplicates: true })
        : await supabase.from("list_items").delete().eq("list_id", listId).eq("event_id", eventId);
      if (error) return reply({ error: error.message }, 500);
      return reply({ list_id: listId, event_id: eventId, on: !!body.on });
    }
    case "join": {
      const code = String(body.code ?? "");
      const { data, error } = await supabase.rpc("join_list", { p_code: code });
      if (error || !data) return reply({ error: error?.message ?? "No such list." }, 404);
      return reply({ list_id: data });
    }
    case "leave": {
      if (!UUID.test(listId)) return reply({ error: "Unknown list." }, 400);
      await supabase.from("list_members").delete().eq("list_id", listId).eq("user_id", user.id);
      back = "/lists";
      return reply({ left: listId });
    }
    case "delete": {
      if (!UUID.test(listId)) return reply({ error: "Unknown list." }, 400);
      const { error } = await supabase.from("lists").delete().eq("id", listId).eq("owner_id", user.id);
      if (error) return reply({ error: error.message }, 500);
      back = "/lists";
      return reply({ deleted: listId });
    }
  }
  return reply({ error: "Unknown action." }, 400);
}
