import { EventEmitter } from "events";
import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  codeIn,
  KEY_HEADER,
  KEY_PROTOCOL,
  linkPath,
} from "../../ipc/page-link";
import { LINK_LIFETIME_MS, needsKey, RunKey } from "../src/run-key";
import type { HttpRoutes } from "../src/server";
import { FakeHeaders, keyOfWindows } from "./fake-headers";
import { getHeaders, openLink, post, sendMethod } from "./request";

let time = 0;
const runKey = new RunKey(() => time);
const routes: HttpRoutes = new EventEmitter<{
  request: [IncomingMessage, ServerResponse];
}>();
const server = createServer((req, res) => routes.emit("request", req, res));
let port = 0;

beforeAll(async () => {
  runKey.addLinkRoute(routes);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  port = (server.address() as AddressInfo).port;
});

afterAll(() => {
  server.close();
});

describe("a link", () => {
  const codeOf = (link: string) => codeIn(link.split("?")[1]) ?? "";

  it("opens the page with the code behind a #, which a browser sends to no server, and stores no cookie", async () => {
    const link = runKey.createLinkPath();
    const { status, headers } = await getHeaders(port, link);

    expect(status).toBe(303);
    expect(headers.location).toBe(`/#code=${codeOf(link)}`);
    expect(headers).not.toHaveProperty("set-cookie");
  });

  it("gives the key for its code once and not twice, also after another link", async () => {
    const link = runKey.createLinkPath();
    const key = await openLink(port, link);
    const later = runKey.createLinkPath();

    expect(key).toHaveLength(43);
    expect(runKey.isIn({ [KEY_HEADER]: key })).toBe(true);
    expect(await openLink(port, link)).toBe("");
    expect(await openLink(port, later)).toBe(key);
  });

  it("gets the same answer for a code that is used, ended, unknown or missing", async () => {
    const used = runKey.createLinkPath();
    await openLink(port, used);
    const ended = runKey.createLinkPath();
    time += LINK_LIFETIME_MS;

    for (const link of [used, ended, linkPath("unknown"), linkPath("")]) {
      expect((await getHeaders(port, link)).status, link).toBe(303);
      expect(await post(port, link, ""), link).toEqual({
        status: 403,
        body: "",
      });
    }
  });

  it("keeps a code with a line break or a # inside the address of the page", async () => {
    const link = linkPath("a\r\nb#c");
    const { status, headers } = await getHeaders(port, link);

    expect(status).toBe(303);
    expect(headers.location).toBe("/#code=a%0D%0Ab%23c");
  });

  it("has the key in no address and in no store of the browser", async () => {
    const link = runKey.createLinkPath();
    const { headers } = await getHeaders(port, link);
    const key = await openLink(port, link);

    expect(key).toHaveLength(43);
    expect(link).not.toContain(key);
    expect(JSON.stringify(headers)).not.toContain(key);
    const answer = await getHeaders(port, runKey.createLinkPath(), {}, "POST");
    expect(answer.headers["cache-control"]).toBe("no-store");
  });

  it("stays unused after a GET and a HEAD, which a program sends to preview it", async () => {
    const link = runKey.createLinkPath();

    expect((await sendMethod(port, "GET", link)).status).toBe(303);
    expect((await sendMethod(port, "HEAD", link)).status).toBe(303);
    expect(await openLink(port, link)).toHaveLength(43);
  });
});

describe("the key in a request", () => {
  const key = keyOfWindows(runKey);

  it("is found in the header and beside the protocol of a page in a browser", () => {
    expect(key).toHaveLength(43);
    expect(runKey.isIn({ [KEY_HEADER]: key })).toBe(true);
    const protocols = `${KEY_PROTOCOL}, ${key}`;
    expect(runKey.isIn({ "sec-websocket-protocol": protocols })).toBe(true);
  });

  it("is missing in a request with a part of it, another one or none", () => {
    // A key can start with either of the two
    const otherStart = `${key.startsWith("_") ? "-" : "_"}${key.slice(1)}`;
    for (const other of [key.slice(0, -1), `${key}_`, otherStart, ""]) {
      expect(runKey.isIn({ [KEY_HEADER]: other })).toBe(false);
      const protocols = `${KEY_PROTOCOL}, ${other}`;
      expect(runKey.isIn({ "sec-websocket-protocol": protocols })).toBe(false);
    }
    expect(runKey.isIn({})).toBe(false);
    expect(new RunKey().isIn({ [KEY_HEADER]: key })).toBe(false);
  });

  it("is not found in a cookie, which a browser sends to every port", () => {
    expect(runKey.isIn({ cookie: `kalandra-run=${key}` })).toBe(false);
  });
});

describe("the requests of main's windows", () => {
  const ownKey = new RunKey();
  const session = new FakeHeaders();
  const hasKey = (url: string, pageType?: string) =>
    ownKey.isIn(session.sentTo(url, pageType));

  beforeAll(() => {
    ownKey.giveTo(session, "http://127.0.0.1:4321/index.html");
    ownKey.giveTo(session, "http://192.168.1.20:4321/index.html#settings");
  });

  it("have the key when they go to the host and port of a page that a window loaded", () => {
    for (const url of [
      "http://127.0.0.1:4321/config",
      "http://127.0.0.1:4321/uploads/a.png",
      "ws://127.0.0.1:4321/events",
      "http://192.168.1.20:4321/config",
    ]) {
      expect(hasKey(url, "window"), url).toBe(true);
    }
  });

  it("have no key when they go to another host or port", () => {
    for (const url of [
      "http://127.0.0.1:4322/",
      "http://127.0.0.1/",
      "ws://127.0.0.1:4322/",
      "http://localhost:4321/",
      "https://127.0.0.1:4322/",
      "https://www.pathofexile.com/trade2",
    ]) {
      expect(hasKey(url, "window"), url).toBe(false);
    }
  });

  it("have no key when a web view sends them, or no page that Electron names", () => {
    expect(hasKey("http://127.0.0.1:4321/config", "webview")).toBe(false);
    expect(hasKey("http://127.0.0.1:4321/config")).toBe(false);
  });

  it("keep their other headers", () => {
    const url = "http://127.0.0.1:4321/config";
    expect(session.sentTo(url, "window").accept).toBe("*/*");
    expect(session.sentTo(url, "webview")).toEqual({ accept: "*/*" });
  });
});

describe("needsKey", () => {
  const hasOwnRoute = (path: string) =>
    path === "/config" || path === "/open-page" || path.startsWith("/uploads/");
  const isAsked = (method: string, url: string) =>
    needsKey({ method, url }, hasOwnRoute);

  it("asks for the key on a route, however a request writes its path", () => {
    for (const url of [
      "/config",
      "/config?x=1",
      "/a/../config",
      "/uploads/../config",
      "/uploads/a.png",
      "//127.0.0.1/config",
      "http://127.0.0.1/config",
    ]) {
      expect(isAsked("GET", url), url).toBe(true);
      expect(isAsked("HEAD", url), url).toBe(true);
    }
  });

  it("asks for none on a file of the page and a link", () => {
    for (const url of ["/", "/index.html", "/images/a.png", "/open-page"]) {
      expect(isAsked("GET", url), url).toBe(false);
    }
  });

  it("asks for the key on every method that can change something, but not to get the key", () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
      expect(isAsked(method, "/index.html"), method).toBe(true);
      expect(isAsked(method, "/uploads/a.png"), method).toBe(true);
      expect(isAsked(method, "/uploads/../open-page"), method).toBe(true);
    }
    expect(isAsked("POST", "/open-page?code=a")).toBe(false);
    expect(isAsked("PUT", "/open-page?code=a")).toBe(true);
  });
});
