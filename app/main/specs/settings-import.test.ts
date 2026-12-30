import { EventEmitter } from "events";
import * as fs from "fs";
import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import * as os from "os";
import * as path from "path";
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
import { ConfigStore } from "../src/host-files/ConfigStore";
import { addSettingsImportRoutes } from "../src/host-files/settings-import";
import { Logger } from "../src/RemoteLogger";
import type { HttpRoutes } from "../src/server";
import { FakeServer } from "./fake-server";
import { get, post, sendMethod } from "./request";

const folders = vi.hoisted(() => ({ appData: "" }));

vi.mock("electron", async () => {
  const path = await import("node:path");
  return {
    app: {
      getPath: (name: string) =>
        name === "appData"
          ? folders.appData
          : path.join(folders.appData, "kalandra"),
    },
  };
});

const THEIRS = '{"configVersion":37,"widgets":[]}';
const OURS = '{"configVersion":63,"widgets":[]}';
const routes: HttpRoutes = new EventEmitter<{
  request: [IncomingMessage, ServerResponse];
}>();
const server = createServer((req, res) => routes.emit("request", req, res));
const events = new FakeServer();
const logger = new Logger(events);
let port = 0;

const inTheirs = (...names: string[]) =>
  path.join(folders.appData, "exiled-exchange-2", "apt-data", ...names);
const inOurs = (...names: string[]) =>
  path.join(folders.appData, "kalandra", "apt-data", ...names);

function write(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const read = (file: string) => fs.readFileSync(file, "utf8");
const backups = () =>
  fs.readdirSync(inOurs()).filter((name) => name.includes("before-import"));

beforeAll(async () => {
  addSettingsImportRoutes(routes, logger, async () => {
    await new ConfigStore(events, logger).backUp();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  port = (server.address() as AddressInfo).port;
});

beforeEach(() => {
  folders.appData = fs.mkdtempSync(path.join(os.tmpdir(), "kalandra-import-"));
  events.sent.length = 0;
});

afterEach(() => {
  fs.rmSync(folders.appData, { recursive: true, force: true });
});

afterAll(() => {
  server.close();
});

describe("GET /config/import", () => {
  it("says whether Exiled Exchange 2 has settings", async () => {
    expect((await get(port, "/config/import")).body).toBe('{"found":false}');

    write(inTheirs("config.json"), THEIRS);
    expect((await get(port, "/config/import")).body).toBe('{"found":true}');
  });
});

describe("POST /config/import", () => {
  it("returns the settings, and keeps a copy of the current ones", async () => {
    write(inTheirs("config.json"), THEIRS);
    write(inOurs("config.json"), OURS);

    const reply = await post(port, "/config/import", "");

    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.body)).toEqual({ contents: THEIRS });
    expect(backups()).toHaveLength(1);
    expect(read(inOurs(backups()[0]))).toBe(OURS);
    expect(read(inOurs("config.json"))).toBe(OURS);
    expect(read(inTheirs("config.json"))).toBe(THEIRS);
  });

  it("copies the images that Kalandra lacks", async () => {
    write(inTheirs("config.json"), THEIRS);
    write(inTheirs("files", "a.png"), "theirs");
    write(inTheirs("files", "b.png"), "theirs");
    write(inOurs("files", "a.png"), "ours");

    await post(port, "/config/import", "");

    expect(read(inOurs("files", "a.png"))).toBe("ours");
    expect(read(inOurs("files", "b.png"))).toBe("theirs");
  });

  it("works before Kalandra saved any settings", async () => {
    write(inTheirs("config.json"), THEIRS);
    expect((await post(port, "/config/import", "")).status).toBe(200);
  });

  it.each([
    ["is missing", null],
    ["is cut short", '{"configVersion":'],
    ["has no widgets", '{"configVersion":37}'],
  ])("returns 500 and logs the reason when the file %s", async (_, text) => {
    write(inOurs("config.json"), OURS);
    if (text !== null) write(inTheirs("config.json"), text);

    expect((await post(port, "/config/import", "")).status).toBe(500);
    expect(events.logEntries().join("")).toContain(
      "error [settings-import] Cannot import the settings",
    );
    expect(backups()).toEqual([]);
  });

  it("imports nothing when the copy of the current settings fails", async () => {
    write(inTheirs("config.json"), THEIRS);
    write(inTheirs("files", "b.png"), "theirs");
    fs.mkdirSync(inOurs("config.json"), { recursive: true });

    expect((await post(port, "/config/import", "")).status).toBe(500);
    expect(fs.existsSync(inOurs("files"))).toBe(false);
  });
});

it("returns 405 for any other method", async () => {
  const reply = await sendMethod(port, "DELETE", "/config/import");
  expect(reply).toEqual({ status: 405, allow: "GET, POST" });
});
