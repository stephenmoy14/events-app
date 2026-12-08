import { getAccount } from "@/lib/account";
import { getJustMe } from "@/lib/groups";
import { GroupView } from "../group-view";
import { LocalSaved } from "./local-saved";
import { OldSaved } from "./old-saved";

export const dynamic = "force-dynamic";

export const metadata = { title: "Just me | Last Minute Planners" };

/**
 * Just me: your private group (starred events and plans you keep), with Upcoming and Past.
 * Not signed in: what's starred on this device.
 */
export default async function Saved({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const { signedIn, group } = await getJustMe();
  if (!signedIn) {
    return (
      <div className="shell narrow">
        <header className="masthead">
          <h1 className="page-title">Just me</h1>
        </header>
        <main className="line-area">
          <LocalSaved />
          <p className="signin-pitch">
            These are saved on this device only. <a href="/login?next=/saved">Sign in</a> to keep them on your phone and
            computer, share them in groups, and keep track of what you went to.
          </p>
        </main>
      </div>
    );
  }
  if (!group) {
    // Before migration 0021: the old Saved list.
    return <OldSaved />;
  }
  const { user } = await getAccount();
  const here = `/saved${tab === "past" ? "?tab=past" : ""}`;
  return (
    <div className="shell narrow">
      <GroupView g={group} tab={tab === "past" ? "past" : "upcoming"} here={here} userId={user?.id ?? null} signedIn />
    </div>
  );
}
