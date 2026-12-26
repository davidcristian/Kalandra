import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TextReading } from "../../ipc/text-reading";
import {
  parseReading,
  powerShellPath,
  TextReader,
} from "../src/windowing/TextReader";
import {
  type LineProgram,
  ProgramTimeout,
  startLineProgram,
} from "../src/windowing/line-program";
import { textScript } from "../src/windowing/text-script";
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

/** Stands in for PowerShell: keeps each input, and writes `output`, or ends with `failure`. */
class FakePowerShell {
  readonly inputs: string[] = [];
  output = JSON.stringify({ lines: [LINE] });
  failure: Error | null = null;
  started = 0;
  /** The programs that run now. */
  running = 0;
  /** The script of the last program. */
  script = "";

  start = (_: string, args: readonly string[]): LineProgram => {
    this.script = args.at(-1) ?? "";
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
      ask: async (input) => {
        this.inputs.push(input);
        await new Promise((resolve) => setImmediate(resolve));
        if (ended) throw new Error("the program was stopped");
        if (this.failure) {
          stop();
          throw this.failure;
        }
        return this.output;
      },
      stop,
    };
  };
}

function createReader() {
  const server = new FakeServer();
  const logger = new FakeLogger();
  const shell = new FakePowerShell();
  const reader = new TextReader(server, logger, shell.start);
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

  it("starts PowerShell with the setting, reads every image with it, and stops it with the setting", async () => {
    const { reader, shell, ask } = createReader();
    expect(shell).toMatchObject({ started: 1, running: 1 });

    await ask(1);
    reader.update(true, "en");
    await ask(2);
    expect(shell).toMatchObject({ started: 1, running: 1 });

    reader.update(false, "en");
    expect(shell).toMatchObject({ started: 1, running: 0 });
  });

  it("starts another PowerShell for another language", async () => {
    const { reader, shell, ask } = createReader();
    reader.update(true, "ru");
    await ask(1);

    expect(shell).toMatchObject({ started: 2, running: 1 });
    expect(shell.script).toBe(textScript("ru"));
  });

  it("logs nothing when the setting goes off during a reading", async () => {
    const { reader, logger, ask } = createReader();
    const answer = ask(1);
    reader.update(false, "en");

    expect(await answer).toEqual([
      { id: 1, result: { error: "the Expedition prices are off" } },
    ]);
    expect(logger.lines).toEqual([]);
  });

  it("reads nothing while the setting is off, or outside Windows", async () => {
    const { reader, shell, ask } = createReader();
    reader.update(false, "en");
    expect(await ask(1)).toEqual([
      { id: 1, result: { error: "the Expedition prices are off" } },
    ]);

    reader.update(true, "en");
    onPlatform("linux");
    expect(await ask(2)).toEqual([
      { id: 2, result: { error: "only Windows reads text" } },
    ]);
    expect(shell.inputs).toEqual([]);

    reader.update(false, "en");
    reader.update(true, "en");
    expect(shell).toMatchObject({ started: 2, running: 0 });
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

  it("logs a failed process, and starts another for the next image", async () => {
    const { shell, logger, ask } = createReader();
    shell.failure = new Error("the program ended with 1");
    expect(await ask(1)).toEqual([
      {
        id: 1,
        result: {
          error:
            "Windows did not run PowerShell, which Kalandra needs to read the rewards",
        },
      },
    ]);
    shell.failure = new ProgramTimeout("the program did not answer");
    expect(await ask(2)).toEqual([
      { id: 2, result: { error: "the text recognition timed out" } },
    ]);
    expect(logger.lines).toEqual([
      "error [TextReader] PowerShell failed or timed out: the program ended with 1",
      "error [TextReader] PowerShell failed or timed out: the program did not answer",
    ]);

    shell.failure = null;
    expect(await ask(3)).toEqual([{ id: 3, result: { lines: [LINE] } }]);
    expect(shell).toMatchObject({ started: 3, running: 1 });
  });

  it("logs why Windows cannot read text", async () => {
    const { shell, logger, ask } = createReader();
    shell.output = JSON.stringify({ error: "no language" });

    expect(await ask(1)).toEqual([{ id: 1, result: { error: "no language" } }]);
    expect(logger.lines).toEqual([
      "error [TextReader] Cannot read text: no language",
    ]);
    expect(shell.running).toBe(0);

    shell.output = JSON.stringify({ lines: [LINE] });
    expect(await ask(2)).toEqual([{ id: 2, result: { lines: [LINE] } }]);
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

describe("startLineProgram", () => {
  const node = (code: string) =>
    startLineProgram(process.execPath, ["-e", code]);
  const COUNT = `require("node:readline").createInterface({ input: process.stdin })
    .on("line", (line) => console.log(line === "die" ? process.exit(3) : line.length))`;

  it("gives the program one line after another, also one larger than a pipe holds", async () => {
    const program = node(COUNT);

    expect(await program.ask("x".repeat(1_000_000), 10_000)).toBe("1000000");
    expect(await program.ask("abc", 10_000)).toBe("3");
    expect(program.ended).toBe(false);
    program.stop();
  });

  it("puts together a line that the program writes in parts", async () => {
    const program = node(
      `process.stdin.on("data", () => { process.stdout.write("on"); setTimeout(() => console.log("e"), 50); })`,
    );

    expect(await program.ask("go", 10_000)).toBe("one");
    program.stop();
  });

  it("rejects when the program ends, and for each later line", async () => {
    const program = node(COUNT);

    await expect(program.ask("die", 10_000)).rejects.toThrow("ended with 3");
    expect(program.ended).toBe(true);
    await expect(program.ask("abc", 10_000)).rejects.toThrow("ended");
  });

  it("rejects when there is no such program", async () => {
    const program = startLineProgram("no-such-program", []);

    await expect(program.ask("abc", 10_000)).rejects.toThrow("ENOENT");
  });

  it("rejects when the start itself throws, as for a program that Windows blocks", async () => {
    // Node throws at once for a path with a null character, on every system
    const program = startLineProgram("no\0program", []);

    expect(program.ended).toBe(true);
    await expect(program.ask("abc", 10_000)).rejects.toThrow("null bytes");
    program.stop();
  });

  it("ends a program that does not answer in time, and one that is stopped", async () => {
    const slow = node("setInterval(() => {}, 1000)");
    await expect(slow.ask("abc", 200)).rejects.toThrow(ProgramTimeout);
    expect(slow.ended).toBe(true);

    const stopped = node("setInterval(() => {}, 1000)");
    const answer = stopped.ask("abc", 10_000);
    stopped.stop();
    await expect(answer).rejects.toThrow("stopped");
  });
});

describe("powerShellPath", () => {
  it("is inside the Windows folder", () => {
    const inside = "System32\\WindowsPowerShell\\v1.0\\powershell.exe";
    expect(powerShellPath("D:\\Win")).toBe(`D:\\Win\\${inside}`);
    expect(powerShellPath()).toBe(`C:\\Windows\\${inside}`);
  });
});

describe("textScript", () => {
  const LANGUAGES = [
    "en",
    "de",
    "es",
    "fr",
    "pt",
    "ru",
    "ja",
    "ko",
    "cmn-Hant",
  ];
  const tags = (language: string) =>
    /foreach \(\$tag in ([^)]*)\)/
      .exec(textScript(language))?.[1]
      .replaceAll("'", "")
      .split(", ");

  it.each(LANGUAGES)(
    "has no double quote, which the Windows command line would change: %s",
    (language) => {
      expect(textScript(language)).not.toContain('"');
    },
  );

  it("asks for the recognizer of the language first, and for others with its alphabet", () => {
    expect(tags("en")).toEqual(["en-US", "en-GB", "de", "es", "fr", "pt"]);
    expect(tags("fr")).toEqual(["fr", "en-US", "en-GB", "de", "es", "pt"]);
    expect(textScript("fr")).toContain("-and $true");
  });

  it.each([
    ["ru", "ru", "Russian"],
    ["ja", "ja", "Japanese"],
    ["ko", "ko", "Korean"],
    ["cmn-Hant", "zh-Hant", "Traditional Chinese"],
  ])(
    "asks for no other recognizer for an alphabet of its own: %s",
    (language, tag, name) => {
      expect(tags(language)).toEqual([tag]);
      expect(textScript(language)).toContain("-and $false");
      expect(textScript(language)).toContain(`installed for ${name}'`);
    },
  );
});
