"use client";

import { useState } from "react";
import { downloadStripImage } from "@/lib/strip-renderer";
import { CheckIcon, HeartMark } from "./BrandIcons";

export function ShareBox({
  shareUrl,
  creatorBackupUrl,
  partnerCount,
}) {
  const [copied, setCopied] = useState(false);
  const [copiedCreator, setCopiedCreator] = useState(false);

  const copyText = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2400);
    } catch {
      // Fallback
    }
  };

  const whatsappHref = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `I made half of a photo booth strip for us — add your 4 poses to finish our memory ♥ ${shareUrl}`
      )}`
    : "#";

  return (
    <div className="space-y-4 border border-[#D6CEC3] bg-[#F8F6F0] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-label text-[10px] uppercase tracking-[0.2em] text-[#6F6A63]">
          Private Invite Link
        </span>
        <span className="font-mono-label text-[10px] uppercase tracking-[0.16em] text-[#171615]">
          {partnerCount}/4 Partner Poses
        </span>
      </div>

      <div className="flex items-center gap-2 border border-[#D6CEC3] bg-[#EFE9E1]/60 px-3 py-2">
        <input
          type="text"
          readOnly
          value={shareUrl || ""}
          aria-label="Private shareable link"
          onFocus={(e) => e.target.select()}
          className="w-full min-w-0 bg-transparent font-mono-label text-[11px] text-[#171615] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => copyText(shareUrl, setCopied)}
          className="inline-flex items-center gap-2 rounded-full bg-[#171615] px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F8F6F0] transition hover:bg-[#2c2a28]"
        >
          {copied ? (
            <>
              <CheckIcon className="h-3.5 w-3.5" />
              <span>Copied Link</span>
            </>
          ) : (
            <>
              <span>Copy Link</span>
              <HeartMark className="h-3 w-3" />
            </>
          )}
        </button>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center rounded-full border border-[#171615] px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#171615] transition hover:bg-[#171615] hover:text-[#F8F6F0]"
        >
          Send on WhatsApp
        </a>
      </div>

      {creatorBackupUrl && (
        <div className="border-t border-[#E2DBD1] pt-3">
          <button
            type="button"
            onClick={() => copyText(creatorBackupUrl, setCopiedCreator)}
            className="text-[11px] font-medium text-[#6F6A63] underline underline-offset-4 hover:text-[#171615]"
          >
            {copiedCreator
              ? "Creator bookmark link copied"
              : "Copy my private creator link (to reopen on another device)"}
          </button>
        </div>
      )}
    </div>
  );
}

export function ExportPanel({ session }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const handleImageExport = async (format) => {
    setError("");
    setBusy(format);
    try {
      await downloadStripImage(session, format);
    } catch (err) {
      setError(err.message || "Could not download photo strip.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3 border border-[#D6CEC3] bg-[#F8F6F0] p-4 sm:p-5">
      <p className="font-mono-label text-[10px] uppercase tracking-[0.2em] text-[#6F6A63]">
        Keep This Memory
      </p>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => handleImageExport("png")}
          className="inline-flex items-center gap-2 rounded-full bg-[#171615] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F8F6F0] transition hover:bg-[#2c2a28] disabled:opacity-50"
        >
          <span>{busy === "png" ? "Saving Strip..." : "Download Photo Strip"}</span>
          <HeartMark className="h-3 w-3" />
        </button>

        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => handleImageExport("jpg")}
          className="rounded-full border border-[#171615]/40 px-4 py-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#171615] transition hover:border-[#171615] hover:bg-[#171615] hover:text-[#F8F6F0] disabled:opacity-50"
        >
          {busy === "jpg" ? "Saving JPG..." : "Download JPG"}
        </button>
      </div>

      {error && (
        <p className="text-xs font-medium text-[#8B2E2E]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
