/** Server-side gateway to the API service that owns the MariaDB connection. */
export async function proxyDataApi(request, endpoint) {
  const headers = new Headers({ "Cache-Control": "no-store, max-age=0" });
  const failure = (error, status) =>
    Response.json({ error }, { status, headers });
  if (!process.env.DATA_API_BASE_URL) {
    return failure("ยังไม่ได้ตั้งค่า DATA_API_BASE_URL สำหรับ API ของ MariaDB", 503);
  }

  try {
    let base;
    try {
      base = new URL(process.env.DATA_API_BASE_URL);
    } catch {
      return failure("DATA_API_BASE_URL ไม่ถูกต้อง", 503);
    }
    if (
      !["http:", "https:"].includes(base.protocol) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    ) {
      return failure("DATA_API_BASE_URL ไม่ถูกต้อง", 503);
    }
    const target = new URL(`${base.href.replace(/\/+$/, "")}/${endpoint}`);
    target.search = new URL(request.url).search;
    const upstreamHeaders = new Headers({ Accept: "application/json" });
    // Preserve per-user authorization; the optional service key stays on the server.
    for (const name of ["authorization", "cookie", "content-type", "x-csrf-token"]) {
      const value = request.headers.get(name);
      if (value) upstreamHeaders.set(name, value);
    }
    if (process.env.AUTH_ENABLED === "1") upstreamHeaders.set("X-Jabta-Browser", "1");
    if (process.env.DATA_API_KEY)
      upstreamHeaders.set("X-API-Key", process.env.DATA_API_KEY);

    const response = await fetch(target, {
      method: request.method,
      headers: upstreamHeaders,
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]),
    });
    // Do not forward redirects or HTML login/error pages to JSON consumers.
    if (response.status >= 300 && response.status < 400) {
      return failure("API ของ MariaDB ส่ง redirect ที่ไม่รองรับ", 502);
    }
    if ([204, 205, 304].includes(response.status)) {
      return new Response(null, { status: response.status, headers });
    }
    const contentType = response.headers.get("content-type") || "";
    if (!/\bapplication\/(?:[\w.-]+\+)?json\b/i.test(contentType)) {
      return failure("API ของ MariaDB ต้องส่งข้อมูล JSON", 502);
    }
    const data = await response.json();
    for (const cookie of response.headers.getSetCookie?.() ?? []) headers.append("Set-Cookie", cookie);
    return Response.json(data, { status: response.status, headers });
  } catch (error) {
    const timeout =
      error?.name === "TimeoutError" || error?.name === "AbortError";
    return failure(
      timeout
        ? "API ของ MariaDB ใช้เวลาตอบกลับนานเกินไป"
        : "เชื่อมต่อ API ของ MariaDB ไม่สำเร็จ",
      timeout ? 504 : 502,
    );
  }
}
