import path from "node:path";
import { NextResponse } from "next/server";
import { publishSessionEvent } from "@/lib/realtime";
import {
  checkRateLimit,
  detectImageMime,
  generateRecordId,
  getClientIp,
  MAX_IMAGE_BYTES,
  sanitizeFilename,
} from "@/lib/security";
import {
  buildSessionView,
  extractAuthToken,
  getStore,
  resolveSessionRole,
} from "@/lib/store";

function clamp(num, min, max, fallback) {
  const val = Number(num);
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function mimeToExt(mime) {
  if (mime === "image/jpeg") return ".jpg";
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  return ".jpg";
}

async function authenticateBooth(request, id) {
  const token = extractAuthToken(request, id);
  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return { error: NextResponse.json({ error: "Photo booth not found." }, { status: 404 }) };
  }
  const role = resolveSessionRole(rawSession, token);
  if (!role) {
    return { error: NextResponse.json({ error: "Unauthorized booth access." }, { status: 403 }) };
  }
  return { store, role };
}

export async function POST(request, context) {
  const { id } = await context.params;
  const ip = getClientIp(request);
  const limit = checkRateLimit(`upload:${id}:${ip}`, 40, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Upload rate limit reached. Slow down slightly." }, { status: 429 });
  }

  const auth = await authenticateBooth(request, id);
  if (auth.error) return auth.error;
  const { store, role } = auth;

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  // Never allow overwriting the other person's half: ownerRole is strictly derived from caller's auth token.
  const requestedOwner = formData.get("ownerRole");
  if (requestedOwner && requestedOwner !== role) {
    return NextResponse.json(
      { error: "You can only upload photos to your own half." },
      { status: 403 }
    );
  }

  const poseNumber = parseInt(String(formData.get("poseNumber") || ""), 10);
  if (!Number.isInteger(poseNumber) || poseNumber < 1 || poseNumber > 4) {
    return NextResponse.json({ error: "poseNumber must be between 1 and 4." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return NextResponse.json({ error: "Image file is required." }, { status: 400 });
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image exceeds 10 MB limit." }, { status: 413 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMime(buffer);
  if (!detectedMime) {
    return NextResponse.json(
      { error: "Unsupported image format. Please upload JPG, PNG, or WebP." },
      { status: 400 }
    );
  }

  const cropX = clamp(formData.get("cropX"), 0, 1, 0.5);
  const cropY = clamp(formData.get("cropY"), 0, 1, 0.5);
  const cropZoom = clamp(formData.get("cropZoom"), 1, 4, 1.0);

  const photoId = generateRecordId("ph");
  const ext = mimeToExt(detectedMime);
  const storagePath = path.posix.join("sessions", id, `${role}_pose_${poseNumber}_${photoId}${ext}`);

  await store.upsertPhoto({
    id: photoId,
    sessionId: id,
    ownerRole: role,
    poseNumber,
    storagePath,
    originalFilename: sanitizeFilename(file.name || `pose_${poseNumber}${ext}`),
    mimeType: detectedMime,
    cropX,
    cropY,
    cropZoom,
    buffer,
  });

  const session = await buildSessionView(id, role);
  publishSessionEvent(id, "session_updated", {
    by: role,
    poseNumber,
    action: "photo_uploaded",
  });

  return NextResponse.json({ session });
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  const auth = await authenticateBooth(request, id);
  if (auth.error) return auth.error;
  const { store, role } = auth;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const poseNumber = parseInt(String(body.poseNumber || ""), 10);
  if (!Number.isInteger(poseNumber) || poseNumber < 1 || poseNumber > 4) {
    return NextResponse.json({ error: "poseNumber must be between 1 and 4." }, { status: 400 });
  }

  const existing = await store.getPhoto(id, role, poseNumber);
  if (!existing) {
    return NextResponse.json({ error: "Photo not found in your half." }, { status: 404 });
  }

  const cropX = clamp(body.cropX, 0, 1, existing.crop_x);
  const cropY = clamp(body.cropY, 0, 1, existing.crop_y);
  const cropZoom = clamp(body.cropZoom, 1, 4, existing.crop_zoom);

  await store.updatePhotoCrop(id, role, poseNumber, { cropX, cropY, cropZoom });
  const session = await buildSessionView(id, role);
  publishSessionEvent(id, "session_updated", {
    by: role,
    poseNumber,
    action: "photo_cropped",
  });

  return NextResponse.json({ session });
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  const auth = await authenticateBooth(request, id);
  if (auth.error) return auth.error;
  const { store, role } = auth;

  const url = new URL(request.url);
  const poseNumber = parseInt(url.searchParams.get("poseNumber") || "", 10);
  if (!Number.isInteger(poseNumber) || poseNumber < 1 || poseNumber > 4) {
    return NextResponse.json({ error: "poseNumber must be between 1 and 4." }, { status: 400 });
  }

  await store.deletePhoto(id, role, poseNumber);
  const session = await buildSessionView(id, role);
  publishSessionEvent(id, "session_updated", {
    by: role,
    poseNumber,
    action: "photo_deleted",
  });

  return NextResponse.json({ session });
}
