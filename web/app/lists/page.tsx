import { redirect } from "next/navigation";

/** Shared lists are now Groups. */
export default function Lists() {
  redirect("/groups");
}
