import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SECRET_FILE = path.join(process.cwd(), ".data", ".signing-secret");

function getSigningSecret() {
  if (process.env.MEDIA_SIGNING_SECRET && process.env.MEDIA_SIGNING_SECRET.length >= 16) {
    return process.env.MEDIA_SIGNING_SECRET;
  }
  if (!globalThis.__otherHalfSigningSecret) {
    try {
      fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
      if (fs.existsSync(SECRET_FILE)) {
        globalThis.__otherHalfSigningSecret = fs.readFileSync(SECRET_FILE, "utf8").trim();
      } else {
        const generated = crypto.randomBytes(32).toString("hex");
        fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
        globalThis.__otherHalfSigningSecret = generated;
      }
    } catch {
      const seed =
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.VERCEL_PROJECT_PRODUCTION_URL ||
        process.env.VERCEL_URL ||
        "other-half-fallback-signing-key";
      globalThis.__otherHalfSigningSecret = crypto
        .createHash("sha256")
        .update(`other-half:${seed}`)
        .digest("hex");
    }
  }
  return globalThis.__otherHalfSigningSecret;
}

export function generateSessionId() {
  return crypto.randomBytes(12).toString("base64url");
}

export function generateSecretToken() {
  return crypto.randomBytes(24).toString("base64url");
}

export function generateRecordId(prefix = "id") {
  return `${prefix}_${crypto.randomBytes(10).toString("base64url")}`;
}

export function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export function timingSafeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export function signMediaToken(payload, ttlSeconds = 3600) {
  const nowSec = Math.floor(Date.now() / 1000);
  // Quantize positive TTLs to 30-minute buckets so photo URLs remain cache-stable across polls
  const bucket = 1800;
  const exp =
    ttlSeconds > 0
      ? Math.ceil(nowSec / bucket) * bucket + ttlSeconds
      : nowSec + ttlSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifyMediaToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(body)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB

export function detectImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function detectAudioMime(buffer, filename = "") {
  if (!buffer || buffer.length < 12) return null;
  const ext = path.extname(filename).toLowerCase();
  // ID3v2 MP3 or MPEG frame sync
  if (
    buffer.subarray(0, 3).toString("ascii") === "ID3" ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return "audio/mpeg";
  }
  // WAV: RIFF....WAVE
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "audio/wav";
  }
  // OGG: OggS
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") {
    return "audio/ogg";
  }
  // M4A / MP4 / AAC: ....ftyp
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    return "audio/mp4";
  }
  // ADTS AAC
  if (buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0) {
    return "audio/aac";
  }
  if (ext === ".mp3") return "audio/mpeg";
  return null;
}

export function sanitizeFilename(name) {
  return path.basename(String(name || "upload")).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

const rateBuckets = globalThis.__otherHalfRateBuckets || new Map();
globalThis.__otherHalfRateBuckets = rateBuckets;

export function checkRateLimit(key, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, retryAfterMs: entry.resetAt - now };
  }
  entry.count += 1;
  return { allowed: true, remaining: limit - entry.count };
}

export function getClientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "local";
}
