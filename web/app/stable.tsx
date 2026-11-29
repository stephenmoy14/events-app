"use client";

import { Fragment, useRef } from "react";
import { cameFromForm } from "@/lib/form-nav";

/** Remounts its children when the filters change from outside the form (see lib/form-nav). */
export function Stable({ k, children }: { k: string; children: React.ReactNode }) {
  const state = useRef({ k, n: 0 });
  if (state.current.k !== k) {
    if (!cameFromForm(k)) state.current.n++;
    state.current.k = k;
  }
  return <Fragment key={state.current.n}>{children}</Fragment>;
}
