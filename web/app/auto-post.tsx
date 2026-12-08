"use client";

import { useEffect, useRef } from "react";

/** Sends a form once when the page opens (used to finish "keep this plan" after signing in). */
export function AutoPost({ formId }: { formId: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit();
  }, [formId]);
  return null;
}
