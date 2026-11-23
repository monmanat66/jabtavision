import { test as base, expect } from "@playwright/test";

export const allCapabilities = {
  eventTypes: [
    "vehicle_count",
    "people_count",
    "vehicle_model",
    "vehicle_color",
    "license_plate",
  ],
  taskTypes: [
    "vehicle_count",
    "people_count",
    "vehicle_model",
    "vehicle_color",
    "license_plate",
  ],
  directionTypes: [
    "vehicle_count",
    "people_count",
    "vehicle_model",
    "vehicle_color",
  ],
  subusers: true,
};
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.context().addCookies([
      {
        name: "jabtavision_session",
        value: "isolated-ui-fixture",
        url: "http://localhost:3000",
      },
    ]);
    await page.route("**/api/auth/me", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "fixture",
            username: "fixture",
            name: "ผู้ใช้งานระบบ",
            role: "Super Admin",
            role_code: "super_admin",
            enabled: true,
            must_change_password: false,
            camera_ids: null,
            csrf: "fixture-csrf",
            permissions: [
              "dashboard.view",
              "live.view",
              "reports.export",
              "cameras.manage",
              "ai.manage",
              "occupancy.manage",
              "users.manage",
            ],
          },
        },
      }),
    );
    await page.route("**/api/capabilities", (route) =>
      route.fulfill({ json: allCapabilities }),
    );
    await page.route("**/api/notifications", (route) =>
      route.fulfill({
        json: { notifications: [], activeCount: 0, threshold: 11 },
      }),
    );
    await page.route("**/api/workers", (route) =>
      route.fulfill({
        json: {
          worker: {
            name: "vehicle-ai",
            state: "unknown",
            heartbeatAt: null,
            startedAt: null,
          },
          cameras: [],
        },
      }),
    );
    await page.route("**/api/camera-snapshot", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#293746"/></svg>',
      }),
    );
    await page.route("**/api/occupancy", (route) =>
      route.fulfill({
        json: { configured: false, updatedAt: "2026-11-18T00:00:00Z" },
      }),
    );
    await use(page);
  },
});
export { expect };
