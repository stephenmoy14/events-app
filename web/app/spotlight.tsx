import Link from "next/link";
import { type Classic, CLASSIC_TYPES } from "@/lib/classics";

/** Home page: today's classic, the same for everyone until midnight. */
export function Spotlight({ c }: { c: Classic | null }) {
  if (!c) return null;
  return (
    <aside className="spotlight" aria-label="Today's Chicago classic">
      <p className="sp-kicker"><span aria-hidden="true">★</span> Today’s classic</p>
      <h2 className="sp-name"><Link href={`/c/${c.slug}`}>{c.name}</Link></h2>
      <p className="sp-meta">
        {CLASSIC_TYPES[c.type]} · {c.area}{c.since ? ` · since ${c.since}` : ""}
      </p>
      <p className="sp-why">{c.why}</p>
      <p className="sp-links">
        <Link href={`/c/${c.slug}`}>More about it</Link>
        <Link href="/classics">All Chicago classics</Link>
      </p>
    </aside>
  );
}
