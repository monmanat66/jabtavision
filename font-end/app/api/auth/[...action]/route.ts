import { proxyDataApi } from "@/lib/data-api.mjs";
export const dynamic = "force-dynamic";
async function handle(
  request: Request,
  { params }: { params: Promise<{ action: string[] }> },
) {
  const { action } = await params;
  const endpoint = action.join("/");
  if (!/^(login|logout|password|me|roles|users(?:\/[0-9]+)?)$/.test(endpoint))
    return Response.json({ error: "ไม่พบรายการ" }, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");
    if (origin && origin !== `${new URL(request.url).protocol}//${request.headers.get("host") || new URL(request.url).host}`)
      return Response.json(
        { error: "ไม่อนุญาตคำขอจากเว็บไซต์อื่น" },
        { status: 403 },
      );
  }
  return proxyDataApi(request, `auth/${endpoint}`);
}
export { handle as GET, handle as POST, handle as PATCH };
