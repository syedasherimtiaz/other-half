"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { HeartMark, StarMark } from "@/components/BrandIcons";
import PhotoStrip from "@/components/PhotoStrip";
import { useSoundtrack } from "@/components/SoundtrackProvider";
import {
  formatCameraError,
  requestCameraStream,
  setPendingCameraStream,
  stopMediaStream,
} from "@/lib/camera-stream";

async function safeParseJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: text && text.length < 180 ? text : `Server error (${res.status})` };
  }
}

export default function LandingPage() {
  const router = useRouter();
  const soundtrack = useSoundtrack();
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [serverError, setServerError] = useState("");
  const [missingDbEnv, setMissingDbEnv] = useState([]);

  useEffect(() => {
    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.vercel && d?.persistence !== "supabase") {
          setMissingDbEnv(d.missingEnv || ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
        }
      })
      .catch(() => {});
  }, []);

  const handleStart = async () => {
    if (starting) return;
    setCameraError("");
    setServerError("");
    setStarting(true);

    // Start playing Last Christmas immediately on user START click
    soundtrack?.startFromBeginning();

    let stream = null;
    try {
      // Request camera permission immediately when START is clicked
      stream = await requestCameraStream("user");
      setPendingCameraStream(stream);
    } catch (err) {
      soundtrack?.pause();
      setCameraError(formatCameraError(err));
      setStarting(false);
      return;
    }

    try {
      const res = await fetch("/api/sessions", { method: "POST" });
      const data = await safeParseJson(res);
      if (!res.ok || !data?.session?.id) {
        throw new Error(data?.error || `Could not start photo booth (${res.status}).`);
      }

      try {
        localStorage.setItem(
          `oh_session_${data.session.id}`,
          JSON.stringify({
            creatorToken: data.creatorToken,
            partnerToken: data.partnerToken,
            sharePath: data.sharePath,
            creatorPath: data.creatorPath,
          })
        );
      } catch {
        // Ignore storage errors if private mode blocks localStorage; cookie still authenticates
      }

      router.push(`/booth/${data.session.id}?autocam=1`);
    } catch (err) {
      setPendingCameraStream(null);
      stopMediaStream(stream);
      soundtrack?.pause();
      setServerError(err?.message || "Could not create photo booth session. Please try again.");
      setStarting(false);
    }
  };

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center px-5 py-8 sm:px-10 md:py-14 lg:px-16">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
        {/* Left Section — Editorial Intro & START CTA */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col items-start lg:col-span-6 lg:pr-6"
        >
          <div className="mb-4 flex items-center gap-2 sm:mb-5">
            <span className="font-mono-label text-[11px] font-bold uppercase tracking-[0.28em] text-[#171615] sm:text-xs">
              OTHER HALF
            </span>
            <StarMark className="h-3.5 w-3.5 text-[#171615]" />
          </div>

          <h1 className="font-display text-[clamp(3.3rem,15vw,6.25rem)] font-extrabold uppercase leading-[0.86] tracking-[-0.02em] text-[#171615]">
            <span className="block">4 POSES</span>
            <span className="block">1 SONG</span>
            <span className="block">2 OF USS</span>
          </h1>

          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#5C5750] sm:mt-6 sm:text-[17px]">
            A private photo booth built for distance. Step in front of the
            camera for four automatic poses to{" "}
            <span className="font-medium text-[#171615]">Last Christmas</span>,
            then send the link so they can complete the other half.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4 sm:mt-8">
            <motion.button
              type="button"
              onClick={handleStart}
              disabled={starting}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-[#171615] px-8 py-4 text-xs font-bold uppercase tracking-[0.22em] text-[#F8F6F0] shadow-sm transition hover:bg-[#2a2826] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{starting ? "OPENING BOOTH..." : "START"}</span>
              <HeartMark className="h-3.5 w-3.5" />
            </motion.button>
          </div>

          {soundtrack?.audioError && (
            <p className="mt-4 text-xs font-medium text-[#8B2E2E]" role="alert">
              {soundtrack.audioError}
            </p>
          )}

          {cameraError && (
            <div
              role="alert"
              className="mt-5 w-full max-w-md border border-[#C7BEB2] bg-[#F8F6F0] p-4"
            >
              <p className="font-mono-label text-[10px] font-bold uppercase tracking-[0.18em] text-[#8B2E2E]">
                Camera Permission Required
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5C5750]">
                {cameraError}
              </p>
              <button
                type="button"
                onClick={handleStart}
                className="mt-3 rounded-full border border-[#171615] px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#171615] transition hover:bg-[#171615] hover:text-[#F8F6F0]"
              >
                Try Camera Again
              </button>
            </div>
          )}

          {serverError && (
            <div
              role="alert"
              className="mt-5 w-full max-w-md border border-[#C7BEB2] bg-[#F8F6F0] p-4"
            >
              <p className="font-mono-label text-[10px] font-bold uppercase tracking-[0.18em] text-[#8B2E2E]">
                Could Not Open Booth
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5C5750]">
                {serverError}
              </p>
              <button
                type="button"
                onClick={handleStart}
                className="mt-3 rounded-full border border-[#171615] px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#171615] transition hover:bg-[#171615] hover:text-[#F8F6F0]"
              >
                Try Again
              </button>
            </div>
          )}

          {missingDbEnv.length > 0 && (
            <div
              role="status"
              className="mt-5 w-full max-w-md border border-[#C7BEB2] bg-[#F8F6F0] p-4"
            >
              <p className="font-mono-label text-[10px] font-bold uppercase tracking-[0.18em] text-[#8B2E2E]">
                Vercel Database Not Configured
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5C5750]">
                Add {missingDbEnv.join(" and ")} in Vercel Environment Variables
                and redeploy so captured photos save reliably across requests
                and devices.
              </p>
            </div>
          )}

          <p className="font-mono-label mt-8 text-[10px] uppercase tracking-[0.2em] text-[#857F76] sm:mt-10">
            Last Christmas · Private by default · No account required
          </p>
        </motion.section>

        {/* Right Section — Vertical Scalloped Photo Strip Centerpiece */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="flex justify-center lg:col-span-6 lg:justify-end"
          aria-label="Preview of the four-pose split photo strip"
        >
          <PhotoStrip demoMode songTitle="Last Christmas" />
        </motion.section>
      </div>
    </main>
  );
}
