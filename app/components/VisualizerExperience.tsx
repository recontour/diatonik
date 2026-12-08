"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import Visualizer, {
  type VisualizerMode,
  type VisualizerPalette,
} from "./Visualizer";
import {
  SPOTIFY_ARTIST_URL,
  getSpotifyEmbedUrl,
} from "../data/spotifyTracks";

export interface TrackItem {
  title: string;
  subtitle: string;
  src: string;
  coverUrl?: string;
  spotifyUrl?: string;
  color: string;
}

function SpotifyIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 1.5C6.201 1.5 1.5 6.201 1.5 12S6.201 22.5 12 22.5 22.5 17.799 22.5 12 17.799 1.5 12 1.5zm4.815 15.146a.654.654 0 01-.9.217c-2.465-1.506-5.568-1.847-9.222-1.012a.654.654 0 11-.291-1.275c3.999-.914 7.43-.52 10.196 1.17.31.19.407.594.217.9zm1.285-2.86a.818.818 0 01-1.124.27c-2.822-1.734-7.125-2.237-10.464-1.223a.819.819 0 01-.475-1.567c3.814-1.158 8.555-.597 11.793 1.394.384.236.506.74.27 1.126zm.11-2.978c-3.384-2.01-8.967-2.195-12.198-1.214a.982.982 0 11-.571-1.88c3.709-1.126 9.874-.908 13.77 1.404a.982.982 0 01-1.001 1.69z" />
    </svg>
  );
}

interface VisualizerExperienceProps {
  tracks: TrackItem[];
}

const TRACK_MODES: VisualizerMode[] = [
  "beat-neon",
  "cover-art",
  "liquid-metal",
  "thermal",
];

const MODE_PALETTES: Record<VisualizerMode, VisualizerPalette> = {
  "beat-neon": {
    primary: "#1b0b3b",
    secondary: "#00e5ff",
    accent: "#ff1e7a",
  },
  "cover-art": {
    primary: "#141824",
    secondary: "#7c5cff",
    accent: "#00e5ff",
  },
  "liquid-metal": {
    primary: "#1a1d24",
    secondary: "#8be9fd",
    accent: "#ff79c6",
  },
  thermal: {
    primary: "#24050a",
    secondary: "#ff4d00",
    accent: "#ffd166",
  },
};

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

async function extractCoverPalette(
  coverUrl: string
): Promise<VisualizerPalette> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(MODE_PALETTES["cover-art"]);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        let bestSat = -1;
        let vibrant = { r: 124, g: 92, b: 255 };
        let secondSat = -1;
        let secondary = { r: 0, g: 229, b: 255 };

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          if (luma < 0.08 || luma > 0.94) continue;

          rSum += r;
          gSum += g;
          bSum += b;
          count++;

          const sat = max === 0 ? 0 : (max - min) / max;
          const score = sat * (0.4 + luma);
          if (score > bestSat) {
            secondSat = bestSat;
            secondary = vibrant;
            bestSat = score;
            vibrant = { r, g, b };
          } else if (
            score > secondSat &&
            Math.abs(r - vibrant.r) +
              Math.abs(g - vibrant.g) +
              Math.abs(b - vibrant.b) >
              90
          ) {
            secondSat = score;
            secondary = { r, g, b };
          }
        }

        const primary =
          count > 0
            ? rgbToHex(
                (rSum / count) * 0.45,
                (gSum / count) * 0.45,
                (bSum / count) * 0.45
              )
            : MODE_PALETTES["cover-art"].primary;

        resolve({
          primary,
          secondary: rgbToHex(secondary.r, secondary.g, secondary.b),
          accent: rgbToHex(vibrant.r, vibrant.g, vibrant.b),
        });
      } catch {
        resolve(MODE_PALETTES["cover-art"]);
      }
    };
    img.onerror = () => resolve(MODE_PALETTES["cover-art"]);
    img.src = coverUrl;
  });
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function VisualizerExperience({
  tracks,
}: VisualizerExperienceProps) {
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const shouldAutoPlayRef = useRef(false);

  const [trackIndex, setTrackIndex] = useState(0);
  const [isDay, setIsDay] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showSpotifyEmbed, setShowSpotifyEmbed] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [coverPalettes, setCoverPalettes] = useState<
    Record<string, VisualizerPalette>
  >({});

  const currentTrack = tracks[trackIndex] ?? {
    title: "No Tracks Found",
    subtitle: "Add MP3 files to public/audio",
    src: "",
    color: "#d4d4d8",
  };

  const ensureAudioGraph = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.85;

      const source = ctx.createMediaElementSource(audioEl);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      sourceNodeRef.current = source;
    }

    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
  }, []);

  useEffect(() => {
    return () => {
      sourceNodeRef.current?.disconnect();
      analyserRef.current?.disconnect();
      void audioCtxRef.current?.close();
    };
  }, []);

  // Load new track when trackIndex changes and resume playback if transitioning while playing
  useEffect(() => {
    const audioEl = audioElRef.current;
    if (!audioEl || !currentTrack.src) return;

    audioEl.load();

    if (shouldAutoPlayRef.current) {
      shouldAutoPlayRef.current = false;
      void ensureAudioGraph().then(() => audioEl.play().catch(() => {}));
    }
  }, [trackIndex, currentTrack.src, ensureAudioGraph]);

  const togglePlay = async () => {
    const audioEl = audioElRef.current;
    if (!audioEl || !currentTrack.src) return;

    await ensureAudioGraph();

    if (audioEl.paused) {
      await audioEl.play();
    } else {
      audioEl.pause();
    }
  };

  const selectTrack = async (nextIdx: number, autoPlayIfActive = true) => {
    if (tracks.length === 0) return;
    const wrapped = (nextIdx + tracks.length) % tracks.length;
    const audioEl = audioElRef.current;
    const wasPlaying = autoPlayIfActive && audioEl ? !audioEl.paused : false;

    if (wasPlaying) {
      await ensureAudioGraph();
      shouldAutoPlayRef.current = true;
    } else {
      shouldAutoPlayRef.current = false;
    }

    setCurrentTime(0);
    setDuration(0);
    setTrackIndex(wrapped);
  };

  const handleNext = (autoPlay = true) => {
    void selectTrack(trackIndex + 1, autoPlay);
  };

  const handlePrevious = () => {
    void selectTrack(trackIndex - 1, true);
  };

  const toggleMute = () => {
    const audioEl = audioElRef.current;
    if (!audioEl) return;
    audioEl.muted = !audioEl.muted;
    setIsMuted(audioEl.muted);
  };

  const handleSeek = (value: number) => {
    const audioEl = audioElRef.current;
    if (!audioEl || !Number.isFinite(value)) return;
    audioEl.currentTime = value;
    setCurrentTime(value);
  };

  const visualMode: VisualizerMode =
    TRACK_MODES[trackIndex % TRACK_MODES.length] ?? "beat-neon";

  useEffect(() => {
    const coverUrl = currentTrack.coverUrl;
    if (visualMode !== "cover-art" || !coverUrl || coverPalettes[coverUrl]) {
      return;
    }
    let cancelled = false;
    void extractCoverPalette(coverUrl).then((palette) => {
      if (cancelled) return;
      setCoverPalettes((prev) => ({ ...prev, [coverUrl]: palette }));
    });
    return () => {
      cancelled = true;
    };
  }, [visualMode, currentTrack.coverUrl, coverPalettes]);

  const activePalette =
    visualMode === "cover-art" && currentTrack.coverUrl
      ? coverPalettes[currentTrack.coverUrl] ?? MODE_PALETTES["cover-art"]
      : MODE_PALETTES[visualMode];

  const progress =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const hasMultipleTracks = tracks.length > 1;
  const sphereColor = isDay ? "#111113" : activePalette.secondary;
  const spotifyEmbedUrl = getSpotifyEmbedUrl(currentTrack.spotifyUrl, isDay);

  const toggleSpotifyEmbed = () => {
    setShowSpotifyEmbed((prev) => {
      const next = !prev;
      if (next && audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause();
      }
      return next;
    });
  };

  return (
    <div
      className={`relative h-full w-full transition-colors duration-300 ${
        isDay ? "bg-white" : "bg-black"
      }`}
    >
      {/* Top-right Spotify Artist link + Day / Night toggle */}
      <div className="pointer-events-none absolute top-0 right-0 z-20 flex items-center gap-2.5 p-4 pt-[max(1rem,env(safe-area-inset-top))] md:p-5">
        <a
          href={SPOTIFY_ARTIST_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open artist on Spotify"
          title="Open artist on Spotify"
          className={`pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold tracking-wide backdrop-blur-xl transition-all duration-300 hover:scale-105 active:scale-95 ${
            isDay
              ? "border-[#1DB954]/40 bg-white/80 text-zinc-900 shadow-[0_8px_24px_rgba(29,185,84,0.14)] hover:border-[#1DB954]/70 hover:bg-[#1DB954]/10"
              : "border-[#1DB954]/40 bg-[#1DB954]/14 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_8px_24px_rgba(29,185,84,0.24)] hover:border-[#1DB954]/70 hover:bg-[#1DB954]/24"
          }`}
        >
          <SpotifyIcon className="h-4.5 w-4.5 shrink-0 text-[#1DB954]" />
          <span>Spotify</span>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="h-3.5 w-3.5 opacity-70"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M7 17L17 7M9 7h8v8"
            />
          </svg>
        </a>

        <button
          type="button"
          onClick={() => setIsDay((prev) => !prev)}
          aria-label={isDay ? "Switch to Night mode" : "Switch to Day mode"}
          title={isDay ? "Night mode" : "Day mode"}
          className={`pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-xl transition-all duration-300 hover:scale-105 active:scale-95 ${
            isDay
              ? "border-black/15 bg-white/75 text-zinc-900 shadow-[0_8px_24px_rgba(0,0,0,0.10)] hover:bg-white"
              : "border-white/20 bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_24px_rgba(0,0,0,0.5)] hover:bg-white/[0.14]"
          }`}
        >
          {isDay ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4.5 w-4.5"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z"
              />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4.5 w-4.5"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path
                strokeLinecap="round"
                d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
              />
            </svg>
          )}
        </button>
      </div>

      {/* Sphere centered vertically between the top edge and the top of the larger player card */}
      <Visualizer
        analyserRef={analyserRef}
        isPlaying={isPlaying}
        color={sphereColor}
        palette={activePalette}
        mode={visualMode}
        isDay={isDay}
        yOffset={2.2}
      />

      {currentTrack.src && (
        <audio
          ref={audioElRef}
          src={currentTrack.src}
          preload="auto"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            if (tracks.length > 1) {
              shouldAutoPlayRef.current = true;
              setCurrentTime(0);
              setDuration(0);
              setTrackIndex((prev) => (prev + 1) % tracks.length);
            } else {
              setIsPlaying(false);
            }
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            setCurrentTime(el.currentTime);
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration((prev) => (prev !== el.duration ? el.duration : prev));
            }
          }}
          onCanPlay={(e) => {
            if (
              Number.isFinite(e.currentTarget.duration) &&
              e.currentTarget.duration > 0
            ) {
              setDuration(e.currentTarget.duration);
            }
          }}
          onLoadedMetadata={(e) => {
            if (
              Number.isFinite(e.currentTarget.duration) &&
              e.currentTarget.duration > 0
            ) {
              setDuration(e.currentTarget.duration);
            }
          }}
          onDurationChange={(e) => {
            if (
              Number.isFinite(e.currentTarget.duration) &&
              e.currentTarget.duration > 0
            ) {
              setDuration(e.currentTarget.duration);
            }
          }}
        />
      )}

      {/* High-end borderless frosted glass player card anchored at the bottom */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-6 md:pb-6">
        <div
          className={`pointer-events-auto relative w-full max-w-[440px] overflow-hidden rounded-[28px] p-5 backdrop-blur-2xl backdrop-saturate-150 transition-colors duration-300 ${
            isDay
              ? "bg-gradient-to-b from-white/85 via-white/65 to-zinc-100/75 shadow-[0_24px_60px_rgba(0,0,0,0.12)]"
              : "bg-gradient-to-b from-white/[0.11] via-white/[0.04] to-black/35 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
          }`}
        >
          {/* Subtle diagonal glass sheen */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${
              isDay
                ? "bg-[radial-gradient(120%_75%_at_12%_0%,rgba(255,255,255,0.75)_0%,rgba(255,255,255,0.15)_45%,transparent_75%)]"
                : "bg-[radial-gradient(120%_75%_at_12%_0%,rgba(255,255,255,0.14)_0%,rgba(255,255,255,0.03)_42%,transparent_72%)]"
            }`}
          />

          {/* Top row: Minimal-radius artwork slot + track metadata */}
          <div className="relative flex items-center gap-4">
            <div
              aria-label={`${currentTrack.title} artwork`}
              className={`relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[4px] ${
                isDay
                  ? "bg-gradient-to-br from-black/[0.06] via-white/60 to-black/[0.08] shadow-[0_8px_20px_rgba(0,0,0,0.08)]"
                  : "bg-gradient-to-br from-white/[0.14] via-white/[0.05] to-black/25 shadow-[0_10px_24px_rgba(0,0,0,0.4)]"
              }`}
            >
              {currentTrack.coverUrl ? (
                <Image
                  key={currentTrack.coverUrl}
                  src={currentTrack.coverUrl}
                  alt={`${currentTrack.title} cover art`}
                  fill
                  unoptimized
                  sizes="80px"
                  className={`object-cover transition-transform duration-700 ease-out ${
                    isPlaying ? "scale-105" : "scale-100"
                  }`}
                />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className={`h-8 w-8 ${
                    isDay
                      ? "text-zinc-800"
                      : "text-white/80 drop-shadow-[0_2px_8px_rgba(255,255,255,0.25)]"
                  }`}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 18V6.75l9-2.25V15.75"
                  />
                  <circle cx="6.75" cy="18" r="2.25" />
                  <circle cx="15.75" cy="15.75" r="2.25" />
                </svg>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p
                className={`truncate text-lg font-semibold tracking-tight ${
                  isDay
                    ? "text-zinc-950"
                    : "text-white drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)]"
                }`}
              >
                {currentTrack.title}
              </p>
              <p
                className={`mt-0.5 truncate text-sm ${
                  isDay ? "text-zinc-600" : "text-zinc-300/80"
                }`}
              >
                {currentTrack.subtitle}
              </p>
              {(tracks.length > 0 || currentTrack.src) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {tracks.length > 0 && (
                    <p
                      className={`inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] tracking-wider uppercase ${
                        isDay
                          ? "bg-black/[0.05] text-zinc-700"
                          : "bg-white/[0.06] text-zinc-300/80"
                      }`}
                    >
                      Track {trackIndex + 1} / {tracks.length}
                    </p>
                  )}

                  {currentTrack.spotifyUrl ? (
                    <a
                      href={currentTrack.spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Listen to ${currentTrack.title} on Spotify`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wide transition-all hover:scale-[1.02] active:scale-[0.98] ${
                        isDay
                          ? "border-[#1DB954]/35 bg-[#1DB954]/12 text-zinc-900 hover:bg-[#1DB954]/20"
                          : "border-[#1DB954]/30 bg-[#1DB954]/15 text-white hover:bg-[#1DB954]/25"
                      }`}
                    >
                      <SpotifyIcon className="h-3 w-3 text-[#1DB954]" />
                      <span>Listen on Spotify</span>
                    </a>
                  ) : (
                    <span
                      title="Add this track's Spotify URL in app/data/spotifyTracks.ts"
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wide ${
                        isDay
                          ? "border-[#1DB954]/25 bg-[#1DB954]/[0.08] text-zinc-700"
                          : "border-[#1DB954]/25 bg-[#1DB954]/10 text-zinc-200/85"
                      }`}
                    >
                      <SpotifyIcon className="h-3 w-3 text-[#1DB954]" />
                      <span>Spotify</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {showSpotifyEmbed && spotifyEmbedUrl && (
            <div className="relative mt-3 overflow-hidden rounded-xl border border-[#1DB954]/25">
              <iframe
                title={`${currentTrack.title} on Spotify`}
                src={spotifyEmbedUrl}
                width="100%"
                height="80"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                className="block border-0"
              />
            </div>
          )}

          {/* Middle row: Glass seek bar + timestamps */}
          <div className="relative mt-4">
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Seek audio position"
              style={{
                background: isDay
                  ? `linear-gradient(to right, rgba(17,17,19,0.9) ${progress}%, rgba(0,0,0,0.12) ${progress}%)`
                  : `linear-gradient(to right, rgba(255,255,255,0.92) ${progress}%, rgba(255,255,255,0.14) ${progress}%)`,
              }}
              className={`h-1.5 w-full cursor-pointer appearance-none rounded-full ${
                isDay
                  ? "day-range accent-zinc-900"
                  : "accent-white"
              }`}
            />
            <div
              className={`mt-1.5 flex items-center justify-between font-mono text-xs tabular-nums ${
                isDay ? "text-zinc-600" : "text-zinc-300/75"
              }`}
            >
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Bottom row: Previous / Play-Pause / Next + Mute */}
          <div className="relative mt-3 flex items-center justify-between">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? "Unmute audio" : "Mute audio"}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                isDay
                  ? "text-zinc-600 hover:bg-black/[0.06] hover:text-zinc-950"
                  : "text-zinc-300/80 hover:bg-white/[0.1] hover:text-white"
              }`}
            >
              {isMuted ? (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6"
                  />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07"
                  />
                </svg>
              )}
            </button>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handlePrevious}
                disabled={!hasMultipleTracks}
                aria-label="Previous track"
                className={`flex h-11 w-11 items-center justify-center rounded-full transition-all disabled:cursor-not-allowed disabled:opacity-35 ${
                  isDay
                    ? "text-zinc-900 hover:bg-black/[0.06]"
                    : "text-white/85 hover:bg-white/[0.12] hover:text-white"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  <path d="M6 6h2v12H6V6zm3.5 6l8.5 6V6l-8.5 6z" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => void togglePlay()}
                disabled={!currentTrack.src}
                aria-label={isPlaying ? "Pause" : "Play"}
                className={`flex h-14 w-14 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 disabled:opacity-40 ${
                  isDay
                    ? "bg-gradient-to-b from-zinc-900 to-black text-white shadow-[0_10px_24px_rgba(0,0,0,0.22)]"
                    : "bg-gradient-to-b from-white to-zinc-200 text-zinc-950 shadow-[0_0_24px_rgba(255,255,255,0.25)]"
                }`}
              >
                {isPlaying ? (
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="h-6 w-6"
                    aria-hidden="true"
                  >
                    <rect x="6" y="5" width="4" height="14" rx="1" />
                    <rect x="14" y="5" width="4" height="14" rx="1" />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="ml-0.5 h-6 w-6"
                    aria-hidden="true"
                  >
                    <path d="M8 5.14v13.72a1 1 0 001.52.85l11-6.86a1 1 0 000-1.7l-11-6.86A1 1 0 008 5.14z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleNext(true)}
                disabled={!hasMultipleTracks}
                aria-label="Next track"
                className={`flex h-11 w-11 items-center justify-center rounded-full transition-all disabled:cursor-not-allowed disabled:opacity-35 ${
                  isDay
                    ? "text-zinc-900 hover:bg-black/[0.06]"
                    : "text-white/85 hover:bg-white/[0.12] hover:text-white"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  <path d="M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z" />
                </svg>
              </button>
            </div>

            {/* Right slot: Spotify Embed toggle (when linked) or spacer to keep transport centered */}
            {spotifyEmbedUrl ? (
              <button
                type="button"
                onClick={toggleSpotifyEmbed}
                aria-label={
                  showSpotifyEmbed
                    ? "Hide Spotify player embed"
                    : "Show Spotify player embed"
                }
                aria-expanded={showSpotifyEmbed}
                title={
                  showSpotifyEmbed
                    ? "Hide Spotify embed"
                    : "Open Spotify embed"
                }
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                  showSpotifyEmbed
                    ? "bg-[#1DB954]/20 text-[#1DB954] ring-1 ring-[#1DB954]/40"
                    : isDay
                      ? "text-[#1DB954] hover:bg-[#1DB954]/12"
                      : "text-[#1DB954] hover:bg-[#1DB954]/15"
                }`}
              >
                <SpotifyIcon className="h-5 w-5" />
              </button>
            ) : (
              <div className="h-10 w-10" aria-hidden="true" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
