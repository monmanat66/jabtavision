import { validateRtsp } from "./rtsp";
import { proxyDataApi } from "./data-api.mjs";
export async function getCameraRtsp(
  id: string,
  request: Request,
): Promise<string | null> {
  const endpoint =
    process.env.AUTH_ENABLED === "1" ? "auth/media" : "admin/cameras";
  const query =
    process.env.AUTH_ENABLED === "1"
      ? `camera_id=${encodeURIComponent(id)}`
      : `id=${encodeURIComponent(id)}`;
  const response = await proxyDataApi(
    new Request(`http://localhost/api/${endpoint}?${query}`, {
      headers: request.headers,
      signal: request.signal,
    }),
    endpoint,
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "โหลดข้อมูลการเชื่อมต่อกล้องไม่สำเร็จ");
  const rtsp =
    process.env.AUTH_ENABLED === "1" ? data.rtsp_url : data.camera?.rtsp_url;
  return typeof rtsp === "string" ? validateRtsp(rtsp) : null;
}
