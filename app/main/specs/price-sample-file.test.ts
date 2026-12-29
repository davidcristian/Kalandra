import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IpcPriceSample } from "../../ipc/price-sample";
import { PriceSampleFile } from "../src/price-sample-file";
import { Logger } from "../src/RemoteLogger";
import { FakeServer } from "./fake-server";

const user = vi.hoisted(() => ({ folder: "" }));
vi.mock("electron", () => ({ app: { getPath: () => user.folder } }));

let server: FakeServer;
let logger: Logger;
let samples: PriceSampleFile;
const file = () =>
  path.join(user.folder, "apt-data", "price-samples.dev.jsonl");

function start() {
  server = new FakeServer();
  logger = new Logger(server);
  samples = new PriceSampleFile(server, logger);
}

/** Sends price checks as the page does, all at once. Only main's file reads them, so they need no more than an ID. */
async function send(...ids: string[]) {
  const payloads = ids.map((id): IpcPriceSample["payload"] =>
    JSON.parse(`{ "sample": { "id": "${id}" }, "shown": { "rates": {} } }`),
  );
  await Promise.all(
    payloads.map(async (payload) => {
      await server.emit("CLIENT->MAIN::price-sample", payload);
    }),
  );
  await samples.idle();
}

const savedIds = async () =>
  (await fs.readFile(file(), "utf8"))
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line).sample.id);

beforeEach(async () => {
  user.folder = await fs.mkdtemp(path.join(os.tmpdir(), "kalandra-samples-"));
  start();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(user.folder, { recursive: true, force: true });
});

it("adds each price check as a line with its time, in order, also after a restart", async () => {
  const append = fs.appendFile;
  vi.spyOn(fs, "appendFile").mockImplementationOnce(async (...line) => {
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    await append(...line);
  });
  await send("a", "b", "c");
  start();
  await send("d");

  expect(await savedIds()).toEqual(["a", "b", "c", "d"]);
  const [line] = (await fs.readFile(file(), "utf8")).split("\n");
  const age = Date.now() - Date.parse(JSON.parse(line).at);
  expect(age).toBeGreaterThanOrEqual(0);
  expect(age).toBeLessThan(60_000);
  expect(logger.history).toContain(
    `info [Price samples] Saved price check 4 in ${file()}`,
  );
});

it("logs a file that it cannot write, and goes on with the next price check", async () => {
  await fs.mkdir(file(), { recursive: true });
  await send("a");
  expect(logger.history).toContain(
    "error [Price samples] Cannot write a price check: ",
  );

  await fs.rmdir(file());
  await send("b");
  expect(await savedIds()).toEqual(["b"]);
});
