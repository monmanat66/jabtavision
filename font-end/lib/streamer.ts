import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
type Stream = {
  cameraId?: string;
  process: ChildProcess;
  error: string;
  lastUsed: number;
  started: number;
  exited: boolean;
};
const state = globalThis as typeof globalThis & {
  jabtavisionStreamsV2?: Map<string, Stream>;
};
const streams = (state.jabtavisionStreamsV2 ??= new Map<string, Stream>());
export const sanitizeId = (id: string) =>
  "cam_" + createHash("sha256").update(id).digest("hex").slice(0, 24);
export const getHlsRoot = () => path.join(process.cwd(), "data", "hls");
export function isRunning(id: string) {
  const entry = streams.get(id);
  if (entry) entry.lastUsed = Date.now();
  return (
    !!entry &&
    !entry.exited &&
    !entry.process.killed &&
    entry.process.exitCode === null
  );
}
export function playlistReady(id: string) {
  if (!isRunning(id)) return false;
  try {
    return (
      Date.now() -
        fs.statSync(path.join(getHlsRoot(), id, "stream.m3u8")).mtimeMs <
      20000
    );
  } catch {
    return false;
  }
}
export const lastLog = (id: string) => streams.get(id)?.error || "";
export function startStream(id: string, rtsp: string, cameraId?: string) {
  if (!/^cam_[a-f0-9]{24}$/.test(id)) throw Error("รหัสสตรีมไม่ถูกต้อง");
  if (isRunning(id)) return;
  const previous = streams.get(id);
  if (previous && Date.now() - previous.started < 10000)
    throw Error(previous.error || "กำลังลองเชื่อมต่อกล้องใหม่ กรุณารอสักครู่");
  if ([...streams.values()].filter((s) => !s.exited).length >= 8)
    throw Error("มีสตรีมเปิดอยู่ครบจำนวนแล้ว กรุณาลองใหม่ในอีกสักครู่");
  const dir = path.join(getHlsRoot(), id);
  fs.mkdirSync(dir, { recursive: true });
  for (const file of fs.readdirSync(dir)) {
    if (/^(stream\.m3u8|seg_\d+\.ts)$/.test(file))
      fs.unlinkSync(path.join(dir, file));
  }
  const child = spawn(
    "ffmpeg",
    [
      "-nostdin",
      "-y",
      "-loglevel",
      "error",
      "-rtsp_transport",
      "tcp",
      "-timeout",
      "15000000",
      "-i",
      rtsp,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-tune",
      "zerolatency",
      "-pix_fmt",
      "yuv420p",
      "-g",
      "50",
      "-sc_threshold",
      "0",
      "-f",
      "hls",
      "-hls_time",
      "2",
      "-hls_list_size",
      "5",
      "-hls_flags",
      "delete_segments+independent_segments",
      "-hls_segment_filename",
      path.join(dir, "seg_%06d.ts"),
      path.join(dir, "stream.m3u8"),
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const entry: Stream = {
    cameraId,
    process: child,
    error: "",
    lastUsed: Date.now(),
    started: Date.now(),
    exited: false,
  };
  streams.set(id, entry);
  // Keep credentials and raw ffmpeg diagnostics out of browser responses.
  child.stderr?.on("data", () => {
    entry.error = "เชื่อมต่อภาพจากกล้องไม่ได้ กรุณาตรวจ URL และเครือข่ายของกล้อง";
  });
  child.on("error", (e: NodeJS.ErrnoException) => {
    entry.error =
      e.code === "ENOENT" ? "เซิร์ฟเวอร์ยังไม่ได้ติดตั้ง FFmpeg" : "เริ่มระบบสตรีมไม่สำเร็จ";
    entry.exited = true;
  });
  const idle = setInterval(() => {
    if (Date.now() - entry.lastUsed > 90000) {
      child.kill("SIGTERM");
      const force = setTimeout(() => {
        if (!entry.exited) child.kill("SIGKILL");
      }, 3000);
      force.unref();
      clearInterval(idle);
    }
  }, 15000);
  idle.unref();
  child.on("exit", () => {
    entry.exited = true;
    clearInterval(idle);
    if (!entry.error) entry.error = "กล้องหยุดส่งภาพ กรุณาเชื่อมต่อใหม่";
  });
}

export function streamCameraId(id: string) {
  return streams.get(id)?.cameraId;
}
