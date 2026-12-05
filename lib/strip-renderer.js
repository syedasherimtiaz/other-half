import { computeCoverCropRect, getFilterCss } from "./image-utils";

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

function drawScallopedStripClip(ctx, x, y, width, height, scallopRadius = 11) {
  const step = scallopRadius * 2.2;
  const count = Math.floor(width / step);
  const actualStep = width / count;
  const r = actualStep * 0.36;

  ctx.beginPath();
  ctx.moveTo(x, y);

  // Top scalloped edge (inward semi-circular notches)
  for (let i = 0; i < count; i++) {
    const cx = x + (i + 0.5) * actualStep;
    ctx.lineTo(cx - r, y);
    ctx.arc(cx, y, r, Math.PI, 0, true);
    ctx.lineTo(x + (i + 1) * actualStep, y);
  }

  // Right edge
  ctx.lineTo(x + width, y + height);

  // Bottom scalloped edge
  for (let i = count - 1; i >= 0; i--) {
    const cx = x + (i + 0.5) * actualStep;
    ctx.lineTo(cx + r, y + height);
    ctx.arc(cx, y + height, r, 0, Math.PI, true);
    ctx.lineTo(x + i * actualStep, y + height);
  }

  // Left edge
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, size, fillStyle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  const s = size / 2;
  ctx.moveTo(0, s * 0.72);
  ctx.bezierCurveTo(-s * 1.15, -s * 0.05, -s * 0.95, -s * 0.98, 0, -s * 0.38);
  ctx.bezierCurveTo(s * 0.95, -s * 0.98, s * 1.15, -s * 0.05, 0, s * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFourPointStar(ctx, cx, cy, radius, fillStyle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  const inner = radius * 0.28;
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const rad = i % 2 === 0 ? radius : inner;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the complete 4-pose x 2-half photo strip onto a high-resolution HTML5 Canvas.
 * @param {object} session - Session object from /api/sessions/[id]
 * @param {object} options
 * @param {boolean} options.includeBackdrop - When true (JPG), fills outer canvas with #EFE9E1; PNG keeps transparent outer scalloped silhouette
 * @param {number} options.scale - 1 = 1040x2460 base high-res
 */
export async function renderPhotoStripCanvas(session, { includeBackdrop = false, scale = 1 } = {}) {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const width = Math.round(1040 * scale);
  const padX = Math.round(52 * scale);
  const padTop = Math.round(68 * scale);
  const rowGap = Math.round(20 * scale);
  const colGap = Math.round(8 * scale);
  const slotW = Math.round((width - padX * 2 - colGap) / 2);
  const slotH = Math.round(slotW * 0.82); // 5:4.1 classic booth half proportion
  const footerH = Math.round(190 * scale);
  const height = padTop + 4 * slotH + 3 * rowGap + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (includeBackdrop) {
    ctx.fillStyle = "#EFE9E1";
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  // Soft paper drop shadow when backdrop is included
  ctx.save();
  if (includeBackdrop) {
    ctx.shadowColor = "rgba(23, 22, 21, 0.12)";
    ctx.shadowBlur = 28 * scale;
    ctx.shadowOffsetY = 10 * scale;
  }
  const margin = includeBackdrop ? Math.round(18 * scale) : 0;
  drawScallopedStripClip(
    ctx,
    margin,
    margin,
    width - margin * 2,
    height - margin * 2,
    13 * scale
  );
  ctx.fillStyle = "#F8F6F0";
  ctx.fill();
  ctx.restore();

  // Clip everything inside the scalloped paper frame
  ctx.save();
  drawScallopedStripClip(
    ctx,
    margin,
    margin,
    width - margin * 2,
    height - margin * 2,
    13 * scale
  );
  ctx.clip();

  // Subtle vintage paper grain
  ctx.fillStyle = "rgba(23, 22, 21, 0.018)";
  for (let i = 0; i < 1400; i++) {
    const gx = ((i * 7919) % 997) / 997 * width;
    const gy = ((i * 6271) % 991) / 991 * height;
    ctx.fillRect(gx, gy, 1.5 * scale, 1.5 * scale);
  }

  // Load all photos in parallel
  const photoMap = new Map();
  await Promise.all(
    (session.photos || []).map(async (photo) => {
      try {
        const img = await loadImage(photo.url);
        photoMap.set(`${photo.ownerRole}:${photo.poseNumber}`, { photo, img });
      } catch {
        // skip failed load gracefully
      }
    })
  );

  const filterCss = getFilterCss(session.stripFilter);
  const roles = ["creator", "partner"];

  for (let pose = 1; pose <= 4; pose++) {
    const rowY = padTop + (pose - 1) * (slotH + rowGap);

    for (let col = 0; col < 2; col++) {
      const role = roles[col];
      const slotX = padX + col * (slotW + colGap);
      const entry = photoMap.get(`${role}:${pose}`);

      ctx.save();
      ctx.beginPath();
      ctx.rect(slotX, rowY, slotW, slotH);
      ctx.clip();

      if (entry) {
        const { photo, img } = entry;
        const { drawX, drawY, drawW, drawH } = computeCoverCropRect(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          slotW,
          slotH,
          photo.cropX,
          photo.cropY,
          photo.cropZoom
        );
        ctx.filter = filterCss;
        ctx.drawImage(img, slotX + drawX, rowY + drawY, drawW, drawH);
        ctx.filter = "none";
      } else {
        ctx.fillStyle = "#111110";
        ctx.fillRect(slotX, rowY, slotW, slotH);
      }

      ctx.restore();
    }
  }

  // Thin central divider line across all 4 rows
  const dividerX = width / 2;
  const gridTop = padTop;
  const gridBottom = padTop + 4 * slotH + 3 * rowGap;
  ctx.strokeStyle = "rgba(23, 22, 21, 0.22)";
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.beginPath();
  ctx.moveTo(dividerX, gridTop - 8 * scale);
  ctx.lineTo(dividerX, gridBottom + 8 * scale);
  ctx.stroke();

  // Subtle heart badge centered on the divider between pose 2 & 3
  const centerY = padTop + 2 * slotH + 1.5 * rowGap;
  ctx.fillStyle = "#F8F6F0";
  ctx.beginPath();
  ctx.arc(dividerX, centerY, 20 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(23, 22, 21, 0.16)";
  ctx.lineWidth = 1.5 * scale;
  ctx.stroke();
  drawHeart(ctx, dividerX, centerY + 1 * scale, 18 * scale, "#171615");

  // Editorial footer stamp
  const rootStyle =
    typeof document !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
  const displayFont =
    rootStyle?.getPropertyValue("--font-display")?.trim() ||
    '"Barlow Condensed", "Arial Narrow", sans-serif';
  const monoFont =
    rootStyle?.getPropertyValue("--font-mono")?.trim() ||
    '"Space Mono", monospace';

  const footerCenterY = gridBottom + Math.round(78 * scale);
  ctx.fillStyle = "#171615";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${Math.round(36 * scale)}px ${displayFont}`;
  ctx.fillText("OTHER HALF", dividerX - 10 * scale, footerCenterY);
  drawFourPointStar(ctx, dividerX + 82 * scale, footerCenterY - 2 * scale, 9 * scale, "#171615");

  ctx.fillStyle = "#6F6A63";
  ctx.font = `400 ${Math.round(16 * scale)}px ${monoFont}`;
  const subLabel = session.song
    ? `4 POSES  ·  ${session.song.title.toUpperCase()}  ·  2 OF USS`
    : "4 POSES  ·  1 SONG  ·  2 OF USS";
  ctx.fillText(subLabel, dividerX, footerCenterY + Math.round(36 * scale));

  const dateText = new Date(session.createdAt || Date.now()).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).toUpperCase();
  ctx.font = `400 ${Math.round(13 * scale)}px ${monoFont}`;
  ctx.fillStyle = "#8B857C";
  ctx.fillText(dateText, dividerX, footerCenterY + Math.round(64 * scale));

  ctx.restore();
  return canvas;
}

export async function downloadStripImage(session, format = "png") {
  const isJpg = format === "jpg" || format === "jpeg";
  const canvas = await renderPhotoStripCanvas(session, {
    includeBackdrop: isJpg,
    scale: 1,
  });

  const mime = isJpg ? "image/jpeg" : "image/png";
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, mime, isJpg ? 0.95 : undefined)
  );
  if (!blob) throw new Error("Failed to encode image.");

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `other-half-${session.id}.${isJpg ? "jpg" : "png"}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Exports MP4 with music via server FFmpeg first, falling back to browser MediaRecorder if FFmpeg is unavailable.
 */
export async function exportStripMp4(session, authToken, onProgress = () => {}) {
  onProgress("Rendering high-resolution strip...");
  const canvas = await renderPhotoStripCanvas(session, {
    includeBackdrop: false,
    scale: 1,
  });

  const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!pngBlob) throw new Error("Could not render strip frame.");

  onProgress("Composing MP4 with your song...");
  const formData = new FormData();
  formData.append("stripImage", pngBlob, "strip.png");

  const headers = {};
  if (authToken) headers["X-Booth-Token"] = authToken;

  const res = await fetch(`/api/sessions/${encodeURIComponent(session.id)}/export-mp4`, {
    method: "POST",
    headers,
    body: formData,
  });

  if (res.ok) {
    const videoBlob = await res.blob();
    const url = URL.createObjectURL(videoBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `other-half-${session.id}.mp4`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { method: "ffmpeg" };
  }

  let errData = {};
  try {
    errData = await res.json();
  } catch {
    // ignore
  }

  if (res.status !== 501 || errData.code !== "FFMPEG_UNAVAILABLE") {
    throw new Error(errData.error || "Failed to export MP4.");
  }

  // Browser MediaRecorder fallback when server FFmpeg is unavailable
  return browserFallbackVideoExport(session, canvas, onProgress);
}

async function browserFallbackVideoExport(session, stripCanvas, onProgress) {
  if (typeof MediaRecorder === "undefined" || !session.song?.url) {
    throw new Error("MP4 export requires FFmpeg on the server or MediaRecorder in browser.");
  }

  onProgress("Recording video with Web Audio in browser...");
  const videoCanvas = document.createElement("canvas");
  videoCanvas.width = 720;
  videoCanvas.height = 1280;
  const ctx = videoCanvas.getContext("2d");

  const drawFrame = () => {
    ctx.fillStyle = "#EFE9E1";
    ctx.fillRect(0, 0, videoCanvas.width, videoCanvas.height);
    const maxH = 1160;
    const drawH = maxH;
    const drawW = (stripCanvas.width / stripCanvas.height) * drawH;
    ctx.drawImage(
      stripCanvas,
      (videoCanvas.width - drawW) / 2,
      (videoCanvas.height - drawH) / 2,
      drawW,
      drawH
    );
  };
  drawFrame();

  const audio = new Audio(session.song.url);
  audio.crossOrigin = "anonymous";

  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const source = audioCtx.createMediaElementSource(audio);
  const dest = audioCtx.createMediaStreamDestination();
  source.connect(dest);

  const canvasStream = videoCanvas.captureStream(12);
  const combined = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported("video/mp4")
    ? "video/mp4"
    : "video/webm;codecs=vp8,opus";

  const recorder = new MediaRecorder(combined, { mimeType });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const interval = setInterval(drawFrame, 100);

  return new Promise((resolve, reject) => {
    recorder.onstop = () => {
      clearInterval(interval);
      audioCtx.close().catch(() => {});
      const blob = new Blob(chunks, { type: mimeType });
      const ext = mimeType.includes("mp4") ? "mp4" : "webm";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `other-half-${session.id}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve({ method: "browser" });
    };
    recorder.onerror = (err) => {
      clearInterval(interval);
      reject(err);
    };

    audio.onended = () => {
      if (recorder.state === "recording") recorder.stop();
    };

    recorder.start(500);
    audio.play().catch((err) => {
      clearInterval(interval);
      recorder.stop();
      reject(err);
    });

    const maxMs = Math.min((session.song.duration || 36) * 1000, 36000);
    setTimeout(() => {
      audio.pause();
      if (recorder.state === "recording") recorder.stop();
    }, maxMs);
  });
}
