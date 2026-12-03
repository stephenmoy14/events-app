import { NextResponse } from "next/server";
import { supabaseConfig } from "@/lib/events";

const KINDS = new Set(["closed", "temporarily_closed", "moved", "other"]);

/** "Closed or something wrong?" on a classic's page. Saves a report for review; changes nothing. */
export async function POST(request: Request) {
  const form = await request.formData();
  const slug = String(form.get("slug") ?? "");
  const kind = String(form.get("kind") ?? "");
  const note = String(form.get("note") ?? "").trim().slice(0, 500) || null;
  const back = `/c/${encodeURIComponent(slug)}`;
  const origin = new URL(request.url).origin;
  // A hidden field people never see; bots fill it in.
  if (form.get("website")) return NextResponse.redirect(`${origin}${back}?reported=1#report`, 303);
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !KINDS.has(kind)) {
    return NextResponse.redirect(`${origin}${back}?reported=0#report`, 303);
  }
  const cfg = supabaseConfig();
  let ok = false;
  if (cfg) {
    const r = await fetch(`${cfg.url}/rest/v1/classic_reports`, {
      method: "POST",
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ slug, kind, note }),
    }).catch(() => null);
    ok = !!r?.ok;
  }
  return NextResponse.redirect(`${origin}${back}?reported=${ok ? 1 : 0}#report`, 303);
}
