import { authorizeMedia } from "@/lib/media-auth";
import { getCameraRtsp } from "@/lib/cameras";
import { captureSnapshot } from "@/lib/snapshot";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
export async function POST(request: Request) {
  try {
    let data;
    try {
      data = await request.json();
    } catch {
      return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 400, headers });
    }
    if (!data || typeof data !== "object" || Array.isArray(data))
      return Response.json({ error: "คำขอไม่ถูกต้อง" }, { status: 400, headers });
    const denied = await authorizeMedia(
      request,
      typeof data.id === "string" ? data.id : undefined,
      !!data.rtsp_url,
    );
    if (denied) return denied;
    let rtsp = typeof data.rtsp_url === "string" ? data.rtsp_url.trim() : "";
    if (!rtsp && typeof data.id === "string" && data.id.length <= 200)
      rtsp = (await getCameraRtsp(data.id, request)) ?? "";
    if (!rtsp || rtsp.length > 2048)
      return Response.json(
        { error: "กรุณาระบุ URL กล้อง หรือเลือกกล้องที่บันทึกไว้" },
        { status: 422, headers },
      );
    try {
      const url = new URL(rtsp);
      if (!["rtsp:", "rtsps:"].includes(url.protocol) || !url.hostname)
        throw Error();
    } catch {
      return Response.json(
        { error: "URL กล้องต้องเป็น rtsp:// หรือ rtsps:// ที่ถูกต้อง" },
        { status: 422, headers },
      );
    }
    const image = await captureSnapshot(rtsp, request.signal);
    return new Response(new Uint8Array(image), {
      headers: { ...headers, "Content-Type": "image/jpeg" },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "ดึงภาพจากกล้องไม่ได้" },
      { status: 502, headers },
    );
  }
}
