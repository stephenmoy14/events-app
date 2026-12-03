import { redirect } from "next/navigation";

/** Old address: Chicago's classics moved to /chicago/classics. */
export default async function OldClassics({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = new URLSearchParams(await searchParams).toString();
  redirect(`/chicago/classics${q ? `?${q}` : ""}`);
}
