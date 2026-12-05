import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const missingEnv = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) missingEnv.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missingEnv.push("SUPABASE_SERVICE_ROLE_KEY");

  return NextResponse.json({
    ok: true,
    persistence: isSupabaseConfigured() ? "supabase" : "local-ephemeral",
    vercel: Boolean(process.env.VERCEL),
    missingEnv,
  });
}
