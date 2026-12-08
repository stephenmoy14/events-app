"use client";

import { useState } from "react";
import { Icon, ICON } from "../../icons";

export function ShareButton({ id, title }: { id: string; title: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="link-button"
      onClick={async () => {
        const url = `${window.location.origin}/e/${id}`;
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
      <Icon d={copied ? ICON.check : ICON.share} />{copied ? "Link copied" : "Share"}
    </button>
  );
}
