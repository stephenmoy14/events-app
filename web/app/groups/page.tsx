import Link from "next/link";
import { getMyGroups } from "@/lib/groups";
import { ShareLink } from "../share-link";

export const dynamic = "force-dynamic";

export const metadata = { title: "Groups | Last Minute Planners" };

/** Your groups: Just me first, then the ones you share. */
export default async function Groups() {
  const { signedIn, ready, groups } = await getMyGroups();
  return (
    <div className="shell narrow">
      <header className="masthead">
        <h1 className="page-title">Groups</h1>
        <p className="summary">Share events and plans with the people you go with, and keep track of what you did.</p>
      </header>
      <main className="line-area">
        <ul className="my-lists">
          <li className="g-me">
            <Link href="/saved" className="ml-name">Just me</Link>
            <span className="ml-meta">Starred events and plans you keep. Only you can see it.</span>
          </li>
        </ul>
        {!signedIn ? (
          <p className="signin-pitch">
            <a href="/login?next=/groups">Sign in</a> to make groups. Anyone you send a group to can see it without an
            account; signing in lets them join, add events and say they’re in.
          </p>
        ) : !ready ? (
          <p className="notice">Groups aren’t switched on yet (database update 0021).</p>
        ) : (
          <>
            <form className="new-list" method="post" action="/api/lists">
              <input type="hidden" name="action" value="create" />
              <input name="name" aria-label="Group name" placeholder="New group name" maxLength={60} required />
              <button type="submit">Make group</button>
            </form>
            {groups.length === 0 ? (
              <div className="empty">
                <h2>No groups yet</h2>
                <p>Make one above, or pick “Add to a group…” in any event’s ⋯ menu.</p>
              </div>
            ) : (
              <ul className="my-lists">
                {groups.map((l) => (
                  <li key={l.id}>
                    <Link href={`/l/${l.share_code}`} className="ml-name">{l.name}</Link>
                    <span className="ml-meta">
                      {l.items} {l.items === 1 ? "item" : "items"}{l.owner ? "" : " · shared with you"}
                    </span>
                    <ShareLink path={`/l/${l.share_code}`} title={l.name} label="Share link" />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
