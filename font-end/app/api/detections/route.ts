import { proxyDataApi } from "@/lib/data-api.mjs";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return proxyDataApi(request, "detections");
}

export function POST(request: Request) {
  return proxyDataApi(request, "detections");
}
