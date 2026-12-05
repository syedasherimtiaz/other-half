import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

function resolveDataDir() {
  if (globalThis.__otherHalfDataDir) {
    return globalThis.__otherHalfDataDir;
  }
  const localDir = path.join(process.cwd(), ".data");
  try {
    fs.mkdirSync(localDir, { recursive: true });
    const probe = path.join(localDir, ".write-test");
    fs.writeFileSync(probe, "1");
    fs.unlinkSync(probe);
    globalThis.__otherHalfDataDir = localDir;
    return localDir;
  } catch {
    // Read-only filesystem (e.g. Vercel /var/task) -> use writable temp dir
    const tmpDir = path.join(os.tmpdir(), "other-half-data");
    fs.mkdirSync(tmpDir, { recursive: true });
    globalThis.__otherHalfDataDir = tmpDir;
    return tmpDir;
  }
}

function getStorageDir() {
  const dir = path.join(resolveDataDir(), "storage");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function tryLoadSqliteModule() {
  if (globalThis.__otherHalfSqliteMod !== undefined) {
    return globalThis.__otherHalfSqliteMod;
  }
  try {
    const mod = require("node:sqlite");
    globalThis.__otherHalfSqliteMod = mod?.DatabaseSync ? mod : null;
  } catch {
    globalThis.__otherHalfSqliteMod = null;
  }
  return globalThis.__otherHalfSqliteMod;
}

function getSqliteDb() {
  if (globalThis.__otherHalfSqliteDb) {
    return globalThis.__otherHalfSqliteDb;
  }
  const sqlite = tryLoadSqliteModule();
  if (!sqlite) return null;

  const dbPath = path.join(resolveDataDir(), "other-half.db");
  const db = new sqlite.DatabaseSync(dbPath);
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

// Pure-JS JSON fallback when node:sqlite is unavailable (e.g. Vercel Node 20/22)
function getJsonStatePath() {
  return path.join(resolveDataDir(), "state.json");
}

function readJsonState() {
  const file = getJsonStatePath();
  if (!fs.existsSync(file)) {
    return { sessions: {}, photos: [], songs: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return { sessions: {}, photos: [], songs: [] };
  }
}

function writeJsonState(state) {
  const file = getJsonStatePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state));
}

function safeStoragePath(storagePath) {
  const storageDir = getStorageDir();
  const normalized = path.normalize(storagePath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(storageDir, normalized);
  if (!fullPath.startsWith(storageDir)) {
    throw new Error("Invalid storage path");
  }
  return fullPath;
}

export const sqliteStore = {
  async createSession({ id, creatorTokenHash, partnerTokenHash, expiresAt }) {
    const db = getSqliteDb();
    const now = new Date().toISOString();

    if (db) {
      db.prepare(
        `INSERT INTO photo_booth_sessions
         (id, creator_token_hash, partner_token_hash, status, strip_filter, created_at, updated_at, expires_at)
         VALUES (?, ?, ?, 'created', 'bw', ?, ?, ?)`
      ).run(id, creatorTokenHash, partnerTokenHash, now, now, expiresAt);
      return this.getSession(id);
    }

    const state = readJsonState();
    state.sessions[id] = {
      id,
      creator_token_hash: creatorTokenHash,
      partner_token_hash: partnerTokenHash,
      status: "created",
      song_id: null,
      strip_filter: "bw",
      created_at: now,
      updated_at: now,
      expires_at: expiresAt,
    };
    writeJsonState(state);
    return { ...state.sessions[id] };
  },

  async getSession(id) {
    const db = getSqliteDb();
    let row;
    if (db) {
      row = db.prepare(`SELECT * FROM photo_booth_sessions WHERE id = ?`).get(id);
    } else {
      const state = readJsonState();
      row = state.sessions[id] || null;
    }

    if (!row) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      await this.deleteSession(id);
      return null;
    }
    return { ...row };
  },

  async updateSession(id, patch) {
    const db = getSqliteDb();
    const allowed = ["status", "song_id", "strip_filter"];
    const now = new Date().toISOString();

    if (db) {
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
      values.push(now, id);
      db.prepare(
        `UPDATE photo_booth_sessions SET ${updates.join(", ")} WHERE id = ?`
      ).run(...values);
      return this.getSession(id);
    }

    const state = readJsonState();
    if (!state.sessions[id]) return null;
    for (const key of allowed) {
      if (key in patch) {
        state.sessions[id][key] = patch[key];
      }
    }
    state.sessions[id].updated_at = now;
    writeJsonState(state);
    return { ...state.sessions[id] };
  },

  async deleteSession(id) {
    const db = getSqliteDb();
    let photos = [];
    let songs = [];

    if (db) {
      photos = db
        .prepare(`SELECT storage_path FROM photos WHERE session_id = ?`)
        .all(id);
      songs = db
        .prepare(`SELECT storage_path FROM songs WHERE session_id = ?`)
        .all(id);
    } else {
      const state = readJsonState();
      photos = state.photos.filter((p) => p.session_id === id);
      songs = state.songs.filter((s) => s.session_id === id);
      delete state.sessions[id];
      state.photos = state.photos.filter((p) => p.session_id !== id);
      state.songs = state.songs.filter((s) => s.session_id !== id);
      writeJsonState(state);
    }

    for (const item of [...photos, ...songs]) {
      if (item.storage_path) {
        try {
          const full = safeStoragePath(item.storage_path);
          if (fs.existsSync(full)) fs.unlinkSync(full);
        } catch {
          // ignore
        }
      }
    }

    const sessionDir = safeStoragePath(path.join("sessions", id));
    try {
      if (fs.existsSync(sessionDir)) {
        fs.rmSync(sessionDir, { recursive: true, force: true });
      }
    } catch {
      // ignore
    }

    if (db) {
      db.prepare(`DELETE FROM photo_booth_sessions WHERE id = ?`).run(id);
    }
    return true;
  },

  async listPhotos(sessionId) {
    const db = getSqliteDb();
    if (db) {
      return db
        .prepare(
          `SELECT * FROM photos WHERE session_id = ? ORDER BY owner_role ASC, pose_number ASC`
        )
        .all(sessionId)
        .map((r) => ({ ...r }));
    }
    const state = readJsonState();
    return state.photos
      .filter((p) => p.session_id === sessionId)
      .sort((a, b) =>
        a.owner_role.localeCompare(b.owner_role) || a.pose_number - b.pose_number
      )
      .map((r) => ({ ...r }));
  },

  async getPhoto(sessionId, ownerRole, poseNumber) {
    const db = getSqliteDb();
    if (db) {
      const row = db
        .prepare(
          `SELECT * FROM photos WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
        )
        .get(sessionId, ownerRole, poseNumber);
      return row ? { ...row } : null;
    }
    const state = readJsonState();
    const row = state.photos.find(
      (p) =>
        p.session_id === sessionId &&
        p.owner_role === ownerRole &&
        p.pose_number === poseNumber
    );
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
    const db = getSqliteDb();
    const existing = await this.getPhoto(sessionId, ownerRole, poseNumber);

    const fullPath = safeStoragePath(storagePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);

    if (existing && existing.storage_path !== storagePath) {
      try {
        const oldPath = safeStoragePath(existing.storage_path);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch {
        // ignore
      }
    }

    const now = new Date().toISOString();
    if (db) {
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
    }

    const state = readJsonState();
    const idx = state.photos.findIndex(
      (p) =>
        p.session_id === sessionId &&
        p.owner_role === ownerRole &&
        p.pose_number === poseNumber
    );
    const record = {
      id,
      session_id: sessionId,
      owner_role: ownerRole,
      pose_number: poseNumber,
      storage_path: storagePath,
      original_filename: originalFilename,
      mime_type: mimeType,
      crop_x: cropX,
      crop_y: cropY,
      crop_zoom: cropZoom,
      created_at: existing?.created_at || now,
      updated_at: now,
    };
    if (idx >= 0) state.photos[idx] = record;
    else state.photos.push(record);
    writeJsonState(state);
    return { ...record };
  },

  async updatePhotoCrop(sessionId, ownerRole, poseNumber, { cropX, cropY, cropZoom }) {
    const db = getSqliteDb();
    const now = new Date().toISOString();
    if (db) {
      db.prepare(
        `UPDATE photos
         SET crop_x = ?, crop_y = ?, crop_zoom = ?, updated_at = ?
         WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
      ).run(cropX, cropY, cropZoom, now, sessionId, ownerRole, poseNumber);
      return this.getPhoto(sessionId, ownerRole, poseNumber);
    }

    const state = readJsonState();
    const record = state.photos.find(
      (p) =>
        p.session_id === sessionId &&
        p.owner_role === ownerRole &&
        p.pose_number === poseNumber
    );
    if (!record) return null;
    record.crop_x = cropX;
    record.crop_y = cropY;
    record.crop_zoom = cropZoom;
    record.updated_at = now;
    writeJsonState(state);
    return { ...record };
  },

  async deletePhoto(sessionId, ownerRole, poseNumber) {
    const db = getSqliteDb();
    const existing = await this.getPhoto(sessionId, ownerRole, poseNumber);
    if (!existing) return false;
    try {
      const full = safeStoragePath(existing.storage_path);
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch {
      // ignore
    }

    if (db) {
      db.prepare(
        `DELETE FROM photos WHERE session_id = ? AND owner_role = ? AND pose_number = ?`
      ).run(sessionId, ownerRole, poseNumber);
      return true;
    }

    const state = readJsonState();
    state.photos = state.photos.filter(
      (p) =>
        !(
          p.session_id === sessionId &&
          p.owner_role === ownerRole &&
          p.pose_number === poseNumber
        )
    );
    writeJsonState(state);
    return true;
  },

  async getSong(sessionId) {
    const db = getSqliteDb();
    if (db) {
      const row = db
        .prepare(`SELECT * FROM songs WHERE session_id = ? ORDER BY created_at DESC LIMIT 1`)
        .get(sessionId);
      return row ? { ...row } : null;
    }
    const state = readJsonState();
    const matches = state.songs.filter((s) => s.session_id === sessionId);
    return matches.length > 0 ? { ...matches[matches.length - 1] } : null;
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
    const db = getSqliteDb();
    const now = new Date().toISOString();

    if (buffer && storagePath) {
      const fullPath = safeStoragePath(storagePath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, buffer);
    }

    if (db) {
      const prevSongs = db
        .prepare(`SELECT storage_path FROM songs WHERE session_id = ?`)
        .all(sessionId);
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
    }

    const state = readJsonState();
    state.songs = state.songs.filter((s) => s.session_id !== sessionId);
    const record = {
      id,
      session_id: sessionId,
      title,
      artist,
      source_type: sourceType,
      storage_path: storagePath,
      licensed_source_reference: licensedSourceReference,
      duration,
      mime_type: mimeType,
      created_at: now,
    };
    state.songs.push(record);
    writeJsonState(state);
    await this.updateSession(sessionId, { song_id: id });
    return { ...record };
  },

  async readMediaBuffer(storagePath) {
    const full = safeStoragePath(storagePath);
    if (!fs.existsSync(full)) return null;
    return fs.readFileSync(full);
  },
};
