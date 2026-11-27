import fs from "node:fs/promises";
import path from "node:path";
import { parseFile } from "music-metadata";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawFile = searchParams.get("file");

  if (!rawFile) {
    return new Response("Missing file parameter", { status: 400 });
  }

  const audioDir = path.resolve(process.cwd(), "public", "audio");
  const safeName = path.basename(rawFile);
  const filePath = path.resolve(audioDir, safeName);

  if (!filePath.startsWith(audioDir + path.sep)) {
    return new Response("Invalid file path", { status: 400 });
  }

  try {
    await fs.access(filePath);
    const metadata = await parseFile(filePath, { skipPostHeaders: true });
    const picture = metadata.common.picture?.[0];

    if (!picture || !picture.data.length) {
      return new Response("Artwork not found", { status: 404 });
    }

    return new Response(new Uint8Array(picture.data), {
      status: 200,
      headers: {
        "Content-Type": picture.format || "image/jpeg",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return new Response("Artwork not found", { status: 404 });
  }
}
