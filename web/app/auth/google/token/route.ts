import { NextResponse } from "next/server";
import { supabaseForRequest } from "@/lib/supabase";

/** Receives Google's signed token from the button and starts a session (sets the cookies). */
export async function POST(request: Request) {
  const { credential, nonce } = (await request.json().catch(() => ({}))) as { credential?: string; nonce?: string };
  if (!credential || !nonce) return NextResponse.json({ error: "missing token" }, { status: 400 });
  const supabase = await supabaseForRequest();
  if (!supabase) return NextResponse.json({ error: "not set up" }, { status: 500 });
  const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce });
  if (error) return NextResponse.json({ error: error.message }, { status: 401 });
  return NextResponse.json({ ok: true });
}
