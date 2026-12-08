import type { Metadata } from "next";
import { Flag } from "@/app/flag";

export const metadata: Metadata = {
  title: "Privacy | Chicago, for last-minute planners",
  description: "What this site stores about you and why.",
};

const UPDATED = "November 29, 2026";
const CONTACT = process.env.CONTACT_EMAIL;

export default function Privacy() {
  return (
    <div className="shell narrow">
      <header className="masthead">
        <h1 className="page-title">Privacy</h1>
        <Flag />
      </header>
      <main className="prose">
        <p className="summary">Short version: we keep only what’s needed to save your events and groups, we don’t sell it, and there are no ads or trackers.</p>
        <p className="field-note">Last updated {UPDATED}</p>

        <h2>Browsing without an account</h2>
        <p>
          You can use the whole event list without signing in. Events you star and your light/dark theme choice are kept
          in your own browser (local storage) and never sent to us. We don’t use advertising or analytics cookies.
        </p>

        <h2>If you sign in</h2>
        <p>Signing in with an email link or with Google gives us:</p>
        <ul>
          <li>your email address, and your name (with Google, also your profile picture). Your name and picture are shown only to people in groups you’re in;</li>
          <li>the events you save, your default filters, the groups you make or join, and what you mark in them (“I’m in”, “I went”, notes).</li>
        </ul>
        <p>
          We use these only to show you your saved events, filters and groups, and your Wrapped (a yearly summary of what you marked “I went”). Your profile page and Wrapped are private to you; nothing is shared unless you share it. With Google we ask only for basic profile
          information; we can’t see your Gmail, contacts, calendar or anything else in your Google account.
        </p>

        <h2>Groups</h2>
        <p>
          A group’s name and the events and plans in it can be seen by anyone who has its link, so don’t put anything
          private in a group name. Only people who join see who’s in the group, who added what, who’s in for each
          event, who went and their notes. “Just me” is private to you and has no link to share.</p>

        <h2>Who handles the data</h2>
        <p>
          Accounts and saved data are stored with Supabase; the site is hosted on Vercel. They process data for us to
          run the site and don’t get to use it for their own purposes. Event listings come from public sources
          (Ticketmaster, Eventbrite, the Chicago Public Library and Choose Chicago); clicking an event takes you to that
          source, whose own privacy policy applies there.
        </p>

        <h2>We don’t</h2>
        <ul>
          <li>sell or rent your information, or share it for advertising;</li>
          <li>send marketing email (the only emails are sign-in links you ask for).</li>
        </ul>

        <h2>Deleting your data</h2>
        <p>
          Unstar events or leave groups at any time. To delete your account and everything tied to it, email us
          {CONTACT ? <> at <a href={`mailto:${CONTACT}`}>{CONTACT}</a></> : null} and we’ll remove it within 30 days.
          Clearing your browser’s site data removes anything kept on your device.
        </p>

        {CONTACT ? (
          <>
            <h2>Contact</h2>
            <p>Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
          </>
        ) : null}
      </main>
    </div>
  );
}
