export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;

export function validateClientImageFile(file) {
  if (!file) return "Please select an image file.";
  const ext = (file.name || "").toLowerCase();
  const validExt =
    ext.endsWith(".jpg") ||
    ext.endsWith(".jpeg") ||
    ext.endsWith(".png") ||
    ext.endsWith(".webp");
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type) && !validExt) {
    return "Please choose a JPG, PNG, or WebP image.";
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return "Image must be 10 MB or smaller.";
  }
  return null;
}

/**
 * Optimizes an uploaded photo on the client before sending:
 * - Decodes with EXIF orientation respected via createImageBitmap
 * - Caps longest dimension at 1600px while preserving aspect ratio
 * - Outputs a clean JPEG or PNG blob
 */
export async function optimizeImageFile(file, maxDimension = 1600) {
  const error = validateClientImageFile(file);
  if (error) throw new Error(error);

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    bitmap = await createImageBitmap(file);
  }

  try {
    const { width, height } = bitmap;
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const outputMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, outputMime, outputMime === "image/jpeg" ? 0.91 : undefined)
    );
    if (!blob) return file;

    const ext = outputMime === "image/png" ? ".png" : ".jpg";
    const base = (file.name || "pose").replace(/\.[^.]+$/, "");
    return new File([blob], `${base}${ext}`, { type: outputMime });
  } finally {
    bitmap.close();
  }
}

export function getFilterCss(stripFilter) {
  if (stripFilter === "bw") {
    return "grayscale(100%) contrast(1.07) brightness(1.01)";
  }
  if (stripFilter === "warm") {
    return "sepia(22%) contrast(1.04) saturate(0.88) brightness(1.01)";
  }
  return "none";
}

/**
 * Computes object-cover + pan/zoom draw rectangle for a source image inside a target box.
 * Shared between DOM preview math and Canvas exporter so exports match preview accurately.
 */
export function computeCoverCropRect(imgW, imgH, boxW, boxH, cropX = 0.5, cropY = 0.5, cropZoom = 1.0) {
  const imgAspect = imgW / imgH;
  const boxAspect = boxW / boxH;

  let baseW;
  let baseH;
  if (imgAspect > boxAspect) {
    baseH = boxH;
    baseW = boxH * imgAspect;
  } else {
    baseW = boxW;
    baseH = boxW / imgAspect;
  }

  const zoom = Math.max(1, Math.min(4, cropZoom || 1));
  const drawW = baseW * zoom;
  const drawH = baseH * zoom;

  const maxOffsetX = Math.max(0, drawW - boxW);
  const maxOffsetY = Math.max(0, drawH - boxH);

  const clampedX = Math.max(0, Math.min(1, cropX ?? 0.5));
  const clampedY = Math.max(0, Math.min(1, cropY ?? 0.5));

  const drawX = maxOffsetX === 0 ? 0 : -maxOffsetX * clampedX;
  const drawY = maxOffsetY === 0 ? 0 : -maxOffsetY * clampedY;

  return { drawX, drawY, drawW, drawH };
}
