import { NextResponse } from "next/server";
import { assertFixedSoundtrackFile, FIXED_SOUNDTRACK } from "@/lib/tracks";

export async function GET() {
  try {
    assertFixedSoundtrackFile();
    return NextResponse.json({
      track: FIXED_SOUNDTRACK,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err.message || "Fixed soundtrack asset could not be loaded." },
      { status: 500 }
    );
  }
}
