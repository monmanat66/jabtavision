import { proxyDataApi } from "@/lib/data-api.mjs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return proxyDataApi(request, "notifications");
}
