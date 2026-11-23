import { type Page } from "@playwright/test";
import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";
import { normalizeEvent, normalizeSummary } from "../lib/normalize";
import { csvText, reportHtml } from "../lib/exporters";
import { DOMAINS } from "../lib/domains";
async function mock(page: Page) {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
}
test("normalization handles MariaDB datetimes, numeric strings and missing values", () => {
  const e = normalizeEvent({
    id: 1,
    detected_at: "2026-11-16 08:00:00",
    camera_id: 4,
    confidence: "95",
    direction: "IN",
  });
  expect(e.counted_at).toBe("2026-11-16T08:00:00Z");
  expect(e.confidence).toBe(0.95);
  expect(e.direction).toBe("in");
  expect(
    normalizeSummary({ ...summary, total: "2315", series: null }).series,
  ).toEqual([]);
  expect(() => normalizeSummary({})).toThrow();
});
test("CSV protects formula injection and PDF includes all rows with escaped content", () => {
  expect(
    csvText({ name: "test", aoa: [[" =SUM(1,2)", 'a"b', "\t@SUM(A1)"]] }),
  ).toContain('"\' =SUM(1,2)"');
  const s = normalizeSummary({
    ...summary,
    recent: [
      ...summary.recent,
      {
        ...summary.recent[0],
        id: "last",
        plate_text: "<script>alert(1)</script>",
      },
    ],
  });
  const html = reportHtml(s, DOMAINS.vehicle_count, "today", ["events"], {
    directions: ["in", "out"],
  });
  expect(html).toContain("กข 1019");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>alert");
});
test("dashboard displays data, filters, searches and paginates without console errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mock(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "การเข้า–ออกของยานพาหนะ" }),
  ).toBeVisible();
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
  await page.getByRole("button", { name: "หน้าถัดไป" }).click();
  await expect(page.getByText("หน้า 2 / 3")).toBeVisible();
  await page.getByRole("textbox", { name: "ค้นหาเหตุการณ์" }).fill("กข 1019");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("เลือกกล้อง").selectOption("ลานจอดรถ");
  await expect
    .poll(() => page.locator(".metric-number").first().textContent())
    .toBe("2,315");
  await page.getByRole("button", { name: "7 วัน", exact: true }).click();
  await page.getByRole("button", { name: "อัปเดตทุก 30 วินาที" }).click();
  await expect(
    page.getByRole("button", { name: "หยุดอัปเดตชั่วคราว" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("a late response cannot overwrite a newer filter", async ({ page }) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", async (r) => {
    const range = new URL(r.request().url()).searchParams.get("range");
    if (range === "day")
      await new Promise((resolve) => setTimeout(resolve, 700));
    await r
      .fulfill({ json: { ...summary, total: range === "day" ? 999 : 42 } })
      .catch(() => {});
  });
  await page.goto("/");
  await page.getByRole("button", { name: "7 วัน", exact: true }).click();
  await expect(page.locator(".metric-number").first()).toHaveText("42");
  await page.waitForTimeout(900);
  await expect(page.locator(".metric-number").first()).toHaveText("42");
});
test("offline data is not presented as zero and retry recovers", async ({
  page,
}) => {
  await mock(page);
  let offline = true;
  await page.route("**/api/summary?**", (r) =>
    r.fulfill({
      status: offline ? 502 : 200,
      json: offline ? { error: "เชื่อมต่อบริการข้อมูลไม่ได้" } : summary,
    }),
  );
  await page.goto("/");
  await expect(page.locator(".error-notice[role=alert]")).toContainText(
    "เชื่อมต่อบริการข้อมูลไม่ได้",
  );
  await expect(page.locator(".metric-number").first()).toHaveText("—");
  offline = false;
  await page.getByRole("button", { name: "ลองอีกครั้ง", exact: true }).click();
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
});
test("camera create, edit and delete send correct payloads and show feedback", async ({
  page,
}) => {
  await mock(page);
  const writes: { method: string; body: Record<string, unknown> | null }[] = [];
  await page.route("**/api/admin/cameras**", (r) => {
    writes.push({
      method: r.request().method(),
      body:
        r.request().method() === "DELETE" ? null : r.request().postDataJSON(),
    });
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await expect(
    page.getByRole("heading", { name: "ประตูทางเข้าหลัก", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("ชื่อกล้อง").fill("คลังสินค้า");
  await modal.getByLabel("สถานที่ติดตั้ง").fill("โกดัง 2");
  await modal.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await modal
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .click();
  await modal.getByLabel("วิธีตั้งค่าการเชื่อมต่อ").selectOption("url");
  await modal.getByLabel("URL สตรีม RTSP").fill("rtsp://192.168.1.50/live");
  await modal.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await modal.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await modal.getByRole("button", { name: "บันทึกกล้อง" }).click();
  await expect(modal).not.toBeVisible();
  expect(writes[0]).toEqual({
    method: "POST",
    body: {
      name: "คลังสินค้า",
      location: "โกดัง 2",
      rtsp_url: "rtsp://192.168.1.50/live",
      enabled: true,
    },
  });
  await page.getByRole("button", { name: "แก้ไข ประตูทางเข้าหลัก" }).click();
  await modal.getByLabel("ชื่อกล้อง").fill("ชื่อใหม่");
  await modal.getByRole("button", { name: "ถัดไป", exact: true }).click();

  await modal.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await modal.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await modal.getByRole("button", { name: "บันทึกกล้อง" }).click();
  await expect(modal).not.toBeVisible();
  expect(writes[1].body).toEqual({
    id: "1",
    patch: { name: "ชื่อใหม่", location: cameras[0].location, enabled: true },
  });
  await page.getByRole("button", { name: "ลบ ประตูทางเข้าหลัก" }).click();
  await modal.getByRole("button", { name: "ยืนยันลบกล้อง" }).click();
  await expect(modal).not.toBeVisible();
  expect(writes[2].method).toBe("DELETE");
});
test("failed camera save keeps form and displays error", async ({ page }) => {
  await mock(page);
  await page.route("**/api/admin/cameras", (r) =>
    r.fulfill({ status: 409, json: { error: "ชื่อกล้องนี้มีอยู่แล้ว" } }),
  );
  await page.goto("/cameras");
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ชื่อกล้อง").fill("กล้องซ้ำ");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .click();
  await dialog.getByLabel("วิธีตั้งค่าการเชื่อมต่อ").selectOption("url");
  await dialog.getByLabel("URL สตรีม RTSP").fill("rtsp://192.168.1.50/live");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "บันทึกกล้อง" }).click();
  await expect(dialog.getByRole("alert")).toContainText("ชื่อกล้องนี้มีอยู่แล้ว");
  for (let i = 0; i < 3; i++)
    await dialog.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await expect(dialog.getByLabel("ชื่อกล้อง")).toHaveValue("กล้องซ้ำ");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});
test("AI task settings validate JSON and save enabled state", async ({
  page,
}) => {
  await mock(page);
  let body: unknown;
  await page.route("**/api/admin/tasks**", (r) => {
    if (r.request().method() === "POST") {
      body = r.request().postDataJSON();
      return r.fulfill({ json: { task: body } });
    }
    return r.fulfill({ json: { tasks: [] } });
  });
  await page.goto("/cameras");
  await page.getByRole("button", { name: "ตั้งค่างาน AI" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("เปิดงาน นับยานพาหนะ").check();
  const row = dialog.locator(".task-row").first();
  await row.getByRole("button", { name: "การตั้งค่าเพิ่มเติม" }).click();
  await row.getByLabel("การตั้งค่า นับยานพาหนะ").fill("broken");
  await row.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect(row.getByRole("alert")).toContainText("JSON");
  await row.getByLabel("การตั้งค่า นับยานพาหนะ").fill('{"confidence":0.8}');
  await row.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect
    .poll(() => body)
    .toEqual({
      camera_id: "1",
      task_type: "vehicle_count",
      enabled: true,
      config: { confidence: 0.8 },
    });
});
test("video failure is visible and can be retried", async ({ page }) => {
  await mock(page);
  await page.route("**/api/stream?**", (r) =>
    r.fulfill({ status: 502, json: { error: "กล้องไม่ตอบสนอง" } }),
  );
  await page.goto("/cameras");
  await page.getByRole("button", { name: "ดูภาพสด ประตูทางเข้าหลัก" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "กล้องไม่ตอบสนอง",
  );
  await expect(page.getByRole("button", { name: "เชื่อมต่ออีกครั้ง" })).toBeVisible();
});
test("report exports real CSV and XLSX files", async ({ page }) => {
  await mock(page);
  await page.goto("/export?type=vehicle_count");
  const submit = page.getByRole("button", { name: "ส่งออกรายงาน", exact: true });
  await expect(submit).toBeEnabled();
  await page.getByRole("radio", { name: "CSV", exact: true }).check();
  const csv = page.waitForEvent("download");
  await submit.click();
  expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole("radio", { name: "Excel", exact: true }).check();
  const xlsx = page.waitForEvent("download");
  await submit.click();
  expect((await xlsx).suggestedFilename()).toMatch(/\.xlsx$/);
});
test("failed filter refresh disables exporting stale reports", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/export");
  const submit = page.getByRole("button", { name: "ส่งออกรายงาน", exact: true });
  await expect(submit).toBeEnabled();
  await page.route("**/api/summary?**", (r) =>
    r.fulfill({ status: 502, json: { error: "บริการไม่พร้อม" } }),
  );
  await page.getByLabel("ทิศทางในรายงาน").selectOption("in");
  await expect(page.locator(".error-notice[role=alert]")).toContainText(
    "บริการไม่พร้อม",
  );
  await expect(submit).toBeDisabled();
});
test("mobile navigation works without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await page.goto("/");
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "เปิดเมนู" }).click();
  await page
    .getByRole("link", { name: "จัดการกล้อง", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "จัดการกล้อง", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".sidebar")).not.toHaveClass(/is-open/);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: "artifacts/cameras-mobile.png",
    fullPage: true,
  });
});
test("visual checks for desktop and mobile pages", async ({ page }) => {
  await mock(page);
  for (const [path, name] of [
    ["/", "dashboard"],
    ["/cameras", "cameras"],
    ["/export", "report"],
  ]) {
    await page.goto(path);
    if (path === "/export")
      await expect(
        page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
      ).toBeEnabled();
    else if (path === "/")
      await expect(page.locator(".metric-number").first()).toHaveText("2,315");
    else await expect(page.locator(".camera-card")).toHaveCount(3);
    await page.screenshot({
      path: `artifacts/${name}-desktop.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
  await page.screenshot({
    path: "artifacts/dashboard-mobile.png",
    fullPage: true,
  });
  await page.goto("/export");
  await expect(
    page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
  ).toBeEnabled();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: "artifacts/report-mobile.png",
    fullPage: true,
  });
});

test("camera delete accepts a successful empty HTTP 204 response", async ({
  page,
}) => {
  await mock(page);
  await page.route("**/api/admin/cameras?**", (r) =>
    r.fulfill({ status: 204 }),
  );
  await page.goto("/cameras");
  await page.getByRole("button", { name: "ลบ ประตูทางเข้าหลัก" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "ยืนยันลบกล้อง" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.locator(".toast")).toContainText("ลบกล้อง");
});
test("PDF opens a complete report instead of printing the six-row preview", async ({
  page,
}) => {
  await mock(page);
  await page.addInitScript(() => {
    window.print = () => {};
  });
  await page.goto("/export?type=vehicle_count&range=hour");
  await expect(page.getByLabel("ช่วงรายงาน")).toHaveValue("hour");
  const submit = page.getByRole("button", { name: "ส่งออกรายงาน", exact: true });
  await expect(submit).toBeEnabled();
  await page.getByRole("radio", { name: "PDF", exact: true }).check();
  await submit.click();
  const report = page.frameLocator('iframe[title="รายงานพร้อมพิมพ์"]');
  await expect(report.locator("body")).toContainText("กข 1019");
  await expect(
    report.locator("h2").filter({ hasText: "รายการเหตุการณ์" }),
  ).toBeAttached();
  await expect(
    page.getByText("เปิดหน้าต่างพิมพ์แล้ว", { exact: false }),
  ).toBeVisible();
});
test("all detection domains navigate and send their correct API type", async ({
  page,
}) => {
  await mock(page);
  for (const [path, type] of [
    ["/summary", "all"],
    ["/people", "people_count"],
    ["/vehicle-model", "vehicle_model"],
    ["/vehicle-color", "vehicle_color"],
    ["/license-plate", "license_plate"],
  ]) {
    const response = page.waitForRequest(
      (r) =>
        r.url().includes("/api/summary?") &&
        new URL(r.url()).searchParams.get("type") === type,
    );
    await page.goto(path);
    await response;
    await expect(page.locator(".metric-number").first()).toHaveText(
      path === "/summary" ? "330.7 คัน/วัน" : "2,315",
    );
  }
});
