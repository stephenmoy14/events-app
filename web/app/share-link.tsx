"use client";

import { useState } from "react";

/** Share sheet on phones; copies the link elsewhere. `path` is relative to this site. */
export function ShareLink({ path, title, label = "Share", className = "link-button" }: {
  path: string; title: string; label?: string; className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const url = `${window.location.origin}${path}`;
        try {
          if (navigator.share) await navigator.share({ title, url });
          else {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }
        } catch {}
      }}
    >
      {copied ? "Link copied" : label}
    </button>
  );
}
