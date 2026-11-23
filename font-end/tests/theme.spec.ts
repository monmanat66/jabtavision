import { test, expect } from "./setup";
import { cameras, summary } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
});
test("day/night theme persists across navigation and reload, and can return to day", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "เปลี่ยนเป็นธีมกลางคืน" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(
    await page.evaluate(() => localStorage.getItem("jabtavision-theme")),
  ).toBe("dark");
  expect(
    await page
      .locator(".panel")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe("rgba(39, 75, 58, 0.76)");
  await page
    .locator("nav")
    .getByRole("link", { name: "ส่งออกรายงาน", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "เปลี่ยนเป็นธีมกลางวัน" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "เปลี่ยนเป็นธีมกลางวัน" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});
test("theme switch works with storage disabled and mobile layout remains within the viewport", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error("storage disabled");
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "เปลี่ยนเป็นธีมกลางคืน" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "ข้อมูลทั้งหมด", exact: true }),
  ).toBeVisible();
});
