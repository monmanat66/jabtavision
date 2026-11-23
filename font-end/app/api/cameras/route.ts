import { proxyDataApi } from "@/lib/data-api.mjs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const response = await proxyDataApi(request, "cameras");
  if (!response.ok) return response;
  const data = await response.json().catch(() => null);
  if (
    !data ||
    !Array.isArray(data.cameras) ||
    data.cameras.some(
      (camera: unknown) =>
        !camera || typeof camera !== "object" || Array.isArray(camera),
    )
  )
    return Response.json(
      { error: "รูปแบบรายการกล้องจากบริการข้อมูลไม่ถูกต้อง" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  // Public camera lists never contain stream credentials or private configuration.
  const cameras = data.cameras.map((camera: Record<string, unknown>) => ({
    id: camera.id,
    name: camera.name,
    location: camera.location,
    enabled: camera.enabled,
    status: camera.status,
    description: camera.description,
    line_x_percent: camera.line_x_percent,
    line_position_percent: camera.line_position_percent,
    process_every: camera.process_every,
    confidence: camera.confidence,
    imgsz: camera.imgsz,
    created_at: camera.created_at,
    updated_at: camera.updated_at,
  }));
  return Response.json(
    { cameras, updatedAt: data.updatedAt },
    { headers: { "Cache-Control": "no-store" } },
  );
}
