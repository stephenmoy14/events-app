import { isCitySlug } from "@/lib/cities";
import { supabaseConfig } from "@/lib/events";
import { TRACK_ACTIONS } from "@/lib/night";

/**
 * POST {a: action, c: city}: count one "Make it a night" action. Only the action, the city
 * and the time are stored (table night_stats, migration 0020). Always answers 204.
 */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  let body: { a?: unknown; c?: unknown };
  try { body = JSON.parse((await request.text()).slice(0, 500)); } catch { return done; }
  const action = String(body.a ?? "");
  if (!(TRACK_ACTIONS as readonly string[]).includes(action)) return done;
  const city = isCitySlug(String(body.c ?? "")) ? String(body.c) : null;
  const cfg = supabaseConfig();
  if (!cfg) return done;
  await fetch(`${cfg.url}/rest/v1/night_stats`, {
    method: "POST",
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ action, city }),
    cache: "no-store",
  }).catch(() => null);
  return done;
}
