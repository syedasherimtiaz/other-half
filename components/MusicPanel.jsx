"use client";

import { useEffect } from "react";
import { PauseIcon, PlayIcon } from "./BrandIcons";
import { useSoundtrack } from "./SoundtrackProvider";

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function SharedSongPlayer({
  song,
  externalSyncEvent,
  onBroadcastSync,
}) {
  const soundtrack = useSoundtrack();

  // Apply incoming real-time playback sync from the other participant
  useEffect(() => {
    if (!soundtrack || !externalSyncEvent) return;
    const { action, currentTime: remoteTime } = externalSyncEvent;
    if (
      typeof remoteTime === "number" &&
      Math.abs(soundtrack.currentTime - remoteTime) > 1.2
    ) {
      soundtrack.seek(remoteTime);
    }
    if (action === "play") {
      soundtrack.ensurePlaying();
    } else if (action === "pause") {
      soundtrack.pause();
    } else if (action === "seek" && typeof remoteTime === "number") {
      soundtrack.seek(remoteTime);
    }
  }, [externalSyncEvent, soundtrack]);

  if (!soundtrack) return null;

  const handleToggle = async () => {
    const result = await soundtrack.togglePlay();
    onBroadcastSync?.(result.playing ? "play" : "pause", result.currentTime);
  };

  const handleSeek = (e) => {
    const next = parseFloat(e.target.value);
    soundtrack.seek(next);
    onBroadcastSync?.("seek", next);
  };

  const totalDur = soundtrack.duration || song?.duration || 17;

  return (
    <div className="border border-[#D6CEC3] bg-[#F8F6F0] p-4">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={handleToggle}
          aria-label={soundtrack.playing ? "Pause Last Christmas" : "Play Last Christmas"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#171615] text-[#F8F6F0] transition hover:bg-[#2c2a28]"
        >
          {soundtrack.playing ? (
            <PauseIcon className="h-4 w-4" />
          ) : (
            <PlayIcon className="ml-0.5 h-4 w-4" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-sm font-semibold text-[#171615]">
              {song?.title || soundtrack.title}
            </p>
            <span className="font-mono-label shrink-0 text-[10px] text-[#6F6A63]">
              {formatTime(soundtrack.currentTime)} / {formatTime(totalDur)}
            </span>
          </div>
          <p className="truncate text-[11px] text-[#6F6A63]">
            {soundtrack.playing ? "Playing soundtrack" : "Soundtrack ready"}
          </p>

          <input
            type="range"
            min="0"
            max={Math.max(1, totalDur)}
            step="0.25"
            value={Math.min(soundtrack.currentTime, Math.max(1, totalDur))}
            onChange={handleSeek}
            aria-label="Song progress"
            className="booth-range mt-2 w-full"
          />
        </div>
      </div>

      {soundtrack.audioError && (
        <p className="mt-2 text-xs font-medium text-[#8B2E2E]" role="alert">
          {soundtrack.audioError}
        </p>
      )}

      {soundtrack.autoplayBlocked && !soundtrack.audioError && (
        <p className="font-mono-label mt-2 text-[10px] uppercase tracking-wider text-[#6F6A63]">
          Tap play above to hear Last Christmas
        </p>
      )}
    </div>
  );
}
