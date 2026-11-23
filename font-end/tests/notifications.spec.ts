import { test, expect } from "./setup";
test("RTSP alert badge shows a camera incident and clears after recovery", async ({
  page,
}) => {
  let recovered = false;
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: [] } }),
  );
  await page.route("**/api/notifications", (r) =>
    r.fulfill({
      json: {
        activeCount: recovered ? 0 : 1,
        threshold: 11,
        notifications: [
          {
            id: "4",
            cameraName: "ทางออก กลาง",
            failureCount: recovered ? 0 : 11,
            active: !recovered,
            startedAt: "2026-11-22T07:00:00Z",
            lastFailedAt: "2026-11-22T07:02:00Z",
            recoveredAt: recovered ? "2026-11-22T07:03:00Z" : null,
          },
        ],
      },
    }),
  );
  await page.goto("/cameras");
  const bell = page.getByRole("button", { name: "การแจ้งเตือน", exact: true });
  await expect(bell).toContainText("1");
  await bell.click();
  await expect(page.getByRole("dialog")).toContainText(
    "เชื่อมต่อ RTSP ไม่สำเร็จ 11 ครั้งติดต่อกัน",
  );
  await expect(page.getByRole("dialog")).toContainText("ทางออก กลาง");
  await page.getByRole("link", { name: "ไปตรวจสอบกล้อง" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  recovered = true;
  await page.reload();
  await expect(bell.locator(".notification-count")).toHaveCount(0);
  await bell.click();
  await expect(page.getByRole("dialog")).toContainText("กลับมาอ่านภาพได้แล้ว");
});
