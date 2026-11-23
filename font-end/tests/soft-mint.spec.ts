import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";
const fourCameras = [
  cameras[0],
  cameras[1],
  { ...cameras[0], id: "4", name: "ทางเข้า 2", status: "unknown" },
  { ...cameras[0], id: "5", name: "ทางออก 2", status: "unknown" },
];
test.beforeEach(async ({ page }) => {
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: fourCameras } }),
  );
  await page.route("**/api/summary?**", (r) =>
    r.fulfill({
      json: {
        ...summary,
        total:
          new URL(r.request().url()).searchParams.get("type") ===
          "vehicle_count"
            ? 300
            : 999,
      },
    }),
  );
});
test("home separates vehicle totals, unknown telemetry and real previews", async ({
  page,
}) => {
  await page.goto("/summary");
  await expect(page.locator(".home-kpis .metric-number").first()).toHaveText(
    "42.9 คัน/วัน",
  );
  await expect(
    page.locator(".home-kpi").filter({
      has: page.getByRole("heading", { name: "รถเข้า", exact: true }),
    }),
  ).toContainText("968");
  await expect(
    page.locator(".home-kpi").filter({
      has: page.getByRole("heading", { name: "รถออก", exact: true }),
    }),
  ).toContainText("785");
  await expect(page.locator(".home-camera .camera-preview-image")).toHaveCount(
    4,
  );
  await expect(
    page.locator(".home-camera").getByText("LIVE", { exact: true }),
  ).toHaveCount(0);
  await page.locator(".vehicle-trend rect[role=button]").first().focus();
  await expect(page.locator(".chart-tooltip")).toContainText("00:00");
  await page.getByRole("button", { name: "7 วัน", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "รถเข้า", exact: true }),
  ).toBeVisible();
});
test("header actions and settings are functional", async ({ page }) => {
  await page.goto("/summary");
  await page.getByRole("button", { name: "การแจ้งเตือน", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("ยังไม่มีบริการแจ้งเตือน");
  await page.getByRole("button", { name: "ปิดหน้าต่าง", exact: true }).click();
  await page.getByRole("button", { name: "วิธีใช้งาน", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("เลือกช่วงเวลา");
  await page.getByRole("button", { name: "ปิดหน้าต่าง", exact: true }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "ตั้งค่า", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("link", { name: "จัดการกล้องและการประมวลผล" }),
  ).toHaveAttribute("href", "/cameras");
});
test("reference layout at desktop, tablet, mobile and dark mode", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1672, height: 1000 });
  await page.goto("/summary");
  await expect(page.locator(".home-camera .camera-preview-image")).toHaveCount(
    4,
  );
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height, label] of [
    [1672, 1000, "desktop"],
    [900, 1100, "tablet"],
    [390, 844, "mobile"],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `/tmp/mint-spec-${label}.png`,
      fullPage: true,
      animations: "disabled",
    });
    if (width === 900) {
      await page.getByRole("button", { name: "เปิดเมนู", exact: true }).click();
      await expect(page.locator(".sidebar")).toBeInViewport();
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({ width: 1672, height: 1000 });
  await page.getByRole("button", { name: "เปลี่ยนเป็นธีมกลางคืน" }).click();
  await page.screenshot({ path: "/tmp/mint-spec-dark.png", fullPage: true });
});
