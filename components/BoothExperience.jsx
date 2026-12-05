"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { HeartMark, StarMark } from "./BrandIcons";
import CameraBooth from "./CameraBooth";
import CropModal from "./CropModal";
import PhotoStrip from "./PhotoStrip";
import { ExportPanel, ShareBox } from "./ShareExportPanel";
import { useSoundtrack } from "./SoundtrackProvider";

const FILTER_OPTIONS = [
  { id: "bw", label: "B&W Film" },
  { id: "warm", label: "Warm Print" },
  { id: "original", label: "Original" },
];

async function safeParseJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: text && text.length < 180 ? text : `Server error (${res.status})` };
  }
}

export default function BoothExperience({ sessionId }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const soundtrack = useSoundtrack();
  const soundtrackRef = useRef(soundtrack);
  soundtrackRef.current = soundtrack;

  const queryPartnerToken = searchParams.get("p");
  const queryCreatorToken = searchParams.get("c");
  const autoCamParam = searchParams.get("autocam") === "1";

  const [session, setSession] = useState(null);
  const [authToken, setAuthToken] = useState(null);
  const [cachedShareInfo, setCachedShareInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState("");
  const [actionError, setActionError] = useState("");

  // Creator flow step: "poses" | "share" | "complete"
  const [creatorStep, setCreatorStep] = useState("poses");
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [restartingSession, setRestartingSession] = useState(false);

  // Camera booth mode: null (inactive) or array of pose numbers e.g. [1,2,3,4] or [2]
  const [cameraTargetPoses, setCameraTargetPoses] = useState(null);
  const autoCamTriggeredRef = useRef(false);
  const isCameraActiveRef = useRef(false);
  isCameraActiveRef.current = Boolean(cameraTargetPoses && cameraTargetPoses.length > 0);
  const latestSessionKeyRef = useRef("");
  latestSessionKeyRef.current = session
    ? `${session.status}:${session.updatedAt}:${session.photos?.length}:${session.stripFilter}`
    : "";

  // Crop modal state (adjusting framing of captured photo)
  const [cropState, setCropState] = useState(null);
  const [cropSaving, setCropSaving] = useState(false);

  // Live SSE connection indicator
  const [liveConnected, setLiveConnected] = useState(false);

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Resolve token from query param or localStorage
  useEffect(() => {
    let saved = null;
    try {
      const raw = localStorage.getItem(`oh_session_${sessionId}`);
      if (raw) saved = JSON.parse(raw);
    } catch {
      // ignore
    }
    setCachedShareInfo(saved);

    if (queryPartnerToken) {
      setAuthToken(queryPartnerToken);
    } else if (queryCreatorToken) {
      setAuthToken(queryCreatorToken);
      try {
        localStorage.setItem(
          `oh_session_${sessionId}`,
          JSON.stringify({ ...(saved || {}), creatorToken: queryCreatorToken })
        );
      } catch {
        // ignore
      }
    } else if (saved?.creatorToken) {
      setAuthToken(saved.creatorToken);
    }
  }, [sessionId, queryPartnerToken, queryCreatorToken]);

  const fetchSession = useCallback(
    async (tokenOverride = null) => {
      const activeToken = tokenOverride ?? authToken;
      const qs = new URLSearchParams();
      if (queryPartnerToken) qs.set("p", queryPartnerToken);
      else if (queryCreatorToken) qs.set("c", queryCreatorToken);

      const headers = {};
      if (activeToken) headers["X-Booth-Token"] = activeToken;

      const url = `/api/sessions/${encodeURIComponent(sessionId)}${qs.toString() ? `?${qs.toString()}` : ""
        }`;

      const res = await fetch(url, { headers, cache: "no-store" });
      const data = await safeParseJson(res);
      if (!res.ok) {
        throw new Error(data.error || "Unable to open this photo booth.");
      }
      return data.session;
    },
    [sessionId, authToken, queryPartnerToken, queryCreatorToken]
  );

  // Initial load
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setAccessError("");

    fetchSession()
      .then((loaded) => {
        if (cancelled) return;
        setSession(loaded);
        if (loaded.status === "completed") {
          setCreatorStep("complete");
        } else if (loaded.role === "creator") {
          if (loaded.creatorCount === 4) {
            setCreatorStep("share");
          } else {
            setCreatorStep("poses");
          }
        }

        // Auto-launch camera capture when arriving directly from START button
        if (
          autoCamParam &&
          !autoCamTriggeredRef.current &&
          loaded.role === "creator" &&
          loaded.creatorCount < 4
        ) {
          autoCamTriggeredRef.current = true;
          soundtrackRef.current?.ensurePlaying();
          const occupied = new Set(
            loaded.photos
              .filter((p) => p.ownerRole === "creator")
              .map((p) => p.poseNumber)
          );
          const remaining = [1, 2, 3, 4].filter((n) => !occupied.has(n));
          if (remaining.length > 0) {
            setCameraTargetPoses(remaining);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setAccessError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchSession, autoCamParam]);

  // Real-time SSE subscription for collaborative updates
  useEffect(() => {
    if (!session) return;
    const qs = new URLSearchParams();
    if (queryPartnerToken) qs.set("p", queryPartnerToken);
    else if (queryCreatorToken) qs.set("c", queryCreatorToken);
    else if (authToken) {
      qs.set(session.role === "partner" ? "p" : "c", authToken);
    }

    const sseUrl = `/api/sessions/${encodeURIComponent(sessionId)}/events${qs.toString() ? `?${qs.toString()}` : ""
      }`;

    const es = new EventSource(sseUrl);
    es.addEventListener("connected", () => setLiveConnected(true));
    es.addEventListener("session_updated", async () => {
      try {
        const updated = await fetchSession();
        setSession(updated);
        if (updated.status === "completed") {
          setCreatorStep("complete");
        }
      } catch {
        // ignore transient refresh failure
      }
    });
    es.addEventListener("session_deleted", () => {
      setAccessError("This photo booth session was deleted by its creator.");
      setSession(null);
      setCameraTargetPoses(null);
      soundtrackRef.current?.stop();
    });
    es.onerror = () => setLiveConnected(false);

    // Lightweight polling fallback so serverless deployments (e.g. Vercel) also sync across instances
    const pollInterval = setInterval(async () => {
      if (isCameraActiveRef.current) return;
      try {
        const updated = await fetchSession();
        const nextKey = `${updated.status}:${updated.updatedAt}:${updated.photos?.length}:${updated.stripFilter}`;
        if (nextKey !== latestSessionKeyRef.current) {
          setSession(updated);
          if (updated.status === "completed") {
            setCreatorStep("complete");
          }
        }
      } catch {
        // ignore transient poll errors
      }
    }, 4500);

    return () => {
      clearInterval(pollInterval);
      es.close();
      setLiveConnected(false);
    };
  }, [
    session?.id,
    session?.role,
    sessionId,
    authToken,
    queryPartnerToken,
    queryCreatorToken,
    fetchSession,
  ]);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    if (cachedShareInfo?.sharePath) {
      return `${window.location.origin}${cachedShareInfo.sharePath}`;
    }
    if (cachedShareInfo?.partnerToken) {
      return `${window.location.origin}/booth/${sessionId}?p=${encodeURIComponent(
        cachedShareInfo.partnerToken
      )}`;
    }
    return "";
  }, [cachedShareInfo, sessionId]);

  const creatorBackupUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    const tok = cachedShareInfo?.creatorToken || queryCreatorToken;
    if (!tok) return "";
    return `${window.location.origin}/booth/${sessionId}?c=${encodeURIComponent(tok)}`;
  }, [cachedShareInfo, queryCreatorToken, sessionId]);

  // Upload a single camera-captured pose file to the session
  const handleCapturePose = useCallback(
    async (poseNumber, file) => {
      setActionError("");
      setUploadingSlot(poseNumber);
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("poseNumber", String(poseNumber));
        formData.append("cropX", "0.5");
        formData.append("cropY", "0.5");
        formData.append("cropZoom", "1");

        const headers = {};
        if (authToken) headers["X-Booth-Token"] = authToken;

        const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/photos`, {
          method: "POST",
          headers,
          body: formData,
        });
        const data = await safeParseJson(res);
        if (!res.ok) throw new Error(data.error || "Could not save captured photo.");
        setSession(data.session);
        return data.session;
      } finally {
        setUploadingSlot(null);
      }
    },
    [sessionId, authToken]
  );

  // Stop the song automatically as soon as capture finishes or user exits camera
  const handleCameraComplete = useCallback(() => {
    setCameraTargetPoses(null);
    soundtrackRef.current?.stop();
  }, []);

  const handleCameraExit = useCallback(() => {
    setCameraTargetPoses(null);
    soundtrackRef.current?.stop();
  }, []);

  const handleStartFullCapture = () => {
    if (!session) return;
    setActionError("");
    // Start playing Last Christmas from beginning when user clicks Start Camera Booth
    soundtrackRef.current?.startFromBeginning();
    const occupied = new Set(
      session.photos
        .filter((p) => p.ownerRole === session.role)
        .map((p) => p.poseNumber)
    );
    const remaining = [1, 2, 3, 4].filter((n) => !occupied.has(n));
    setCameraTargetPoses(remaining.length > 0 ? remaining : [1, 2, 3, 4]);
  };

  const handleRetakeSinglePose = (poseNumber) => {
    setActionError("");
    soundtrackRef.current?.startFromBeginning();
    setCameraTargetPoses([poseNumber]);
  };

  const handleRestartPhotoSession = async () => {
    if (!session || restartingSession) return;
    setActionError("");
    setRestartingSession(true);
    soundtrackRef.current?.startFromBeginning();
    try {
      const myPhotos = session.photos.filter((p) => p.ownerRole === session.role);
      const headers = {};
      if (authToken) headers["X-Booth-Token"] = authToken;

      let latest = session;
      for (const photo of myPhotos) {
        const res = await fetch(
          `/api/sessions/${encodeURIComponent(sessionId)}/photos?poseNumber=${photo.poseNumber}`,
          { method: "DELETE", headers }
        );
        const data = await safeParseJson(res);
        if (res.ok && data.session) latest = data.session;
      }
      setSession(latest);
      if (latest.role === "creator") {
        setCreatorStep("poses");
      }
      setCameraTargetPoses([1, 2, 3, 4]);
    } catch (err) {
      soundtrackRef.current?.stop();
      setActionError(err.message || "Could not restart photo session.");
    } finally {
      setRestartingSession(false);
    }
  };

  const handleAdjustCrop = (photo) => {
    setActionError("");
    setCropState({
      mode: "edit",
      poseNumber: photo.poseNumber,
      imageUrl: photo.url,
      initialCrop: {
        cropX: photo.cropX ?? 0.5,
        cropY: photo.cropY ?? 0.5,
        cropZoom: photo.cropZoom ?? 1,
      },
    });
  };

  const closeCropModal = () => {
    setCropState(null);
  };

  const handleSaveCrop = async ({ cropX, cropY, cropZoom }) => {
    if (!cropState) return;
    setCropSaving(true);
    setActionError("");

    try {
      const headers = { "Content-Type": "application/json" };
      if (authToken) headers["X-Booth-Token"] = authToken;

      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/photos`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          poseNumber: cropState.poseNumber,
          cropX,
          cropY,
          cropZoom,
        }),
      });

      const data = await safeParseJson(res);
      if (!res.ok) throw new Error(data.error || "Could not save framing.");
      setSession(data.session);
      if (data.session.status === "completed") {
        setCreatorStep("complete");
      }
      closeCropModal();
    } catch (err) {
      setActionError(err.message || "Could not save framing.");
    } finally {
      setCropSaving(false);
    }
  };

  const handleDeletePhoto = async (poseNumber) => {
    setActionError("");
    try {
      const headers = {};
      if (authToken) headers["X-Booth-Token"] = authToken;
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/photos?poseNumber=${poseNumber}`,
        { method: "DELETE", headers }
      );
      const data = await safeParseJson(res);
      if (!res.ok) throw new Error(data.error || "Could not remove pose.");
      setSession(data.session);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleChangeFilter = async (stripFilter) => {
    if (!session || session.role !== "creator") return;
    setActionError("");
    try {
      const headers = { "Content-Type": "application/json" };
      if (authToken) headers["X-Booth-Token"] = authToken;
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ stripFilter }),
      });
      const data = await safeParseJson(res);
      if (!res.ok) throw new Error(data.error || "Could not update film style.");
      setSession(data.session);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleProceedToShare = async () => {
    setActionError("");
    try {
      const headers = { "Content-Type": "application/json" };
      if (authToken) headers["X-Booth-Token"] = authToken;
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status: "waiting_for_partner" }),
      });
      const data = await res.json();
      if (res.ok && data.session) setSession(data.session);
    } catch {
      // non-fatal
    }
    setCreatorStep("share");
  };

  const handleDeleteSession = async () => {
    setDeleting(true);
    try {
      const headers = {};
      if (authToken) headers["X-Booth-Token"] = authToken;
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Could not delete session.");
      }
      soundtrackRef.current?.stop();
      try {
        localStorage.removeItem(`oh_session_${sessionId}`);
      } catch {
        // ignore
      }
      router.push("/");
    } catch (err) {
      setActionError(err.message);
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <StarMark className="h-5 w-5 animate-pulse text-[#171615]" />
          <p className="font-mono-label text-xs uppercase tracking-[0.22em] text-[#6F6A63]">
            Developing Photo Booth...
          </p>
        </div>
      </main>
    );
  }

  if (accessError || !session) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center px-5">
        <div className="max-w-md border border-[#D6CEC3] bg-[#F8F6F0] p-6 text-center sm:p-8">
          <div className="mb-3 flex items-center justify-center gap-1.5">
            <span className="font-mono-label text-xs font-bold uppercase tracking-[0.25em]">
              OTHER HALF
            </span>
            <StarMark className="h-3 w-3" />
          </div>
          <h1 className="font-display text-4xl font-extrabold uppercase tracking-tight">
            Private Booth
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#6F6A63]">
            {accessError || "This photo booth is private or has expired."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#171615] px-6 py-3 text-xs font-bold uppercase tracking-[0.18em] text-[#F8F6F0]"
          >
            <span>Start a New Booth</span>
            <HeartMark className="h-3 w-3" />
          </Link>
        </div>
      </main>
    );
  }

  const isCreator = session.role === "creator";
  const myCount = isCreator ? session.creatorCount : session.partnerCount;
  const otherCount = isCreator ? session.partnerCount : session.creatorCount;
  const isCompleted = session.status === "completed";
  const isCameraActive = Boolean(cameraTargetPoses && cameraTargetPoses.length > 0);

  return (
    <main className="min-h-[100dvh] px-4 py-6 sm:px-8 sm:py-10 lg:px-16 lg:py-12">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Column — Live Camera Booth OR Guided Controls */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="min-w-0 lg:sticky lg:top-10 lg:col-span-6"
        >
          {/* Minimal Top Brand Header */}
          <div className="mb-5 flex items-center justify-between sm:mb-6">
            <Link
              href="/"
              onClick={() => soundtrackRef.current?.stop()}
              className="inline-flex items-center gap-1.5 text-[#171615] opacity-85 transition hover:opacity-100"
            >
              <span className="font-mono-label text-[11px] font-bold uppercase tracking-[0.24em] sm:text-xs sm:tracking-[0.26em]">
                OTHER HALF
              </span>
              <StarMark className="h-3 w-3" />
            </Link>

            <span className="font-mono-label flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-[#6F6A63]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${liveConnected ? "bg-[#3C6E47]" : "bg-[#B6AEA2]"
                  }`}
              />
              {isCameraActive
                ? "Camera Live"
                : isCompleted
                  ? "Completed"
                  : isCreator
                    ? "Your Booth"
                    : "Invited Half"}
            </span>
          </div>

          {isCameraActive ? (
            /* LIVE CAMERA BOOTH CAPTURE EXPERIENCE (Last Christmas plays while capturing) */
            <div className="space-y-3">
              <CameraBooth
                targetPoses={cameraTargetPoses}
                existingPhotos={session.photos}
                viewerRole={session.role}
                stripFilter={session.stripFilter}
                onCapturePose={handleCapturePose}
                onComplete={handleCameraComplete}
                onExit={handleCameraExit}
              />
              {soundtrack?.audioError && (
                <p className="text-xs font-medium text-[#8B2E2E]" role="alert">
                  {soundtrack.audioError}
                </p>
              )}
            </div>
          ) : isCompleted ? (
            /* COMPLETED STATE — Picture Download Only */
            <div className="space-y-5 sm:space-y-6">
              <div>
                <h1 className="font-display text-[clamp(2.8rem,11vw,3.75rem)] font-extrabold uppercase leading-[0.88] tracking-tight text-[#171615]">
                  4 POSES.
                  <br />
                  1 SONG.
                  <br />
                  2 OF USS.
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-[#5C5750] sm:mt-4">
                  Both halves are together. Download your finished photo booth
                  strip to keep.
                </p>
              </div>

              <ExportPanel session={session} />

              {isCreator && shareUrl && (
                <ShareBox
                  shareUrl={shareUrl}
                  creatorBackupUrl={creatorBackupUrl}
                  partnerCount={session.partnerCount}
                />
              )}

              {isCreator && (
                <div className="border-t border-[#D6CEC3] pt-4">
                  <p className="font-mono-label mb-2.5 text-[10px] uppercase tracking-[0.2em] text-[#6F6A63]">
                    Strip Look
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {FILTER_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleChangeFilter(opt.id)}
                        className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${session.stripFilter === opt.id
                          ? "bg-[#171615] text-[#F8F6F0]"
                          : "border border-[#D6CEC3] bg-[#F8F6F0]/70 text-[#5C5750] hover:border-[#171615]"
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  disabled={restartingSession}
                  onClick={handleRestartPhotoSession}
                  className="text-xs font-medium text-[#6F6A63] underline underline-offset-4 hover:text-[#171615]"
                >
                  {restartingSession ? "Resetting..." : "Retake Your 4 Poses"}
                </button>
              </div>
            </div>
          ) : isCreator ? (
            /* CREATOR FLOW */
            <div className="space-y-5 sm:space-y-6">
              <div className="flex flex-wrap items-center gap-4 border-b border-[#D6CEC3] pb-3">
                {[
                  { id: "poses", label: `01 Poses (${session.creatorCount}/4)` },
                  { id: "share", label: "02 Share" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCreatorStep(tab.id)}
                    className={`font-mono-label text-[11px] uppercase tracking-[0.14em] transition sm:tracking-[0.16em] ${creatorStep === tab.id
                      ? "font-bold text-[#171615] underline decoration-2 underline-offset-[14px]"
                      : "text-[#857F76] hover:text-[#171615]"
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {creatorStep === "poses" && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-[clamp(2.8rem,11vw,3.75rem)] font-extrabold uppercase leading-[0.88] tracking-tight">
                      YOUR 4 POSES
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-[#5C5750]">
                      {session.creatorCount === 4
                        ? "All four poses are captured on your half. Tap any photo on the strip to retake it, or continue to share with your partner."
                        : "Start the automatic camera booth to capture your poses with a 3-second countdown, or tap any empty slot."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {session.creatorCount < 4 ? (
                      <button
                        type="button"
                        onClick={handleStartFullCapture}
                        className="inline-flex items-center gap-2 rounded-full bg-[#171615] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F8F6F0] transition hover:bg-[#2c2a28]"
                      >
                        <span>
                          {session.creatorCount === 0
                            ? "Start Camera Booth"
                            : `Capture Remaining (${4 - session.creatorCount})`}
                        </span>
                        <HeartMark className="h-3 w-3" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleProceedToShare}
                        className="inline-flex items-center gap-2 rounded-full bg-[#171615] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F8F6F0] transition hover:bg-[#2c2a28]"
                      >
                        <span>Continue to Share</span>
                        <HeartMark className="h-3 w-3" />
                      </button>
                    )}

                    {session.creatorCount > 0 && (
                      <button
                        type="button"
                        disabled={restartingSession}
                        onClick={handleRestartPhotoSession}
                        className="rounded-full border border-[#171615]/35 bg-[#F8F6F0] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#171615] transition hover:border-[#171615] disabled:opacity-50"
                      >
                        {restartingSession ? "Restarting..." : "Restart Photo Session"}
                      </button>
                    )}
                  </div>

                  {/* Subtle Film Look toggle */}
                  <div className="border-t border-[#D6CEC3] pt-4">
                    <p className="font-mono-label mb-2.5 text-[10px] uppercase tracking-[0.2em] text-[#6F6A63]">
                      Strip Look
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {FILTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChangeFilter(opt.id)}
                          className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${session.stripFilter === opt.id
                            ? "bg-[#171615] text-[#F8F6F0]"
                            : "border border-[#D6CEC3] bg-[#F8F6F0]/70 text-[#5C5750] hover:border-[#171615]"
                            }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {creatorStep === "share" && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-[clamp(2.8rem,11vw,3.75rem)] font-extrabold uppercase leading-[0.88] tracking-tight">
                      SEND THEIR HALF
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-[#5C5750]">
                      Your four poses are ready. Share this private link so they
                      can step into the booth from anywhere. This page updates
                      live as they shoot.
                    </p>
                  </div>

                  {shareUrl ? (
                    <ShareBox
                      shareUrl={shareUrl}
                      creatorBackupUrl={creatorBackupUrl}
                      partnerCount={session.partnerCount}
                    />
                  ) : (
                    <div className="border border-[#D6CEC3] bg-[#F8F6F0] p-4 text-xs leading-relaxed text-[#5C5750]">
                      Invite links are stored privately in the browser that
                      created this booth. Open this booth in your original
                      browser to copy the partner invite link.
                    </div>
                  )}

                  <div className="border border-[#E2DBD1] bg-[#F8F6F0]/60 p-4">
                    <p className="font-mono-label text-[10px] uppercase tracking-[0.18em] text-[#6F6A63]">
                      Waiting for Partner · {otherCount}/4 Captured
                    </p>
                    <p className="mt-1 text-xs text-[#5C5750]">
                      Keep this tab open or bookmark your creator link to see
                      their poses appear in real time.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* PARTNER FLOW */
            <div className="space-y-5 sm:space-y-6">
              <div>
                <h1 className="font-display text-[clamp(2.8rem,11vw,3.75rem)] font-extrabold uppercase leading-[0.88] tracking-tight">
                  COMPLETE
                  <br />
                  YOUR HALF
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-[#5C5750]">
                  Your partner completed the left side of this strip and saved
                  the right half for you. Press start below to take your four
                  poses while the song plays.
                </p>
              </div>

              <div className="border border-[#D6CEC3] bg-[#F8F6F0] p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-label text-[10px] uppercase tracking-[0.2em] text-[#6F6A63]">
                    Your Progress
                  </span>
                  <span className="font-mono-label text-[11px] font-bold text-[#171615]">
                    {myCount} / 4 Poses
                  </span>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-[#5C5750]">
                  We&apos;ll count down 3–2–1 for each pose automatically while
                  Last Christmas plays, then stop once all four poses are done.
                </p>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleStartFullCapture}
                    className="inline-flex items-center gap-2 rounded-full bg-[#171615] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F8F6F0] transition hover:bg-[#2c2a28]"
                  >
                    <span>
                      {myCount === 0
                        ? "Start Camera Booth"
                        : `Capture Remaining (${4 - myCount})`}
                    </span>
                    <HeartMark className="h-3 w-3" />
                  </button>

                  {myCount > 0 && (
                    <button
                      type="button"
                      disabled={restartingSession}
                      onClick={handleRestartPhotoSession}
                      className="rounded-full border border-[#171615]/35 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#171615] transition hover:border-[#171615] disabled:opacity-50"
                    >
                      {restartingSession ? "Restarting..." : "Restart Session"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {actionError && (
            <p className="mt-4 text-xs font-medium text-[#8B2E2E]" role="alert">
              {actionError}
            </p>
          )}

          {/* Privacy / Delete Booth Control (Creator only) */}
          {isCreator && !isCameraActive && (
            <div className="mt-8 border-t border-[#D6CEC3]/70 pt-4">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="font-mono-label text-[10px] uppercase tracking-[0.18em] text-[#857F76] transition hover:text-[#8B2E2E]"
                >
                  Delete this private booth
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-[#6F6A63]">
                    Permanently delete strip and all photos?
                  </span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteSession}
                    className="rounded-full bg-[#8B2E2E] px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white"
                  >
                    {deleting ? "Deleting..." : "Yes, Delete"}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="text-xs text-[#6F6A63] underline underline-offset-4"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </motion.section>

        {/* Right Column — Photo Strip Centerpiece */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05 }}
          className="flex justify-center lg:col-span-6 lg:justify-end"
          aria-label="Collaborative four-pose photo strip"
        >
          <PhotoStrip
            photos={session.photos}
            stripFilter={session.stripFilter}
            viewerRole={session.role}
            interactive={!isCameraActive}
            songTitle={session.song?.title || "Last Christmas"}
            createdAt={session.createdAt}
            uploadingSlot={uploadingSlot}
            onRetakePose={handleRetakeSinglePose}
            onAdjustCrop={handleAdjustCrop}
            onDeletePhoto={handleDeletePhoto}
          />
        </motion.section>
      </div>

      <CropModal
        isOpen={Boolean(cropState)}
        imageUrl={cropState?.imageUrl}
        poseNumber={cropState?.poseNumber || 1}
        initialCrop={cropState?.initialCrop}
        stripFilter={session.stripFilter}
        saving={cropSaving}
        onSave={handleSaveCrop}
        onCancel={closeCropModal}
        onReplaceFile={
          cropState?.mode === "edit"
            ? () => {
              const pose = cropState.poseNumber;
              closeCropModal();
              handleRetakeSinglePose(pose);
            }
            : null
        }
      />
    </main>
  );
}
