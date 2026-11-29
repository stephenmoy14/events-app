"use client";

import { useEffect, useState } from "react";

import { THEME_KEY as KEY } from "@/lib/theme";

function effective(): "light" | "dark" {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Sun/moon button. Flips light ↔ dark and remembers it on this device. */
export function ThemeToggle() {
  const [mode, setMode] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    setMode(effective());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setMode(effective());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const flip = () => {
    const next = effective() === "dark" ? "light" : "dark";
    const deviceDefault = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    try {
      if (next === deviceDefault) localStorage.removeItem(KEY); // back to following the device
      else localStorage.setItem(KEY, next);
    } catch {}
    if (next === deviceDefault) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    setMode(next);
  };

  const label = mode === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button type="button" className="theme-toggle" onClick={flip} aria-label={label} title={label}>
      {mode === "dark" ? (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z" />
        </svg>
      )}
    </button>
  );
}
