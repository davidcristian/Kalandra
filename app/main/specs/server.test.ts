import * as fs from "fs";
import * as path from "path";
import type { AddressInfo } from "net";
import { app } from "electron";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { KEY_HEADER, KEY_PROTOCOL, linkPath } from "../../ipc/page-link";
import { NOT_SENT_HEADER } from "../../ipc/request-sender";
import { addFileUploadRoutes } from "../src/host-files/file-uploads";
import { Logger } from "../src/RemoteLogger";
import { httpRoutes, runKey, server } from "../src/server";
import { loadOwnPage } from "../src/windowing/own-page";
import { FakeHeaders, keyOfWindows } from "./fake-headers";
import { FakeServer } from "./fake-server";
import {
  get,
  getHeaders,
  openClient,
  openLink,
  openSocket,
  post,
  sendMethod,
} from "./request";

vi.mock("electron", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "kalandra-main-"));
  return { app: { getPath: () => userData, getVersion: () => "0.0.0" } };
});

const userData = app.getPath("userData");
let port = 0;
/** The key of the run. */
let key = "";

beforeAll(async () => {
  addFileUploadRoutes(httpRoutes, new Logger(new FakeServer()));
  const uploads = path.join(userData, "apt-data", "files");
  fs.mkdirSync(uploads, { recursive: true });
  fs.writeFileSync(path.join(uploads, "image.png"), "image");
  fs.writeFileSync(path.join(userData, "secret.txt"), "secret");
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  port = (server.address() as AddressInfo).port;
  key = keyOfWindows(runKey);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(() => {
  server.close();
  fs.rmSync(userData, { recursive: true, force: true });
});

describe("the uploads route", () => {
  it("serves a file in the uploads folder", async () => {
    expect(
      await get(port, "/uploads/image.png", { [KEY_HEADER]: key }),
    ).toEqual({
      status: 200,
      body: "image",
    });
  });

  it("returns 404 for a path outside the uploads folder", async () => {
    const path = "/uploads/../../secret.txt";
    expect(await get(port, path, { [KEY_HEADER]: key })).toEqual({
      status: 404,
      body: "",
    });
  });

  it("returns 404 for a missing file", async () => {
    const reply = await get(port, "/uploads/missing.png", {
      [KEY_HEADER]: key,
    });
    expect(reply.status).toBe(404);
  });
});

describe("the static file route", () => {
  it("serves a file from the folder of the server bundle", async () => {
    expect((await get(port, "/listen-option.ts")).status).toBe(200);
  });

  it("returns 404 for a path outside that folder", async () => {
    const reply = await get(port, "/../package.json");
    expect(reply.status).toBe(404);
    expect(reply.body).not.toContain("kalandra");
  });
});

describe("a request that no route serves", () => {
  it.each(["/configuration.js", "/config?x=1", "/uploads", "/proxy"])(
    "returns 404 for %s",
    async (urlPath) => {
      expect((await get(port, urlPath, { [KEY_HEADER]: key })).status).toBe(
        404,
      );
    },
  );

  it.each(["PUT", "DELETE", "HEAD"])(
    "returns 405 and the allowed methods for %s under /uploads/",
    async (method) => {
      const path = "/uploads/image.png";
      expect(
        await sendMethod(port, method, path, { [KEY_HEADER]: key }),
      ).toEqual({
        status: 405,
        allow: "GET, POST",
      });
    },
  );

  it("returns 404 for a renderer file in development, where Vite serves them", async () => {
    vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
    expect((await get(port, "/listen-option.ts")).status).toBe(404);
  });
});

// A browser applies the first directive of a repeated name and ignores the others
function policyDirectives(
  header: string | string[] | undefined,
): Record<string, string[]> {
  const directives: Record<string, string[]> = {};
  if (typeof header !== "string") return directives;
  for (const directive of header.split(";")) {
    const [name, ...sources] = directive.trim().split(/\s+/);
    if (name && !(name in directives)) directives[name] = sources;
  }
  return directives;
}

describe("the Content-Security-Policy header", () => {
  it.each(["/", "/index.html", "/listen-option.ts", "/uploads/image.png"])(
    "is sent with %s",
    async (urlPath) => {
      const { headers } = await getHeaders(port, urlPath, {
        [KEY_HEADER]: key,
      });
      expect(policyDirectives(headers["content-security-policy"])).toEqual({
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "blob:", "https://web.poecdn.com"],
        "font-src": ["'self'"],
        "connect-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "frame-ancestors": ["'none'"],
      });
    },
  );
});

describe("the request check", () => {
  it("returns 403 for a request to a host name", async () => {
    const reply = await get(port, "/uploads/image.png", {
      [KEY_HEADER]: key,
      host: `evil.example:${port}`,
    });
    expect(reply.status).toBe(403);
  });

  it("returns 403 for a request from another origin", async () => {
    const reply = await get(port, "/uploads/image.png", {
      [KEY_HEADER]: key,
      origin: "http://evil.example",
    });
    expect(reply.status).toBe(403);
  });

  it("serves a request from the page's own origin", async () => {
    const reply = await get(port, "/uploads/image.png", {
      [KEY_HEADER]: key,
      host: `localhost:${port}`,
      origin: `http://localhost:${port}`,
    });
    expect(reply.status).toBe(200);
  });
});

describe("the key of the run", () => {
  // Stands in for the routes that main adds at start, which find their path in the parsed address
  const ADDED_AT_START = new Set([
    "/config",
    "/config/import",
    "/saved-prices",
    "/price-sharing",
    "/price-sharing/days",
    "/proxy/www.pathofexile.com/api/trade2/data/leagues",
  ]);
  let reached: string[] = [];
  let received = "";

  beforeAll(() => {
    httpRoutes.addListener("request", (req, res) => {
      const path = URL.parse(req.url ?? "", "http://127.0.0.1")?.pathname;
      if (!path || !ADDED_AT_START.has(path)) return;
      reached.push(path);
      received = JSON.stringify(req.headers);
      if (!res.headersSent) res.end("route");
    });
  });

  beforeEach(() => {
    reached = [];
  });

  it("refuses a request without it as main's own answer, which no trade site sent", async () => {
    const reply = await getHeaders(
      port,
      "/proxy/www.pathofexile.com/api/trade2/search/Standard",
    );

    expect(reply.status).toBe(403);
    expect(reply.headers[NOT_SENT_HEADER]).toBe("refused");
    expect(reached).toEqual([]);
  });

  it.each([...ADDED_AT_START])("is needed for %s", async (urlPath) => {
    expect(await get(port, urlPath)).toEqual({ status: 403, body: "" });
    expect(reached).toEqual([]);

    const reply = await get(port, urlPath, { [KEY_HEADER]: key });
    expect(reply).toEqual({ status: 200, body: "route" });
  });

  it("does not reach a route", async () => {
    await get(port, "/config", { [KEY_HEADER]: key, accept: "text/x-test" });
    expect(received).toContain("text/x-test");
    expect(received).not.toContain(key);
  });

  it.each([
    "/price-sharing?language=en",
    "/price-sharing/days?version=1",
    "/a/../price-sharing",
    "/uploads/../price-sharing",
    "//127.0.0.1/price-sharing",
  ])("is needed for the route that %s reaches", async (urlPath) => {
    expect((await get(port, urlPath)).status).toBe(403);
    expect(reached).toEqual([]);
  });

  it.each(["POST", "PUT", "DELETE"])(
    "is needed for a %s to any path",
    async (method) => {
      for (const urlPath of ["/", "/config", "/uploads/new.png"]) {
        const reply = await sendMethod(port, method, urlPath);
        expect(reply.status, urlPath).toBe(403);
      }
      expect(reached).toEqual([]);
    },
  );

  it("is needed to store an image and to show one", async () => {
    const uploads = path.join(userData, "apt-data", "files");
    const before = fs.readdirSync(uploads);
    expect((await post(port, "/uploads/new.png", "new")).status).toBe(403);
    expect(fs.readdirSync(uploads)).toEqual(before);

    const stored = await post(port, "/uploads/new.png", "new", {
      [KEY_HEADER]: key,
    });
    const { name } = JSON.parse(stored.body) as { name: string };
    expect(await get(port, `/uploads/${name}`)).toEqual({
      status: 403,
      body: "",
    });
    const image = await get(port, `/uploads/${name}`, { [KEY_HEADER]: key });
    expect(image.body).toBe("new");
  });

  it("is in the request of a window that shows an uploaded image", async () => {
    const session = new FakeHeaders();
    const page = `http://127.0.0.1:${port}/index.html`;
    const loaded: string[] = [];
    const window = {
      webContents: { session },
      loadURL: async (url: string) => {
        loaded.push(url);
      },
    };
    await loadOwnPage(window, runKey, page);
    expect(loaded).toEqual([page]);

    const address = `http://127.0.0.1:${port}/uploads/image.png`;
    const headers = session.sentTo(address, "window");
    const image = await get(port, "/uploads/image.png", headers);
    expect(image).toEqual({ status: 200, body: "image" });
  });

  it("does not replace the check of Host and Origin", async () => {
    const host = `evil.example:${port}`;
    const origin = "http://evil.example";
    expect(
      (await get(port, "/config", { [KEY_HEADER]: key, host })).status,
    ).toBe(403);
    expect(
      (await get(port, "/config", { [KEY_HEADER]: key, origin })).status,
    ).toBe(403);
  });

  it("comes from a link that a page of the dev server passes on, and works at its address", async () => {
    vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
    const host = "localhost:5173";
    const origin = "http://localhost:5173";
    const page = { host, origin };
    const given = await openLink(port, runKey.createLinkPath(), page);
    expect(given).toBe(key);

    const headers = { ...page, [KEY_HEADER]: given };
    expect((await get(port, "/config", headers)).body).toBe("route");
    const protocols = [KEY_PROTOCOL, given];
    expect(await openSocket(port, page, "/events", protocols)).toBe(101);
  });

  it("comes from a link once, and then the page that the link opens gets a 403, for which it shows a message", async () => {
    const link = runKey.createLinkPath();
    const given = await openLink(port, link);
    const headers = { [KEY_HEADER]: given };
    expect((await get(port, "/config", headers)).status).toBe(200);

    expect(await openLink(port, link)).toBe("");
    const without = { [KEY_HEADER]: "" };
    expect((await get(port, "/config", without)).status).toBe(403);
  });

  it("is given to no page of another address", async () => {
    const link = runKey.createLinkPath();
    const origin = `http://127.0.0.1:${port + 1}`;
    expect((await post(port, link, "", { origin })).status).toBe(403);
    expect(await openLink(port, link)).toBe(key);
  });

  it("comes with no code from an address that is written another way", async () => {
    const path = `/uploads/..${linkPath("a")}`;
    expect((await post(port, path, "")).status).toBe(403);
  });
});

describe("the /events WebSocket", () => {
  it("accepts the page's own origin", async () => {
    const status = await openSocket(port, {
      host: `localhost:${port}`,
      origin: `http://localhost:${port}`,
      [KEY_HEADER]: key,
    });
    expect(status).toBe(101);
  });

  it.each(["/events", "/events?settings"])(
    "returns 403 for %s without the key of the run",
    async (urlPath) => {
      const page = { origin: `http://127.0.0.1:${port}` };
      expect(await openSocket(port, page, urlPath)).toBe(403);
      const other = { ...page, [KEY_HEADER]: `${key.slice(0, -1)}_` };
      expect(await openSocket(port, other, urlPath)).toBe(403);
      expect(
        await openSocket(port, { ...page, [KEY_HEADER]: key }, urlPath),
      ).toBe(101);
      const protocols = [KEY_PROTOCOL, key];
      expect(await openSocket(port, page, urlPath, protocols)).toBe(101);
      const others = [KEY_PROTOCOL, `${key.slice(0, -1)}_`];
      expect(await openSocket(port, page, urlPath, others)).toBe(403);
    },
  );

  it("names the protocol in its answer to a page in a browser, and not the key", async () => {
    const socket = await openClient(port, "", undefined, [KEY_PROTOCOL, key]);
    expect(socket.protocol).toBe(KEY_PROTOCOL);
    socket.close();
  });

  it("returns 403 for another origin, no origin and a host name", async () => {
    const origin = "http://evil.example";
    expect(await openSocket(port, { origin, [KEY_HEADER]: key })).toBe(403);
    expect(await openSocket(port, { [KEY_HEADER]: key })).toBe(403);
    const rebound = await openSocket(port, {
      host: `evil.example:${port}`,
      origin: `http://evil.example:${port}`,
      [KEY_HEADER]: key,
    });
    expect(rebound).toBe(403);
  });

  it("closes the connection of an upgrade to another path", async () => {
    const pageOrigin = {
      host: `localhost:${port}`,
      origin: `http://localhost:${port}`,
      [KEY_HEADER]: key,
    };
    expect(await openSocket(port, pageOrigin, "/other")).toBe(0);
  });
});
