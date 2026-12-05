"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  consumePendingCameraStream,
  formatCameraError,
  requestCameraStream,
  stopMediaStream,
} from "@/lib/camera-stream";
import { getFilterCss } from "@/lib/image-utils";
import { HeartMark } from "./BrandIcons";

const COUNTDOWN_SECONDS = 3;

/**
 * Captures a 5:4 aspect-ratio frame from a live <video> element into a JPEG File.
 */
async function captureVideoFrameAsFile(video, poseNumber, mirrored) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) {
    throw new Error("Camera frame was not ready yet.");
  }

  const targetAspect = 5 / 4;
  const videoAspect = vw / vh;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoAspect > targetAspect) {
    sw = Math.round(vh * targetAspect);
    sx = Math.round((vw - sw) / 2);
  } else {
    sh = Math.round(vw / targetAspect);
    sy = Math.round((vh - sh) / 2);
  }

  const outW = 1000;
  const outH = 800;
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");

  ctx.save();
  if (mirrored) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  ctx.restore();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92)
  );
  if (!blob) throw new Error("Could not capture camera image.");

  return new File([blob], `pose_${poseNumber}.jpg`, { type: "image/jpeg" });
}

export default function CameraBooth({
  targetPoses = [1, 2, 3, 4],
  existingPhotos = [],
  viewerRole = "creator",
  stripFilter = "bw",
  onCapturePose,
  onComplete,
  onExit,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const cancelledRef = useRef(false);
  const onCapturePoseRef = useRef(onCapturePose);
  const onCompleteRef = useRef(onComplete);
  onCapturePoseRef.current = onCapturePose;
  onCompleteRef.current = onComplete;

  const targetPosesKey = targetPoses.join(",");
  const stableTargetPoses = useMemo(
    () => targetPosesKey.split(",").map((n) => parseInt(n, 10)).filter(Boolean),
    [targetPosesKey]
  );

  const [facingMode, setFacingMode] = useState("user");
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [sequenceIndex, setSequenceIndex] = useState(0);
  const [countdown, setCountdown] = useState(null);
  const [flashActive, setFlashActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Preparing camera...");
  const [savingPose, setSavingPose] = useState(false);
  const [capturedPreviews, setCapturedPreviews] = useState({});

  const currentPose = stableTargetPoses[sequenceIndex] ?? stableTargetPoses[0];
  const isSingleRetake = stableTargetPoses.length === 1;
  const mirrored = facingMode === "user";

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const initCamera = useCallback(
    async (mode = facingMode) => {
      setCameraError("");
      setCameraReady(false);
      setStatusMessage("Requesting camera access...");
      stopCamera();

      try {
        // Use pre-authorized stream from landing page START button if available
        let stream = mode === "user" ? consumePendingCameraStream() : null;
        if (!stream) {
          stream = await requestCameraStream(mode);
        }

        if (cancelledRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setCameraReady(true);
        setStatusMessage("Get ready...");
      } catch (err) {
        if (!cancelledRef.current) {
          setCameraError(formatCameraError(err));
          setCameraReady(false);
        }
      }
    },
    [facingMode, stopCamera]
  );

  // Start camera on mount and always clean up tracks on unmount
  useEffect(() => {
    cancelledRef.current = false;
    initCamera(facingMode);
    return () => {
      cancelledRef.current = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatic 3-2-1 countdown & sequential pose capture loop
  useEffect(() => {
    if (!cameraReady || cameraError) return;
    if (sequenceIndex >= stableTargetPoses.length) return;

    let active = true;
    const poseToCapture = stableTargetPoses[sequenceIndex];

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function runPoseSequence() {
      setStatusMessage(
        isSingleRetake
          ? `Retaking Pose ${poseToCapture} of 4`
          : `Pose ${poseToCapture} of 4`
      );
      await sleep(550);
      if (!active || cancelledRef.current) return;

      for (let sec = COUNTDOWN_SECONDS; sec >= 1; sec--) {
        if (!active || cancelledRef.current) return;
        setCountdown(sec);
        await sleep(1000);
      }

      if (!active || cancelledRef.current) return;
      setCountdown(null);

      // Flash & capture
      setFlashActive(true);
      setTimeout(() => {
        if (!cancelledRef.current) setFlashActive(false);
      }, 360);

      const video = videoRef.current;
      if (!video) return;

      setSavingPose(true);
      setStatusMessage(`Capturing Pose ${poseToCapture}...`);
      try {
        const file = await captureVideoFrameAsFile(video, poseToCapture, mirrored);
        const localUrl = URL.createObjectURL(file);
        setCapturedPreviews((prev) => {
          if (prev[poseToCapture]) URL.revokeObjectURL(prev[poseToCapture]);
          return { ...prev, [poseToCapture]: localUrl };
        });

        await onCapturePoseRef.current?.(poseToCapture, file);
        if (!active || cancelledRef.current) return;

        setSavingPose(false);
        setStatusMessage(`Pose ${poseToCapture} captured ♥`);
        await sleep(750);
        if (!active || cancelledRef.current) return;

        if (sequenceIndex + 1 < stableTargetPoses.length) {
          setSequenceIndex((idx) => idx + 1);
        } else {
          stopCamera();
          onCompleteRef.current?.();
        }
      } catch (err) {
        if (!active || cancelledRef.current) return;
        setSavingPose(false);
        setCameraError(err?.message || "Could not capture photograph. Please try again.");
      }
    }

    runPoseSequence();

    return () => {
      active = false;
    };
  }, [
    cameraReady,
    cameraError,
    sequenceIndex,
    stableTargetPoses,
    isSingleRetake,
    mirrored,
    stopCamera,
  ]);

  // Revoke temporary preview object URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(capturedPreviews).forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
    };
  }, [capturedPreviews]);

  const handleFlipCamera = async () => {
    const next = facingMode === "user" ? "environment" : "user";
    setFacingMode(next);
    await initCamera(next);
  };

  const handleExit = () => {
    cancelledRef.current = true;
    stopCamera();
    onExit?.();
  };

  const handleRestartSequence = () => {
    setCameraError("");
    setCountdown(null);
    setSequenceIndex(0);
    if (!cameraReady) {
      initCamera(facingMode);
    }
  };

  // Build quick 4-slot status strip shown under camera
  const existingMap = new Map(
    existingPhotos
      .filter((p) => p.ownerRole === viewerRole)
      .map((p) => [p.poseNumber, p.url])
  );

  return (
    <div className="w-full space-y-4">
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 animate-pulse rounded-full bg-[#8B2E2E]" />
          <span className="font-mono-label text-[11px] font-bold uppercase tracking-[0.18em] text-[#171615]">
            {isSingleRetake
              ? `Retaking Pose ${currentPose} of 4`
              : `Pose ${Math.min(currentPose, 4)} of 4`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleFlipCamera}
            disabled={savingPose}
            className="rounded-full border border-[#D6CEC3] bg-[#F8F6F0] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#171615] transition hover:border-[#171615] disabled:opacity-50"
          >
            Flip Camera
          </button>
          <button
            type="button"
            onClick={handleExit}
            className="rounded-full border border-[#D6CEC3] bg-[#F8F6F0] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F6A63] transition hover:border-[#171615] hover:text-[#171615]"
          >
            Exit Camera
          </button>
        </div>
      </div>

      {/* Camera Viewfinder Frame */}
      <div className="paper-strip-surface border border-[#D6CEC3] p-2.5 sm:p-3.5">
        <div className="relative aspect-[5/4] w-full overflow-hidden bg-[#111110]">
          {cameraError ? (
            <div className="flex h-full w-full flex-col items-center justify-center p-5 text-center text-[#F8F6F0]">
              <p className="font-display text-2xl font-extrabold uppercase tracking-tight sm:text-3xl">
                Camera Needed
              </p>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#D6CEC3] sm:text-sm">
                {cameraError}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRestartSequence}
                  className="inline-flex items-center gap-2 rounded-full bg-[#F8F6F0] px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#171615] transition hover:bg-white"
                >
                  <span>Try Camera Again</span>
                  <HeartMark className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  className="rounded-full border border-[#F8F6F0]/35 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F8F6F0] transition hover:border-[#F8F6F0]"
                >
                  Back to Strip
                </button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-full w-full object-cover ${mirrored ? "-scale-x-100" : ""}`}
                style={{ filter: getFilterCss(stripFilter) }}
              />

              {/* Subtle viewfinder corner guides */}
              <div className="pointer-events-none absolute inset-3 border border-[#F8F6F0]/20" />

              {/* Top-left pose badge over preview */}
              <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-[#111110]/65 px-3 py-1 backdrop-blur-[2px]">
                <span className="font-mono-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#F8F6F0]">
                  {isSingleRetake
                    ? `Pose ${currentPose} of 4`
                    : `${sequenceIndex + 1} of ${stableTargetPoses.length}`}
                </span>
              </div>

              {/* Loading state before stream starts */}
              {!cameraReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#111110]/85 px-4 text-center">
                  <p className="font-mono-label text-xs uppercase tracking-[0.2em] text-[#F8F6F0]">
                    {statusMessage}
                  </p>
                </div>
              )}

              {/* Prominent 3 - 2 - 1 Countdown Overlay */}
              <AnimatePresence mode="wait">
                {countdown !== null && (
                  <motion.div
                    key={`cd-${sequenceIndex}-${countdown}`}
                    initial={{ opacity: 0, scale: 0.65 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.25 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#111110]/45 backdrop-blur-[2px] sm:h-32 sm:w-32">
                      <span className="font-display text-7xl font-extrabold leading-none text-[#F8F6F0] drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)] sm:text-8xl">
                        {countdown}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Subtle capture flash overlay */}
              <AnimatePresence>
                {flashActive && (
                  <motion.div
                    initial={{ opacity: 0.92 }}
                    animate={{ opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.35, ease: "easeOut" }}
                    className="pointer-events-none absolute inset-0 bg-[#F8F6F0]"
                  />
                )}
              </AnimatePresence>
            </>
          )}
        </div>

        {/* Status footer + 4-pose thumbnail progress */}
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-label text-[10px] uppercase tracking-[0.18em] text-[#6F6A63]">
              {statusMessage}
            </span>
            {!isSingleRetake && cameraReady && (
              <button
                type="button"
                onClick={handleRestartSequence}
                disabled={savingPose}
                className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6F6A63] underline underline-offset-4 hover:text-[#171615]"
              >
                Restart
              </button>
            )}
          </div>

          {/* 4-Pose live thumbnail tracker (great on mobile where full strip is below) */}
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((pose) => {
              const thumbUrl = capturedPreviews[pose] || existingMap.get(pose);
              const isCurrent =
                stableTargetPoses[sequenceIndex] === pose && cameraReady && !cameraError;
              return (
                <div
                  key={pose}
                  className={`relative aspect-[5/4] overflow-hidden bg-[#111110] ${
                    isCurrent ? "ring-2 ring-[#171615] ring-offset-1 ring-offset-[#F8F6F0]" : ""
                  }`}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={`Pose ${pose} preview`}
                      className="h-full w-full object-cover"
                      style={{ filter: getFilterCss(stripFilter) }}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="font-mono-label text-[9px] text-[#F8F6F0]/45">
                        0{pose}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
