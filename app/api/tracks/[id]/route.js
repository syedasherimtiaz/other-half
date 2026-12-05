import fs from "node:fs";
import { NextResponse } from "next/server";
import { assertFixedSoundtrackFile, FIXED_SOUNDTRACK } from "@/lib/tracks";

export async function GET(request, context) {
  const { id } = await context.params;
  if (id !== FIXED_SOUNDTRACK.id) {
    return NextResponse.json(
      { error: "Only the fixed Last Christmas soundtrack is available." },
      { status: 404 }
    );
  }

  let filePath;
  try {
    filePath = assertFixedSoundtrackFile();
  } catch (err) {
    return NextResponse.json(
      { error: err.message || "Soundtrack asset not found." },
      { status: 500 }
    );
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    const start = match ? parseInt(match[1], 10) : 0;
    const end = match && match[2] ? parseInt(match[2], 10) : fileSize - 1;
    if (start >= fileSize || end >= fileSize || start > end) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    const chunk = Buffer.alloc(end - start + 1);
    const fd = fs.openSync(filePath, "r");
    try {
      fs.readSync(fd, chunk, 0, chunk.length, start);
    } finally {
      fs.closeSync(fd);
    }
    return new NextResponse(chunk, {
      status: 206,
      headers: {
        "Content-Type": FIXED_SOUNDTRACK.mimeType,
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunk.length),
        "Cache-Control": "public, max-age=86400",
      },
    });
  }

  const buffer = fs.readFileSync(filePath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": FIXED_SOUNDTRACK.mimeType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(buffer.length),
      "Cache-Control": "public, max-age=86400",
    },
  });
}
