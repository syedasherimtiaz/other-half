import fs from "node:fs";
import { NextResponse } from "next/server";
import { verifyMediaToken } from "@/lib/security";
import { getStore } from "@/lib/store";
import { assertFixedSoundtrackFile, FIXED_SOUNDTRACK } from "@/lib/tracks";

export async function GET(request, context) {
  const { token } = await context.params;
  const payload = verifyMediaToken(token);
  if (!payload) {
    return NextResponse.json({ error: "Invalid or expired media token." }, { status: 403 });
  }

  let buffer = null;
  let contentType = payload.mimeType || "application/octet-stream";

  if (payload.kind === "song") {
    try {
      const filePath = assertFixedSoundtrackFile();
      buffer = fs.readFileSync(filePath);
      contentType = FIXED_SOUNDTRACK.mimeType;
    } catch (err) {
      return NextResponse.json(
        { error: err.message || "Fixed soundtrack asset is unavailable." },
        { status: 500 }
      );
    }
  } else {
    if (!payload.storagePath) {
      return NextResponse.json({ error: "Media path missing." }, { status: 404 });
    }
    const store = getStore();
    buffer = await store.readMediaBuffer(payload.storagePath);
    if (!buffer) {
      return NextResponse.json({ error: "Media file not found." }, { status: 404 });
    }
  }

  const totalSize = buffer.length;
  const range = request.headers.get("range");
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    const start = match ? parseInt(match[1], 10) : 0;
    const end = match && match[2] ? parseInt(match[2], 10) : totalSize - 1;
    if (start >= totalSize || end >= totalSize || start > end) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${totalSize}` },
      });
    }
    const slice = buffer.subarray(start, end + 1);
    return new NextResponse(slice, {
      status: 206,
      headers: {
        "Content-Type": contentType,
        "Content-Range": `bytes ${start}-${end}/${totalSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(slice.length),
        "Cache-Control": "private, max-age=300",
      },
    });
  }

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(totalSize),
      "Cache-Control": "private, max-age=300",
    },
  });
}
