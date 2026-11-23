import { test, expect } from "./setup";
import { cameras } from "./fixtures";
import { roiLineCoverage } from "../lib/counting-geometry";
import { POST as snapshotPost } from "../app/api/camera-snapshot/route";

const frame =
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#293746"/><path d="M0 200H800" stroke="#f3da8c" stroke-width="5" stroke-dasharray="30 20"/><rect x="220" y="90" width="100" height="50" rx="12" fill="#c6d8ee"/><rect x="520" y="260" width="100" height="50" rx="12" fill="#86b9a8"/></svg>';

test("ROI coverage identifies the real exit-camera configuration that filtered crossings", () => {
  const a: [number, number] = [48.2, 41.4],
    b: [number, number] = [99.4, 75.5];
  expect(
    roiLineCoverage(a, b, [
      [0, 1.7],
      [48, 41.8],
      [99.6, 75.6],
      [99, 99],
      [0, 99],
    ]),
  ).toBeLessThan(0.06);
  expect(
    roiLineCoverage(a, b, [
      [0, 1.7],
      [48, 39.4],
      [100, 73.5],
      [100, 99],
      [0, 99],
    ]),
  ).toBeCloseTo(1);
  expect(
    roiLineCoverage(a, b, [
      [0, 80],
      [100, 80],
      [100, 99],
      [0, 99],
    ]),
  ).toBe(0);
});
test.beforeEach(async ({ page }) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/admin/tasks**", (r) =>
    r.fulfill({
      json: {
        tasks: [
          {
            id: "1",
            camera_id: "1",
            task_type: "vehicle_count",
            enabled: true,
            config: {
              line_percent: 50,
              line_orientation: "vertical",
              in_direction: "LEFT_TO_RIGHT",
              custom: { keep: 1 },
            },
          },
        ],
      },
    }),
  );
  await page.route("**/api/camera-snapshot", (r) =>
    r.fulfill({ body: frame, contentType: "image/svg+xml" }),
  );
});

test("snapshot endpoint rejects non-RTSP inputs without exposing credentials", async () => {
  for (const rtsp_url of [
    "file:///etc/passwd",
    "https://user:secret@example.test/image",
    "not-a-url",
  ]) {
    const response = await snapshotPost(
      new Request("http://localhost/api/camera-snapshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rtsp_url }),
      }),
    );
    expect(response.status).toBe(422);
    expect(await response.text()).not.toContain("secret");
  }
});

test("preview positions lines on image coordinates and saves direction with camera in one request", async ({
  page,
}) => {
  let body: unknown;
  let previewBody: unknown;
  await page.route("**/api/camera-snapshot", (r) => {
    previewBody = r.request().postDataJSON();
    return r.fulfill({ body: frame, contentType: "image/svg+xml" });
  });
  await page.route("**/api/admin/cameras", (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await page.getByRole("button", { name: `แก้ไข ${cameras[0].name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog
    .getByRole("button", { name: "พรีวิวและตั้งเส้นนับรถ", exact: true })
    .click();
  const overlay = dialog.getByRole("slider", {
    name: "ตำแหน่งเส้นนับบนภาพ",
    exact: true,
  });
  await expect(overlay).toBeVisible();
  expect(previewBody).toEqual({ id: "1" });
  await overlay.scrollIntoViewIfNeeded();
  const box = (await overlay.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5);
  await expect(overlay).toHaveAttribute("aria-valuenow", "75");
  await dialog.getByRole("button", { name: "ขวา → ซ้าย", exact: true }).click();
  await expect(overlay.locator("line").first()).toHaveAttribute("x1", "75");
  await dialog.getByRole("button", { name: "ล่าง → บน", exact: true }).click();
  await overlay.scrollIntoViewIfNeeded();
  const horizontalBox = (await overlay.boundingBox())!;
  await page.mouse.move(
    horizontalBox.x + horizontalBox.width * 0.5,
    horizontalBox.y + horizontalBox.height * 0.25,
  );
  await page.mouse.down();
  await page.mouse.move(
    horizontalBox.x + horizontalBox.width * 0.6,
    horizontalBox.y + horizontalBox.height * 0.3,
  );
  await page.mouse.up();
  await expect(overlay).toHaveAttribute("aria-valuenow", "30");
  await overlay.focus();
  await page.keyboard.press("ArrowUp");
  await expect(overlay).toHaveAttribute("aria-valuenow", "29");
  await expect(overlay.locator("line").first()).toHaveAttribute("y1", "29");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "บันทึกกล้อง", exact: true }).click();
  await expect
    .poll(() => body)
    .toMatchObject({
      id: "1",
      counting_line: {
        percent: 29,
        in_direction: "BOTTOM_TO_TOP",
        enabled: true,
      },
      patch: { line_x_percent: 75, line_position_percent: 29 },
    });
});

test("new camera previews an unsaved URL and top-to-bottom direction can be saved", async ({
  page,
}) => {
  let previewBody: unknown, body: unknown;
  await page.route("**/api/camera-snapshot", (r) => {
    previewBody = r.request().postDataJSON();
    return r.fulfill({ body: frame, contentType: "image/svg+xml" });
  });
  await page.route("**/api/admin/cameras", (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ชื่อกล้อง").fill("New");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .click();
  await dialog.getByLabel("วิธีตั้งค่าการเชื่อมต่อ").selectOption("url");
  await dialog
    .getByLabel("URL สตรีม RTSP")
    .fill("rtsp://user:private@camera/live");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog
    .getByRole("button", { name: "พรีวิวและตั้งเส้นนับรถ", exact: true })
    .click();
  await expect(
    dialog.getByRole("slider", { name: "ตำแหน่งเส้นนับบนภาพ", exact: true }),
  ).toBeVisible();
  expect(previewBody).toEqual({ rtsp_url: "rtsp://user:private@camera/live" });
  await dialog.getByRole("button", { name: "บน → ล่าง", exact: true }).click();
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "บันทึกกล้อง", exact: true }).click();
  await expect
    .poll(() => body)
    .toMatchObject({
      name: "New",
      counting_line: {
        percent: 55,
        in_direction: "TOP_TO_BOTTOM",
        enabled: true,
      },
    });
});

test("camera failures show retry and cancelling a preview never saves settings", async ({
  page,
}) => {
  let writes = 0;
  await page.route("**/api/admin/cameras", (r) => {
    writes++;
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/camera-snapshot", (r) =>
    r.fulfill({ status: 502, json: { error: "กล้องไม่พร้อม" } }),
  );
  await page.goto("/cameras");
  await page.getByRole("button", { name: `แก้ไข ${cameras[0].name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog
    .getByRole("button", { name: "พรีวิวและตั้งเส้นนับรถ", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("กล้องไม่พร้อม");
  await page.route("**/api/camera-snapshot", (r) =>
    r.fulfill({ body: frame, contentType: "image/svg+xml" }),
  );
  await dialog
    .getByRole("button", { name: "ดึงภาพจากกล้อง", exact: true })
    .click();
  await expect(
    dialog.getByRole("slider", { name: "ตำแหน่งเส้นนับบนภาพ", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "ยกเลิก", exact: true }).click();
  expect(writes).toBe(0);
});

test("segment endpoints, direction and ROI persist through the existing camera API", async ({
  page,
}) => {
  let saved: unknown;
  await page.route("**/api/admin/cameras", (r) => {
    saved = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await page
    .getByRole("button", {
      name: `ปรับเส้นนับ / ROI ${cameras[0].name}`,
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "เส้นเฉียง 2 จุด + ROI", exact: true })
    .click();
  await expect(
    dialog.getByRole("group", { name: "ปรับเส้นเฉียงและกรอบ ROI บนภาพ" }),
  ).toBeVisible();
  await dialog.getByLabel("จุด A X (%)", { exact: true }).fill("54");
  await dialog.getByLabel("จุด A Y (%)", { exact: true }).fill("51");
  await dialog.getByLabel("จุด B X (%)", { exact: true }).fill("99");
  await dialog.getByLabel("จุด B Y (%)", { exact: true }).fill("68");
  await dialog
    .getByRole("button", { name: "เพิ่มกรอบ ROI", exact: true })
    .click();
  await dialog.getByRole("button", { name: "กลับทิศ IN", exact: true }).click();
  const segment = dialog.locator(".segment-counting-line");
  await expect(segment).toHaveAttribute("x1", "54");
  await expect(segment).toHaveAttribute("y2", "68");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "บันทึกกล้อง", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(saved).toMatchObject({
    counting_line: {
      mode: "segment",
      in_direction: "POSITIVE_TO_NEGATIVE",
      line_start: [54, 51],
      line_end: [99, 68],
      roi_polygon: [
        [5, 5],
        [95, 5],
        [95, 95],
        [5, 95],
      ],
    },
  });
});

test("preview warns when the counting line sits outside ROI", async ({
  page,
}) => {
  await page.route("**/api/admin/tasks**", (r) =>
    r.fulfill({
      json: {
        tasks: [
          {
            id: "1",
            camera_id: "1",
            task_type: "vehicle_count",
            enabled: true,
            config: {
              line_orientation: "segment",
              in_direction: "NEGATIVE_TO_POSITIVE",
              line_start: [48.2, 41.4],
              line_end: [99.4, 75.5],
              roi_polygon: [
                [0, 1.7],
                [48, 41.8],
                [99.6, 75.6],
                [99, 99],
                [0, 99],
              ],
            },
          },
        ],
      },
    }),
  );
  await page.goto("/cameras");
  await page
    .getByRole("button", {
      name: `ปรับเส้นนับ / ROI ${cameras[0].name}`,
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "เส้นนับอยู่ใน ROI 6%",
  );
});
