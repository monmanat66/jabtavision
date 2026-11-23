let csrfToken = "";
export function setCsrfToken(value: string) {
  csrfToken = value;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
// Cancellation is an expected result when a component unmounts or changes filters.
export const REQUEST_CANCELLED = Symbol("request-cancelled");
export async function requestJson(
  url: string,
  options: RequestInit = {},
): Promise<unknown> {
  if (options.signal?.aborted) return REQUEST_CANCELLED;
  const headers = new Headers(options.headers);
  if (
    csrfToken &&
    options.method &&
    !["GET", "HEAD"].includes(options.method.toUpperCase())
  )
    headers.set("X-CSRF-Token", csrfToken);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (options.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      cache: "no-store",
      credentials: "same-origin",
      headers,
    });
  } catch (error) {
    if (options.signal?.aborted) return REQUEST_CANCELLED;
    throw error;
  }
  if (options.signal?.aborted) return REQUEST_CANCELLED;
  if (response.status === 204 || response.status === 205) return null;
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (options.signal?.aborted) return REQUEST_CANCELLED;
    throw new ApiError("บริการส่งข้อมูลที่ไม่ถูกต้อง กรุณาลองอีกครั้ง", response.status);
  }
  if (options.signal?.aborted) return REQUEST_CANCELLED;
  const message =
    data &&
    typeof data === "object" &&
    "error" in data &&
    typeof data.error === "string"
      ? data.error
      : "";
  if (!response.ok || message)
    throw new ApiError(
      message ||
        (response.status === 401
          ? "กรุณาเข้าสู่ระบบเพื่อดำเนินการ"
          : response.status === 403
            ? "คุณไม่มีสิทธิ์ดำเนินการนี้"
            : `ไม่สามารถดำเนินการได้ (${response.status})`),
      response.status,
    );
  return data;
}
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "เกิดข้อผิดพลาด กรุณาลองอีกครั้ง";
