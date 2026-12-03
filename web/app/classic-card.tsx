import Link from "next/link";
import { type Classic, CLASSIC_TYPES, goodNow, seasonText } from "@/lib/classics";

/** One classic in a list: name, type, area, since, and the "why" line. */
export function ClassicCard({ c, distance }: { c: Classic; distance?: string }) {
  const season = seasonText(c);
  const off = !goodNow(c);
  return (
    <li className={off ? "classic-card off" : "classic-card"}>
      <Link href={`/c/${c.slug}`} className="cc-name">{c.name}</Link>
      <p className="cc-meta">
        <span className={`cc-type t-${c.type}`}>{CLASSIC_TYPES[c.type]}</span>
        <span>{c.area}</span>
        {c.since ? <span>since {c.since}</span> : null}
        {distance ? <span>{distance}</span> : null}
        {c.ages === "21+" ? <span className="cc-21">21+</span> : null}
        {season ? <span>{season}</span> : null}
        {c.status === "temporarily_closed" ? <span className="cc-closed">{c.status_note || "Temporarily closed"}</span> : null}
      </p>
      <p className="cc-why">{c.why}</p>
    </li>
  );
}
