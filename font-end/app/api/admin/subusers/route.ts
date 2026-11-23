import { proxyDataApi } from "@/lib/data-api.mjs";
export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return proxyDataApi(request, "admin/subusers");
}
export function POST(request: Request) {
  return proxyDataApi(request, "admin/subusers");
}
