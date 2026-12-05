"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const SOUNDTRACK_URL = "/api/tracks/last-christmas";

const SoundtrackContext = createContext(null);

export function SoundtrackProvider({ children }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(17);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [audioError, setAudioError] = useState("");

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlay = () => {
      setPlaying(true);
      setAutoplayBlocked(false);
    };
    const onPause = () => setPlaying(false);
    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onError = () => {
      setPlaying(false);
      setAudioError(
        "Unable to load the Last Christmas audio file (assets/tracks/download.m4a)."
      );
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("error", onError);

    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("error", onError);
    };
  }, []);

  const startFromBeginning = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return false;
    setAudioError("");
    try {
      audio.currentTime = 0;
      await audio.play();
      setPlaying(true);
      setAutoplayBlocked(false);
      return true;
    } catch {
      setAutoplayBlocked(true);
      return false;
    }
  }, []);

  const ensurePlaying = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return false;
    if (!audio.paused) return true;
    setAudioError("");
    try {
      await audio.play();
      setPlaying(true);
      setAutoplayBlocked(false);
      return true;
    } catch {
      setAutoplayBlocked(true);
      return false;
    }
  }, []);

  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setPlaying(false);
  }, []);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setCurrentTime(0);
    setPlaying(false);
  }, []);

  const seek = useCallback((timeSec) => {
    const audio = audioRef.current;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(timeSec, audio.duration || timeSec));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return { playing: false, currentTime: 0 };
    if (!audio.paused) {
      audio.pause();
      setPlaying(false);
      return { playing: false, currentTime: audio.currentTime };
    }
    const ok = await ensurePlaying();
    return { playing: ok, currentTime: audio.currentTime };
  }, [ensurePlaying]);

  const value = useMemo(
    () => ({
      title: "Last Christmas",
      playing,
      currentTime,
      duration,
      autoplayBlocked,
      audioError,
      startFromBeginning,
      ensurePlaying,
      pause,
      stop,
      seek,
      togglePlay,
    }),
    [
      playing,
      currentTime,
      duration,
      autoplayBlocked,
      audioError,
      startFromBeginning,
      ensurePlaying,
      pause,
      stop,
      seek,
      togglePlay,
    ]
  );

  return (
    <SoundtrackContext.Provider value={value}>
      <audio
        ref={audioRef}
        src={SOUNDTRACK_URL}
        preload="auto"
        loop
        playsInline
        className="hidden"
      />
      {children}
    </SoundtrackContext.Provider>
  );
}

export function useSoundtrack() {
  return useContext(SoundtrackContext);
}
