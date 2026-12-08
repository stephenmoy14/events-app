import { NextResponse } from "next/server";
import { CITY_COOKIE, isCitySlug } from "@/lib/cities";
import { currentUser } from "@/lib/supabase";

/** POST (form): change your name and home city. Home city also becomes the city the site opens to. */
export async function POST(request: Request) {
  const form = await request.formData();
  const origin = new URL(request.url).origin;
  const { supabase, user } = await currentUser();
  if (!supabase || !user) return NextResponse.redirect(`${origin}/login?next=/me`, 303);
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const city = String(form.get("home_city") ?? "");
  const change: Record<string, string | null> = {};
  if (name) change.name = name;
  change.home_city = isCitySlug(city) ? city : null;
  const { error } = await supabase.from("profiles").update(change).eq("id", user.id);
  const res = NextResponse.redirect(`${origin}/me${error ? "?error=1" : "?saved=1"}`, 303);
  if (!error && isCitySlug(city)) res.cookies.set(CITY_COOKIE, city, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}
