import { test, expect, allCapabilities } from "./setup";
import { cameras, summary } from "./fixtures";

const installed = {
  ...allCapabilities,
  eventTypes: ["vehicle_count", "people_count", "license_plate"],
  directionTypes: ["vehicle_count", "people_count"],
  subusers: false,
};
test.beforeEach(async ({ page }) => {
  await page.route("**/api/capabilities", (r) =>
    r.fulfill({ json: installed }),
  );
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
});

test("available reports follow the installed service and direct unavailable URLs explain support", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/summary?**", (r) => {
    requests++;
    return r.fulfill({ json: summary });
  });
  await page.goto("/vehicle-model");
  await expect(
    page.getByRole("heading", { name: "ยังไม่รองรับรายงานประเภทนี้" }),
  ).toBeVisible();
  await expect(
    page.locator("nav").getByRole("link", { name: "รุ่นยานพาหนะ" }),
  ).toHaveCount(0);
  expect(requests).toBe(0);
  await page.getByRole("link", { name: "ดูภาพรวม", exact: true }).click();
  await expect(page.locator(".metric-number").first()).toHaveText(
    "330.7 คัน/วัน",
  );
});

test("report offers only supported events and clears direction for plate-only reports", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/summary?**", (r) => {
    requests.push(r.request().url());
    return r.fulfill({ json: summary });
  });
  await page.goto("/export?type=license_plate&range=day&dir=in");
  await expect(page.locator(".report-types input")).toHaveCount(3);
  await expect(page.getByText("ยังไม่รองรับรายงาน:")).toBeVisible();
  await expect(page.locator("select[disabled]")).toHaveCount(1);
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  const query = new URL(requests.at(-1)!).searchParams;
  expect(query.get("type")).toBe("license_plate");
  expect(query.has("dir")).toBe(false);
});

test("unsupported report links cannot request a misleading report", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/summary?**", (r) => {
    requests++;
    return r.fulfill({ json: summary });
  });
  await page.goto("/export?type=vehicle_color");
  await expect(
    page.getByRole("button", { name: "ส่งออกรายงาน", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".report-types input:checked")).toHaveCount(0);
  expect(requests).toBe(0);
});

test("capability errors show retry instead of enabling unsupported reports", async ({
  page,
}) => {
  await page.route("**/api/capabilities", (r) =>
    r.fulfill({ status: 503, json: { error: "บริการข้อมูลไม่พร้อม" } }),
  );
  await page.goto("/export");
  await expect(page.locator(".error-notice[role=alert]")).toContainText(
    "บริการข้อมูลไม่พร้อม",
  );
  await expect(page.locator(".report-types input")).toHaveCount(0);
  await page.route("**/api/capabilities", (r) =>
    r.fulfill({ json: installed }),
  );
  await page.getByRole("button", { name: "ลองอีกครั้ง" }).click();
  await expect(page.locator(".report-types input:checked")).toHaveCount(3);
});
