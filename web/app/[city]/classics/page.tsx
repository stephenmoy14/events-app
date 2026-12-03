import type { Metadata } from "next";
import Link from "next/link";
import { Flag } from "@/app/flag";
import { CLASSIC_TYPES, getClassics, goodNow, isClassicType } from "@/lib/classics";
import { ClassicCard } from "../../classic-card";
import { cityOf, isCitySlug } from "@/lib/cities";
import { notFound } from "next/navigation";
import { RememberCity } from "../../remember-city";

export const revalidate = 600;
type Props = { params: Promise<{ city: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) return {};
  const city = cityOf(slug);
  return {
    title: `${city.name} classics | ${city.name}, ${city.tagline}`,
    description: `Long-standing places to eat, drink, see and do in ${city.name}, always worth knowing.`,
    robots: city.live ? undefined : { index: false, follow: false },
  };
}

export default async function ClassicsPage({ params, searchParams }: Props) {
  const { city: slug } = await params;
  if (!isCitySlug(slug)) notFound();
  const city = cityOf(slug);
  const sp = await searchParams;
  const type = isClassicType(sp.type) ? sp.type : undefined;
  const allAges = sp.ages === "all";
  const now = sp.now === "1";
  const all = await getClassics(city.slug);
  const shown = all
    .filter((c) => (!type || c.type === type || c.tags.includes(type)) && (!allAges || c.ages === "all") && (!now || goodNow(c)))
    .sort((a, b) => Number(goodNow(b)) - Number(goodNow(a)) || a.name.localeCompare(b.name));
  const link = (change: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const next = { type, ages: allAges ? "all" : undefined, now: now ? "1" : undefined, ...change };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/${city.slug}/classics?${s}` : `/${city.slug}/classics`;
  };

  return (
    <div className="shell narrow">
      <RememberCity slug={city.slug} />
      <header className="masthead">
        <h1 className="page-title">{city.name} classics</h1>
        <Flag city={city.slug} />
        <p className="summary">
          {all.length ? `${all.length} long-standing places worth knowing, whatever’s on this week.` : "Coming soon."}
        </p>
      </header>
      <main>
        <nav className="classic-filters" aria-label="Filter classics">
          <div className="pills wrap">
            <Link className={!type ? "pill-link on" : "pill-link"} href={link({ type: undefined })} scroll={false}>All</Link>
            {Object.entries(CLASSIC_TYPES).map(([k, label]) => (
              <Link key={k} className={type === k ? "pill-link on" : "pill-link"} href={link({ type: k })} scroll={false}>{label}</Link>
            ))}
          </div>
          <div className="pills wrap">
            <Link className={allAges ? "pill-link on" : "pill-link"} href={link({ ages: allAges ? undefined : "all" })} scroll={false}>All ages only</Link>
            <Link className={now ? "pill-link on" : "pill-link"} href={link({ now: now ? undefined : "1" })} scroll={false}>Good right now</Link>
          </div>
        </nav>
        <p className="field-note">{shown.length} {shown.length === 1 ? "place" : "places"}</p>
        <ul className="classic-list">
          {shown.map((c) => <ClassicCard key={c.slug} c={c} />)}
        </ul>
      </main>
    </div>
  );
}
