import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { liveCities } from "@/lib/cities";
import { getMyGroups } from "@/lib/groups";
import { currentUser } from "@/lib/supabase";
import { getWrapped, thisYear } from "@/lib/wrapped";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your profile | Last Minute Planners", robots: { index: false } };

/** Your profile: name, picture, home city, your groups and your Wrapped. Private to you. */
export default async function Me({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await currentUser();
  if (!supabase || !user) redirect("/login?next=/me");
  const year = thisYear();
  const [{ data: profile }, { groups }, { w }] = await Promise.all([
    supabase.from("profiles").select("name,avatar_url,home_city").eq("id", user.id).maybeSingle(),
    getMyGroups(),
    getWrapped(year),
  ]);
  const meta = user.user_metadata ?? {};
  const name = (profile?.name as string | undefined) ?? (meta.full_name as string | undefined) ?? user.email?.split("@")[0] ?? "You";
  const avatar = (profile?.avatar_url as string | undefined) ?? (meta.avatar_url as string | undefined) ?? (meta.picture as string | undefined);

  return (
    <div className="shell narrow">
      <header className="masthead profile-head">
        {avatar
          ? // eslint-disable-next-line @next/next/no-img-element
            <img className="profile-pic" src={avatar} alt="" width={72} height={72} referrerPolicy="no-referrer" />
          : <span className="profile-pic g-initial" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
        <div>
          <h1 className="page-title">{name}</h1>
          <p className="summary">{user.email}</p>
        </div>
      </header>
      <main className="line-area profile">
        {sp.saved ? <p className="notice">Saved.</p> : null}
        {sp.error ? <p className="notice">Couldn’t save that. Profiles may not be switched on yet (database update 0021).</p> : null}

        <section className="profile-card wrapped-teaser" aria-labelledby="wr-h">
          <h2 id="wr-h">Your {year} Wrapped</h2>
          <p>
            {w && w.went.length
              ? `${w.went.length} ${w.went.length === 1 ? "thing" : "things"} you went to so far${w.cities.length > 1 ? `, in ${w.cities.length} cities` : ""}.`
              : "Mark “I went” on past events in your groups and Just me, and your year adds up here."}
          </p>
          <Link className="button" href={`/wrapped/${year}`}>See your Wrapped</Link>
        </section>

        <section className="profile-card" aria-labelledby="g-h">
          <h2 id="g-h">Groups</h2>
          <p>
            <Link href="/saved">Just me</Link>
            {groups.length ? <> and {groups.length} {groups.length === 1 ? "group" : "groups"}: {groups.map((g, i) => (
              <span key={g.id}>{i ? ", " : ""}<Link href={`/l/${g.share_code}`}>{g.name}</Link></span>
            ))}</> : null}
          </p>
          <Link className="link-button" href="/groups">All groups</Link>
        </section>

        <section className="profile-card" aria-labelledby="p-h">
          <h2 id="p-h">Your details</h2>
          <form method="post" action="/api/profile" className="profile-form">
            <label htmlFor="name">Name people in your groups see</label>
            <input id="name" name="name" defaultValue={name} maxLength={80} required />
            <label htmlFor="home_city">Home city</label>
            <select id="home_city" name="home_city" defaultValue={(profile?.home_city as string | null) ?? ""}>
              <option value="">No home city</option>
              {liveCities().map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
            <p className="field-note">Your profile is private. People in your groups see only your name and picture.</p>
            <button type="submit" className="button">Save</button>
          </form>
        </section>

        <form method="post" action="/auth/signout" className="profile-signout">
          <button type="submit" className="link-button quiet">Sign out</button>
        </form>
      </main>
    </div>
  );
}
