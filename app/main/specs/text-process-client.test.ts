import { EventEmitter } from "node:events";
import { beforeEach, expect, it, vi } from "vitest";
import {
  ReadingTimeout,
  startTextProcess,
} from "../src/windowing/text-process-client";

const READING = { lines: [{ text: "1x Chaos Orb", top: 4, bottom: 16 }] };

/** Stands in for a process of Electron, which can only be ended while it runs. */
class FakeProcess extends EventEmitter {
  readonly images: string[] = [];
  running = false;

  constructor(readonly args: readonly string[]) {
    super();
  }

  spawn() {
    this.running = true;
    this.emit("spawn");
  }

  postMessage(image: string) {
    this.images.push(image);
  }

  kill() {
    if (!this.running) return false;
    this.running = false;
    this.emit("exit", 0);
    return true;
  }
}

const started = vi.hoisted(() => ({ children: [] as unknown[] }));

vi.mock("electron", () => ({
  utilityProcess: {
    fork: (_file: string, args: string[]) => {
      const child = new FakeProcess(args);
      started.children.push(child);
      return child;
    },
  },
}));

function start() {
  const text = startTextProcess("de");
  const child = started.children[0];
  if (!(child instanceof FakeProcess)) throw new Error("nothing started");
  return { text, child };
}

beforeEach(() => {
  started.children = [];
});

it("gives the process its language and one image after another", async () => {
  const { text, child } = start();
  child.spawn();
  for (const image of ["a", "b"]) {
    const answer = text.ask(image, 10_000);
    child.emit("message", READING);
    expect(await answer).toEqual(READING);
  }
  expect(child.args).toEqual(["de"]);
  expect(child.images).toEqual(["a", "b"]);
  expect(text.ended).toBe(false);
});

it("rejects when the process ends, and for each later image", async () => {
  const { text, child } = start();
  child.spawn();
  const answer = text.ask("a", 10_000);
  child.emit("exit", 3221225477);

  await expect(answer).rejects.toThrow("ended with 3221225477");
  expect(text.ended).toBe(true);
  await expect(text.ask("b", 10_000)).rejects.toThrow("the process ended");
});

it("ends a process that does not answer in time", async () => {
  const { text, child } = start();
  child.spawn();

  await expect(text.ask("a", 20)).rejects.toThrow(ReadingTimeout);
  expect(child.running).toBe(false);
  expect(text.ended).toBe(true);
});

it("ends a stopped process, also one that is still starting", async () => {
  const running = start();
  running.child.spawn();
  const answer = running.text.ask("a", 10_000);
  running.text.stop();
  await expect(answer).rejects.toThrow("stopped");
  expect(running.child.running).toBe(false);

  started.children = [];
  const starting = start();
  starting.text.stop();
  starting.child.spawn();
  expect(starting.child.running).toBe(false);
});
