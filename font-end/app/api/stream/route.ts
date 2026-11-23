import { authorizeMedia } from "@/lib/media-auth";
import { NextRequest, NextResponse } from "next/server";
import {
  startStream,
  isRunning,
  playlistReady,
  lastLog,
  sanitizeId,
} from "@/lib/streamer";
import { getCameraRtsp } from "@/lib/cameras";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id || id.length > 200)
      return NextResponse.json(
        { error: "กรุณาระบุกล้องที่ต้องการดูภาพ" },
        { status: 400, headers },
      );
    const denied = await authorizeMedia(req, id);
    if (denied) return denied;
    const rtsp = await getCameraRtsp(id, req);
    if (!rtsp)
      return NextResponse.json(
        { error: "กล้องนี้ยังไม่ได้ตั้งค่า URL สตรีม" },
        { status: 422, headers },
      );
    let url: URL;
    try {
      url = new URL(rtsp);
    } catch {
      return NextResponse.json(
        { error: "URL สตรีมของกล้องไม่ถูกต้อง" },
        { status: 422, headers },
      );
    }
    if (!["rtsp:", "rtsps:"].includes(url.protocol))
      return NextResponse.json(
        { error: "URL สตรีมต้องใช้ RTSP" },
        { status: 422, headers },
      );
    // A source-specific ID prevents reusing an already-running process for a different source.
    const sid = sanitizeId(`${id}:authenticated:${rtsp}`);
    if (!isRunning(sid)) startStream(sid, rtsp, id);
    return NextResponse.json(
      {
        streamType: /\/Streaming\/channels\/\d+02\/?$/i.test(url.pathname)
          ? "sub"
          : "configured",
        running: isRunning(sid),
        ready: playlistReady(sid),
        playlist: `/api/hls/${sid}/stream.m3u8`,
        ...(!isRunning(sid) && lastLog(sid) ? { error: lastLog(sid) } : {}),
      },
      { headers },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "เริ่มสตรีมไม่สำเร็จ" },
      { status: 502, headers },
    );
  }
}
