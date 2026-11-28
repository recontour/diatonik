export const SPOTIFY_ARTIST_URL =
  "https://open.spotify.com/artist/2aHrW7i71dAxtWTYkkqjJL";

/**
 * Map audio filenames in `public/audio/` to their Spotify track URLs.
 * Paste full `https://open.spotify.com/track/...` links (or `spotify:track:...` URIs) here.
 */
export const SPOTIFY_TRACK_URLS: Record<string, string> = {
  "Conjuring - Original Mix.mp3": "",
  "My Body.mp3": "",
  "New Life - Original Mix.mp3": "",
  "Tokyo Drift.mp3": "",
};

const SPOTIFY_URI_RE =
  /^spotify:(track|album|playlist|episode|artist):([a-zA-Z0-9]+)$/;
const SPOTIFY_URL_TYPES = new Set([
  "track",
  "album",
  "playlist",
  "episode",
  "artist",
]);

function parseSpotifyResource(
  rawUrl?: string
): { type: string; id: string } | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;

  const uriMatch = SPOTIFY_URI_RE.exec(trimmed);
  if (uriMatch) {
    return { type: uriMatch[1], id: uriMatch[2] };
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== "https:" ||
      (parsed.hostname !== "open.spotify.com" &&
        parsed.hostname !== "play.spotify.com")
    ) {
      return null;
    }

    const segments = parsed.pathname.split("/").filter(Boolean);
    // Handle optional locale prefixes like /intl-en/track/<id> and /embed/track/<id>
    const filtered = segments.filter(
      (seg, idx) =>
        !(idx === 0 && seg.startsWith("intl-")) && seg !== "embed"
    );

    if (filtered.length >= 2 && SPOTIFY_URL_TYPES.has(filtered[0])) {
      return { type: filtered[0], id: filtered[1] };
    }
  } catch {
    return null;
  }

  return null;
}

export function normalizeSpotifyUrl(rawUrl?: string): string | undefined {
  const resource = parseSpotifyResource(rawUrl);
  if (!resource) return undefined;
  return `https://open.spotify.com/${resource.type}/${resource.id}`;
}

export function getSpotifyEmbedUrl(
  rawUrl?: string,
  isDay = false
): string | undefined {
  const resource = parseSpotifyResource(rawUrl);
  if (!resource) return undefined;
  const theme = isDay ? "1" : "0";
  return `https://open.spotify.com/embed/${resource.type}/${resource.id}?utm_source=generator&theme=${theme}`;
}
