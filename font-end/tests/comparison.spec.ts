import { test, expect } from "./setup";
import { summary, cameras } from "./fixtures";
import {
  comparisonRows,
  comparisonStats,
  dateRange,
  monthPeriod,
} from "../features/comparison/model";

test("comparison aligns unequal months, masks missing/future dates and handles zero denominators", () => {
  expect(monthPeriod("2024-02")).toEqual({
    from: "2024-02-01",
    to: "2024-02-29",
  });
  expect(() => dateRange({ from: "2026-02-30", to: "2026-03-02" })).toThrow();
  const a = {
    ...summary,
    dataRange: { from: "2026-01-01T00:00:00Z", to: "2026-03-31T23:59:00Z" },
    series: [
      { label: "2026-01-01", in: 0, out: 0, total: 0 },
      { label: "2026-01-02", in: 10, out: 0, total: 10 },
    ],
  };
  const b = {
    ...a,
    series: [
      { label: "2026-02-01", in: 5, out: 0, total: 5 },
      { label: "2026-02-02", in: 15, out: 0, total: 15 },
    ],
  };
  const rows = comparisonRows(
    a,
    b,
    monthPeriod("2026-01"),
    monthPeriod("2026-02"),
    "in",
    false,
    "2026-03-01",
  );
  expect(rows).toHaveLength(31);
  expect(rows[0].percent).toBeNull();
  expect(rows[0].difference).toBe(5);
  expect(rows[1].percent).toBe(50);
  expect(rows[28].b).toBeNull();
  expect(comparisonStats(rows).paired).toBe(28);
  const future = comparisonRows(
    a,
    b,
    monthPeriod("2026-01"),
    monthPeriod("2026-02"),
    "in",
    false,
    "2026-02-02",
  );
  expect(future[2].b).toBeNull();
  expect(future[1].partial).toBe(true);
  expect(comparisonStats(future).paired).toBe(1);
  const absent = comparisonRows(
    { ...a, dataRange: { from: null, to: null } },
    b,
    monthPeriod("2026-01"),
    monthPeriod("2026-02"),
    "in",
    false,
    "2026-03-01",
  );
  expect(comparisonStats(absent).sumA).toBeNull();
  expect(comparisonStats(absent).difference).toBeNull();
});

test("comparison page draws two real-data series and reports changes below with scoped CSV export", async ({
  page,
}) => {
  const queries: URL[] = [];
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => {
    const u = new URL(r.request().url());
    queries.push(u);
    const from = u.searchParams.get("from")!,
      isA = from === "2026-01-01";
    return r.fulfill({
      json: {
        ...summary,
        total: isA ? 30 : 50,
        inCount: isA ? 30 : 50,
        outCount: 0,
        dataRange: { from: "2026-01-01T00:00:00Z", to: "2026-02-28T23:00:00Z" },
        series: [
          {
            label: isA ? "2026-01-01" : "2026-02-01",
            in: isA ? 10 : 20,
            out: 0,
            total: isA ? 10 : 20,
          },
          {
            label: isA ? "2026-01-02" : "2026-02-02",
            in: isA ? 20 : 30,
            out: 0,
            total: isA ? 20 : 30,
          },
        ],
      },
    });
  });
  await page.goto("/compare");
  await page.getByLabel("เดือนช่วง A").fill("2026-01");
  await page.getByLabel("เดือนช่วง B").fill("2026-02");
  await page.getByRole("button", { name: "เปรียบเทียบ", exact: true }).click();
  const report = page.getByRole("region", { name: "รายงานข้อมูลเปรียบเทียบ" });
  await expect(report).toBeVisible();
  await expect(page.locator(".comparison-table tbody tr")).toHaveCount(31);
  await expect(
    page.locator(".comparison-table tbody tr").first(),
  ).toContainText("+10");
  await expect(page.locator(".comparison-summary")).toContainText("+20");
  await expect(page.locator(".comparison-plot polyline")).toHaveCount(2);
  const actual = queries.find(
    (u) => u.searchParams.get("from") === "2026-01-01",
  )!;
  expect(actual.searchParams.get("category")).toBe("cars");
  expect(actual.searchParams.get("bucket")).toBe("day");
  expect(actual.searchParams.get("recent")).toBe("0");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "ส่งออก CSV", exact: true }).click();
  expect((await download).suggestedFilename()).toContain(
    "vehicle-comparison-2026-01-01-2026-02-01",
  );
  await page
    .getByLabel("ประเภทรถ", { exact: true })
    .selectOption("motorcycles");
  await page.getByLabel("กล้องที่เปรียบเทียบ").selectOption(cameras[0].name);
  await page.getByRole("button", { name: "เปรียบเทียบ", exact: true }).click();
  await expect
    .poll(() =>
      queries.some(
        (u) =>
          u.searchParams.get("category") === "motorcycles" &&
          u.searchParams.get("cameras") === cameras[0].name,
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "เปลี่ยนเป็นธีมกลางคืน" }).click();
  await page.screenshot({
    path: "/tmp/comparison-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".comparison-summary").scrollIntoViewIfNeeded();
  await expect(page.locator(".comparison-summary")).toContainText("50");
  await page
    .locator(".comparison-summary")
    .screenshot({ path: "/tmp/comparison-mobile-summary.png" });
  await page
    .getByRole("region", { name: "รายงานข้อมูลเปรียบเทียบ" })
    .scrollIntoViewIfNeeded();
  await expect(page.locator(".comparison-table tbody tr")).toHaveCount(31);
  await page
    .getByRole("region", { name: "รายงานข้อมูลเปรียบเทียบ" })
    .screenshot({ path: "/tmp/comparison-mobile-report.png" });
});

test("invalid ranges do not issue queries and failed comparisons cannot export stale results", async ({
  page,
}) => {
  let requests = 0,
    fail = false;
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => {
    requests++;
    return fail
      ? r.fulfill({ status: 503, json: { error: "offline" } })
      : r.fulfill({ json: summary });
  });
  await page.goto("/compare");
  await expect(
    page.getByRole("button", { name: "ส่งออก CSV", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "กำหนดช่วงเอง", exact: true }).click();
  await page.getByLabel("เริ่มวันที่ช่วง A").fill("2026-11-21");
  await page.getByLabel("ถึงวันที่ช่วง A").fill("2026-11-20");
  const before = requests;
  await page.getByRole("button", { name: "เปรียบเทียบ", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "วันสิ้นสุดต้องไม่ก่อน" }),
  ).toContainText("วันสิ้นสุดต้องไม่ก่อน");
  expect(requests).toBe(before);
  fail = true;
  await page.getByRole("button", { name: "รีเฟรชข้อมูลเปรียบเทียบ" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "offline" }).first(),
  ).toContainText("offline");
  await expect(
    page.getByRole("button", { name: "ส่งออก CSV", exact: true }),
  ).toHaveCount(0);
});

test("daily comparison uses hourly data and viewers can read reports without an export action", async ({
  page,
}) => {
  const urls: URL[] = [];
  await page.route("**/api/auth/me", (r) =>
    r.fulfill({
      json: {
        user: {
          id: "viewer",
          username: "viewer",
          name: "Viewer",
          role: "User",
          role_code: "user",
          camera_ids: ["1"],
          enabled: true,
          must_change_password: false,
          csrf: "test",
          permissions: ["dashboard.view", "live.view"],
        },
      },
    }),
  );
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: [cameras[0]] } }),
  );
  await page.route("**/api/summary?**", (r) => {
    urls.push(new URL(r.request().url()));
    return r.fulfill({
      json: {
        ...summary,
        dataRange: { from: "2026-01-01T00:00:00Z", to: "2026-01-02T23:00:00Z" },
        series: [{ label: "08:00", in: 12, out: 3, total: 15 }],
      },
    });
  });
  await page.goto("/compare");
  await page.getByRole("button", { name: "รายวัน", exact: true }).click();
  await page.getByLabel("วันที่ช่วง A", { exact: true }).fill("2026-01-01");
  await page.getByLabel("วันที่ช่วง B", { exact: true }).fill("2026-01-02");
  await page.getByLabel("ข้อมูลที่เปรียบเทียบ", { exact: true }).selectOption("out");
  await page.getByRole("button", { name: "เปรียบเทียบ", exact: true }).click();
  await expect(page.locator(".comparison-table tbody tr")).toHaveCount(24);
  await expect(page.locator(".comparison-table tbody tr").nth(8)).toContainText(
    "3",
  );
  await expect(
    page.getByRole("button", { name: "ส่งออก CSV", exact: true }),
  ).toHaveCount(0);
  expect(
    urls.some(
      (u) =>
        u.searchParams.get("bucket") === "hour" &&
        u.searchParams.get("from") === "2026-01-01",
    ),
  ).toBe(true);
});
