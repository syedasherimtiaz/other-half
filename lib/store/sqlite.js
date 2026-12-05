import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "other-half.db");
const STORAGE_DIR = path.join(DATA_DIR, "storage");

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}

function getDb() {
  if (globalThis.__otherHalfSqliteDb) {
    return globalThis.__otherHalfSqliteDb;
  }
  ensureDirs();
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS photo_booth_sessions (
      id TEXT PRIMARY KEY,
      creator_token_hash TEXT NOT NULL,
      partner_token_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'created',
      song_id TEXT,
      strip_filter TEXT NOT NULL DEFAULT 'bw',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS songs (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES photo_booth_sessions(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      source_type TEXT NOT NULL,
      storage_path TEXT,
      licensed_source_reference TEXT,
      duration INTEGER NOT NULL DEFAULT 0,
      mime_type TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES photo_booth_sessions(id) ON DELETE CASCADE,
      owner_role TEXT NOT NULL,
      pose_number INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      crop_x REAL NOT NULL DEFAULT 0.5,
      crop_y REAL NOT NULL DEFAULT 0.5,
      crop_zoom REAL NOT NULL DEFAULT 1.0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (session_id, owner_role, pose_number)
    );
  `);
  globalThis.__otherHalfSqliteDb = db;
  return db;
}

function safeStoragePath(storagePath) {
  const normalized = path.normalize(storagePath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(STORAGE_DIR, normalized);
  if (!fullPath.startsWith(STORAGE_DIR)) {
    throw new Error("Invalid storage path");
  }
  return fullPath;
}

export const sqliteStore = {
  async createSession({ id, creatorTokenHash, partnerTokenHash, expiresAt }) {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO photo_booth_sessions
       (id, creator_token_hash, partner_token_hash, status, strip_filter, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, 'created', 'bw', ?, ?, ?)`
    ).run(id, creatorTokenHash, partnerTokenHash, now, now, expiresAt);

    return this.getSession(id);
  },

  async getSession(id) {
    const db = getDb();
    const row = db
      .prepare(`SELECT * FROM photo_booth_sessions WHERE id = ?`)
      .get(id);
    if (!row) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      await this.deleteSession(id);
      return null;
    }
    return { ...row };
  },

  async updateSession(id, patch) {
    const db = getDb();
    const allowed = ["status", "song_id", "strip_filter"];
    const updates = [];
    const values = [];
    for (const key of allowed) {
      if (key in patch) {
        updates.push(`${key} = ?`);
        values.push(patch[key]);
      }
    }
    if (updates.length === 0) return this.getSession(id);
    updates.push("updated_at = ?");
    values.push(new Date().toISOString());
    values.push(id);
    db.prepare(
      `UPDATE photo_booth_sessions SET ${updates.join(", ")} WHERE id = ?`
    ).run(...values);
    return this.getSession(id);
  },

  async deleteSession(id) {
    const db = getDb();
    const photos = db
      .prepare(`SELECT storage_path FROM photos WHERE session_id = ?`)
      .all(id);
    const songs = db
      .prepare(`SELECT storage_path FROM songs WHERE session_id = ?`)
      .all(id);

    for (const item of [...photos, ...songs]) {
      if (item.storage_path) {
        try {
          const full = safeStoragePath(item.storage_path);
          if (fs.existsSync(full)) fs.unlinkSync(full);
        } catch {
          // ignore cleanup errors
        }
      }
    }

    const sessionDir = safeStoragePath(path.join("sessions", id));
    try {
      if (fs.existsSync(sessionDir)) {
        fs.rmSync(sessionDir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup errors
    }

    db.prepare(`DELETE FROM photo_booth_sessions WHERE id = ?`).run(id);
    return true;
  },

  async listPhotos(sessionId) {
    const db = getDb();
    return db
      .prepare(
        `SELECT * FROM photos WHERE session_id = ? ORDER BY owner_role ASC, pose_number ASC`
      )
      .all(sessionId)
      .map((r) => ({ ...r }));
  },

  async getPhoto(sessionId, ownerRole, poseNumber) {
    const db = getDb();
    const row = db
      .prepare(
        `SELECT * FROM photos WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
      )
      .get(sessionId, ownerRole, poseNumber);
    return row ? { ...row } : null;
  },

  async upsertPhoto({
    id,
    sessionId,
    ownerRole,
    poseNumber,
    storagePath,
    originalFilename,
    mimeType,
    cropX = 0.5,
    cropY = 0.5,
    cropZoom = 1.0,
    buffer,
  }) {
    const db = getDb();
    const existing = await this.getPhoto(sessionId, ownerRole, poseNumber);

    const fullPath = safeStoragePath(storagePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);

    if (existing && existing.storage_path !== storagePath) {
      try {
        const oldPath = safeStoragePath(existing.storage_path);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch {
        // ignore old file cleanup
      }
    }

    const now = new Date().toISOString();
    if (existing) {
      db.prepare(
        `UPDATE photos
         SET id = ?, storage_path = ?, original_filename = ?, mime_type = ?,
             crop_x = ?, crop_y = ?, crop_zoom = ?, updated_at = ?
         WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
      ).run(
        id,
        storagePath,
        originalFilename,
        mimeType,
        cropX,
        cropY,
        cropZoom,
        now,
        sessionId,
        ownerRole,
        poseNumber
      );
    } else {
      db.prepare(
        `INSERT INTO photos
         (id, session_id, owner_role, pose_number, storage_path, original_filename, mime_type, crop_x, crop_y, crop_zoom, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        sessionId,
        ownerRole,
        poseNumber,
        storagePath,
        originalFilename,
        mimeType,
        cropX,
        cropY,
        cropZoom,
        now,
        now
      );
    }

    return this.getPhoto(sessionId, ownerRole, poseNumber);
  },

  async updatePhotoCrop(sessionId, ownerRole, poseNumber, { cropX, cropY, cropZoom }) {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE photos
       SET crop_x = ?, crop_y = ?, crop_zoom = ?, updated_at = ?
       WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
    ).run(cropX, cropY, cropZoom, now, sessionId, ownerRole, poseNumber);
    return this.getPhoto(sessionId, ownerRole, poseNumber);
  },

  async deletePhoto(sessionId, ownerRole, poseNumber) {
    const db = getDb();
    const existing = await this.getPhoto(sessionId, ownerRole, poseNumber);
    if (!existing) return false;
    try {
      const full = safeStoragePath(existing.storage_path);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch {
      // ignore
    }
    db.prepare(
      `DELETE FROM photos WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
    ).run(sessionId, ownerRole, poseNumber);
    return true;
  },

  async getSong(sessionId) {
    const db = getDb();
    const row = db
      .prepare(`SELECT * FROM songs WHERE session_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(sessionId);
    return row ? { ...row } : null;
  },

  async setSong({
    id,
    sessionId,
    title,
    artist,
    sourceType,
    storagePath = null,
    licensedSourceReference = null,
    duration = 0,
    mimeType = null,
    buffer = null,
  }) {
    const db = getDb();
    const prevSongs = db
      .prepare(`SELECT storage_path FROM songs WHERE session_id = ?`)
      .all(sessionId);

    if (buffer && storagePath) {
      const fullPath = safeStoragePath(storagePath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, buffer);
    }

    for (const prev of prevSongs) {
      if (prev.storage_path && prev.storage_path !== storagePath) {
        try {
          const oldPath = safeStoragePath(prev.storage_path);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        } catch {
          // ignore
        }
      }
    }

    db.prepare(`DELETE FROM songs WHERE session_id = ?`).run(sessionId);

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO songs
       (id, session_id, title, artist, source_type, storage_path, licensed_source_reference, duration, mime_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      sessionId,
      title,
      artist,
      sourceType,
      storagePath,
      licensedSourceReference,
      duration,
      mimeType,
      now
    );

    await this.updateSession(sessionId, { song_id: id });
    return this.getSong(sessionId);
  },

  async readMediaBuffer(storagePath) {
    const full = safeStoragePath(storagePath);
    if (!fs.existsSync(full)) return null;
    return fs.readFileSync(full);
  },
};
