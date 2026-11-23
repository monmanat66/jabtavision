import { REQUEST_CANCELLED } from "./client-api";

/** Limit card snapshots so opening a camera list cannot exhaust FFmpeg slots. */
type Job = {
  id: string;
  signal: AbortSignal;
  resolve: (result: Blob | typeof REQUEST_CANCELLED) => void;
  onAbort: () => void;
  reject: (error: unknown) => void;
};
const queue: Job[] = [];
let active = 0;
const cache = new Map<string, { blob: Blob; time: number }>();
function drain() {
  while (active < 3 && queue.length) {
    const job = queue.shift()!;
    if (job.signal.aborted) {
      job.signal.removeEventListener("abort", job.onAbort);
      job.resolve(REQUEST_CANCELLED);
      continue;
    }
    active++;
    void (async () => {
      try {
        const response = await fetch("/api/camera-snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: job.id }),
          signal: AbortSignal.any([job.signal, AbortSignal.timeout(16000)]),
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!response.ok) throw Error("ดึงภาพพรีวิวไม่ได้");
        if (!response.headers.get("content-type")?.startsWith("image/"))
          throw Error("รูปแบบภาพไม่ถูกต้อง");
        const blob = await response.blob();
        if (job.signal.aborted) {
          job.resolve(REQUEST_CANCELLED);
          return;
        }
        if (cache.size >= 50) cache.delete(cache.keys().next().value!);
        cache.set(job.id, { blob, time: Date.now() });
        job.resolve(blob);
      } catch (error) {
        if (job.signal.aborted) job.resolve(REQUEST_CANCELLED);
        else job.reject(error);
      } finally {
        job.signal.removeEventListener("abort", job.onAbort);
        active--;
        drain();
      }
    })();
  }
}
export function cameraThumbnail(
  id: string,
  signal: AbortSignal,
  force = false,
): Promise<Blob | typeof REQUEST_CANCELLED> {
  if (signal.aborted) return Promise.resolve(REQUEST_CANCELLED);
  const saved = cache.get(id);
  if (!force && saved && Date.now() - saved.time < 45000)
    return Promise.resolve(saved.blob);
  return new Promise((resolve, reject) => {
    const job: Job = {
      id,
      signal,
      resolve,
      reject,
      onAbort: () => {
        const index = queue.indexOf(job);
        if (index >= 0) queue.splice(index, 1);
        // Cancellation is a result, never a rejected consumer promise.
        resolve(REQUEST_CANCELLED);
      },
    };
    signal.addEventListener("abort", job.onAbort, { once: true });
    queue.push(job);
    drain();
  });
}
