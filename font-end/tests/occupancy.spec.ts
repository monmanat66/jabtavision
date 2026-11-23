import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";
const balance = {
  configured: true,
  estimatedCount: 24,
  netCount: 24,
  inCount: 18,
  outCount: 4,
  unknownCount: 0,
  needsReview: false,
  missingCameras: false,
  lastEventAt: "2026-11-18T08:00:00Z",
  updatedAt: "2026-11-18T08:00:01Z",
  settings: {
    baseline_count: 10,
    baseline_at: "2026-11-17T17:00:00Z",
    camera_ids: ["1", "2"],
    reversed_camera_ids: [],
    confirmed: false,
  },
};
test.beforeEach(async ({ page }) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
  await page.route("**/api/occupancy", (r) => r.fulfill({ json: balance }));
});
test("occupancy is independent of report filters and clearly labels an unconfirmed baseline", async ({
  page,
}) => {
  await page.goto("/summary");
  const panel = page.locator(".home-kpi").filter({
    has: page.getByRole("heading", { name: "รถที่ยังจอดอยู่", exact: true }),
  });
  await expect(page.locator(".occupancy-panel")).toHaveCount(0);
  await expect(
    panel.getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ", exact: true }),
  ).toBeVisible();
  await expect(panel.locator(".metric-number")).toContainText("24");
  await expect(panel).toContainText("ยังไม่ยืนยัน");
  await page.getByRole("button", { name: "ข้อมูลทั้งหมด", exact: true }).click();
  await page.getByLabel("เลือกกล้อง").selectOption(cameras[1].name);
  await page.getByLabel("เลือกทิศทาง").selectOption("out");
  await expect(panel.locator(".metric-number")).toContainText("24");
  await page.getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("รถยนต์เริ่มต้น (ไม่เกิน 751 คัน)").fill("100");
  await dialog.getByLabel("การนับ " + cameras[1].name).selectOption("reverse");
  await dialog.getByLabel("ยืนยันยอดตั้งต้นจากจำนวนรถจริง ณ เวลาที่ระบุ").check();
  let saved: unknown;
  await page.route("**/api/occupancy", (r) => {
    if (r.request().method() === "POST") {
      saved = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: balance });
  });
  await dialog.getByRole("button", { name: "บันทึกยอดเริ่มต้น" }).click();
  await expect(dialog).not.toBeVisible();
  expect(saved).toMatchObject({
    baseline_count: 100,
    camera_ids: ["1", "2"],
    reversed_camera_ids: ["2"],
    confirmed: true,
  });
});
test("negative balances are flagged instead of showing a believable zero", async ({
  page,
}) => {
  await page.route("**/api/occupancy", (r) =>
    r.fulfill({
      json: { ...balance, estimatedCount: 0, netCount: -4, needsReview: true },
    }),
  );
  await page.goto("/summary");
  const panel = page.locator(".home-kpi").filter({
    has: page.getByRole("heading", { name: "รถที่ยังจอดอยู่", exact: true }),
  });
  await expect(panel.locator(".metric-number")).toContainText("—");
  await expect(panel).toContainText("ยอดคำนวณติดลบ");
});

test("daily-reset setting hides manual baseline and updates the shared KPI", async ({
  page,
}) => {
  let payload: Record<string, unknown> | undefined;
  let daily = false;
  await page.route("**/api/occupancy", (r) => {
    if (r.request().method() === "POST") {
      payload = r.request().postDataJSON();
      daily = payload?.reset_daily === true;
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({
      json: {
        ...balance,
        estimatedCount: daily ? 7 : 24,
        netCount: daily ? 7 : 24,
        baselineUsed: daily ? 0 : 10,
        periodStart: daily
          ? "2026-11-19T17:00:00Z"
          : balance.settings.baseline_at,
        nextResetAt: "2026-11-20T17:00:00Z",
        resetDaily: daily,
        settings: { ...balance.settings, reset_daily: daily },
      },
    });
  });
  await page.goto("/summary");
  await page
    .getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /รีเซ็ตยอดทุกวัน/ }).check();
  await expect(dialog.getByLabel("รถยนต์เริ่มต้น (ไม่เกิน 751 คัน)")).toHaveCount(0);
  await expect(dialog).toContainText("ไม่นับรถที่จอดค้างคืน");
  await dialog
    .getByRole("button", { name: "บันทึกยอดเริ่มต้น", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(payload).toMatchObject({
    reset_daily: true,
    camera_ids: ["1", "2"],
    reversed_camera_ids: [],
  });
  const panel = page.locator(".home-kpi").filter({
    has: page.getByRole("heading", { name: "รถที่ยังจอดอยู่", exact: true }),
  });
  await expect(panel).toContainText("ยอดรายวัน · รีเซ็ต 00:00");
  await expect(panel.locator(".metric-number")).toContainText("7");
  await expect(page.locator(".home-kpis .metric-number").nth(3)).toHaveText(
    "7 คัน",
  );
  await expect(panel).not.toContainText("และไม่รีเซ็ตตอนเที่ยงคืน");
  await page
    .getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByRole("checkbox", { name: /รีเซ็ตยอดทุกวัน/ }),
  ).toBeChecked();
});

test("zero calibration starts a continuous balance with a visible time and camera audit", async ({
  page,
}) => {
  let saved: Record<string, unknown> | undefined;
  await page.route("**/api/occupancy", (r) => {
    if (r.request().method() === "POST") {
      saved = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({
      json: saved
        ? {
            ...balance,
            estimatedCount: 1,
            netCount: 1,
            inCount: 2,
            outCount: 1,
            accountingMode: "continuous",
            deficitCount: 0,
            baselineUsed: 0,
            periodStart: saved.baseline_at,
            nextResetAt: null,
            settings: saved,
            perCamera: [
              {
                cameraId: "1",
                cameraName: "ประตูเข้า",
                enabled: true,
                inCount: 2,
                outCount: 0,
                netCount: 2,
                unknownCount: 0,
                lastEventAt: balance.lastEventAt,
                reversed: false,
              },
              {
                cameraId: "2",
                cameraName: "ประตูออก",
                enabled: true,
                inCount: 0,
                outCount: 1,
                netCount: -1,
                unknownCount: 0,
                lastEventAt: balance.lastEventAt,
                reversed: false,
              },
            ],
          }
        : {
            ...balance,
            estimatedCount: 0,
            netCount: -1375,
            needsReview: true,
            settings: { ...balance.settings, reset_daily: true },
          },
    });
  });
  await page.goto("/summary");
  await page
    .getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /รีเซ็ตยอดทุกวัน/ }).uncheck();
  await dialog.getByLabel("รถยนต์เริ่มต้น (ไม่เกิน 751 คัน)").fill("0");
  await dialog.getByRole("button", { name: "ใช้เวลาปัจจุบัน" }).click();
  await dialog
    .getByRole("button", { name: "บันทึกยอดเริ่มต้น", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(saved).toMatchObject({
    baseline_count: 0,
    reset_daily: false,
    confirmed: false,
  });
  expect(
    Math.abs(Date.now() - Date.parse(String(saved?.baseline_at))),
  ).toBeLessThan(10000);
  const card = page.locator(".home-kpi").filter({
    has: page.getByRole("heading", { name: "รถที่ยังจอดอยู่", exact: true }),
  });
  await expect(card.locator(".metric-number")).toHaveText("1 คัน");
  await expect(card).toContainText("สะสมข้ามวัน");
  await expect(card).toContainText("ตั้งต้น 0 คัน");
  await expect(card).toContainText("ยังไม่ยืนยัน");
  await page
    .getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.locator(".occupancy-audit summary").click();
  await expect(dialog.locator(".occupancy-audit")).toContainText(
    "ตั้งต้น 0 + เข้า 2 − ออก 1 = 1 คัน",
  );
  await expect(dialog.locator(".occupancy-audit tbody tr")).toHaveCount(2);
  await expect(
    dialog.locator(".occupancy-audit tbody tr").nth(1),
  ).toContainText("-1");
});

const category = (capacity: number, netCount: number) => ({
  capacity,
  baselineUsed: 0,
  inCount: Math.max(0, netCount),
  outCount: Math.max(0, -netCount),
  unknownCount: 0,
  netCount,
  estimatedCount: Math.min(capacity, Math.max(0, netCount)),
  availableCount: netCount < 0 ? null : Math.max(0, capacity - netCount),
  deficitCount: Math.max(0, -netCount),
  overCapacityCount: Math.max(0, netCount - capacity),
  needsReview: netCount < 0 || netCount > capacity,
});

test("one parking card separates cars and motorcycles and preserves capacity warnings", async ({
  page,
}) => {
  await page.route("**/api/occupancy", (r) =>
    r.fulfill({
      json: {
        ...balance,
        byCategory: {
          cars: category(751, 760),
          motorcycles: category(321, 27),
          unclassified: { inCount: 0, outCount: 0, unknownCount: 0 },
        },
        needsReview: true,
      },
    }),
  );
  await page.goto("/summary");
  const card = page
    .locator(".home-kpi")
    .filter({
      has: page.getByRole("heading", { name: "รถที่ยังจอดอยู่", exact: true }),
    });
  await expect(card).toHaveCount(1);
  const cars = card.getByRole("region", {
    name: "รถที่ยังจอดอยู่ รถยนต์",
    exact: true,
  });
  const bikes = card.getByRole("region", {
    name: "รถที่ยังจอดอยู่ มอเตอร์ไซค์",
    exact: true,
  });
  await expect(cars.locator(".parking-occupancy-number")).toHaveText(
    "751/ 751",
  );
  await expect(cars).toContainText("ยอดตรวจจับเกินความจุ 9 คัน");
  await expect(bikes.locator(".parking-occupancy-number")).toHaveText(
    "27/ 321",
  );
  await expect(bikes).toContainText("ว่างประมาณ 294 ช่อง");
  await expect(cars.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "751",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await card.screenshot({ path: "/tmp/parking-counts-split-mobile.png" });
});

test("a motorcycle deficit leaves the car count visible and settings save both baselines", async ({
  page,
}) => {
  await page.route("**/api/occupancy", (r) =>
    r.fulfill({
      json: {
        ...balance,
        needsReview: true,
        byCategory: {
          cars: category(751, 70),
          motorcycles: category(321, -4),
          unclassified: { inCount: 0, outCount: 0, unknownCount: 0 },
        },
      },
    }),
  );
  await page.goto("/summary");
  await expect(
    page
      .getByRole("region", { name: "รถที่ยังจอดอยู่ รถยนต์", exact: true })
      .locator(".parking-occupancy-number"),
  ).toContainText("70");
  await expect(
    page
      .getByRole("region", { name: "รถที่ยังจอดอยู่ มอเตอร์ไซค์", exact: true })
      .locator(".parking-occupancy-number"),
  ).toContainText("—");
  await page
    .getByRole("button", { name: "ตั้งค่ายอดรถคงเหลือ", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("รถยนต์เริ่มต้น (ไม่เกิน 751 คัน)").fill("10");
  await dialog.getByLabel("มอเตอร์ไซค์เริ่มต้น (ไม่เกิน 321 คัน)").fill("8");
  let saved: unknown;
  await page.route("**/api/occupancy", (r) => {
    if (r.request().method() === "POST") {
      saved = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: balance });
  });
  await dialog
    .getByRole("button", { name: "บันทึกยอดเริ่มต้น", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(saved).toMatchObject({
    baseline_count: 10,
    baseline_motorcycle_count: 8,
    reset_daily: false,
  });
});
