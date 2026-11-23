import { test, expect } from "./setup";
import { cameras } from "./fixtures";
for (const [brand, suffix] of [
  ["hikvision", "/Streaming/Channels/601"],
  ["dahua", "/cam/realmonitor?channel=6&subtype=0"],
]) {
  test(`generated ${brand} Main URL is saved through existing API`, async ({
    page,
  }) => {
    let saved: Record<string, unknown> | undefined;
    await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
    await page.route("**/api/admin/cameras", (r) => {
      saved = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true } });
    });
    await page.goto("/cameras");
    await page
      .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
      .first()
      .click();
    const form = page.getByRole("dialog");
    await form.getByLabel("ชื่อกล้อง", { exact: false }).fill("Test generated");
    await form.getByRole("button", { name: "ถัดไป", exact: true }).click();
    await form
      .getByRole("button", {
        name: `เลือกยี่ห้อ ${brand === "hikvision" ? "Hikvision" : "Dahua"}`,
        exact: true,
      })
      .click();
    await form.getByLabel("Host / IP").fill("camera.test");
    await form.getByLabel("ชื่อผู้ใช้กล้อง", { exact: true }).fill("operator");
    await form.getByLabel("รหัสผ่านกล้อง", { exact: true }).fill("p@ss");
    await form.getByLabel("ช่องกล้อง (Channel)").fill("6");
    await expect(form.getByLabel("สตรีม", { exact: true })).toHaveValue("sub");
    await form.getByLabel("สตรีม", { exact: true }).selectOption("main");
    await expect(form).not.toContainText("p@ss");
    await form.getByRole("button", { name: "ถัดไป", exact: true }).click();
    await form.getByRole("button", { name: "ถัดไป", exact: true }).click();
    await form.getByRole("button", { name: "บันทึกกล้อง", exact: true }).click();
    await expect
      .poll(() => saved?.rtsp_url)
      .toBe(`rtsp://operator:p%40ss@camera.test:554${suffix}`);
    expect(saved).not.toHaveProperty("brand");
  });
}
test("manual draft survives switching and custom mode hides form", async ({
  page,
}) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.goto("/cameras");
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel("ชื่อกล้อง").fill("Manual camera");
  await form.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await form
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .click();
  await form.getByLabel("วิธีตั้งค่าการเชื่อมต่อ").selectOption("url");
  await form
    .getByLabel("URL สตรีม RTSP")
    .fill("rtsp://camera/Streaming/channels/601");
  await form.getByLabel("วิธีตั้งค่าการเชื่อมต่อ").selectOption("form");
  await form.getByRole("button", { name: "เปลี่ยนยี่ห้อ", exact: true }).click();
  await form
    .getByRole("button", { name: "เลือกยี่ห้อ Other / Custom", exact: true })
    .click();
  await expect(form.getByLabel("วิธีตั้งค่าการเชื่อมต่อ")).toHaveCount(0);
  await expect(form.getByLabel("Host / IP")).toHaveCount(0);
  await expect(form.getByLabel("URL สตรีม RTSP")).toHaveValue(
    "rtsp://camera/Streaming/channels/601",
  );
});

test("wizard validates each step, retains drafts on back and writes only on final save", async ({
  page,
}) => {
  let writes = 0;
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/admin/cameras", (r) => {
    writes++;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/cameras");
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const form = page.getByRole("dialog");
  const next = form.getByRole("button", { name: "ถัดไป", exact: true });
  await next.click();
  await expect(
    form.getByRole("heading", { name: /ขั้นตอน 1 จาก 4/ }),
  ).toBeVisible();
  await expect(form.getByLabel("Host / IP")).toHaveCount(0);
  await expect(
    form.getByRole("button", { name: "บันทึกกล้อง", exact: true }),
  ).toHaveCount(0);
  await form.getByLabel("ชื่อกล้อง").fill("Wizard camera");
  await next.click();
  await next.click();
  await expect(
    form.getByRole("heading", { name: /ขั้นตอน 2 จาก 4/ }),
  ).toBeVisible();
  await form
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .click();
  await form.getByLabel("Host / IP").fill("camera.test");
  await form.getByLabel("รหัสผ่านกล้อง", { exact: true }).fill("private");
  await next.click();
  await expect(form.getByRole("alert")).toContainText("ชื่อผู้ใช้");
  await form.getByLabel("ชื่อผู้ใช้กล้อง", { exact: true }).fill("operator");
  await next.click();
  await expect(
    form.getByRole("heading", { name: /ขั้นตอน 3 จาก 4/ }),
  ).toBeVisible();
  await next.click();
  await expect(
    form.getByRole("heading", { name: /ขั้นตอน 4 จาก 4/ }),
  ).toBeVisible();
  expect(writes).toBe(0);
  await form.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await form.getByRole("button", { name: "ย้อนกลับ", exact: true }).click();
  await expect(form.getByLabel("Host / IP")).toHaveValue("camera.test");
  await expect(form.getByLabel("รหัสผ่านกล้อง", { exact: true })).toHaveValue(
    "private",
  );
  await next.click();
  await next.click();
  await form.getByRole("button", { name: "บันทึกกล้อง", exact: true }).click();
  await expect(form).not.toBeVisible();
  expect(writes).toBe(1);
});

test("mobile wizard keeps next visible without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.goto("/cameras");
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel("ชื่อกล้อง").fill("Mobile camera");
  await form.getByRole("button", { name: "ถัดไป", exact: true }).click();
  await form
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .click();
  await expect(
    form.getByRole("button", { name: "ถัดไป", exact: true }),
  ).toBeInViewport();
  expect(await form.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.screenshot({ path: "/tmp/camera-wizard-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: "/tmp/camera-wizard-desktop.png" });
});

test("brand logo buttons collapse, reopen with keyboard focus and preserve connection drafts", async ({
  page,
}) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.goto("/cameras");
  await page
    .getByRole("button", { name: "เพิ่มกล้อง", exact: true })
    .first()
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel("ชื่อกล้อง").fill("Logo test");
  await form.getByRole("button", { name: "ถัดไป", exact: true }).click();
  const choices = form.getByRole("button", { name: /^เลือกยี่ห้อ / });
  await expect(choices).toHaveCount(9);
  await expect
    .poll(() =>
      form
        .locator(".camera-brand-logo img")
        .evaluateAll(
          (images) =>
            images.filter(
              (img) =>
                (img as HTMLImageElement).complete &&
                (img as HTMLImageElement).naturalWidth > 0,
            ).length,
        ),
    )
    .toBe(8);
  await page.screenshot({
    path: "/tmp/camera-brand-buttons.png",
    animations: "disabled",
  });
  await form
    .getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(choices).toHaveCount(0);
  await expect(form.locator(".camera-brand-selected")).toContainText(
    "Hikvision",
  );
  const change = form.getByRole("button", { name: "เปลี่ยนยี่ห้อ", exact: true });
  await expect(change).toBeFocused();
  await form.getByLabel("Host / IP").fill("camera.test");
  await form.getByLabel("ชื่อผู้ใช้กล้อง", { exact: true }).fill("operator");
  await form.getByText("Path กำหนดเอง (ขั้นสูง)", { exact: true }).click();
  await form.getByLabel("Path กำหนดเอง").fill("/custom/stream");
  await change.click();
  await expect(
    form.getByRole("button", { name: "เลือกยี่ห้อ Hikvision", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await form.getByText("Path กำหนดเอง (ขั้นสูง)", { exact: true }).click();
  await expect(form.getByLabel("Path กำหนดเอง")).toHaveValue("/custom/stream");
  await change.click();
  await form
    .getByRole("button", { name: "เลือกยี่ห้อ Dahua", exact: true })
    .click();
  await expect(form.getByLabel("Host / IP")).toHaveValue("camera.test");
  await expect(form.getByLabel("ชื่อผู้ใช้กล้อง", { exact: true })).toHaveValue(
    "operator",
  );
  await form.getByText("Path กำหนดเอง (ขั้นสูง)", { exact: true }).click();
  await expect(form.getByLabel("Path กำหนดเอง")).toHaveValue("");
  await form.getByText("Path กำหนดเอง (ขั้นสูง)", { exact: true }).click();
  await expect(
    form.getByRole("button", { name: "ถัดไป", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await page.screenshot({
    path: "/tmp/camera-brand-selected.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await change.click();
  expect(await form.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.screenshot({
    path: "/tmp/camera-brand-mobile.png",
    animations: "disabled",
  });
});
