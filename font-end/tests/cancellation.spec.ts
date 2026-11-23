import { test, expect } from "./setup";
import { cameraThumbnail } from "../lib/camera-thumbnails";
import { REQUEST_CANCELLED } from "../lib/client-api";
import { cameras, summary } from "./fixtures";

test("thumbnail cancellation resolves normally for running and queued requests", async () => {
  const original = globalThis.fetch;
  const controllers = Array.from({ length: 5 }, () => new AbortController());
  const pending: Promise<unknown>[] = [];
  const releases: (() => void)[] = [];
  const requested: string[] = [];
  try {
    globalThis.fetch = async (_url, options) =>
      new Promise<Response>((resolve, reject) => {
        requested.push(JSON.parse(String(options?.body)).id);
        options?.signal?.addEventListener(
          "abort",
          () => reject(options.signal?.reason),
          { once: true },
        );
        releases.push(() =>
          resolve(
            new Response(new Blob(["image"]), {
              headers: { "Content-Type": "image/jpeg" },
            }),
          ),
        );
      });
    pending.push(
      ...controllers.map((controller, i) =>
        cameraThumbnail(`cancel-test-${i}`, controller.signal),
      ),
    );
    controllers[4].abort();
    await expect(pending[4]).resolves.toBe(REQUEST_CANCELLED);
    expect(requested).not.toContain("cancel-test-4");
    controllers[0].abort();
    await expect(pending[0]).resolves.toBe(REQUEST_CANCELLED);
  } finally {
    controllers.forEach((controller) => controller.abort());
    releases.forEach((release) => release());
    await Promise.allSettled(pending);
    globalThis.fetch = original;
  }
});

test("rapid filter changes and camera navigation emit no unhandled cancellations", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { unhandled: string[] }).unhandled = [];
    window.addEventListener("unhandledrejection", (event) => {
      (window as unknown as { unhandled: string[] }).unhandled.push(
        String(event.reason),
      );
    });
  });
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await r.fulfill({ json: summary }).catch(() => {});
  });
  await page.route("**/api/camera-snapshot", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await r
      .fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
      })
      .catch(() => {});
  });
  await page.goto("/summary");
  await page.getByRole("button", { name: "7 วัน", exact: true }).click();
  await page.getByRole("button", { name: "วันนี้", exact: true }).click();
  await page
    .locator("nav")
    .getByRole("link", { name: "จัดการกล้อง", exact: true })
    .click();
  await page
    .locator("nav")
    .getByRole("link", { name: "ภาพรวม", exact: true })
    .click();
  await expect(page.locator(".metric-number").first()).toHaveText(
    "330.7 คัน/วัน",
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { unhandled: string[] }).unhandled,
    ),
  ).toEqual([]);
});

test("Strict Mode starts each initial data request once without aborting a duplicate", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const state = { aborts: 0 };
    (
      window as unknown as { initialRequestState: typeof state }
    ).initialRequestState = state;
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      init?.signal?.addEventListener(
        "abort",
        () => {
          state.aborts++;
        },
        { once: true },
      );
      return original(input, init);
    };
  });
  const counts: Record<string, number> = {};
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) counts[path] = (counts[path] ?? 0) + 1;
  });
  await page.route("**/api/cameras", (r) => r.fulfill({ json: { cameras } }));
  await page.route("**/api/summary?**", (r) => r.fulfill({ json: summary }));
  await page.goto("/summary");
  await expect(page.locator(".metric-number").first()).toHaveText(
    "330.7 คัน/วัน",
  );
  await expect(page.locator(".camera-preview-image")).toHaveCount(2);
  expect(counts["/api/capabilities"]).toBe(1);
  expect(counts["/api/cameras"]).toBe(1);
  expect(counts["/api/summary"]).toBe(3); // Aggregate, vehicle totals, and independent historical average.
  expect(counts["/api/camera-snapshot"]).toBe(2);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { initialRequestState: { aborts: number } })
          .initialRequestState.aborts,
    ),
  ).toBe(0);
});
