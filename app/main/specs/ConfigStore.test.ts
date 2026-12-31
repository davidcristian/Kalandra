import { EventEmitter } from "events";
import { promises as fs } from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IpcEvent, IpcEventPayload } from "../../ipc/types";
import type { ServerEvents } from "../src/server";
import { ConfigStore, type ConfigFiles } from "../src/host-files/ConfigStore";
import { Logger } from "../src/RemoteLogger";

const electron = vi.hoisted(() => ({
  userData: "",
  exitCodes: [] as number[],
}));

vi.mock("electron", () => ({
  app: {
    getPath: () => electron.userData,
    exit: (code: number) => {
      electron.exitCodes.push(code);
    },
  },
}));

class FakeServer implements ServerEvents {
  readonly sent: IpcEvent[] = [];
  private readonly bus = new EventEmitter();

  onEventAnyClient: ServerEvents["onEventAnyClient"] = (name, cb) => {
    this.bus.on(name, cb);
  };

  sendEventTo: ServerEvents["sendEventTo"] = (_target, event) => {
    this.sent.push(event);
  };

  saveConfig(contents: string) {
    this.emitSave({ contents });
  }

  /** Saves the settings of a page that got no config.json, since the read of it failed. */
  saveUnread(contents: string) {
    this.emitSave({ contents, isFileUnread: true });
  }

  private emitSave(payload: IpcEventPayload<"CLIENT->MAIN::save-config">) {
    this.bus.emit("CLIENT->MAIN::save-config", payload);
  }

  /** Says that a page replaced a part of the config.json that it loaded. */
  reportRepair() {
    this.bus.emit("CLIENT->MAIN::config-repaired");
  }
}

const STEP_1 = '{"configVersion":81,"widgets":[],"step":1}';
const STEP_2 = '{"configVersion":81,"widgets":[],"step":2}';

/** The text of each config.json that main moves aside, with the reason in the log. */
const NO_CONFIG = [
  ["a config that is not JSON", "it is not JSON"],
  ["", "it is not JSON"],
  ["null", "it is no JSON object"],
  ["[1]", "it is no JSON object"],
  ['{"configVersion":81}', "its widgets are no list"],
  ['{"configVersion":81,"widgets":{"1":{}}}', "its widgets are no list"],
  ['{"configVersion":null,"widgets":[]}', "its configVersion is no number"],
  ['{"configVersion":"","widgets":[]}', "its configVersion is no number"],
  ['{"configVersion":true,"widgets":[]}', "its configVersion is no number"],
];

async function readText(file: string): Promise<string> {
  return await fs.readFile(file, "utf8");
}

class SlowFiles implements ConfigFiles {
  finished = 0;

  constructor(private readonly delayMs: Record<string, number> = {}) {}

  readFile = readText;

  writeFile = async (file: string, contents: string) => {
    const delay = this.delayMs[contents] ?? 0;
    await new Promise((resolve) => setTimeout(resolve, delay));
    await fs.writeFile(file, contents);
    this.finished += 1;
  };

  copyFile = fs.copyFile;

  rename = async (from: string, to: string) => {
    await fs.rename(from, to);
  };
}

// Returns at once in place of the delay between rename retries, and adds up the time it would wait
class FakeClock {
  waitedMs = 0;

  wait = async (ms: number) => {
    this.waitedMs += ms;
  };
}

function lockedFiles(failures: number): ConfigFiles {
  let left = failures;
  return {
    readFile: readText,
    writeFile: async (file, contents) => {
      await fs.writeFile(file, contents);
    },
    copyFile: fs.copyFile,
    rename: async (from, to) => {
      if (left > 0) {
        left -= 1;
        const err = new Error("EPERM: operation not permitted, rename");
        throw Object.assign(err, { code: "EPERM" });
      }
      await fs.rename(from, to);
    },
  };
}

const BUSY = "EBUSY: resource busy or locked, open";

// Fails the first `failures` reads as Windows does while another program holds the file open
function busyFiles(failures: number): ConfigFiles {
  let left = failures;
  return {
    readFile: async (file) => {
      if (left > 0) {
        left -= 1;
        throw Object.assign(new Error(BUSY), { code: "EBUSY" });
      }
      return await readText(file);
    },
    writeFile: async (file, contents) => {
      await fs.writeFile(file, contents);
    },
    copyFile: fs.copyFile,
    rename: fs.rename,
  };
}

/** Returns the name of the one backup that a config.json that is no config was moved to. */
async function brokenBackup(): Promise<string> {
  const names = await fs.readdir(configFolder());
  const backups = names.filter((name) => /^config-broken-.+\.json$/.test(name));
  expect(backups).toHaveLength(1);
  return backups[0];
}

/** Returns the names of the copies from before a repair. */
async function repairCopies(): Promise<string[]> {
  const names = await fs.readdir(configFolder());
  return names.filter((name) => name.startsWith("config-before-repair-"));
}

function configFolder() {
  return path.join(electron.userData, "apt-data");
}

async function saveOnDisk(contents: string) {
  await fs.mkdir(configFolder(), { recursive: true });
  await fs.writeFile(path.join(configFolder(), "config.json"), contents);
}

async function readOnDisk(name: string): Promise<string> {
  return await fs.readFile(path.join(configFolder(), name), "utf8");
}

let server: FakeServer;
let logger: Logger;
let clock: FakeClock;

function createStore(files?: ConfigFiles) {
  return new ConfigStore(server, logger, files, clock.wait);
}

beforeEach(async () => {
  electron.userData = await fs.mkdtemp(path.join(os.tmpdir(), "kalandra-cfg-"));
  electron.exitCodes = [];
  server = new FakeServer();
  logger = new Logger(server);
  clock = new FakeClock();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(electron.userData, { recursive: true, force: true });
});

describe("ConfigStore", () => {
  it("returns no contents and no problem when no config was saved", async () => {
    const store = createStore();
    expect(await store.load()).toEqual({ contents: null, problem: null });
  });

  it("keeps the second of two saves in a row when the first write is slower", async () => {
    const files = new SlowFiles({ [STEP_1]: 50 });
    const store = createStore(files);

    server.saveConfig(STEP_1);
    server.saveConfig(STEP_2);

    expect((await store.load()).contents).toBe(STEP_2);
    expect(files.finished).toBe(2);
    expect(electron.exitCodes).toEqual([]);
  });

  it("returns the text of a save that is still being written", async () => {
    const store = createStore(new SlowFiles({ [STEP_1]: 50 }));

    server.saveConfig(STEP_1);

    expect((await store.load()).contents).toBe(STEP_1);
  });

  it("sends each saved config to every client", async () => {
    const store = createStore(new SlowFiles());

    server.saveConfig(STEP_1);
    await store.load();

    expect(server.sent).toEqual([
      {
        name: "MAIN->CLIENT::config-changed",
        payload: { contents: STEP_1 },
      },
    ]);
  });

  it("logs why a write failed and keeps the app running", async () => {
    const store = createStore({
      readFile: readText,
      writeFile: async () => {
        throw new Error("the disk is full");
      },
      copyFile: fs.copyFile,
      rename: fs.rename,
    });

    server.saveConfig(STEP_1);

    expect((await store.load()).contents).toBeNull();
    expect(logger.history).toContain(
      "error [ConfigStore] Failed to save the config: the disk is full",
    );
    expect(electron.exitCodes).toEqual([]);
  });

  it("replaces an existing config.json with the saved text", async () => {
    await saveOnDisk(STEP_1);
    const store = createStore();

    server.saveConfig(STEP_2);

    expect((await store.load()).contents).toBe(STEP_2);
    expect(await fs.readdir(configFolder())).toEqual(["config.json"]);
  });

  it("keeps the saved config when a write stops partway", async () => {
    await saveOnDisk(STEP_1);
    const store = createStore({
      readFile: readText,
      writeFile: async (file, contents) => {
        await fs.writeFile(file, contents.slice(0, contents.length / 2));
        throw new Error("the process stopped during the write");
      },
      copyFile: fs.copyFile,
      rename: fs.rename,
    });

    server.saveConfig(STEP_2);

    expect((await store.load()).contents).toBe(STEP_1);
    expect(logger.history).toContain("the process stopped during the write");
  });

  it("replaces config.json once another program closes it", async () => {
    await saveOnDisk(STEP_1);
    const store = createStore(lockedFiles(2));

    server.saveConfig(STEP_2);

    expect((await store.load()).contents).toBe(STEP_2);
    expect(clock.waitedMs).toBe(150);
    expect(electron.exitCodes).toEqual([]);
  });

  it("keeps the saved config when config.json stays open in another program", async () => {
    await saveOnDisk(STEP_1);
    const store = createStore(lockedFiles(Infinity));

    server.saveConfig(STEP_2);

    expect((await store.load()).contents).toBe(STEP_1);
    expect(clock.waitedMs).toBe(750);
    expect(logger.history).toContain("EPERM: operation not permitted, rename");
  });

  it.each(NO_CONFIG)(
    "moves a config.json of %j to a backup, logs that %s and saves a new config.json",
    async (text, fault) => {
      await saveOnDisk(text);
      const store = createStore();

      const { contents, problem } = await store.load();

      expect(contents).toBeNull();
      const backup = await brokenBackup();
      expect(problem).toEqual({
        reason: "no-config",
        file: path.join(configFolder(), "config.json"),
        backup: path.join(configFolder(), backup),
      });
      expect(await readOnDisk(backup)).toBe(text);
      expect(logger.history).toContain(
        `is no config, because ${fault}, so it was moved to ${path.join(configFolder(), backup)}`,
      );
      server.saveConfig(STEP_1);
      expect((await store.load()).contents).toBe(STEP_1);
      expect((await fs.readdir(configFolder())).sort()).toEqual([
        backup,
        "config.json",
      ]);
    },
  );

  it("keeps the first backup when a later config.json is no config either", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const store = createStore();
    for (const text of ["null", "[1]"]) {
      await saveOnDisk(text);
      await store.load();
      vi.advanceTimersByTime(1);
    }
    vi.useRealTimers();

    const names = await fs.readdir(configFolder());
    expect(await Promise.all(names.sort().map(readOnDisk))).toEqual([
      "null",
      "[1]",
    ]);
  });

  it.each(NO_CONFIG)(
    "keeps a config.json of %j and saves nothing when moving it fails, and the problem says that %s",
    async (text, fault) => {
      await saveOnDisk(text);
      const store = createStore(lockedFiles(Infinity));

      const { problem } = await store.load();
      server.saveUnread(STEP_1);

      expect(problem).toMatchObject({
        reason: "unreadable",
        message: expect.stringContaining(`${fault}, and moving it failed`),
      });
      expect((await store.load()).contents).toBeNull();
      expect(await fs.readdir(configFolder())).toEqual(["config.json"]);
      expect(await readOnDisk("config.json")).toBe(text);
      expect(logger.history).toContain(
        "warn [ConfigStore] Did not save the config",
      );
    },
  );

  describe("after the page repaired a part of config.json", () => {
    // The last byte of the title is no UTF-8 text, as an editor with another encoding saves it
    const DAMAGED = Buffer.concat([
      Buffer.from('{"configVersion":81,"widgets":[{"wmTitle":"caf'),
      Buffer.from([0xe9]),
      Buffer.from('","entries":{}}]}'),
    ]);

    async function saveDamaged() {
      await fs.mkdir(configFolder(), { recursive: true });
      await fs.writeFile(path.join(configFolder(), "config.json"), DAMAGED);
    }

    const readBytes = async (name: string) =>
      await fs.readFile(path.join(configFolder(), name));

    it("copies the file before the first save, names the copy in the log and makes no second one", async () => {
      await saveDamaged();
      const store = createStore();
      await store.load();
      // The overlay page and the Settings window can both load the file before a save
      server.reportRepair();
      server.reportRepair();
      await store.load();
      expect(await repairCopies()).toEqual([]);

      server.saveConfig(STEP_1);
      await store.load();
      server.saveConfig(STEP_2);
      expect((await store.load()).contents).toBe(STEP_2);

      const copies = await repairCopies();
      expect(copies).toHaveLength(1);
      expect(await readBytes(copies[0])).toEqual(DAMAGED);
      const file = path.join(configFolder(), "config.json");
      expect(logger.history).toContain(
        `warn [ConfigStore] A part of ${file} was not usable, so the file as it was is kept as ${path.join(configFolder(), copies[0])}`,
      );
    });

    it("leaves the file as it is when the copy fails, and copies it before the next save", async () => {
      await saveDamaged();
      let failures = 1;
      const store = createStore({
        ...lockedFiles(0),
        copyFile: async (from, to) => {
          if (failures > 0) {
            failures -= 1;
            await fs.writeFile(to, "");
            throw new Error("the disk is full");
          }
          await fs.copyFile(from, to);
        },
      });
      await store.load();
      server.reportRepair();

      server.saveConfig(STEP_1);
      await store.load();
      expect(await readBytes("config.json")).toEqual(DAMAGED);
      expect(logger.history).toContain(
        "error [ConfigStore] Failed to save the config: the disk is full",
      );

      server.saveConfig(STEP_2);
      expect((await store.load()).contents).toBe(STEP_2);
      const copies = await repairCopies();
      expect(copies).toHaveLength(1);
      expect(await readBytes(copies[0])).toEqual(DAMAGED);
    });

    // After the clock is set back, the new copy has an earlier time in its name than the old ones
    it.each([2025, 2999])(
      "keeps five of these copies, the new one and the newest of the year %i, and every other file",
      async (year) => {
        await saveDamaged();
        const old = [1, 2, 3, 4, 5, 6].map(
          (day) => `config-before-repair-${year}-01-0${day}T00-00-00-000Z.json`,
        );
        const others = [
          "config-before-import-2025-01-01T00-00-00-000Z.json",
          "config-before-repair-mine.json",
          "config-broken-2025-01-01T00-00-00-000Z.json",
        ];
        for (const name of [...old, ...others]) {
          await fs.writeFile(path.join(configFolder(), name), name);
        }
        const store = createStore();
        await store.load();

        server.reportRepair();
        server.saveConfig(STEP_1);
        await store.load();

        const names = await fs.readdir(configFolder());
        const left = [...old.slice(2), ...others, "config.json"];
        const added = names.filter((name) => !left.includes(name));
        expect(added).toHaveLength(1);
        expect(await readBytes(added[0])).toEqual(DAMAGED);
        expect(names.sort()).toEqual([...left, ...added].sort());
      },
    );

    it("saves the config and logs why when it cannot delete an old copy", async () => {
      await saveDamaged();
      for (const day of [1, 2, 3, 4, 5]) {
        const name = `config-before-repair-2025-01-0${day}T00-00-00-000Z.json`;
        await fs.mkdir(path.join(configFolder(), name));
      }
      const store = createStore();
      await store.load();

      server.reportRepair();
      server.saveConfig(STEP_1);

      expect((await store.load()).contents).toBe(STEP_1);
      expect(await repairCopies()).toHaveLength(6);
      expect(logger.history).toContain(
        "warn [ConfigStore] Failed to delete an old copy of the config: ",
      );
    });

    it("makes no copy in a dev run that has only config.json, which it never changes", async () => {
      vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
      await saveDamaged();
      const store = createStore();
      await store.load();

      server.reportRepair();
      server.saveConfig(STEP_1);

      expect((await store.load()).contents).toBe(STEP_1);
      expect(await repairCopies()).toEqual([]);
      expect(await readBytes("config.json")).toEqual(DAMAGED);
      expect(logger.history).not.toContain("[ConfigStore]");
    });
  });

  describe("in a dev run, where Vite serves the page", () => {
    beforeEach(() => {
      vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
    });

    it("starts from config.json and changes only config.dev.json", async () => {
      await saveOnDisk(STEP_1);
      const store = createStore();

      const first = await store.load();
      server.saveConfig(STEP_2);
      const afterSave = await store.load();

      expect(first).toEqual({ contents: STEP_1, problem: null });
      expect(afterSave.contents).toBe(STEP_2);
      expect(await readOnDisk("config.json")).toBe(STEP_1);
      expect(await readOnDisk("config.dev.json")).toBe(STEP_2);
    });

    it("keeps its saves after a restart", async () => {
      await saveOnDisk(STEP_1);
      const before = createStore();
      server.saveConfig(STEP_2);
      await before.load();

      expect((await createStore().load()).contents).toBe(STEP_2);
    });

    it.each(NO_CONFIG)(
      "starts from the defaults and leaves a config.json of %j in place",
      async (text) => {
        await saveOnDisk(text);

        expect(await createStore().load()).toEqual({
          contents: null,
          problem: null,
        });
        expect(await fs.readdir(configFolder())).toEqual(["config.json"]);
      },
    );

    it("logs why it could not read config.json and starts from the defaults", async () => {
      await saveOnDisk(STEP_1);
      const files: ConfigFiles = {
        ...busyFiles(0),
        readFile: async (file) => {
          if (path.basename(file) === "config.json") {
            throw Object.assign(new Error(BUSY), { code: "EBUSY" });
          }
          return await readText(file);
        },
      };

      expect((await createStore(files).load()).contents).toBeNull();
      expect(logger.history).toContain("warn [ConfigStore] Failed to read");
      expect(logger.history).toContain(BUSY);
    });
  });

  it("returns the problem and logs it when config.json is a folder", async () => {
    const file = path.join(configFolder(), "config.json");
    await fs.mkdir(file, { recursive: true });

    const { contents, problem } = await createStore().load();

    expect(contents).toBeNull();
    expect(problem).toMatchObject({ reason: "unreadable", file });
    expect(logger.history).toContain(
      `error [ConfigStore] Failed to read ${file}`,
    );
  });

  it("keeps config.json and logs each save while another program holds it at start", async () => {
    await saveOnDisk(STEP_1);
    const store = createStore(busyFiles(1));

    expect(await store.load()).toEqual({
      contents: null,
      problem: {
        reason: "unreadable",
        file: path.join(configFolder(), "config.json"),
        message: BUSY,
      },
    });
    server.saveUnread(STEP_2);

    expect((await store.load()).contents).toBe(STEP_1);
    expect(logger.history).toContain(
      "warn [ConfigStore] Did not save the config",
    );
    expect(
      server.sent.filter((e) => e.name === "MAIN->CLIENT::config-changed"),
    ).toEqual([
      {
        name: "MAIN->CLIENT::config-changed",
        payload: { contents: STEP_2, isFileUnread: true },
      },
    ]);
  });

  describe("with a page that could not read config.json and one that could", () => {
    const REFUSED = "warn [ConfigStore] Did not save the config";

    it("never replaces the file with the settings of the first, also after the other read it", async () => {
      await saveOnDisk(STEP_1);
      const store = createStore(busyFiles(1));

      expect((await store.load()).problem).not.toBeNull();
      expect(await store.load()).toEqual({ contents: STEP_1, problem: null });
      server.saveUnread(STEP_2);

      expect((await store.load()).contents).toBe(STEP_1);
      expect(await readOnDisk("config.json")).toBe(STEP_1);
      expect(logger.history).toContain(REFUSED);
    });

    it("saves the settings of the other, whichever of them started last", async () => {
      await saveOnDisk(STEP_1);
      let isBusy = false;
      const free = busyFiles(0);
      const store = createStore({
        ...free,
        readFile: async (file) =>
          await (isBusy ? busyFiles(1) : free).readFile(file),
      });

      expect((await store.load()).contents).toBe(STEP_1);
      isBusy = true;
      expect((await store.load()).problem).not.toBeNull();
      server.saveConfig(STEP_2);
      await store.load();

      expect(await readOnDisk("config.json")).toBe(STEP_2);
      expect(logger.history).not.toContain(REFUSED);
    });
  });
});
