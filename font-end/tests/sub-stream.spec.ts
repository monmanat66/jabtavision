import { test, expect } from "@playwright/test";
import {
  buildRtsp,
  initialConnection,
  maskedRtsp,
  validateRtsp,
  type BrandId,
} from "../lib/rtsp";
import { getCameraRtsp } from "../lib/cameras";
for (const [brand, main, sub] of [
  ["hikvision", "/Streaming/Channels/601", "/Streaming/Channels/602"],
  ["hilook", "/Streaming/Channels/601", "/Streaming/Channels/602"],
  [
    "dahua",
    "/cam/realmonitor?channel=6&subtype=0",
    "/cam/realmonitor?channel=6&subtype=1",
  ],
  [
    "imou",
    "/cam/realmonitor?channel=6&subtype=0",
    "/cam/realmonitor?channel=6&subtype=1",
  ],
  ["uniview", "/unicast/c6/s0/live", "/unicast/c6/s1/live"],
  ["reolink", "/Preview_06_main", "/Preview_06_sub"],
])
  test(`${brand}: explicit main/sub indexes`, () => {
    for (const [stream, path] of [
      ["main", main],
      ["sub", sub],
    ] as const) {
      expect(
        buildRtsp({
          ...initialConnection(false),
          brand: brand as BrandId,
          host: "camera",
          channel: "6",
          stream,
        }),
      ).toBe(`rtsp://camera:554${path}`);
    }
  });
test("credentials encoded once, IPv6, large channel", () => {
  const result = buildRtsp({
    ...initialConnection(false),
    host: "2001:db8::1",
    username: "u@",
    password: "p@%40/#",
    channel: "64",
    stream: "main",
  });
  expect(result).toBe(
    "rtsp://u%40:p%40%2540%2F%23@[2001:db8::1]:554/Streaming/Channels/6401",
  );
});
test("manual URL stays exact and secrets masked", () => {
  const source =
    "rtsp://user:secret@camera/Streaming/channels/601?token=private";
  expect(buildRtsp({ ...initialConnection(true), manual: source })).toBe(
    source,
  );
  expect(maskedRtsp(source)).toBe("rtsp://***:***@camera/…");
});
test("invalid form and unsupported model need correction", () => {
  for (const patch of [
    { host: "http://camera" },
    { port: "0" },
    { port: "65536" },
    { channel: "0" },
    { channel: "1.5" },
    { brand: "tvt" },
    { brand: "xm" },
  ]) {
    expect(() =>
      buildRtsp({
        ...initialConnection(false),
        host: "camera",
        ...patch,
      } as Parameters<typeof buildRtsp>[0]),
    ).toThrow();
  }
  for (const source of [
    "file:///etc/passwd",
    "http://camera/image",
    "rtsp://camera:65536/live",
  ])
    expect(() => validateRtsp(source)).toThrow();
  expect(
    buildRtsp({
      ...initialConnection(false),
      host: "camera",
      brand: "tvt",
      path: "/ch01/0",
    }),
  ).toBe("rtsp://camera:554/ch01/0");
});
test("server lookup preserves stored selected stream", async () => {
  const fetch = globalThis.fetch,
    base = process.env.DATA_API_BASE_URL;
  try {
    process.env.DATA_API_BASE_URL = "http://backend.test/api";
    const stored = "rtsp://user:password@camera/Streaming/channels/601";
    globalThis.fetch = async () =>
      Response.json({ camera: { rtsp_url: stored } });
    expect(
      await getCameraRtsp("6", new Request("http://localhost/api/stream?id=6")),
    ).toBe(stored);
  } finally {
    globalThis.fetch = fetch;
    if (base === undefined) delete process.env.DATA_API_BASE_URL;
    else process.env.DATA_API_BASE_URL = base;
  }
});
