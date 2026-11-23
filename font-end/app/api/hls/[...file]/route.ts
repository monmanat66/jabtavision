import { authorizeMedia } from "@/lib/media-auth";
import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { getHlsRoot, isRunning, streamCameraId } from "@/lib/streamer";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ file: string[] }> },
) {
  const { file } = await params;
  if (
    file.length !== 2 ||
    !/^cam_[a-f0-9]{24}$/.test(file[0]) ||
    !/^(stream\.m3u8|seg_\d+\.ts)$/.test(file[1])
  )
    return new NextResponse("Not found", { status: 404 });
  if (process.env.AUTH_ENABLED === "1") {
    const cameraId = streamCameraId(file[0]);
    if (!cameraId) return new NextResponse("Not found", { status: 404 });
    const denied = await authorizeMedia(req, cameraId);
    if (denied) return denied;
  }
  if (!isRunning(file[0]))
    return new NextResponse("Stream ended", { status: 404 });
  try {
    const root = await fs.realpath(getHlsRoot()),
      resolved = await fs.realpath(path.join(root, ...file));
    if (!resolved.startsWith(root + path.sep))
      return new NextResponse("Not found", { status: 404 });
    const data = await fs.readFile(resolved);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": file[1].endsWith(".m3u8")
          ? "application/vnd.apple.mpegurl"
          : "video/mp2t",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
