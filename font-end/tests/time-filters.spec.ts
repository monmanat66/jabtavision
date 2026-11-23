import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";

const source = {
  from: "2026-07-21T03:19:43.695Z",
  to: "2026-09-11T07:17:04.883Z",
};
test.beforeEach(async ({ page }) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    return r.fulfill({
      json: {
        ...summary,
        total: q.get("range") === "all" ? 28926 : 0,
        dataRange: source,
      },
    });
  });
});
test("opens today by default and offers all history when the period is empty", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "วันนี้", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".metric-number").first()).toHaveText("0");
  await expect(
    page.getByText("ไม่พบเหตุการณ์ในช่วงเวลาที่เลือก", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "ดูข้อมูลทั้งหมด", exact: true }).click();
  await expect(page.locator(".metric-number").first()).toHaveText("28,926");
  await expect(page.locator(".source-date-notice")).toContainText("ก.ย.");
});
test("custom interval sends both dates and carries them into export", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/summary?")) requests.push(r.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "เลือกช่วงวันที่", exact: true }).click();
  await page.getByLabel("วันที่เริ่มตรวจจับ").fill("2026-07-21");
  await page.getByLabel("วันที่สิ้นสุดตรวจจับ").fill("2026-09-11");
  await expect
    .poll(() =>
      requests.some(
        (url) => new URL(url).searchParams.get("to") === "2026-09-11",
      ),
    )
    .toBe(true);
  const href = await page
    .locator("#main-content")
    .getByRole("link", { name: "ส่งออกรายงาน", exact: true })
    .getAttribute("href");
  const query = new URL(href!, "http://localhost").searchParams;
  expect(query.get("from")).toBe("2026-07-21");
  expect(query.get("to")).toBe("2026-09-11");
  await page.getByLabel("วันที่เริ่มตรวจจับ").fill("2026-09-12");
  await expect(
    page.locator(".dashboard-date-range [role=alert]"),
  ).toBeVisible();
});
test("compact filters wrap on mobile without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "90 วัน", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "1 ปี", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("yesterday uses Bangkok's previous calendar date and preserves that date in export", async ({
  page,
}) => {
  // It is still November 19 UTC, but already November 20 in Bangkok.
  await page.addInitScript(() => {
    Date.now = () => Date.parse("2026-11-19T18:30:00Z");
  });
  const queries: URLSearchParams[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/summary?"))
      queries.push(new URL(r.url()).searchParams);
  });
  await page.goto("/summary");
  await page.getByRole("button", { name: "เมื่อวาน", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "เมื่อวาน", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() =>
      queries.some(
        (q) =>
          q.get("type") === "vehicle_count" &&
          q.get("from") === "2026-11-19" &&
          q.get("to") === "2026-11-19",
      ),
    )
    .toBe(true);
  await expect(
    page.getByRole("heading", { name: "สรุปการตรวจจับรถ (เมื่อวาน)", exact: true }),
  ).toBeVisible();
  const href = await page
    .locator("#main-content")
    .getByRole("link", { name: "ส่งออกรายงาน", exact: true })
    .getAttribute("href");
  const q = new URL(href!, "http://localhost").searchParams;
  expect(q.get("range")).toBe("custom");
  expect(q.get("from")).toBe("2026-11-19");
  expect(q.get("to")).toBe("2026-11-19");
  await page.getByRole("button", { name: "วันนี้", exact: true }).click();
  await expect
    .poll(() => {
      const q = queries.filter((q) => q.get("recent") !== "0").at(-1);
      return q?.get("from");
    })
    .toBe(null);
});
