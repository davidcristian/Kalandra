import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TextReading } from "../../ipc/text-reading";
import {
  parseReading,
  powerShellPath,
  runProgram,
  TextReader,
} from "../src/windowing/TextReader";
import { TEXT_SCRIPT } from "../src/windowing/text-script";
import { FakeServer } from "./fake-server";

const PLATFORM = process.platform;
const LINE = { text: "1x Chaos Orb", top: 4, bottom: 16 };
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

/** Stands in for PowerShell: keeps each input, and writes `output` or fails with `failure`. */
class FakePowerShell {
  readonly inputs: string[] = [];
  output = JSON.stringify({ lines: [LINE] });
  failure: Error | null = null;

  run = async (_program: string, _args: readonly string[], input: string) => {
    this.inputs.push(input);
    await new Promise((resolve) => setImmediate(resolve));
    if (this.failure) throw this.failure;
    return this.output;
  };
}

function createReader() {
  const server = new FakeServer();
  const logger = new FakeLogger();
  const shell = new FakePowerShell();
  const reader = new TextReader(server, logger, shell.run);
  reader.update(true);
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
  return { reader, logger, shell, ask };
}

beforeEach(() => {
  onPlatform("win32");
});

afterEach(() => {
  onPlatform(PLATFORM);
});

describe("TextReader", () => {
  it("sends the lines of an image with the id of its request", async () => {
    const { shell, logger, ask } = createReader();

    expect(await ask(7)).toEqual([{ id: 7, result: { lines: [LINE] } }]);
    expect(shell.inputs).toEqual([IMAGE]);
    expect(logger.lines).toEqual([]);
  });

  it("starts nothing while the setting is off, or outside Windows", async () => {
    const { reader, shell, ask } = createReader();
    reader.update(false);
    expect(await ask(1)).toEqual([
      { id: 1, result: { error: "the Expedition prices are off" } },
    ]);

    reader.update(true);
    onPlatform("linux");
    expect(await ask(2)).toEqual([
      { id: 2, result: { error: "only Windows reads text" } },
    ]);
    expect(shell.inputs).toEqual([]);
  });

  it("reads one image at a time, and the next one after it", async () => {
    const { shell, ask } = createReader();

    expect(await ask(1, 2)).toEqual([
      { id: 2, result: { error: "another image is being read" } },
      { id: 1, result: { lines: [LINE] } },
    ]);
    expect(await ask(3)).toEqual([{ id: 3, result: { lines: [LINE] } }]);
    expect(shell.inputs).toHaveLength(2);
  });

  it("logs a failed process without its script, and reads the next image", async () => {
    const { shell, logger, ask } = createReader();
    shell.failure = new Error(`Command failed: powershell.exe ${TEXT_SCRIPT}`);
    expect(await ask(1)).toEqual([
      { id: 1, result: { error: "PowerShell failed" } },
    ]);
    shell.failure = Object.assign(new Error("killed"), { killed: true });
    expect(await ask(2)).toEqual([
      { id: 2, result: { error: "the text recognition timed out" } },
    ]);
    expect(logger.lines).toEqual([
      "error [TextReader] PowerShell failed or timed out",
      "error [TextReader] PowerShell failed or timed out",
    ]);

    shell.failure = null;
    expect(await ask(3)).toEqual([{ id: 3, result: { lines: [LINE] } }]);
  });

  it("logs why Windows cannot read text", async () => {
    const { shell, logger, ask } = createReader();
    shell.output = JSON.stringify({ error: "no language" });

    expect(await ask(1)).toEqual([{ id: 1, result: { error: "no language" } }]);
    expect(logger.lines).toEqual([
      "error [TextReader] Cannot read text: no language",
    ]);
  });
});

describe("parseReading", () => {
  it.each<[string, TextReading]>([
    ['{"lines":[]}', { lines: [] }],
    [`{"lines":[${JSON.stringify(LINE)},{"text":1},null]}`, { lines: [LINE] }],
    ["", { error: "the text recognition wrote no result" }],
    ["null", { error: "the text recognition wrote an unknown result" }],
    ['{"lines":3}', { error: "the text recognition wrote an unknown result" }],
  ])("reads %s", (output, reading) => {
    expect(parseReading(output)).toEqual(reading);
  });
});

describe("runProgram", () => {
  const node = async (code: string, input: string, timeout?: number) =>
    await runProgram(process.execPath, ["-e", code], input, timeout);

  it("gives a program its input, larger than a pipe holds, and returns what it writes", async () => {
    const count =
      "let n = 0; process.stdin.on('data', (d) => (n += d.length)).on('end', () => console.log(n))";
    expect(await node(count, "x".repeat(1_000_000))).toBe("1000000\n");
  });

  it("rejects when the program fails without reading its input", async () => {
    await expect(
      node("process.exit(3)", "x".repeat(1_000_000)),
    ).rejects.toMatchObject({ code: 3 });
  });

  it("ends a program that runs too long", async () => {
    await expect(
      node("setInterval(() => {}, 1000)", "", 200),
    ).rejects.toMatchObject({ killed: true });
  });
});

describe("powerShellPath", () => {
  it("is inside the Windows folder", () => {
    const inside = "System32\\WindowsPowerShell\\v1.0\\powershell.exe";
    expect(powerShellPath("D:\\Win")).toBe(`D:\\Win\\${inside}`);
    expect(powerShellPath()).toBe(`C:\\Windows\\${inside}`);
  });
});

describe("TEXT_SCRIPT", () => {
  it("has no double quote, which the Windows command line would change", () => {
    expect(TEXT_SCRIPT).not.toContain('"');
  });
});
