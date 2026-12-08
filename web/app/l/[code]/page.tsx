import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getGroup, isUpcoming } from "@/lib/groups";
import { currentUser } from "@/lib/supabase";
import { GroupView } from "../../group-view";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ tab?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await getGroup((await params).code);
  if (!g || g.kind === "me") return { title: "Group not found | Last Minute Planners" };
  const n = g.items.filter((i) => isUpcoming(i)).length;
  const description = `${n} ${n === 1 ? "thing" : "things"} coming up`;
  return { title: `${g.name} | Last Minute Planners`, description, openGraph: { title: g.name, description }, robots: { index: false } };
}

/** A group by its link. */
export default async function GroupPage({ params, searchParams }: Props) {
  const { code } = await params;
  const { tab } = await searchParams;
  const [g, { user }] = await Promise.all([getGroup(code), currentUser()]);
  if (!g) notFound();
  const here = `/l/${code}${tab === "past" ? "?tab=past" : ""}`;
  return (
    <div className="shell narrow">
      <GroupView g={g} tab={tab === "past" ? "past" : "upcoming"} here={here} userId={user?.id ?? null} signedIn={!!user} />
    </div>
  );
}
