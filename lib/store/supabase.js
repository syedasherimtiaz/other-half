import { createClient } from "@supabase/supabase-js";

const BUCKET = "booth-media";

function getClient() {
  if (!globalThis.__otherHalfSupabaseAdmin) {
    globalThis.__otherHalfSupabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } }
    );
  }
  return globalThis.__otherHalfSupabaseAdmin;
}

async function ensurePrivateBucket(sb) {
  if (globalThis.__otherHalfBucketReady) return;
  try {
    const { data } = await sb.storage.getBucket(BUCKET);
    if (!data) {
      await sb.storage.createBucket(BUCKET, { public: false });
    }
    globalThis.__otherHalfBucketReady = true;
  } catch {
    // Ignore if bucket already exists or role lacks bucket-create privilege
  }
}

export const supabaseStore = {
  async createSession({ id, creatorTokenHash, partnerTokenHash, expiresAt }) {
    const sb = getClient();
    const { data, error } = await sb
      .from("photo_booth_sessions")
      .insert({
        id,
        creator_token_hash: creatorTokenHash,
        partner_token_hash: partnerTokenHash,
        status: "created",
        strip_filter: "bw",
        expires_at: expiresAt,
      })
      .select()
      .single();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data;
  },

  async getSession(id) {
    const sb = getClient();
    const { data, error } = await sb
      .from("photo_booth_sessions")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    if (!data) return null;
    if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
      await this.deleteSession(id);
      return null;
    }
    return data;
  },

  async updateSession(id, patch) {
    const sb = getClient();
    const { data, error } = await sb
      .from("photo_booth_sessions")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data;
  },

  async deleteSession(id) {
    const sb = getClient();
    const { data: photos } = await sb
      .from("photos")
      .select("storage_path")
      .eq("session_id", id);
    const { data: songs } = await sb
      .from("songs")
      .select("storage_path")
      .eq("session_id", id);

    const paths = [...(photos || []), ...(songs || [])]
      .map((x) => x.storage_path)
      .filter(Boolean);
    if (paths.length > 0) {
      await sb.storage.from(BUCKET).remove(paths);
    }
    await sb.from("photo_booth_sessions").delete().eq("id", id);
    return true;
  },

  async listPhotos(sessionId) {
    const sb = getClient();
    const { data, error } = await sb
      .from("photos")
      .select("*")
      .eq("session_id", sessionId)
      .order("owner_role", { ascending: true })
      .order("pose_number", { ascending: true });
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data || [];
  },

  async getPhoto(sessionId, ownerRole, poseNumber) {
    const sb = getClient();
    const { data, error } = await sb
      .from("photos")
      .select("*")
      .eq("session_id", sessionId)
      .eq("owner_role", ownerRole)
      .eq("pose_number", poseNumber)
      .maybeSingle();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data;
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
    const sb = getClient();
    await ensurePrivateBucket(sb);
    const existing = await this.getPhoto(sessionId, ownerRole, poseNumber);
    const { error: uploadErr } = await sb.storage
      .from(BUCKET)
      .upload(storagePath, buffer, { contentType: mimeType, upsert: true });
    if (uploadErr) throw uploadErr;

    if (existing && existing.storage_path !== storagePath) {
      await sb.storage.from(BUCKET).remove([existing.storage_path]);
    }

    const { data, error } = await sb
      .from("photos")
      .upsert(
        {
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
          updated_at: new Date().toISOString(),
        },
        { onConflict: "session_id,owner_role,pose_number" }
      )
      .select()
      .single();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data;
  },

  async updatePhotoCrop(sessionId, ownerRole, poseNumber, { cropX, cropY, cropZoom }) {
    const sb = getClient();
    const { data, error } = await sb
      .from("photos")
      .update({
        crop_x: cropX,
        crop_y: cropY,
        crop_zoom: cropZoom,
        updated_at: new Date().toISOString(),
      })
      .eq("session_id", sessionId)
      .eq("owner_role", ownerRole)
      .eq("pose_number", poseNumber)
      .select()
      .single();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data;
  },

  async deletePhoto(sessionId, ownerRole, poseNumber) {
    const sb = getClient();
    const existing = await this.getPhoto(sessionId, ownerRole, poseNumber);
    if (!existing) return false;
    await sb.storage.from(BUCKET).remove([existing.storage_path]);
    await sb
      .from("photos")
      .delete()
      .eq("session_id", sessionId)
      .eq("owner_role", ownerRole)
      .eq("pose_number", poseNumber);
    return true;
  },

  async getSong(sessionId) {
    const sb = getClient();
    const { data, error } = await sb
      .from("songs")
      .select("*")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }
    return data;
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
    const sb = getClient();
    const prev = await this.getSong(sessionId);

    if (buffer && storagePath) {
      const { error: uploadErr } = await sb.storage
        .from(BUCKET)
        .upload(storagePath, buffer, {
          contentType: mimeType || "audio/mpeg",
          upsert: true,
        });
      if (uploadErr) throw uploadErr;
    }

    if (prev?.storage_path && prev.storage_path !== storagePath) {
      await sb.storage.from(BUCKET).remove([prev.storage_path]);
    }

    await sb.from("songs").delete().eq("session_id", sessionId);

    const { data, error } = await sb
      .from("songs")
      .insert({
        id,
        session_id: sessionId,
        title,
        artist,
        source_type: sourceType,
        storage_path: storagePath,
        licensed_source_reference: licensedSourceReference,
        duration,
      })
      .select()
      .single();
    if (error) {
      if (error.code === "PGRST205") {
        throw new Error(
          "Supabase tables are missing. Open Supabase SQL Editor and run supabase/schema.sql, then retry."
        );
      }
      throw error;
    }

    await this.updateSession(sessionId, { song_id: id });
    return data;
  },

  async readMediaBuffer(storagePath) {
    const sb = getClient();
    const { data, error } = await sb.storage.from(BUCKET).download(storagePath);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  },
};
