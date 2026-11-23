import { test, expect } from "./setup";
import { averageWindow, mergeTruckPickup } from "../lib/vehicle-analytics";
import { cameras, summary } from "./fixtures";

test("average calendar windows exclude today and handle leap years and short months", () => {
  expect(averageWindow("3d", "2026-11-20")).toEqual({
    from: "2026-11-17",
    to: "2026-11-19",
    days: 3,
  });
  expect(averageWindow("7d", "2026-11-20")).toEqual({
    from: "2026-11-13",
    to: "2026-11-19",
    days: 7,
  });
  expect(averageWindow("1m", "2026-11-20")).toEqual({
    from: "2026-10-20",
    to: "2026-11-19",
    days: 31,
  });
  expect(averageWindow("1m", "2026-03-31")).toEqual({
    from: "2026-02-28",
    to: "2026-03-30",
    days: 31,
  });
  expect(averageWindow("year", "2024-02-29")).toEqual({
    from: "2023-02-28",
    to: "2024-02-28",
    days: 366,
  });
});
test("truck and pickup merge without losing counts or mutating source", () => {
  const original = [
    { type: "truck", in: 10, out: 7, total: 17 },
    { type: "pickup", in: 8, out: 5, total: 13 },
    { type: "car", in: 50, out: 20, total: 70 },
  ];
  expect(mergeTruckPickup(original)).toEqual([
    { type: "รถบรรทุก / กระบะ", in: 18, out: 12, total: 30 },
    { type: "car", in: 50, out: 20, total: 70 },
  ]);
  expect(original[0].type).toBe("truck");
});
test("four KPIs use independent average, filtered direction totals and shared occupancy; categories and bars agree", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Date.now = () => Date.parse("2026-11-20T03:00:00Z");
  });
  const dates: string[] = [];
  let occupancyCalls = 0;
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/occupancy", (r) => {
    occupancyCalls++;
    return r.fulfill({
      json: {
        configured: true,
        estimatedCount: 24,
        netCount: 24,
        inCount: 18,
        outCount: 4,
        unknownCount: 0,
        needsReview: false,
        missingCameras: false,
        updatedAt: "2026-11-20T03:00:00Z",
        settings: {
          baseline_count: 10,
          baseline_at: "2026-11-19T17:00:00Z",
          camera_ids: ["1", "2"],
          reversed_camera_ids: [],
          confirmed: true,
        },
      },
    });
  });
  await page.route("**/api/summary?**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const from = q.get("from");
    if (from) dates.push(from + "/" + q.get("to"));
    const total = from
      ? ({
          "2026-11-17": 90,
          "2026-11-13": 350,
          "2026-10-20": 3100,
          "2025-11-20": 73000,
        }[from] ?? 0)
      : 100;
    return r.fulfill({
      json: {
        ...summary,
        total,
        inCount: 70,
        outCount: 30,
        byType: [
          { type: "truck", in: 10, out: 7, total: 17 },
          { type: "pickup", in: 8, out: 5, total: 13 },
          { type: "car", in: 52, out: 18, total: 70 },
        ],
        series: [{ label: "00:00", in: 70, out: 30, total: 100 }],
      },
    });
  });
  await page.goto("/summary");
  const cards = page.locator(".home-kpis .metric-number");
  await expect(cards.nth(0)).toHaveText("50 คัน/วัน");
  await expect(
    page
      .getByRole("region", { name: "รถเข้า รถยนต์", exact: true })
      .locator(".traffic-number"),
  ).toHaveText("70คัน");
  await expect(
    page
      .getByRole("region", { name: "รถออก รถยนต์", exact: true })
      .locator(".traffic-number"),
  ).toHaveText("30คัน");
  await expect(cards.nth(1)).toHaveText("24 คัน");
  expect(occupancyCalls).toBe(1);
  for (const [period, value] of [
    ["3d", "30"],
    ["1m", "100"],
    ["year", "200"],
  ]) {
    await page.getByLabel("ช่วงเวลาค่าเฉลี่ย").selectOption(period);
    await expect(cards.nth(0)).toHaveText(value + " คัน/วัน");
  }
  expect(dates).toContain("2026-11-17/2026-11-19");
  expect(dates).toContain("2025-11-20/2026-11-19");
  await expect(page.locator(".home-analytics .breakdown-list")).toContainText(
    "รถบรรทุก / กระบะ",
  );
  await expect(
    page.locator(".home-analytics .breakdown-list"),
  ).not.toContainText("pickup");
  await page.getByLabel("ทิศทางกราฟประเภทรถ").selectOption("all");
  await expect(page.locator(".home-analytics .breakdown-list")).toContainText(
    "30%",
  );
  await expect(page.locator(".vehicle-trend rect[role=button]")).toHaveCount(1);
  await page.locator(".vehicle-trend rect[role=button]").focus();
  await expect(page.locator(".chart-tooltip")).toContainText("100 คัน");
  await page.getByRole("button", { name: "ข้อมูลทั้งหมด", exact: true }).click();
  await expect(cards.nth(0)).toHaveText("200 คัน/วัน");
  await expect(cards.nth(1)).toHaveText("24 คัน");
  await expect(
    page
      .getByRole("region", { name: "รถเข้า รถยนต์", exact: true })
      .locator(".traffic-number"),
  ).toHaveText("70คัน");
  await expect(page.locator(".vehicle-trend rect[role=button]")).toHaveCount(1);
  await page.screenshot({
    path: "/tmp/vehicle-kpis-desktop.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "/tmp/vehicle-kpis-mobile.png",
    animations: "disabled",
    fullPage: true,
  });
});

test("vehicle breakdown defaults to incoming and its own direction choice remains independent of the dashboard direction", async ({
  page,
}) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => {
    const direction = new URL(r.request().url()).searchParams.get("dir");
    const incoming = direction === "out" ? 0 : 60,
      outgoing = direction === "in" ? 0 : 25;
    return r.fulfill({
      json: {
        ...summary,
        total: incoming + outgoing,
        inCount: incoming,
        outCount: outgoing,
        byType: [
          {
            type: "Sedan",
            in: incoming,
            out: outgoing,
            total: incoming + outgoing,
          },
        ],
      },
    });
  });
  await page.goto("/summary");
  const chart = page.locator(".home-analytics .breakdown");
  await expect(page.getByLabel("ทิศทางกราฟประเภทรถ")).toHaveValue("in");
  await expect(chart.locator(".donut strong")).toHaveText("60");
  await page.getByLabel("ทิศทางกราฟประเภทรถ").selectOption("out");
  await expect(chart.locator(".donut strong")).toHaveText("25");
  await page.getByLabel("ทิศทางกราฟประเภทรถ").selectOption("all");
  await expect(chart.locator(".donut strong")).toHaveText("85");
  await page.getByLabel("เลือกทิศทาง").selectOption("in");
  await expect(chart.locator(".donut strong")).toHaveText("85");
  await page.getByLabel("ทิศทางกราฟประเภทรถ").selectOption("out");
  await expect(chart.locator(".donut strong")).toHaveText("25");
  await expect(chart.locator(".breakdown-list")).toContainText("100%");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("entry and exit cards split cars and motorcycles using parking classification", async ({
  page,
}) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => {
    const p = new URL(r.request().url()).searchParams;
    const carsIn = p.get("dir") === "out" ? 0 : 2,
      bikesIn = p.get("dir") === "out" ? 0 : 1,
      carsOut = p.get("dir") === "in" ? 0 : 1,
      bikesOut = p.get("dir") === "in" ? 0 : 2;
    return r.fulfill({
      json: {
        ...summary,
        total: carsIn + bikesIn + carsOut + bikesOut,
        inCount: carsIn + bikesIn,
        outCount: carsOut + bikesOut,
        byType: [
          { type: "Pickup", in: carsIn, out: carsOut, total: carsIn + carsOut },
          {
            type: "Motorcyecle",
            in: bikesIn,
            out: bikesOut,
            total: bikesIn + bikesOut,
          },
        ],
      },
    });
  });
  await page.goto("/summary");
  for (const [name, value] of [
    ["รถเข้า รถยนต์", "2คัน"],
    ["รถเข้า มอเตอร์ไซค์", "1คัน"],
    ["รถออก รถยนต์", "1คัน"],
    ["รถออก มอเตอร์ไซค์", "2คัน"],
  ])
    await expect(
      page
        .getByRole("region", { name, exact: true })
        .locator(".traffic-number"),
    ).toHaveText(value);
  const card = page
    .locator(".home-kpi")
    .filter({ has: page.getByRole("heading", { name: "รถเข้า", exact: true }) });
  await expect(card.locator(".traffic-total")).toHaveText("รวม 3 คัน");
  await page.getByLabel("เลือกทิศทาง").selectOption("out");
  await expect(
    page
      .getByRole("region", { name: "รถเข้า รถยนต์", exact: true })
      .locator(".traffic-number"),
  ).toHaveText("0คัน");
  await expect(
    page
      .getByRole("region", { name: "รถเข้า มอเตอร์ไซค์", exact: true })
      .locator(".traffic-number"),
  ).toHaveText("0คัน");
  await expect(
    page
      .getByRole("region", { name: "รถออก มอเตอร์ไซค์", exact: true })
      .locator(".traffic-number"),
  ).toHaveText("2คัน");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .locator(".home-kpi")
    .filter({ has: page.getByRole("heading", { name: "รถออก", exact: true }) })
    .screenshot({ path: "/tmp/exit-vehicle-split.png" });
});
