import Link from "next/link";
import { cookies } from "next/headers";
import { CITY_COOKIE } from "@/lib/cities";
import { currentUser } from "@/lib/supabase";
import { CitySwitcher } from "./city-switcher";
import { MergeLocalSaves } from "./account-extras";
import { NavTabs, SignInLink } from "./nav-tabs";
import { ThemeToggle } from "./theme-toggle";

/**
 * The slim bar on every page: the city switcher (✶ Chicago ▾), the section tabs, and sign in / theme.
 * It lives in the root layout, so it stays put while you move between pages.
 */
export async function TopBar() {
  const { user } = await currentUser();
  const remembered = (await cookies()).get(CITY_COOKIE)?.value;
  const meta = (user?.user_metadata ?? {}) as Record<string, string | undefined>;
  const avatar = meta.avatar_url ?? meta.picture;
  const initial = (meta.full_name ?? meta.name ?? user?.email ?? "?").slice(0, 1).toUpperCase();
  return (
    <div className="topbar">
      <div className="topbar-in">
        <CitySwitcher remembered={remembered} />
        <NavTabs remembered={remembered} />
        <div className="topbar-right">
          {user ? (
            <>
              <MergeLocalSaves />
              <Link href="/me" className="me-link" aria-label="Your profile and Wrapped" title={user.email ?? undefined}>
                {avatar
                  ? // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatar} alt="" width={30} height={30} referrerPolicy="no-referrer" />
                  : <span aria-hidden="true">{initial}</span>}
              </Link>
            </>
          ) : (
            <SignInLink />
          )}
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}
