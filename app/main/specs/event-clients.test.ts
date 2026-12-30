import { app } from "electron";
import * as fs from "fs";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { AccountState } from "../../ipc/account";
import type { IpcEvent, UpdateInfo } from "../../ipc/types";
import { Logger } from "../src/RemoteLogger";
import {
  onEventAnyClient,
  runKey,
  sendEventTo,
  server,
  startServer,
} from "../src/server";
import { SETTINGS_EVENTS } from "../../ipc/settings-window";
import { FakeServer } from "./fake-server";
import { keyOfWindows } from "./fake-headers";
import { EventClient } from "./request";

vi.mock("electron", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "kalandra-events-"));
  return { app: { getPath: () => userData, getVersion: () => "1.2.3" } };
});

const OVERLAY_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) kalandra/1.2.3 Chrome/138.0.7204.235 Electron/37.4.0 Safari/537.36 kalandra-overlay";

const logger = new Logger(new FakeServer());
const overlay = { focus: { game: false, overlay: false } };
const browserLink = {
  state: { isConnected: true, isSignedIn: false, isAppSignedIn: false },
};
const account: { state: AccountState } = { state: { status: "waiting" } };
const opened: EventClient[] = [];
const usedRecentlyWaiters: Array<(isOverlay: boolean) => void> = [];
let port = 0;
/** The key of the run. */
let key = "";

beforeAll(async () => {
  logger.write("info [test] an entry written before the page connects");
  const updater: { info: UpdateInfo } = {
    info: { state: "update-not-available", checkedAt: 1 },
  };
  ({ port } = await startServer(
    updater,
    logger,
    overlay,
    browserLink,
    account,
  ));
  key = keyOfWindows(runKey);
  onEventAnyClient("CLIENT->MAIN::used-recently", (e) => {
    for (const resolve of usedRecentlyWaiters.splice(0)) resolve(e.isOverlay);
  });
});

// A test that closes a client waits until main has handled that close, but the others close theirs here
afterEach(() => {
  for (const client of opened.splice(0)) client.close();
});

afterAll(() => {
  server.close();
  fs.rmSync(app.getPath("userData"), { recursive: true, force: true });
});

// Opens a client and reads the five events main sends to each new client
async function connect(
  userAgent?: string,
  urlPath?: string,
): Promise<EventClient> {
  const client = await EventClient.open(port, key, userAgent, urlPath);
  opened.push(client);
  await client.next();
  await client.next();
  await client.next();
  await client.next();
  await client.next();
  return client;
}

// Resolves the isOverlay of the next used-recently event that a handler in main receives
async function nextUsedRecently(): Promise<boolean> {
  return await new Promise<boolean>((resolve) => {
    usedRecentlyWaiters.push(resolve);
  });
}

const action = (target: string): IpcEvent => ({
  name: "MAIN->CLIENT::widget-action",
  payload: { target },
});

describe("a new /events client", () => {
  it("receives main's log history, then the updater state, the browser link, the account and the focus current when it connects", async () => {
    overlay.focus = { game: true, overlay: false };
    const client = await EventClient.open(port, key);
    opened.push(client);

    expect(await client.next()).toEqual({
      name: "MAIN->CLIENT::log-entry",
      payload: { message: logger.history },
    });
    expect(logger.history).toContain(
      "info [test] an entry written before the page connects",
    );
    expect(await client.next()).toEqual({
      name: "MAIN->CLIENT::updater-state",
      payload: { state: "update-not-available", checkedAt: 1 },
    });
    expect(await client.next()).toEqual({
      name: "MAIN->CLIENT::browser-link",
      payload: browserLink.state,
    });
    expect(await client.next()).toEqual({
      name: "MAIN->CLIENT::account",
      payload: account.state,
    });
    expect(await client.next()).toEqual({
      name: "MAIN->OVERLAY::focus-change",
      payload: { game: true, overlay: false },
    });
  });
});

describe("the last active client", () => {
  it("is the client that connected last, and a broadcast reaches every client", async () => {
    const first = await connect();
    const second = await connect();

    sendEventTo("last-active", action("last active"));
    sendEventTo("broadcast", action("everyone"));

    expect(await second.next()).toEqual(action("last active"));
    expect(await second.next()).toEqual(action("everyone"));
    expect(await first.next()).toEqual(action("everyone"));
  });

  it("is the client that sent used-recently last", async () => {
    const first = await connect();
    const second = await connect();
    const handled = nextUsedRecently();
    first.send({
      name: "CLIENT->MAIN::used-recently",
      payload: { isOverlay: false },
    });
    expect(await handled).toBe(false);

    sendEventTo("last-active", action("last active"));
    sendEventTo("broadcast", action("everyone"));

    expect(await first.next()).toEqual(action("last active"));
    expect(await second.next()).toEqual(action("everyone"));
  });

  // The other tests' clients may still be closing, so main sees one client left only once all of them are gone
  it("is the one client left after the others close, which main reports as a browser tab", async () => {
    const remaining = await connect();
    const closing = await connect(OVERLAY_USER_AGENT);
    const handled = nextUsedRecently();
    closing.close();
    expect(await handled).toBe(false);

    sendEventTo("last-active", action("last active"));

    expect(await remaining.next()).toEqual(action("last active"));
  });

  it("is the overlay window when it is the one client left, which main reports as the overlay window", async () => {
    const remaining = await connect(OVERLAY_USER_AGENT);
    const closing = await connect();
    const handled = nextUsedRecently();
    closing.close();
    expect(await handled).toBe(true);

    sendEventTo("last-active", action("last active"));

    expect(await remaining.next()).toEqual(action("last active"));
  });

  it("is never the settings window, also when it connected last or another client closes", async () => {
    const overlayWindow = await connect(OVERLAY_USER_AGENT);
    const settings = await connect(OVERLAY_USER_AGENT, SETTINGS_EVENTS);
    sendEventTo("last-active", action("last active"));
    expect(await overlayWindow.next()).toEqual(action("last active"));

    const closing = await connect();
    const handled = nextUsedRecently();
    closing.close();
    expect(await handled).toBe(true);
    sendEventTo("last-active", action("after a close"));
    sendEventTo("broadcast", action("everyone"));

    expect(await overlayWindow.next()).toEqual(action("after a close"));
    expect(await settings.next()).toEqual(action("everyone"));
  });
});
