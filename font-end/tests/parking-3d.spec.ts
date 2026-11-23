import { test, expect } from "./setup";
import {
  parkingZones,
  carCapacity,
  motorcycleCapacity,
} from "../features/parking-3d/data/parkingZones";
import {
  parkingSpaces,
  cameraMarkers,
  siteLayout,
} from "../features/parking-3d/data/siteLayout";

test("model capacities and conceptual geometry keep cars, floors and motorcycles separate", () => {
  expect(carCapacity).toBe(751);
  expect(motorcycleCapacity).toBe(321);
  expect(parkingSpaces).toHaveLength(751);
  expect(new Set(parkingSpaces.map((s) => s.id)).size).toBe(751);
  for (const zone of parkingZones)
    expect(parkingSpaces.filter((s) => s.zoneId === zone.id)).toHaveLength(
      zone.capacity,
    );
  for (const [f, n] of Object.entries(parkingZones[4].floorCapacities!))
    expect(
      parkingSpaces.filter((s) => s.zoneId === "P5" && s.floor === Number(f)),
    ).toHaveLength(n);
  expect(cameraMarkers).toEqual([]);
  expect(siteLayout.garage.position[0]).toBeLessThan(
    siteLayout.buildings[0].position[0],
  );
});

test("3D menu renders geometry, selects floors/zones and responds to orbit and theme", async ({
  page,
}) => {
  test.setTimeout(90000);
  const startedAt = Date.now();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/parking-3d");
  await expect(
    page.getByRole("heading", { name: "โมเดล 3 มิติ", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation")
      .getByRole("link", { name: "โมเดล 3 มิติ", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  const canvas = page.locator(".parking-canvas canvas");
  await expect(canvas).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".parking-loading")).toHaveCount(0);
  await expect(page.locator(".zone-label")).toHaveCount(5);
  console.log(
    "3D viewer rendered in",
    Date.now() - startedAt,
    "ms",
    await canvas.evaluate((el) => ({
      drawCalls: el.dataset.drawCalls,
      triangles: el.dataset.triangles,
    })),
  );
  await canvas.focus();
  const keyboardBefore = await canvas.screenshot();
  await canvas.press("ArrowLeft");
  await expect
    .poll(async () => !(await canvas.screenshot()).equals(keyboardBefore))
    .toBe(true);
  await expect(page.locator(".parking-selected-capacity")).toContainText("480");
  await page.getByLabel("เลือกชั้นอาคาร P5").selectOption("2");
  await expect(page.locator(".parking-selected-capacity")).toContainText("87");
  await expect(page.locator(".garage-floor-label")).toHaveCount(1);
  await page.getByLabel("เลือกชั้นอาคาร P5").selectOption("all");
  await expect(page.locator(".garage-floor-label")).toHaveCount(6);
  await page.getByLabel("แยกชั้นอาคาร", { exact: true }).check();
  await page.getByLabel("แยกชั้นอาคาร", { exact: true }).uncheck();
  const before = await canvas.screenshot();
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.7);
  await page.mouse.down();
  const framesBefore = Number(await canvas.getAttribute("data-render-frames"));
  const motionStart = Date.now();
  await page.mouse.move(b.x + b.width * 0.65, b.y + b.height * 0.7, {
    steps: 12,
  });
  await page.mouse.up();
  const motionMs = Date.now() - motionStart;
  const renderedFrames =
    Number(await canvas.getAttribute("data-render-frames")) - framesBefore;
  console.log("3D orbit sample:", {
    renderedFrames,
    motionMs,
    observedFps: Math.round((renderedFrames * 1000) / Math.max(1, motionMs)),
  });
  expect(renderedFrames).toBeGreaterThan(0);
  await expect
    .poll(async () => !(await canvas.screenshot()).equals(before))
    .toBe(true);
  await page
    .getByRole("button", { name: "กลับมุมมองเริ่มต้น", exact: true })
    .click();
  await page.getByRole("button", { name: "ดูโซน P1", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "รายละเอียดโซน P1" }),
  ).toContainText("51");
  await page
    .getByRole("checkbox", { name: "แสดงโซน P1", exact: true })
    .uncheck();
  await expect(
    page.getByRole("button", { name: "เลือกโซน P1", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("checkbox", { name: "แสดงโซน P1", exact: true }).check();
  await page
    .getByRole("checkbox", { name: "แสดงรถตัวอย่าง (DEMO)", exact: true })
    .check();
  await expect(page.locator(".parking-demo-label")).toContainText(
    "ไม่ใช่รถจอดจริง",
  );
  await page
    .getByRole("checkbox", { name: "แสดงรถตัวอย่าง (DEMO)", exact: true })
    .uncheck();
  await expect(page.locator(".parking-cctv")).toContainText("ยังไม่มีพิกัดกล้อง");
  await page.getByRole("button", { name: "ดูโซน P5", exact: true }).click();
  await page
    .locator(".parking-stage")
    .screenshot({ path: "/tmp/parking-3d-day.png" });
  await page
    .getByRole("button", { name: "เปลี่ยนเป็นธีมกลางคืน", exact: true })
    .click();
  await expect(page.locator(".parking-stage")).toHaveAttribute(
    "data-scene-theme",
    "dark",
  );
  await page
    .locator(".parking-stage")
    .screenshot({ path: "/tmp/parking-3d-night.png" });
  await page
    .getByRole("checkbox", { name: "แสดงชื่อโซน", exact: true })
    .uncheck();
  await expect(page.locator(".zone-label")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: /ดูรายละเอียดพื้นที่/ }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBeLessThan(1400);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.screenshot({ path: "/tmp/parking-3d-mobile.png", fullPage: true });
  await page.getByRole("button", { name: /ดูรายละเอียดพื้นที่/ }).click();
  await expect(
    page.getByRole("dialog", { name: "ข้อมูลพื้นที่จอดรถ" }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "แสดงชื่อโซน", exact: true }).check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "ปิดหน้าต่าง" })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/summary");
  await expect(canvas).toHaveCount(0);
  await page.goto("/parking-3d");
  await expect(canvas).toBeVisible({ timeout: 30000 });
  expect(errors).toEqual([]);
});

test("no-WebGL and lost-context fallback retain accessible zone and floor data", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (String(args[0]).startsWith("webgl")) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  await page.goto("/parking-3d");
  await expect(
    page.getByRole("heading", { name: "อุปกรณ์นี้ไม่รองรับ WebGL 2" }),
  ).toBeVisible();
  await page.getByLabel("เลือกชั้นอาคาร P5").selectOption("1");
  await expect(page.locator(".parking-selected-capacity")).toContainText("48");
  await page.getByRole("button", { name: "ดูโซน P4", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "รายละเอียดโซน P4" }),
  ).toContainText("104");
});

test("WebGL context loss unmounts the scene and keeps the floor selector usable", async ({
  page,
}) => {
  await page.goto("/parking-3d");
  const canvas = page.locator(".parking-canvas canvas");
  await expect(canvas).toBeVisible({ timeout: 30000 });
  await canvas.evaluate((c) =>
    c.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
  );
  await expect(
    page.getByRole("heading", { name: "การแสดงผล 3 มิติถูกพัก" }),
  ).toBeVisible();
  await page.getByLabel("เลือกชั้นอาคาร P5").selectOption("3");
  await expect(page.locator(".parking-selected-capacity")).toContainText("84");
});
