"use client";

let pendingStream = null;

export function setPendingCameraStream(stream) {
  if (pendingStream && pendingStream !== stream) {
    stopMediaStream(pendingStream);
  }
  pendingStream = stream;
}

export function consumePendingCameraStream() {
  const s = pendingStream;
  pendingStream = null;
  return s;
}

export function stopMediaStream(stream) {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    // ignore cleanup errors
  }
}

export async function requestCameraStream(facingMode = "user") {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    const err = new Error("Camera access is not supported in this browser.");
    err.code = "NOT_SUPPORTED";
    throw err;
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 1024 },
      },
      audio: false,
    });
  } catch (err) {
    // Fallback if exact/ideal constraint fails on older cameras
    if (err?.name === "OverconstrainedError") {
      return await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

export function formatCameraError(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was denied. Please allow camera access in your browser settings and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was detected on this device. Please connect or enable a camera and try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your camera is currently in use by another app. Close the other app and try again.";
  }
  if (err?.code === "NOT_SUPPORTED") {
    return "Camera access requires a modern browser over HTTPS or localhost.";
  }
  return err?.message || "Unable to access your camera. Please check browser permissions.";
}
