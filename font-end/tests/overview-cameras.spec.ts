import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";
test("overview defaults to today and opens a camera without leaving the dashboard", async ({
  page,
}) => {
  const queries: string[] = [];
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => {
    queries.push(r.request().url());
    return r.fulfill({ json: summary });
  });
  await page.route("**/api/stream?**", (r) =>
    r.fulfill({ status: 502, json: { error: "กล้องทดสอบไม่ส่งภาพ" } }),
  );
  await page.goto("/summary");
  await expect(
    page.getByRole("button", { name: "วันนี้", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => queries.length).toBeGreaterThan(0);
  expect(new URL(queries[0]).searchParams.get("range")).toBe("day");
  const gallery = page.getByRole("region", { name: "กล้องในหน้าภาพรวม" });
  await expect(gallery.locator(".camera-card")).toHaveCount(2);
  await expect(
    page.getByLabel("เลือกกล้อง").locator("option", { hasText: cameras[2].name }),
  ).toHaveCount(0);
  await gallery
    .getByRole("button", { name: `ดูภาพสด ${cameras[0].name}`, exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "กล้องทดสอบไม่ส่งภาพ",
  );
  expect(new URL(page.url()).pathname).toBe("/summary");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "ปิดหน้าต่าง" })
    .click();
  await page.getByLabel("เลือกกล้อง").selectOption(cameras[1].name);
  await expect(gallery.locator(".camera-card")).toHaveCount(1);
  await expect(
    gallery.getByRole("heading", { name: cameras[1].name }),
  ).toBeVisible();
});

test("disabling a selected camera removes it from dashboard choices and resets the filter", async ({
  page,
}) => {
  let rows = cameras.map((c) => ({ ...c }));
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: rows } }),
  );
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
  await page.goto("/summary");
  await page.getByLabel("เลือกกล้อง").selectOption(cameras[0].name);
  rows = rows.map((c) => ({ ...c, enabled: false }));
  await page.getByRole("button", { name: "รีเฟรชข้อมูล" }).click();
  await expect(page.getByLabel("เลือกกล้อง")).toHaveValue("");
  await expect(page.getByLabel("เลือกกล้อง").locator("option")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "ยังไม่มีกล้องที่เปิดใช้งาน" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "กล้องในหน้าภาพรวม" })
      .locator(".camera-card"),
  ).toHaveCount(0);
});
