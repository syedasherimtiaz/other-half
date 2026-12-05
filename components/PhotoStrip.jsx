"use client";

import { motion } from "framer-motion";
import { getFilterCss } from "@/lib/image-utils";
import { HeartMark, LockIcon, PlusIcon, StarMark } from "./BrandIcons";

function PhotoSlot({
  poseNumber,
  slotRole,
  viewerRole,
  photo,
  stripFilter,
  interactive,
  uploadingSlot,
  onRetakePose,
  onAdjustCrop,
  onDeletePhoto,
}) {
  const isOwner = interactive && viewerRole === slotRole;
  const isUploading = uploadingSlot === poseNumber && isOwner;
  const filterCss = getFilterCss(stripFilter);

  if (photo) {
    return (
      <div className="group relative aspect-[5/4] w-full overflow-hidden bg-[#111110]">
        <motion.img
          key={photo.id + photo.updatedAt}
          initial={{ opacity: 0.2, scale: (photo.cropZoom || 1) * 1.03 }}
          animate={{ opacity: 1, scale: photo.cropZoom || 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          src={photo.url}
          alt={`Pose ${poseNumber} (${slotRole})`}
          draggable={false}
          className="h-full w-full select-none object-cover"
          style={{
            objectPosition: `${(photo.cropX ?? 0.5) * 100}% ${(photo.cropY ?? 0.5) * 100}%`,
            transformOrigin: `${(photo.cropX ?? 0.5) * 100}% ${(photo.cropY ?? 0.5) * 100}%`,
            filter: filterCss,
          }}
        />

        {isOwner ? (
          <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-[#111110]/70 via-transparent to-[#111110]/20 p-1.5 opacity-100 transition-opacity duration-200 sm:p-2 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onDeletePhoto?.(poseNumber)}
                title="Clear pose"
                className="rounded-full bg-[#F8F6F0]/90 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#171615] transition hover:bg-[#F8F6F0] sm:text-[10px]"
              >
                Clear
              </button>
            </div>
            <div className="flex items-center justify-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => onAdjustCrop?.(photo)}
                className="rounded-full bg-[#F8F6F0]/95 px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-[#171615] shadow-sm transition hover:bg-white sm:px-2.5 sm:text-[10px]"
              >
                Crop
              </button>
              <button
                type="button"
                onClick={() => onRetakePose?.(poseNumber)}
                className="rounded-full bg-[#171615]/90 px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-[#F8F6F0] shadow-sm transition hover:bg-[#171615] sm:px-2.5 sm:text-[10px]"
              >
                Retake
              </button>
            </div>
          </div>
        ) : (
          interactive && (
            <div className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1 rounded-full bg-[#111110]/55 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wider text-[#F8F6F0]/80 opacity-0 transition-opacity group-hover:opacity-100 sm:right-2 sm:top-2">
              <LockIcon className="h-2.5 w-2.5" />
              <span>Locked</span>
            </div>
          )
        )}

        {isUploading && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#111110]/75 text-[10px] font-medium uppercase tracking-widest text-[#F8F6F0] sm:text-[11px]">
            Developing...
          </div>
        )}
      </div>
    );
  }

  // Empty placeholder slot
  if (isOwner) {
    return (
      <button
        type="button"
        onClick={() => onRetakePose?.(poseNumber)}
        disabled={Boolean(uploadingSlot)}
        className="group relative flex aspect-[5/4] w-full flex-col items-center justify-center gap-1.5 overflow-hidden bg-[#111110] text-[#F8F6F0]/75 transition hover:bg-[#1b1a18] hover:text-[#F8F6F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171615]"
      >
        {isUploading ? (
          <span className="font-mono-label text-[10px] uppercase tracking-[0.2em] text-[#F8F6F0]">
            Saving...
          </span>
        ) : (
          <>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#F8F6F0]/25 transition-transform duration-200 group-hover:scale-110 group-hover:border-[#F8F6F0]/60">
              <PlusIcon className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono-label text-[9px] uppercase tracking-[0.16em] sm:text-[10px]">
              Take Pose 0{poseNumber}
            </span>
          </>
        )}
      </button>
    );
  }

  return (
    <div className="relative flex aspect-[5/4] w-full flex-col items-center justify-center overflow-hidden bg-[#111110]">
      {interactive ? (
        <span className="font-mono-label text-[8px] uppercase tracking-[0.18em] text-[#F8F6F0]/30 sm:text-[9px]">
          Waiting · 0{poseNumber}
        </span>
      ) : (
        <span className="font-mono-label text-[10px] uppercase tracking-[0.24em] text-[#F8F6F0]/20">
          0{poseNumber}
        </span>
      )}
    </div>
  );
}

export default function PhotoStrip({
  photos = [],
  stripFilter = "bw",
  viewerRole = "creator",
  interactive = false,
  songTitle = null,
  createdAt = null,
  uploadingSlot = null,
  onRetakePose,
  onAdjustCrop,
  onDeletePhoto,
  demoMode = false,
}) {
  const photoMap = new Map();
  for (const p of photos) {
    photoMap.set(`${p.ownerRole}:${p.poseNumber}`, p);
  }

  const leftLabel =
    demoMode || viewerRole === "creator" ? "YOUR HALF" : "THEIR HALF";
  const rightLabel =
    demoMode || viewerRole === "creator" ? "THEIR HALF" : "YOUR HALF";

  const formattedDate = new Date(createdAt || Date.now())
    .toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    })
    .toUpperCase();

  return (
    <div className="relative mx-auto w-full max-w-[340px] select-none sm:max-w-[380px] md:max-w-[400px]">
      {/* Scalloped top edge */}
      <div className="scalloped-strip-edge-top h-[10px] w-full" aria-hidden="true" />

      <div className="paper-strip-surface relative px-4 pb-5 pt-3 sm:px-6 sm:pb-7 sm:pt-4">
        {/* Column role headers */}
        <div className="mb-2 grid grid-cols-2 items-center text-center sm:mb-2.5">
          <span
            className={`font-mono-label text-[9px] uppercase tracking-[0.18em] sm:tracking-[0.2em] ${
              interactive && viewerRole === "creator"
                ? "font-bold text-[#171615]"
                : "text-[#6F6A63]"
            }`}
          >
            {leftLabel}
          </span>
          <span
            className={`font-mono-label text-[9px] uppercase tracking-[0.18em] sm:tracking-[0.2em] ${
              interactive && viewerRole === "partner"
                ? "font-bold text-[#171615]"
                : "text-[#6F6A63]"
            }`}
          >
            {rightLabel}
          </span>
        </div>

        {/* 4 Poses x 2 Halves Grid */}
        <div className="relative">
          {/* Thin central divider line */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 -bottom-1.5 left-1/2 z-10 w-[1px] -translate-x-1/2 bg-[#171615]/20"
          />

          {/* Subtle heart decoration centered on the divider */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#171615]/15 bg-[#F8F6F0] text-[#171615] shadow-xs"
          >
            <HeartMark className="h-3 w-3" />
          </div>

          <div className="flex flex-col gap-2 sm:gap-3">
            {[1, 2, 3, 4].map((pose) => (
              <div key={pose} className="grid grid-cols-2 gap-1.5 sm:gap-2">
                <PhotoSlot
                  poseNumber={pose}
                  slotRole="creator"
                  viewerRole={viewerRole}
                  photo={photoMap.get(`creator:${pose}`)}
                  stripFilter={stripFilter}
                  interactive={interactive}
                  uploadingSlot={uploadingSlot}
                  onRetakePose={onRetakePose}
                  onAdjustCrop={onAdjustCrop}
                  onDeletePhoto={onDeletePhoto}
                />
                <PhotoSlot
                  poseNumber={pose}
                  slotRole="partner"
                  viewerRole={viewerRole}
                  photo={photoMap.get(`partner:${pose}`)}
                  stripFilter={stripFilter}
                  interactive={interactive}
                  uploadingSlot={uploadingSlot}
                  onRetakePose={onRetakePose}
                  onAdjustCrop={onAdjustCrop}
                  onDeletePhoto={onDeletePhoto}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Vintage strip stamp footer */}
        <div className="mt-4 flex flex-col items-center text-center sm:mt-6">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-base font-extrabold tracking-tight text-[#171615] sm:text-lg">
              OTHER HALF
            </span>
            <StarMark className="h-3 w-3 text-[#171615]" />
          </div>
          <p className="font-mono-label mt-0.5 text-[8px] uppercase tracking-[0.18em] text-[#6F6A63] sm:text-[9px] sm:tracking-[0.2em]">
            {songTitle
              ? `4 POSES · ${songTitle.toUpperCase()} · 2 OF USS`
              : "4 POSES · 1 SONG · 2 OF USS"}
          </p>
          <p className="font-mono-label mt-1 text-[8px] uppercase tracking-[0.22em] text-[#8D877E]">
            {formattedDate}
          </p>
        </div>
      </div>

      {/* Scalloped bottom edge */}
      <div className="scalloped-strip-edge-bottom h-[10px] w-full" aria-hidden="true" />
    </div>
  );
}
