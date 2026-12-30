import { EventEmitter } from "events";
import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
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
import { KEY_HEADER } from "../../ipc/page-link";
import { printNetworkLink } from "../src/network-link";
import { Logger } from "../src/RemoteLogger";
import { LINK_LIFETIME_MS, RunKey } from "../src/run-key";
import type { HttpRoutes } from "../src/server";
import { copyPageLink, openOwnPage } from "../src/windowing/own-page";
import { FakeServer } from "./fake-server";
import { openLink } from "./request";

// Stands in for the desktop: the links it was given to open, to copy and to show in the terminal
const desktop = vi.hoisted(() => ({ links: [] as string[] }));

vi.mock("electron", () => ({
  shell: {
    openExternal: async (url: string) => {
      desktop.links.push(url);
    },
  },
  clipboard: {
    writeText: async (text: string) => {
      desktop.links.push(text);
    },
  },
}));

const PAGE = "http://192.168.1.20:9001";
const YEAR_MS = 365 * 24 * 60 * 60_000;
const logger = new Logger(new FakeServer());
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

beforeEach(() => {
  desktop.links = [];
  vi.spyOn(console, "log").mockImplementation((text: string) => {
    desktop.links.push(...text.split("\n").slice(1));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

const fromTray = {
  "Open in Browser": () => {
    openOwnPage(PAGE, runKey, logger, "Test");
  },
  "Copy Link": () => {
    copyPageLink(PAGE, runKey, logger, "Test");
  },
};
const print = () => {
  printNetworkLink({ host: "192.168.1.20", port: 9001 }, runKey, {});
};

/** Makes a link, waits, and resolves whether a browser gets the key that opens it then, and once more. */
async function openAfter(makeLink: () => void, waitMs: number) {
  makeLink();
  const [link] = desktop.links;
  expect(link.startsWith(`${PAGE}/open-page?code=`)).toBe(true);
  time += waitMs;
  const path = link.slice(PAGE.length);
  const first = await openLink(port, path);
  const second = await openLink(port, path);
  return [first, second].map((key) => runKey.isIn({ [KEY_HEADER]: key }));
}

describe.each(Object.entries(fromTray))("a link of %s", (_name, makeLink) => {
  it("works once until 10 minutes are over", async () => {
    expect(LINK_LIFETIME_MS).toBe(600_000);
    expect(await openAfter(makeLink, 599_999)).toEqual([true, false]);
  });

  it("does not work 10 minutes after it was made", async () => {
    expect(await openAfter(makeLink, 600_000)).toEqual([false, false]);
  });
});

it("the printed link works once, whenever that is", async () => {
  expect(await openAfter(print, YEAR_MS)).toEqual([true, false]);
});
