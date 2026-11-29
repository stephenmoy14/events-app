"use client";

import { useEffect, useRef, useState } from "react";

type GoogleId = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Google's own "Sign in with Google" button. It runs on this site, so Google's screen names
 * this site, not the Supabase address. The signed token goes to /auth/google/token, which
 * turns it into a normal session. If Google's script can't load, the plain link still works.
 */
export function GoogleButton({ clientId, next }: { clientId: string; next: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const nonce = crypto.randomUUID() + crypto.randomUUID();

    async function setup() {
      const g = window.google?.accounts?.id;
      if (!g || !box.current || cancelled) return;
      g.initialize({
        client_id: clientId,
        nonce: await sha256(nonce), // Google gets the hash; Supabase checks it against the original
        ux_mode: "popup",
        use_fedcm_for_button: true,
        callback: async ({ credential }: { credential: string }) => {
          setBusy(true);
          const r = await fetch("/auth/google/token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential, nonce }),
          });
          if (r.ok) window.location.href = next;
          else {
            setBusy(false);
            window.location.href = `/login?error=google&next=${encodeURIComponent(next)}`;
          }
        },
      });
      const dark = document.documentElement.dataset.theme === "dark" ||
        (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
      g.renderButton(box.current, {
        type: "standard", theme: dark ? "filled_black" : "outline", size: "large",
        text: "continue_with", shape: "pill", logo_alignment: "left", width: Math.min(box.current.clientWidth || 320, 400),
      });
    }

    if (window.google?.accounts?.id) setup();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => setup();
      s.onerror = () => setFailed(true);
      document.head.appendChild(s);
    }
    const t = setTimeout(() => { if (!box.current?.childElementCount) setFailed(true); }, 6000);
    return () => { cancelled = true; clearTimeout(t); };
  }, [clientId, next]);

  if (failed) {
    return <a className="google" href={`/auth/google?next=${encodeURIComponent(next)}`}>Continue with Google</a>;
  }
  return (
    <div className="google-gsi" aria-busy={busy}>
      <div ref={box} />
      {busy ? <p className="field-note">Signing you in…</p> : null}
    </div>
  );
}
