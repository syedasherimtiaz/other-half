import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    persistence: isSupabaseConfigured() ? "supabase" : "local-ephemeral",
    vercel: Boolean(process.env.VERCEL),
  });
}
