import type { Metadata } from "next";
import Link from "next/link";
import { Flag } from "@/app/flag";
import { getAccount } from "@/lib/account";
import { CLASSIC_TYPES, getClassics, goodNow, isClassicType } from "@/lib/classics";
import { AccountBar } from "../account-bar";
import { ClassicCard } from "../classic-card";

export const revalidate = 600;
export const metadata: Metadata = {
  title: "Chicago classics | Chicago, for last-minute planners",
  description: "Long-standing places to eat, drink, see and do in Chicago, always worth knowing.",
};

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function ClassicsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const type = isClassicType(sp.type) ? sp.type : undefined;
  const allAges = sp.ages === "all";
  const now = sp.now === "1";
  const [all, account] = await Promise.all([getClassics(), getAccount()]);
  const shown = all
    .filter((c) => (!type || c.type === type || c.tags.includes(type)) && (!allAges || c.ages === "all") && (!now || goodNow(c)))
    .sort((a, b) => Number(goodNow(b)) - Number(goodNow(a)) || a.name.localeCompare(b.name));
  const link = (change: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const next = { type, ages: allAges ? "all" : undefined, now: now ? "1" : undefined, ...change };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/classics?${s}` : "/classics";
  };

  return (
    <div className="shell narrow">
      <header className="masthead">
        <AccountBar user={account.user} savedCount={account.savedIds.size} back="/classics" />
        <h1>
          <Link className="city home" href="/">Chicago</Link>
          <span className="span">classics</span>
        </h1>
        <Flag />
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
