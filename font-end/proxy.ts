import { NextRequest, NextResponse } from "next/server";
export function proxy(request: NextRequest) {
  if (process.env.AUTH_ENABLED !== "1") return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/")) {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      const origin = request.headers.get("origin");
      if (origin && origin !== `${request.nextUrl.protocol}//${request.headers.get("host") || request.nextUrl.host}`)
        return NextResponse.json(
          { error: "ไม่อนุญาตคำขอจากเว็บไซต์อื่น" },
          { status: 403 },
        );
    }
    return NextResponse.next();
  }
  if (path === "/login" || request.cookies.has("jabtavision_session"))
    return NextResponse.next();
  const url = new URL("/login", request.url);
  url.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(url);
}
export const config = {
  matcher: [
    "/((?!_next|fonts/|brands/|favicon.ico|.*\\.(?:png|jpg|svg|woff2?|ttf)$).*)",
  ],
};
