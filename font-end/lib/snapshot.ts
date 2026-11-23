import { spawn } from "node:child_process";

const state = globalThis as typeof globalThis & { jabtaSnapshots?: number };
export async function captureSnapshot(
  rtsp: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  if ((state.jabtaSnapshots ?? 0) >= 4)
    throw Error("มีการดึงภาพพร้อมกันหลายกล้อง กรุณาลองอีกครั้ง");
  if (signal.aborted) throw Error("ยกเลิกการดึงภาพแล้ว");
  state.jabtaSnapshots = (state.jabtaSnapshots ?? 0) + 1;
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const child = spawn(
        "ffmpeg",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-rtsp_transport",
          "tcp",
          "-timeout",
          "8000000",
          "-i",
          rtsp,
          "-an",
          "-frames:v",
          "1",
          "-vf",
          "scale=1280:1280:force_original_aspect_ratio=decrease",
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "pipe:1",
        ],
        { stdio: ["ignore", "pipe", "ignore"] },
      );
      const chunks: Buffer[] = [];
      let size = 0,
        settled = false;
      function finish(error?: string) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        if (error) {
          child.kill("SIGKILL");
          reject(Error(error));
        } else resolve(new Uint8Array(Buffer.concat(chunks)));
      }
      const abort = () => finish("ยกเลิกการดึงภาพแล้ว");
      const timer = setTimeout(
        () => finish("ดึงภาพไม่สำเร็จในเวลาที่กำหนด กรุณาตรวจเครือข่ายและ URL กล้อง"),
        12000,
      );
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      child.stdout.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 8 * 1024 * 1024) finish("ภาพจากกล้องมีขนาดใหญ่เกินไป");
        else chunks.push(chunk);
      });
      child.on("error", (error: NodeJS.ErrnoException) =>
        finish(
          error.code === "ENOENT"
            ? "เซิร์ฟเวอร์ยังไม่ได้ติดตั้ง FFmpeg"
            : "เริ่มดึงภาพจากกล้องไม่สำเร็จ",
        ),
      );
      child.on("close", (code) => {
        if (code !== 0 || !size)
          finish("ดึงภาพจากกล้องไม่ได้ กรุณาตรวจ URL และการเชื่อมต่อ");
        else finish();
      });
    });
  } finally {
    state.jabtaSnapshots = Math.max(0, (state.jabtaSnapshots ?? 1) - 1);
  }
}
