import fs from "node:fs";
import path from "node:path";

export const FIXED_SOUNDTRACK = {
  id: "last-christmas",
  title: "Last Christmas",
  artist: "Fixed Booth Soundtrack",
  duration: 17,
  filename: "download.m4a",
  mimeType: "audio/mp4",
  url: "/api/tracks/last-christmas",
};

export function getFixedSoundtrackPath() {
  return path.join(process.cwd(), "assets", "tracks", FIXED_SOUNDTRACK.filename);
}

/**
 * Verifies that the fixed Last Christmas asset exists and has a valid M4A/MP4 container header.
 * Throws an explicit error if missing or unsupported instead of falling back.
 */
export function assertFixedSoundtrackFile() {
  const filePath = getFixedSoundtrackPath();
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `Soundtrack asset not found at ${filePath}. Expected assets/tracks/${FIXED_SOUNDTRACK.filename}.`
    );
  }

  const fd = fs.openSync(filePath, "r");
  try {
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    if (bytesRead < 8 || header.subarray(4, 8).toString("ascii") !== "ftyp") {
      throw new Error(
        `Unsupported audio format in ${filePath}. Expected a valid M4A (MP4/AAC) file.`
      );
    }
  } finally {
    fs.closeSync(fd);
  }

  return filePath;
}
