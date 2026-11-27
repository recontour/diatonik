import fs from "node:fs/promises";
import path from "node:path";
import { Suspense } from "react";
import { parseFile } from "music-metadata";
import VisualizerExperience, {
  type TrackItem,
} from "./components/VisualizerExperience";
import {
  SPOTIFY_TRACK_URLS,
  normalizeSpotifyUrl,
} from "./data/spotifyTracks";

const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".ogg", ".m4a", ".flac"]);

async function getAudioTracks(): Promise<TrackItem[]> {
  const audioDir = path.join(process.cwd(), "public", "audio");
  try {
    const entries = await fs.readdir(audioDir, { withFileTypes: true });
    const audioFiles = entries
      .filter(
        (entry) =>
          entry.isFile() &&
          AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    const tracks = await Promise.all(
      audioFiles.map(async (entry): Promise<TrackItem> => {
        const fallbackTitle = path.basename(
          entry.name,
          path.extname(entry.name)
        );
        const filePath = path.join(audioDir, entry.name);

        let title = fallbackTitle;
        let subtitle = "Local Audio";
        let hasArtwork = false;

        try {
          const metadata = await parseFile(filePath, { skipPostHeaders: true });
          if (metadata.common.title?.trim()) {
            title = metadata.common.title.trim();
          }
          if (metadata.common.artist?.trim()) {
            subtitle = metadata.common.artist.trim();
          }
          hasArtwork = Boolean(metadata.common.picture?.[0]?.data.length);
        } catch {
          // Fall back to filename metadata when tags cannot be parsed
        }

        return {
          title,
          subtitle,
          src: `/audio/${encodeURIComponent(entry.name)}`,
          coverUrl: hasArtwork
            ? `/api/artwork?file=${encodeURIComponent(entry.name)}`
            : undefined,
          spotifyUrl: normalizeSpotifyUrl(SPOTIFY_TRACK_URLS[entry.name]),
          color: "#d4d4d8",
        };
      })
    );

    return tracks;
  } catch {
    return [];
  }
}

async function AudioExperienceLoader() {
  const tracks = await getAudioTracks();
  return <VisualizerExperience tracks={tracks} />;
}

export default function Home() {
  return (
    <main className="relative flex h-dvh w-screen items-center justify-center overflow-hidden bg-[#040407]">
      {/* Subtle ambient glow behind the vertical tablet frame on desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(circle_at_center,rgba(88,101,242,0.12)_0%,rgba(4,4,7,0)_60%)] md:block"
      />

      {/* Full-bleed on mobile; centered vertical tablet frame (3:4 portrait) on desktop */}
      <section
        aria-label="Visualizer Window"
        className="relative h-full w-full overflow-hidden bg-black md:h-[min(88dvh,920px)] md:w-auto md:aspect-[3/4] md:max-w-[calc(100vw-3rem)] md:rounded-[28px] md:border md:border-white/10 md:shadow-[0_32px_96px_rgba(0,0,0,0.85),0_0_80px_rgba(88,101,242,0.12)]"
      >
        <Suspense fallback={<div className="h-full w-full bg-black" />}>
          <AudioExperienceLoader />
        </Suspense>
      </section>
    </main>
  );
}
