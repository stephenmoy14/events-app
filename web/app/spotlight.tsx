import Link from "next/link";
import { classicLabel } from "@/lib/cities";
import { type Classic, CLASSIC_TYPES } from "@/lib/classics";

/** Home page: today's classic, the same for everyone until midnight. */
export function Spotlight({ c }: { c: Classic | null }) {
  if (!c) return null;
  return (
    <aside className="spotlight" aria-label={`Today's ${classicLabel(c.city)}`}>
      <p className="sp-kicker"><span aria-hidden="true">★</span> Today’s classic</p>
      {/* The name's link covers the whole card (see .sp-name a::after), so a tap anywhere opens it. */}
      <h2 className="sp-name"><Link href={`/c/${c.slug}`}>{c.name}<span className="sp-arrow" aria-hidden="true"> ›</span></Link></h2>
      <p className="sp-meta">
        {CLASSIC_TYPES[c.type]} · {c.area}{c.since ? ` · since ${c.since}` : ""}
      </p>
      <p className="sp-why">{c.why}</p>
      <p className="sp-links">
        <Link href={`/c/${c.slug}`}>More about it</Link>
        <Link href={`/${c.city ?? "chicago"}/classics`}>All classics</Link>
      </p>
    </aside>
  );
}
