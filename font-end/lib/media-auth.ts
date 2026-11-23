import { proxyDataApi } from "./data-api.mjs";
import type { AuthUser } from "./auth";
export async function authorizeMedia(
  request: Request,
  cameraId?: string,
  custom = false,
): Promise<Response | null> {
  if (process.env.AUTH_ENABLED !== "1") return null;
  const response = await proxyDataApi(
    new Request(new URL("/api/auth/me", request.url), {
      headers: request.headers,
      signal: request.signal,
    }),
    "auth/me",
  );
  if (!response.ok) return response;
  const { user } = (await response.json()) as { user: AuthUser };
  if (
    user.must_change_password ||
    !user.permissions.includes("live.view") ||
    (custom && !user.permissions.includes("cameras.manage")) ||
    (cameraId &&
      user.camera_ids !== null &&
      !user.camera_ids.includes(cameraId))
  )
    return Response.json(
      { error: "คุณไม่มีสิทธิ์เข้าถึงภาพกล้องนี้" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  return null;
}
