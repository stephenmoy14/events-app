import { ImageResponse } from "next/og";
import { getWrapped, thisYear } from "@/lib/wrapped";

/**
 * Your Wrapped as a picture (1080×1350) to save and post. Only you can load it: it needs your
 * sign-in, and nothing is shared unless you share the image.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ year: string }> }) {
  const year = Number((await params).year);
  if (!Number.isInteger(year) || year < 2026 || year > thisYear()) return new Response("Not found", { status: 404 });
  const { signedIn, w } = await getWrapped(year);
  if (!signedIn || !w) return new Response("Sign in first", { status: 401 });

  const rows: [string, string][] = [];
  if (w.categories.length) rows.push(["Top kinds", w.categories.map((c) => c.label).join(", ")]);
  if (w.neighborhood) rows.push(["Favorite neighborhood", w.neighborhood.name]);
  if (w.venue) rows.push(["Most-visited venue", w.venue.name]);
  if (w.busiestMonth) rows.push(["Busiest month", w.busiestMonth.month]);
  if (w.classics.length) rows.push(["Classics checked off", String(w.classics.length)]);
  if (w.cities.length > 1) rows.push(["Cities", w.cities.join(", ")]);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#14233a", color: "#fff", padding: 80, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", gap: 28 }}>
          {[0, 1, 2, 3].map((i) => <div key={i} style={{ width: 34, height: 34, background: "#e4002b", transform: "rotate(45deg)" }} />)}
        </div>
        <div style={{ fontSize: 44, marginTop: 30, color: "#b3ddf2" }}>Last Minute Planners</div>
        <div style={{ fontSize: 96, fontWeight: 800, marginTop: 6 }}>My {year}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 24, marginTop: 50 }}>
          <span style={{ fontSize: 200, fontWeight: 800, lineHeight: 1 }}>{w.went.length}</span>
          <span style={{ fontSize: 48 }}>{w.went.length === 1 ? "thing I went to" : "things I went to"}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 60 }}>
          {rows.slice(0, 5).map(([k, v]) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 32, color: "#b3ddf2" }}>{k}</span>
              <span style={{ fontSize: 50, fontWeight: 700 }}>{v.length > 40 ? `${v.slice(0, 39)}…` : v}</span>
            </div>
          ))}
        </div>
        <div style={{ marginTop: "auto", fontSize: 30, color: "#b3ddf2" }}>lastminuteplanners.vercel.app</div>
      </div>
    ),
    { width: 1080, height: 1350 },
  );
}
