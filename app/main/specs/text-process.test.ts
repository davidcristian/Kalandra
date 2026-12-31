import { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TextReading } from "../../ipc/text-reading";

const PLACE = { left: 2, right: 90, top: 4, bottom: 16 };
const LINE = {
  text: "Orb",
  ...PLACE,
  words: [{ text: "Orb", ...PLACE }],
};
const recognizer = vi.hoisted(() => ({ installed: true, languages: [""] }));

vi.mock("../src/windowing/text-recognizer", () => ({
  openRecognizer: (language: string) => {
    recognizer.languages.push(language);
    if (!recognizer.installed) throw new Error("no language");
    return async (png: Buffer) => {
      if (png.toString() !== "png") throw new Error("a broken image");
      return [LINE];
    };
  },
}));

/** Stands in for the connection to main. */
class FakePort extends EventEmitter {
  readonly postMessage = (reading: TextReading) => this.emit("answer", reading);

  async ask(image: string) {
    const answer = new Promise((resolve) => this.once("answer", resolve));
    this.emit("message", { data: Buffer.from(image).toString("base64") });
    return await answer;
  }
}

const ARGV = process.argv;

async function start(language: string) {
  const port = new FakePort();
  Object.defineProperty(process, "parentPort", {
    value: port,
    configurable: true,
  });
  process.argv = ["electron", "text-process.js", language];
  vi.resetModules();
  await import("../src/text-process");
  return port;
}

beforeEach(() => {
  recognizer.installed = true;
  recognizer.languages = [];
});

afterEach(() => {
  process.argv = ARGV;
  Reflect.deleteProperty(process, "parentPort");
});

it("reads one image after another in its language, also after a broken one", async () => {
  const port = await start("de");

  expect(await port.ask("png")).toEqual({ lines: [LINE] });
  expect(await port.ask("text")).toEqual({ error: "a broken image" });
  expect(await port.ask("png")).toEqual({ lines: [LINE] });
  expect(recognizer.languages).toEqual(["de"]);
});

it("answers why Windows cannot read text", async () => {
  recognizer.installed = false;
  const port = await start("ru");

  expect(await port.ask("png")).toEqual({ error: "no language" });
});
