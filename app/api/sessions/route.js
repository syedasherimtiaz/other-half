import { NextResponse } from "next/server";
import {
  checkRateLimit,
  generateRecordId,
  generateSecretToken,
  generateSessionId,
  getClientIp,
  hashToken,
} from "@/lib/security";
import { buildSessionView, getStore } from "@/lib/store";
import { assertFixedSoundtrackFile, FIXED_SOUNDTRACK } from "@/lib/tracks";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const limit = checkRateLimit(`create:${ip}`, 20, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many booths created. Please wait a moment." },
        { status: 429 }
      );
    }

    try {
      assertFixedSoundtrackFile();
    } catch (err) {
      return NextResponse.json(
        { error: err.message || "Fixed soundtrack asset is unavailable." },
        { status: 500 }
      );
    }

    const id = generateSessionId();
    const creatorToken = generateSecretToken();
    const partnerToken = generateSecretToken();
    const expiresAt = new Date(Date.now() + THIRTY_DAYS_MS).toISOString();

    const store = getStore();
    await store.createSession({
      id,
      creatorTokenHash: hashToken(creatorToken),
      partnerTokenHash: hashToken(partnerToken),
      expiresAt,
    });

    await store.setSong({
      id: generateRecordId("sg"),
      sessionId: id,
      title: FIXED_SOUNDTRACK.title,
      artist: FIXED_SOUNDTRACK.artist,
      sourceType: "builtin",
      storagePath: null,
      licensedSourceReference: FIXED_SOUNDTRACK.id,
      duration: FIXED_SOUNDTRACK.duration,
      mimeType: FIXED_SOUNDTRACK.mimeType,
      buffer: null,
    });

    const session = await buildSessionView(id, "creator");
    const response = NextResponse.json(
      {
        session,
        creatorToken,
        partnerToken,
        sharePath: `/booth/${id}?p=${encodeURIComponent(partnerToken)}`,
        creatorPath: `/booth/${id}?c=${encodeURIComponent(creatorToken)}`,
      },
      { status: 201 }
    );

    response.cookies.set(`oh_creator_${id}`, creatorToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });

    return response;
  } catch (err) {
    console.error("POST /api/sessions failed:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to create photo booth session." },
      { status: 500 }
    );
  }
}
