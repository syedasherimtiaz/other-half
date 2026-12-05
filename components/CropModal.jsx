"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { getFilterCss } from "@/lib/image-utils";

export default function CropModal({
  isOpen,
  imageUrl,
  poseNumber,
  initialCrop = { cropX: 0.5, cropY: 0.5, cropZoom: 1 },
  stripFilter = "bw",
  saving = false,
  onSave,
  onCancel,
  onReplaceFile,
}) {
  const [cropX, setCropX] = useState(initialCrop.cropX ?? 0.5);
  const [cropY, setCropY] = useState(initialCrop.cropY ?? 0.5);
  const [cropZoom, setCropZoom] = useState(initialCrop.cropZoom ?? 1);
  const dragRef = useRef(null);
  const frameRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setCropX(initialCrop.cropX ?? 0.5);
      setCropY(initialCrop.cropY ?? 0.5);
      setCropZoom(initialCrop.cropZoom ?? 1);
    }
  }, [isOpen, initialCrop.cropX, initialCrop.cropY, initialCrop.cropZoom]);

  if (!isOpen || !imageUrl) return null;

  const handlePointerDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: cropX,
      originY: cropY,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dx = (e.clientX - dragRef.current.startX) / Math.max(120, rect.width);
    const dy = (e.clientY - dragRef.current.startY) / Math.max(100, rect.height);
    const sensitivity = 1.15;
    setCropX(Math.max(0, Math.min(1, dragRef.current.originX - dx * sensitivity)));
    setCropY(Math.max(0, Math.min(1, dragRef.current.originY - dy * sensitivity)));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171615]/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Adjust Pose ${poseNumber}`}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.22 }}
        className="max-h-[95dvh] w-full max-w-md overflow-y-auto border border-[#D6CEC3] bg-[#F8F6F0] p-4 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <p className="font-mono-label text-[10px] uppercase tracking-[0.22em] text-[#6F6A63]">
              POSE 0{poseNumber}
            </p>
            <h3 className="font-display mt-0.5 text-2xl font-extrabold uppercase tracking-tight text-[#171615]">
              Frame Your Half
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="text-xs font-medium uppercase tracking-wider text-[#6F6A63] hover:text-[#171615]"
          >
            Cancel
          </button>
        </div>

        {/* Interactive crop frame matching exact 5:4 slot proportions */}
        <div
          ref={frameRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative mx-auto aspect-[5/4] w-full cursor-grab touch-none overflow-hidden bg-[#111110] active:cursor-grabbing"
        >
          <img
            src={imageUrl}
            alt={`Crop preview pose ${poseNumber}`}
            draggable={false}
            className="h-full w-full select-none object-cover"
            style={{
              objectPosition: `${cropX * 100}% ${cropY * 100}%`,
              transform: `scale(${cropZoom})`,
              transformOrigin: `${cropX * 100}% ${cropY * 100}%`,
              filter: getFilterCss(stripFilter),
            }}
          />
          <div className="pointer-events-none absolute inset-0 border border-[#F8F6F0]/25" />
          <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#111110]/65 px-3 py-1 font-mono-label text-[9px] uppercase tracking-[0.18em] text-[#F8F6F0]">
            Drag to position
          </span>
        </div>

        {/* Zoom slider */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="crop-zoom-range"
              className="font-mono-label text-[10px] uppercase tracking-[0.2em] text-[#6F6A63]"
            >
              Zoom
            </label>
            <span className="font-mono-label text-[10px] text-[#171615]">
              {cropZoom.toFixed(2)}×
            </span>
          </div>
          <input
            id="crop-zoom-range"
            type="range"
            min="1"
            max="3"
            step="0.02"
            value={cropZoom}
            onChange={(e) => setCropZoom(parseFloat(e.target.value))}
            className="booth-range w-full"
          />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {onReplaceFile ? (
            <button
              type="button"
              onClick={onReplaceFile}
              disabled={saving}
              className="text-xs font-medium uppercase tracking-wider text-[#6F6A63] underline underline-offset-4 hover:text-[#171615]"
            >
              Retake With Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setCropX(0.5);
                setCropY(0.5);
                setCropZoom(1);
              }}
              disabled={saving}
              className="text-xs font-medium uppercase tracking-wider text-[#6F6A63] underline underline-offset-4 hover:text-[#171615]"
            >
              Reset
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => onSave({ cropX, cropY, cropZoom })}
            className="rounded-full bg-[#171615] px-6 py-2.5 text-xs font-bold uppercase tracking-[0.18em] text-[#F8F6F0] transition hover:bg-[#2c2a28] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Pose"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
