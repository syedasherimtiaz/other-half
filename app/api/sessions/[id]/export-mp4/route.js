import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { checkRateLimit, detectImageMime, getClientIp } from "@/lib/security";
import {
  extractAuthToken,
  getStore,
  resolveSessionRole,
} from "@/lib/store";
import { assertFixedSoundtrackFile } from "@/lib/tracks";

const execFileAsync = promisify(execFile);

function resolveFfmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  return "ffmpeg";
}

export async function POST(request, context) {
  const { id } = await context.params;
  const ip = getClientIp(request);
  const limit = checkRateLimit(`export:${id}:${ip}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Export limit reached. Please wait a moment." },
      { status: 429 }
    );
  }

  const token = extractAuthToken(request, id);
  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return NextResponse.json({ error: "Photo booth not found." }, { status: 404 });
  }
  const role = resolveSessionRole(rawSession, token);
  if (!role) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
  }

  let audioPath;
  try {
    audioPath = assertFixedSoundtrackFile();
  } catch (err) {
    return NextResponse.json(
      { error: err.message || "Fixed soundtrack asset is missing or unsupported." },
      { status: 500 }
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const stripFile = formData.get("stripImage");
  if (!stripFile || typeof stripFile.arrayBuffer !== "function") {
    return NextResponse.json({ error: "stripImage PNG is required." }, { status: 400 });
  }
  if (stripFile.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: "Rendered strip image is too large." }, { status: 413 });
  }

  const stripBuffer = Buffer.from(await stripFile.arrayBuffer());
  const mime = detectImageMime(stripBuffer);
  if (mime !== "image/png" && mime !== "image/jpeg") {
    return NextResponse.json({ error: "stripImage must be PNG or JPEG." }, { status: 400 });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "other-half-mp4-"));
  const stripPath = path.join(tmpDir, mime === "image/png" ? "strip.png" : "strip.jpg");
  const outPath = path.join(tmpDir, `other-half-${crypto.randomBytes(4).toString("hex")}.mp4`);

  try {
    fs.writeFileSync(stripPath, stripBuffer);
    const ffmpeg = resolveFfmpegPath();

    // Vertical 1080x1920 warm #EFE9E1 canvas with centered photo strip + fixed Last Christmas M4A
    const filterComplex = [
      "color=c=0xEFE9E1:s=1080x1920:r=24[bg]",
      "[0:v]scale=-2:1740:flags=lanczos[strip]",
      "[bg][strip]overlay=(W-w)/2:(H-h)/2:shortest=1[v]",
    ].join(";");

    const args = [
      "-y",
      "-loop",
      "1",
      "-framerate",
      "24",
      "-i",
      stripPath,
      "-i",
      audioPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[v]",
      "-map",
      "1:a:0",
      "-c:v",
      "libx264",
      "-tune",
      "stillimage",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "44100",
      "-shortest",
      "-movflags",
      "+faststart",
      outPath,
    ];

    try {
      await execFileAsync(ffmpeg, args, { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 });
    } catch (err) {
      if (err?.code === "ENOENT") {
        return NextResponse.json(
          { error: "FFmpeg not available on server.", code: "FFMPEG_UNAVAILABLE" },
          { status: 501 }
        );
      }
      console.error("FFmpeg export failed:", err?.stderr || err?.message);
      return NextResponse.json(
        { error: "Video encoding failed for the fixed soundtrack asset." },
        { status: 500 }
      );
    }

    const mp4Buffer = fs.readFileSync(outPath);
    return new NextResponse(mp4Buffer, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(mp4Buffer.length),
        "Content-Disposition": `attachment; filename="other-half-${id}.mp4"`,
        "Cache-Control": "no-store",
      },
    });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}
