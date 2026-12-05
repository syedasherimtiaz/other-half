import { hashToken, signMediaToken, timingSafeEqualHex } from "../security.js";
import { FIXED_SOUNDTRACK } from "../tracks.js";
import { sqliteStore } from "./sqlite.js";
import { supabaseStore } from "./supabase.js";

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function getStore() {
  return isSupabaseConfigured() ? supabaseStore : sqliteStore;
}

export function resolveSessionRole(session, token) {
  if (!session || !token) return null;
  const candidateHash = hashToken(token);
  if (timingSafeEqualHex(candidateHash, session.creator_token_hash)) {
    return "creator";
  }
  if (timingSafeEqualHex(candidateHash, session.partner_token_hash)) {
    return "partner";
  }
  return null;
}

export function extractAuthToken(request, sessionId, queryToken = null) {
  const headerToken = request.headers.get("x-booth-token");
  if (headerToken) return headerToken;
  if (queryToken) return queryToken;
  const cookieHeader = request.headers.get("cookie") || "";
  const cookies = Object.fromEntries(
    cookieHeader
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const eq = part.indexOf("=");
        if (eq === -1) return [part, ""];
        return [part.slice(0, eq), decodeURIComponent(part.slice(eq + 1))];
      })
  );
  return (
    cookies[`oh_creator_${sessionId}`] ||
    cookies[`oh_partner_${sessionId}`] ||
    null
  );
}

export function computeSessionStatus(photos, _song, _currentStatus = "created") {
  const creatorCount = photos.filter((p) => p.owner_role === "creator").length;
  const partnerCount = photos.filter((p) => p.owner_role === "partner").length;

  if (creatorCount === 4 && partnerCount === 4) {
    return "completed";
  }
  if (partnerCount === 4 && creatorCount < 4) {
    return "partner_half_completed";
  }
  if (creatorCount === 4) {
    return "waiting_for_partner";
  }
  return "created";
}

export async function buildSessionView(sessionId, role) {
  const store = getStore();
  const session = await store.getSession(sessionId);
  if (!session) return null;

  const [photos, song] = await Promise.all([
    store.listPhotos(sessionId),
    store.getSong(sessionId),
  ]);

  const computedStatus = computeSessionStatus(photos, song, session.status);
  if (computedStatus !== session.status) {
    await store.updateSession(sessionId, { status: computedStatus });
    session.status = computedStatus;
  }

  const signedPhotos = photos.map((p) => {
    const mediaToken = signMediaToken({
      sessionId,
      kind: "photo",
      photoId: p.id,
      storagePath: p.storage_path,
      mimeType: p.mime_type,
    });
    return {
      id: p.id,
      ownerRole: p.owner_role,
      poseNumber: p.pose_number,
      originalFilename: p.original_filename,
      mimeType: p.mime_type,
      cropX: p.crop_x,
      cropY: p.crop_y,
      cropZoom: p.crop_zoom,
      updatedAt: p.updated_at,
      url: `/api/media/${mediaToken}?v=${encodeURIComponent(p.updated_at)}`,
    };
  });

  const audioToken = signMediaToken({
    sessionId,
    kind: "song",
    songId: song?.id || FIXED_SOUNDTRACK.id,
    sourceType: "fixed",
    licensedSourceReference: FIXED_SOUNDTRACK.id,
    mimeType: FIXED_SOUNDTRACK.mimeType,
  });

  const formattedSong = {
    id: song?.id || FIXED_SOUNDTRACK.id,
    title: FIXED_SOUNDTRACK.title,
    artist: FIXED_SOUNDTRACK.artist,
    sourceType: "fixed",
    duration: FIXED_SOUNDTRACK.duration,
    url: `/api/media/${audioToken}`,
  };

  return {
    id: session.id,
    role,
    status: session.status,
    stripFilter: session.strip_filter || "bw",
    createdAt: session.created_at,
    updatedAt: session.updated_at,
    expiresAt: session.expires_at,
    photos: signedPhotos,
    song: formattedSong,
    creatorCount: photos.filter((p) => p.owner_role === "creator").length,
    partnerCount: photos.filter((p) => p.owner_role === "partner").length,
  };
}
