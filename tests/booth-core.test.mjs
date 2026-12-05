import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  checkRateLimit,
  detectAudioMime,
  detectImageMime,
  generateSecretToken,
  generateSessionId,
  hashToken,
  signMediaToken,
  timingSafeEqualHex,
  verifyMediaToken,
} from "../lib/security.js";
import { computeCoverCropRect } from "../lib/image-utils.js";
import { sqliteStore } from "../lib/store/sqlite.js";
import { computeSessionStatus, resolveSessionRole } from "../lib/store/index.js";
import { assertFixedSoundtrackFile, FIXED_SOUNDTRACK } from "../lib/tracks.js";

test("tracks: fixed Last Christmas asset exists and is valid M4A", () => {
  const filePath = assertFixedSoundtrackFile();
  assert.ok(filePath.endsWith(path.join("assets", "tracks", "download.m4a")));
  assert.equal(FIXED_SOUNDTRACK.title, "Last Christmas");
  assert.equal(FIXED_SOUNDTRACK.mimeType, "audio/mp4");
});

test("security: token generation, hashing, and role resolution", () => {
  const id = generateSessionId();
  const creatorToken = generateSecretToken();
  const partnerToken = generateSecretToken();

  assert.ok(id.length >= 16);
  assert.notEqual(creatorToken, partnerToken);

  const session = {
    creator_token_hash: hashToken(creatorToken),
    partner_token_hash: hashToken(partnerToken),
  };

  assert.equal(resolveSessionRole(session, creatorToken), "creator");
  assert.equal(resolveSessionRole(session, partnerToken), "partner");
  assert.equal(resolveSessionRole(session, "wrong-token"), null);
  assert.equal(timingSafeEqualHex(session.creator_token_hash, session.creator_token_hash), true);
  assert.equal(timingSafeEqualHex(session.creator_token_hash, session.partner_token_hash), false);
});

test("security: signed media tokens verify and reject tampering", () => {
  const tok = signMediaToken({ sessionId: "s1", kind: "photo", storagePath: "a/b.png" }, 60);
  const decoded = verifyMediaToken(tok);
  assert.equal(decoded.sessionId, "s1");
  assert.equal(decoded.kind, "photo");

  const tampered = `${tok.slice(0, -2)}xx`;
  assert.equal(verifyMediaToken(tampered), null);

  const expired = signMediaToken({ sessionId: "s1" }, -10);
  assert.equal(verifyMediaToken(expired), null);
});

test("security: magic bytes detect valid images and audio and reject invalid buffers", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const webp = Buffer.from("RIFF1234WEBP");
  const bad = Buffer.from("NOT_AN_IMAGE_DATA");

  assert.equal(detectImageMime(png), "image/png");
  assert.equal(detectImageMime(jpg), "image/jpeg");
  assert.equal(detectImageMime(webp), "image/webp");
  assert.equal(detectImageMime(bad), null);

  const m4a = fs.readFileSync(assertFixedSoundtrackFile());
  assert.equal(detectAudioMime(m4a, "download.m4a"), "audio/mp4");
  assert.equal(detectAudioMime(bad, "evil.exe"), null);
});

test("security: rate limiter enforces limit", () => {
  const key = `test-rate-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 10_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 10_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 10_000).allowed, false);
});

test("image-utils: computeCoverCropRect centers and zooms accurately", () => {
  const r1 = computeCoverCropRect(1000, 1000, 500, 400, 0.5, 0.5, 1);
  assert.equal(r1.drawW, 500);
  assert.equal(r1.drawH, 500);
  assert.equal(r1.drawX, 0);
  assert.equal(r1.drawY, -50);

  const rZoom = computeCoverCropRect(1000, 1000, 500, 400, 0.5, 0.5, 2);
  assert.equal(rZoom.drawW, 1000);
  assert.equal(rZoom.drawH, 1000);
  assert.equal(rZoom.drawX, -250);
  assert.equal(rZoom.drawY, -300);
});

test("store: full collaborative lifecycle, fixed soundtrack, and cleanup", async () => {
  const id = `test_${generateSessionId()}`;
  const creatorToken = generateSecretToken();
  const partnerToken = generateSecretToken();
  const expiresAt = new Date(Date.now() + 86_400_000).toISOString();

  const created = await sqliteStore.createSession({
    id,
    creatorTokenHash: hashToken(creatorToken),
    partnerTokenHash: hashToken(partnerToken),
    expiresAt,
  });
  assert.equal(created.status, "created");

  const song = await sqliteStore.setSong({
    id: `sg_${id}`,
    sessionId: id,
    title: FIXED_SOUNDTRACK.title,
    artist: FIXED_SOUNDTRACK.artist,
    sourceType: "builtin",
    licensedSourceReference: FIXED_SOUNDTRACK.id,
    duration: FIXED_SOUNDTRACK.duration,
  });
  assert.equal(song.title, "Last Christmas");

  const samplePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  for (let pose = 1; pose <= 4; pose++) {
    await sqliteStore.upsertPhoto({
      id: `ph_c_${pose}_${id}`,
      sessionId: id,
      ownerRole: "creator",
      poseNumber: pose,
      storagePath: path.posix.join("sessions", id, `creator_pose_${pose}.png`),
      originalFilename: `pose_${pose}.png`,
      mimeType: "image/png",
      buffer: samplePng,
    });
  }

  let photos = await sqliteStore.listPhotos(id);
  assert.equal(photos.length, 4);
  assert.equal(computeSessionStatus(photos, song, "created"), "waiting_for_partner");

  for (let pose = 1; pose <= 4; pose++) {
    await sqliteStore.upsertPhoto({
      id: `ph_p_${pose}_${id}`,
      sessionId: id,
      ownerRole: "partner",
      poseNumber: pose,
      storagePath: path.posix.join("sessions", id, `partner_pose_${pose}.png`),
      originalFilename: `partner_${pose}.png`,
      mimeType: "image/png",
      buffer: samplePng,
    });
  }

  photos = await sqliteStore.listPhotos(id);
  assert.equal(photos.length, 8);
  assert.equal(computeSessionStatus(photos, song, "waiting_for_partner"), "completed");

  await sqliteStore.deleteSession(id);
  assert.equal(await sqliteStore.getSession(id), null);
  const sessionFolder = path.join(process.cwd(), ".data", "storage", "sessions", id);
  assert.equal(fs.existsSync(sessionFolder), false);
});
