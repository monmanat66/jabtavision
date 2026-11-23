import { test, expect } from "./setup";
import { cameras } from "./fixtures";
const frame =
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#758ca2"/></svg>';
test("cards load real-image responses automatically while disabled cameras stay idle", async ({
  page,
}) => {
  const requested: string[] = [];
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/camera-snapshot", (r) => {
    requested.push(r.request().postDataJSON().id);
    return r.fulfill({ contentType: "image/svg+xml", body: frame });
  });
  await page.goto("/cameras");
  await expect(page.locator(".camera-preview-image")).toHaveCount(2);
  await expect(page.getByAltText(`พรีวิว ${cameras[0].name}`)).toBeVisible();
  expect(requested).toContain("1");
  expect(requested).not.toContain("3");
  expect(
    await page
      .locator(".camera-preview-image")
      .first()
      .evaluate((el) => (el as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  expect(
    await page
      .locator(".camera-preview-image")
      .first()
      .evaluate((el) => getComputedStyle(el).filter),
  ).toContain("blur");
});
test("failed card image can be retried without preventing camera configuration", async ({
  page,
}) => {
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: [cameras[0]] } }),
  );
  await page.route("**/api/camera-snapshot", (r) =>
    r.fulfill({ status: 502, json: { error: "offline" } }),
  );
  await page.goto("/cameras");
  await expect(page.getByText("โหลดภาพไม่ได้", { exact: true })).toBeVisible();
  await page.route("**/api/camera-snapshot", (r) =>
    r.fulfill({ contentType: "image/svg+xml", body: frame }),
  );
  await page
    .getByRole("button", { name: `ลองโหลดพรีวิว ${cameras[0].name} อีกครั้ง` })
    .click();
  await expect(page.locator(".camera-preview-image")).toHaveCount(1);
  await page.getByRole("button", { name: `แก้ไข ${cameras[0].name}` }).click();
  await expect(page.getByRole("dialog").getByLabel("ชื่อกล้อง")).toHaveValue(
    cameras[0].name,
  );
});
