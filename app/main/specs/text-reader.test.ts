import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TextReading } from "../../ipc/text-reading";
import { TextReader } from "../src/windowing/TextReader";
import {
  ReadingTimeout,
  type TextProcess,
} from "../src/windowing/text-process-client";
import { FakeServer } from "./fake-server";

const PLATFORM = process.platform;
const PLACE = { left: 2, right: 90, top: 4, bottom: 16 };
const LINE = {
  text: "Orb",
  ...PLACE,
  words: [{ text: "Orb", ...PLACE }],
};
const IMAGE = "cG5n";

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

class FakeLogger {
  readonly lines: string[] = [];

  write(line: string) {
    this.lines.push(line);
  }
}

/** Stands in for the processes that read text: keeps each image, and answers `reading`, or ends with `failure`. */
class FakeProcesses {
  readonly images: string[] = [];
  reading: TextReading = { lines: [LINE] };
  failure: Error | null = null;
  started = 0;
  /** The processes that run now. */
  running = 0;
  /** The language of the last process. */
  language = "";

  start = (language: string): TextProcess => {
    this.language = language;
    this.started++;
    this.running++;
    let ended = false;
    const stop = () => {
      if (!ended) this.running--;
      ended = true;
    };
    return {
      get ended() {
        return ended;
      },
      ask: async (image) => {
        this.images.push(image);
        await new Promise((resolve) => setImmediate(resolve));
        if (ended) throw new Error("the process was stopped");
        if (this.failure) {
          stop();
          throw this.failure;
        }
        return this.reading;
      },
      stop,
    };
  };
}

function createReader() {
  const server = new FakeServer();
  const logger = new FakeLogger();
  const processes = new FakeProcesses();
  const reader = new TextReader(server, logger, processes.start);
  reader.update(true, "en");
  const answers = () =>
    server.sent.flatMap((event) =>
      event.name === "MAIN->OVERLAY::text-read" ? [event.payload] : [],
    );
  const ask = async (...ids: number[]) => {
    const before = answers().length;
    for (const id of ids) {
      void server.emit("OVERLAY->MAIN::read-text", { id, image: IMAGE }); // the answer is an event
    }
    while (answers().length < before + ids.length) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    return answers().slice(before);
  };
  return { reader, logger, processes, ask };
}

beforeEach(() => {
  onPlatform("win32");
});

afterEach(() => {
  onPlatform(PLATFORM);
});

describe("TextReader", () => {
  it("sends the lines of an image with the id of its request", async () => {
    const { processes, logger, ask } = createReader();

    expect(await ask(7)).toEqual([{ id: 7, result: { lines: [LINE] } }]);
    expect(processes.images).toEqual([IMAGE]);
    expect(logger.lines).toEqual([]);
  });

  it("starts a process with the setting, reads every image with it, and stops it with the setting", async () => {
    const { reader, processes, ask } = createReader();
    expect(processes).toMatchObject({ started: 1, running: 1 });

    await ask(1);
    reader.update(true, "en");
    await ask(2);
    expect(processes).toMatchObject({ started: 1, running: 1 });

    reader.update(false, "en");
    expect(processes).toMatchObject({ started: 1, running: 0 });
  });

  it("starts the process at the first image when nothing needs it sooner", async () => {
    const { reader, processes, ask } = createReader();
    reader.update(false, "en");
    reader.update(true, "de", false);
    expect(processes).toMatchObject({ started: 1, running: 0 });

    expect(await ask(1)).toEqual([{ id: 1, result: { lines: [LINE] } }]);
    expect(processes).toMatchObject({ started: 2, running: 1 });
    expect(processes.language).toBe("de");
    reader.update(true, "de", false);
    await ask(2);
    expect(processes).toMatchObject({ started: 2, running: 1 });
  });

  it("starts another process for another language", async () => {
    const { reader, processes, ask } = createReader();
    reader.update(true, "ru");
    await ask(1);

    expect(processes).toMatchObject({ started: 2, running: 1 });
    expect(processes.language).toBe("ru");
  });

  it("logs nothing when the setting goes off during a reading", async () => {
    const { reader, logger, ask } = createReader();
    const answer = ask(1);
    reader.update(false, "en");

    expect(await answer).toEqual([
      { id: 1, result: { error: "no setting that reads text is on" } },
    ]);
    expect(logger.lines).toEqual([]);
  });

  it("reads nothing while the setting is off, or outside Windows", async () => {
    const { reader, processes, ask } = createReader();
    reader.update(false, "en");
    expect(await ask(1)).toEqual([
      { id: 1, result: { error: "no setting that reads text is on" } },
    ]);

    reader.update(true, "en");
    onPlatform("linux");
    expect(await ask(2)).toEqual([
      { id: 2, result: { error: "only Windows reads text" } },
    ]);
    expect(processes.images).toEqual([]);

    reader.update(false, "en");
    reader.update(true, "en");
    expect(processes).toMatchObject({ started: 2, running: 0 });
  });

  it("reads one image at a time, and the next one after it", async () => {
    const { processes, ask } = createReader();

    expect(await ask(1, 2)).toEqual([
      { id: 2, result: { error: "another image is being read" } },
      { id: 1, result: { lines: [LINE] } },
    ]);
    expect(await ask(3)).toEqual([{ id: 3, result: { lines: [LINE] } }]);
    expect(processes.images).toHaveLength(2);
  });

  it("logs a failed process, and starts another for the next image", async () => {
    const { processes, logger, ask } = createReader();
    processes.failure = new Error("the process ended with 1");
    expect(await ask(1)).toEqual([
      {
        id: 1,
        result: {
          error: "the text recognition stopped",
        },
      },
    ]);
    processes.failure = new ReadingTimeout("the process did not answer");
    expect(await ask(2)).toEqual([
      { id: 2, result: { error: "the text recognition timed out" } },
    ]);
    expect(logger.lines).toEqual([
      "error [TextReader] The text recognition failed or timed out: the process ended with 1",
      "error [TextReader] The text recognition failed or timed out: the process did not answer",
    ]);

    processes.failure = null;
    expect(await ask(3)).toEqual([{ id: 3, result: { lines: [LINE] } }]);
    expect(processes).toMatchObject({ started: 3, running: 1 });
  });

  it("logs why Windows cannot read text", async () => {
    const { processes, logger, ask } = createReader();
    processes.reading = { error: "no language" };

    expect(await ask(1)).toEqual([{ id: 1, result: { error: "no language" } }]);
    expect(logger.lines).toEqual([
      "error [TextReader] Cannot read text: no language",
    ]);
    expect(processes.running).toBe(0);

    processes.reading = { lines: [LINE] };
    expect(await ask(2)).toEqual([{ id: 2, result: { lines: [LINE] } }]);
  });
});
