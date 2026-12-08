import { redirect } from "next/navigation";
import { thisYear } from "@/lib/wrapped";

/** /wrapped → this year's. */
export default function WrappedNow() {
  redirect(`/wrapped/${thisYear()}`);
}
