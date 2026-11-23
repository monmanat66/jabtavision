import { test, expect } from "./setup";
import { cameras } from "./fixtures";

const configured = {
  ...cameras[0],
  description: "ประตูหลัก",
  line_x_percent: 31,
  line_position_percent: 67,
  process_every: 8,
  confidence: 0.7312,
  imgsz: 640,
};
const choices = [
  {
    id: "1",
    model_name: "vehicle-main",
    model_version: "v1",
    task_type: "vehicle_count",
    enabled: true,
    is_default: true,
    framework: "ultralytics",
    device: "cpu",
    imgsz: 640,
    confidence: 0.45,
  },
  {
    id: "4",
    model_name: "vehicle-backup",
    model_version: "v2",
    task_type: "vehicle_count",
    enabled: false,
    is_default: false,
    framework: "ultralytics",
    device: "cpu",
    imgsz: 640,
    confidence: 0.5,
  },
];
test.beforeEach(async ({ page }) => {
  await page.route("**/api/cameras", (r) =>
    r.fulfill({ json: { cameras: [configured] } }),
  );
});

test("camera processing fields read existing values and patch only edited settings", async ({
  page,
}) => {
  let body: unknown;
  await page.route("**/api/admin/cameras", (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await page.getByRole("button", { name: `แก้ไข ${configured.name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await dialog.getByText("ตั้งค่าการประมวลผลของกล้อง", { exact: true }).click();
  await expect(dialog.getByLabel("ตำแหน่งเส้นแกน X (%)")).toHaveValue("31");
  await expect(dialog.getByLabel("ตำแหน่งเส้นนับ (%)")).toHaveValue("67");
  await expect(dialog.getByLabel("ความมั่นใจของกล้อง")).toHaveValue("0.7312");
  await dialog.getByLabel("ประมวลผลทุกกี่เฟรม").fill("12");
  await dialog.getByLabel("ขนาดภาพของกล้อง").fill("960");
  await dialog.getByLabel("รายละเอียดกล้อง").fill("ตั้งค่าใหม่");
  await dialog.getByRole("button", { name: "บันทึกกล้อง" }).click();
  await expect(dialog).not.toBeVisible();
  expect(body).toEqual({
    id: "1",
    patch: {
      name: configured.name,
      location: configured.location,
      enabled: true,
      description: "ตั้งค่าใหม่",
      process_every: 12,
      imgsz: 960,
    },
  });
});

test("structured task configuration keeps additional JSON keys", async ({
  page,
}) => {
  let body: unknown;
  await page.route("**/api/admin/tasks**", (r) => {
    if (r.request().method() === "POST") {
      body = r.request().postDataJSON();
      return r.fulfill({ json: { task: body } });
    }
    return r.fulfill({
      json: {
        tasks: [
          {
            id: "1",
            camera_id: "1",
            task_type: "vehicle_count",
            enabled: true,
            config: {
              confidence: 0.4,
              in_direction: "LEFT_TO_RIGHT",
              custom: { keep: 1 },
            },
          },
        ],
      },
    });
  });
  await page.route("**/api/admin/task-models?**", (r) =>
    r.fulfill({ json: { assignments: [], models: choices } }),
  );
  await page.goto("/cameras");
  await page.getByRole("button", { name: "ตั้งค่างาน AI" }).click();
  const row = page.locator(".task-row").first();
  await row.getByRole("button", { name: "การตั้งค่าเพิ่มเติม" }).click();
  await row.getByLabel("ความมั่นใจ", { exact: false }).first().fill("0.8");
  await row.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect
    .poll(() => body)
    .toMatchObject({
      config: {
        confidence: 0.8,
        in_direction: "LEFT_TO_RIGHT",
        custom: { keep: 1 },
      },
    });
});

test("model assignments can be added, configured, toggled and removed without editing the registry", async ({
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
            config: {},
          },
        ],
      },
    }),
  );
  const writes: { method: string; body: unknown }[] = [];
  let assigned = [
    {
      id: "7",
      camera_task_id: "1",
      model_id: "1",
      enabled: true,
      priority: 100,
      config: { confidence_override: 0.6, custom: { keep: 1 } },
      model_name: "vehicle-main",
      model_version: "v1",
      model_enabled: true,
      assigned_at: "2026-11-17T00:00:00Z",
      updated_at: "2026-11-17T00:00:00Z",
    },
  ];
  await page.route("**/api/admin/task-models**", (r) => {
    const method = r.request().method();
    if (method === "GET")
      return r.fulfill({ json: { assignments: assigned, models: choices } });
    const body = method === "DELETE" ? null : r.request().postDataJSON();
    writes.push({ method, body });
    if (method === "PATCH")
      assigned = assigned.map((a) => ({ ...a, ...body.patch }));
    if (method === "DELETE") assigned = [];
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await page.getByRole("button", { name: "ตั้งค่างาน AI" }).click();
  const row = page.locator(".task-row").first();
  await row.getByRole("button", { name: "การตั้งค่าเพิ่มเติม" }).click();
  await row.getByRole("button", { name: "แก้ไขโมเดล" }).click();
  const form = row.locator(".assignment-form");
  await form.getByLabel("ลำดับโมเดล").fill("30");
  await form.getByLabel("ความมั่นใจเฉพาะโมเดล").fill("0.9");
  await form.getByLabel("เปิดการกำหนดโมเดลนี้").uncheck();
  await form.getByRole("button", { name: "บันทึกโมเดล" }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({
    method: "PATCH",
    body: {
      id: "7",
      patch: {
        enabled: false,
        priority: 30,
        config: { confidence_override: 0.9, custom: { keep: 1 } },
      },
    },
  });
  await expect(row.locator(".assignment-form")).toHaveCount(0);
  await row.getByRole("button", { name: "เพิ่มโมเดล", exact: true }).click();
  const add = row.locator(".assignment-form");
  await expect(
    add.getByRole("combobox", { name: "โมเดล", exact: true }),
  ).toHaveValue("4");
  await expect(add.getByText(/โมเดลนี้ถูกปิดในคลัง/)).toBeVisible();
  await add.getByRole("button", { name: "บันทึกโมเดล" }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toEqual({
    method: "POST",
    body: {
      camera_task_id: "1",
      model_id: "4",
      enabled: true,
      priority: 100,
      config: {},
    },
  });
  await row.getByRole("button", { name: "นำออก", exact: true }).click();
  await row.getByRole("button", { name: "ยืนยันนำออก", exact: true }).click();
  await expect.poll(() => writes.length).toBe(3);
  expect(writes[2].method).toBe("DELETE");
});
