import { NextResponse } from "next/server";
import { getDayView, LoadError, parseFilters } from "@/lib/events";
import { DEFAULT_CITY, isCitySlug } from "@/lib/cities";

/** GET /api/days — events per local day for the next 60 days, with the page's filters. */
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const params = Object.fromEntries([...sp.keys()].map((k) => [k, sp.getAll(k)]));
  try {
    const c = sp.get("city");
    const view = await getDayView({ ...parseFilters(params, isCitySlug(c) ? c : DEFAULT_CITY), limit: 1 });
    return NextResponse.json({ today: view.today, counts: view.counts });
  } catch (err) {
    const status = err instanceof LoadError ? 502 : 500;
    return NextResponse.json({ error: err instanceof Error ? err.message : "Counts didn’t load." }, { status });
  }
}
