import { GET } from "../app/api/cameras/route";
import { requestJson, REQUEST_CANCELLED } from "../lib/client-api";
import { test, expect } from "@playwright/test";
import { proxyDataApi } from "../lib/data-api.mjs";
test("gateway validates configuration, preserves auth, body and error status, rejects redirects and HTML", async () => {
  const originalFetch = globalThis.fetch,
    base = process.env.DATA_API_BASE_URL,
    key = process.env.DATA_API_KEY;
  try {
    delete process.env.DATA_API_BASE_URL;
    expect(
      (
        await proxyDataApi(
          new Request("http://localhost/api/cameras"),
          "cameras",
        )
      ).status,
    ).toBe(503);
    for (const invalid of [
      "not-a-url",
      "ftp://backend/api",
      "http://user:pass@backend/api",
      "http://backend/api?x=1",
    ]) {
      process.env.DATA_API_BASE_URL = invalid;
      expect(
        (
          await proxyDataApi(
            new Request("http://localhost/api/cameras"),
            "cameras",
          )
        ).status,
      ).toBe(503);
    }
    process.env.DATA_API_BASE_URL = "http://backend.test/api/";
    process.env.DATA_API_KEY = "server-secret";
    let payload = "";
    globalThis.fetch = async (url, options) => {
      expect(String(url)).toBe(
        "http://backend.test/api/admin/tasks?camera_id=1",
      );
      const headers = new Headers(options?.headers);
      expect(headers.get("X-API-Key")).toBe("server-secret");
      expect(headers.get("Authorization")).toBe("Bearer user");
      payload = new TextDecoder().decode(options?.body as ArrayBuffer);
      return Response.json({ task: { enabled: true } }, { status: 201 });
    };
    const response = await proxyDataApi(
      new Request("http://localhost/api/admin/tasks?camera_id=1", {
        method: "POST",
        headers: {
          Authorization: "Bearer user",
          "Content-Type": "application/json",
        },
        body: '{"enabled":true}',
      }),
      "admin/tasks",
    );
    expect(response.status).toBe(201);
    expect(payload).toBe('{"enabled":true}');
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    for (const status of [400, 401, 403, 404, 409, 500]) {
      globalThis.fetch = async () =>
        Response.json({ error: "upstream" }, { status });
      expect(
        (
          await proxyDataApi(
            new Request("http://localhost/api/cameras"),
            "cameras",
          )
        ).status,
      ).toBe(status);
    }
    globalThis.fetch = async () =>
      new Response("login", { headers: { "Content-Type": "text/html" } });
    expect(
      (
        await proxyDataApi(
          new Request("http://localhost/api/cameras"),
          "cameras",
        )
      ).status,
    ).toBe(502);
    globalThis.fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://other.test" },
      });
    expect(
      (
        await proxyDataApi(
          new Request("http://localhost/api/cameras"),
          "cameras",
        )
      ).status,
    ).toBe(502);
    globalThis.fetch = async () => {
      throw new DOMException("timeout", "TimeoutError");
    };
    expect(
      (
        await proxyDataApi(
          new Request("http://localhost/api/cameras"),
          "cameras",
        )
      ).status,
    ).toBe(504);
  } finally {
    globalThis.fetch = originalFetch;
    if (base === undefined) delete process.env.DATA_API_BASE_URL;
    else process.env.DATA_API_BASE_URL = base;
    if (key === undefined) delete process.env.DATA_API_KEY;
    else process.env.DATA_API_KEY = key;
  }
});

test("public camera endpoint rejects malformed rows and removes private stream fields", async () => {
  const original = globalThis.fetch,
    base = process.env.DATA_API_BASE_URL;
  try {
    process.env.DATA_API_BASE_URL = "http://backend.test/api";
    globalThis.fetch = async () => Response.json({ cameras: [null] });
    const bad = await GET(new Request("http://localhost/api/cameras"));
    expect(bad.status).toBe(502);
    globalThis.fetch = async () =>
      Response.json({
        cameras: [
          {
            id: 1,
            name: "Gate",
            rtsp_url: "rtsp://secret:password@camera/live",
            config: { password: "secret" },
          },
        ],
      });
    const good = await GET(new Request("http://localhost/api/cameras"));
    expect(good.status).toBe(200);
    const data = await good.json();
    expect(data.cameras[0]).toEqual({ id: 1, name: "Gate" });
  } finally {
    globalThis.fetch = original;
    if (base === undefined) delete process.env.DATA_API_BASE_URL;
    else process.env.DATA_API_BASE_URL = base;
  }
});
test("client API preserves headers supplied as a Headers instance", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, options) => {
      const headers = new Headers(options?.headers);
      expect(headers.get("Authorization")).toBe("Bearer test");
      expect(headers.get("Accept")).toBe("application/json");
      return Response.json({ ok: true });
    };
    await requestJson("/api/cameras", {
      headers: new Headers({ Authorization: "Bearer test" }),
    });
  } finally {
    globalThis.fetch = original;
  }
});

test("client cancellation is a handled result before fetch and while reading JSON", async () => {
  const original = globalThis.fetch;
  try {
    const before = new AbortController();
    before.abort("request-cancelled");
    globalThis.fetch = async () => {
      throw Error("an already cancelled request must not fetch");
    };
    expect(await requestJson("/api/summary", { signal: before.signal })).toBe(
      REQUEST_CANCELLED,
    );
    const duringFetch = new AbortController();
    globalThis.fetch = async (_url, options) =>
      new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener(
          "abort",
          () => reject(options.signal?.reason),
          { once: true },
        );
      });
    const fetching = requestJson("/api/summary", {
      signal: duringFetch.signal,
    });
    duringFetch.abort("request-cancelled");
    expect(await fetching).toBe(REQUEST_CANCELLED);
    const duringBody = new AbortController();
    let reading!: () => void;
    const started = new Promise<void>((resolve) => {
      reading = resolve;
    });
    globalThis.fetch = async () =>
      ({
        status: 200,
        ok: true,
        json: () => {
          reading();
          return new Promise((_resolve, reject) => {
            duringBody.signal.addEventListener(
              "abort",
              () => reject(new DOMException("body cancelled", "AbortError")),
              { once: true },
            );
          });
        },
      }) as Response;
    const parsing = requestJson("/api/summary", { signal: duringBody.signal });
    await started;
    duringBody.abort("request-cancelled");
    expect(await parsing).toBe(REQUEST_CANCELLED);
  } finally {
    globalThis.fetch = original;
  }
});
