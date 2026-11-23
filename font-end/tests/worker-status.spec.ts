import { test, expect } from "./setup";
test("worker panel separates a healthy manager from a camera RTSP failure and a stale heartbeat", async ({
  page,
}) => {
  let stale = false;
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: [] } }),
  );
  await page.route("**/api/workers", (r) =>
    r.fulfill({
      json: {
        worker: {
          name: "vehicle-ai",
          state: stale ? "stale" : "running",
          startedAt: "2026-11-22T15:00:00Z",
          heartbeatAt: "2026-11-22T15:01:00Z",
        },
        cameras: [
          {
            cameraId: "4",
            cameraName: "ทางออก กลาง",
            state: stale ? "unknown" : "reconnecting",
            failureCount: 12,
            lastFrameAt: null,
            lastFailedAt: "2026-11-22T15:01:00Z",
          },
          {
            cameraId: "1",
            cameraName: "ทางเข้า หน้า",
            state: stale ? "unknown" : "running",
            failureCount: 0,
            lastFrameAt: "2026-11-22T15:01:00Z",
            lastFailedAt: null,
          },
        ],
      },
    }),
  );
  await page.goto("/cameras");
  const panel = page.getByRole("region", { name: "สถานะ Worker" });
  await expect(panel.getByRole("status")).toContainText("บริการหลัก: กำลังทำงาน");
  await panel.locator("summary").click();
  await expect(
    panel.getByRole("row").filter({ hasText: "ทางออก กลาง" }),
  ).toContainText("กำลังเชื่อมต่อ RTSP ใหม่");
  await expect(
    panel.getByRole("row").filter({ hasText: "ทางเข้า หน้า" }),
  ).toContainText("กำลังทำงาน");
  stale = true;
  await panel.getByRole("button", { name: "ตรวจสอบสถานะ" }).click();
  await expect(panel.getByRole("status")).toContainText("ขาดสัญญาณจาก Worker");
  await expect(
    panel.getByRole("row").filter({ hasText: "ทางเข้า หน้า" }),
  ).toContainText("ยังยืนยันสถานะไม่ได้");
});
