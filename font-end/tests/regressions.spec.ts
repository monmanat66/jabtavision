import { type Page } from "@playwright/test";
import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";
async function mock(page: Page) {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
}
test("pausing auto refresh does not trigger another data request", async ({
  page,
}) => {
  let requests = 0;
  await mock(page);
  await page.route("**/api/summary?**", (r) => {
    requests++;
    return r.fulfill({ json: summary });
  });
  await page.goto("/");
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
  const before = requests;
  await page.getByRole("button", { name: "อัปเดตทุก 30 วินาที" }).click();
  await page.waitForTimeout(250);
  expect(requests).toBe(before);
});
test("report preset updates the dates used when switching to a custom period", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/export");
  const original = await page
    .getByLabel("จากวันที่", { exact: true })
    .inputValue();
  await page.getByLabel("ช่วงรายงาน").selectOption("7d");
  const expected = new Date(
    new Date(original + "T00:00:00Z").getTime() - 6 * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  await expect(page.getByLabel("จากวันที่", { exact: true })).toHaveValue(
    expected,
  );
});
test("report honors end date and times passed through the URL", async ({
  page,
}) => {
  await mock(page);
  await page.goto(
    "/export?from=2026-10-01&to=2026-10-03&tfrom=08:30&tto=18:00",
  );
  await expect(page.getByLabel("ถึงวันที่", { exact: true })).toHaveValue(
    "2026-10-03",
  );
  await expect(page.getByLabel("เวลาเริ่ม", { exact: true })).toHaveValue(
    "08:30",
  );
  await expect(page.getByLabel("เวลาสิ้นสุด", { exact: true })).toHaveValue(
    "18:00",
  );
});
test("raw CSV can be exported without report sections", async ({ page }) => {
  await mock(page);
  await page.goto("/export");
  await expect(
    page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
  ).toBeEnabled();
  await page.getByRole("radio", { name: "CSV", exact: true }).check();
  for (const checkbox of await page.locator(".section-checks input").all())
    await checkbox.uncheck();
  await expect(
    page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
  ).toBeEnabled();
});
test("filtered camera empty result is not presented as first-time setup", async ({
  page,
}) => {
  await mock(page);
  await page.route("**/api/cameras", (r) =>
    r.fulfill({
      json: { cameras: cameras.map((c) => ({ ...c, enabled: true })) },
    }),
  );
  await page.goto("/cameras");
  await page.getByRole("button", { name: "ปิดใช้งาน", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ไม่พบกล้องตามตัวกรอง" }),
  ).toBeVisible();
});
test("invalid calendar dates do not request or export a report", async ({
  page,
}) => {
  let requests = 0;
  await mock(page);
  await page.route("**/api/summary?**", (r) => {
    requests++;
    return r.fulfill({ json: summary });
  });
  await page.goto("/export?from=2026-02-31&to=2026-03-05");
  await expect(
    page
      .locator(".report-form")
      .getByText("เลือกช่วงวันที่ให้ถูกต้อง โดยวันเริ่มต้องไม่เกินวันสิ้นสุด", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
  ).toBeDisabled();
  expect(requests).toBe(0);
});
test("changing report URL without a full reload updates form filters", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/export?type=vehicle_count");
  await expect(
    page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
  ).toBeEnabled();
  await page.evaluate(() =>
    window.history.pushState(
      {},
      "",
      "/export?type=people_count&from=2026-10-01&to=2026-10-03",
    ),
  );
  await expect(page.getByLabel("จากวันที่", { exact: true })).toHaveValue(
    "2026-10-01",
  );
  await expect(page.getByLabel("ถึงวันที่", { exact: true })).toHaveValue(
    "2026-10-03",
  );
  await expect(
    page.getByRole("checkbox", { name: "ตรวจจับบุคคล", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "นับยานพาหนะ", exact: true }),
  ).not.toBeChecked();
});
test("pausing and resuming polling keeps the timer functional", async ({
  page,
}) => {
  await page.clock.install();
  let requests = 0;
  await mock(page);
  await page.route("**/api/summary?**", (r) => {
    requests++;
    return r.fulfill({ json: summary });
  });
  await page.goto("/");
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
  await page.getByRole("button", { name: "อัปเดตทุก 30 วินาที" }).click();
  const paused = requests;
  await page.clock.fastForward(31000);
  expect(requests).toBe(paused);
  await page.getByRole("button", { name: "หยุดอัปเดตชั่วคราว" }).click();
  await page.clock.fastForward(31000);
  await expect.poll(() => requests).toBeGreaterThan(paused);
});

test("rapid filter changes and navigation cancel pending requests without an error overlay", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    (window as unknown as { rejections: string[] }).rejections = [];
    window.addEventListener("unhandledrejection", (event) =>
      (window as unknown as { rejections: string[] }).rejections.push(
        String(event.reason),
      ),
    );
  });
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.fulfill({ json: summary }).catch(() => {});
  });
  await page.goto("/");
  await page.getByRole("button", { name: "7 วัน", exact: true }).click();
  await page.getByRole("button", { name: "30 วัน", exact: true }).click();
  await page
    .getByRole("link", { name: "จัดการกล้อง", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "จัดการกล้อง", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "นับยานพาหนะ", exact: true }).click();
  await expect(page.locator(".metric-number").first()).toHaveText("2,315");
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { rejections: string[] }).rejections,
    ),
  ).toEqual([]);
  await expect(
    page
      .locator("nextjs-portal")
      .getByText("Unhandled Runtime Error", { exact: false }),
  ).toHaveCount(0);
});
