import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { AppUpdater } from "electron-updater";
import { afterEach, beforeEach, expect, it } from "vitest";
import { deleteUpdateId, shareUpdateId } from "../src/update-id";

const ID_FILE = ".updaterId";
const LATEST = `version: 9.9.9
files:
  - url: Kalandra-Setup-9.9.9.exe
    sha512: c2FtcGxl
path: Kalandra-Setup-9.9.9.exe
sha512: c2FtcGxl
releaseDate: "2026-12-30T00:00:00.000Z"
`;

let folder = "";

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "kalandra-update-id-"));
});
afterEach(() => {
  fs.rmSync(folder, { recursive: true });
});

/** The real updater of electron-updater, with an app folder and a server that stand in for Electron and GitHub. */
class LibraryUpdater extends AppUpdater {
  readonly sent: Array<Record<string, unknown>> = [];

  constructor(userDataPath: string, extra = "") {
    super(null, {
      version: "1.0.0",
      name: "kalandra",
      isPackaged: true,
      appUpdateConfigPath: "",
      userDataPath,
      baseCachePath: userDataPath,
      whenReady: async () => {
        await Promise.resolve();
      },
      relaunch: () => {},
      quit: () => {},
      onQuit: () => {},
    });
    this.logger = null;
    this.autoDownload = false;
    Object.assign(this, {
      httpExecutor: {
        request: async (options: { headers: Record<string, unknown> }) => {
          this.sent.push(options.headers);
          return await Promise.resolve(LATEST + extra);
        },
      },
    });
    this.setFeedURL({ provider: "generic", url: "https://updates.example" });
  }

  quitAndInstall() {}

  protected async doDownloadUpdate() {
    return await Promise.resolve({ updateFile: "" });
  }
}

/** Checks for an update as one installed copy does, and returns the numbers that the server gets. */
async function numbersOf(updater: LibraryUpdater) {
  await updater.checkForUpdates();
  return updater.sent.map((headers) => headers["x-user-staging-id"]);
}

it("is a number of its own for each copy without the change, which the library stores", async () => {
  const [first] = await numbersOf(new LibraryUpdater(folder));
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(fs.readFileSync(path.join(folder, ID_FILE), "utf8")).toBe(first);
});

it("is the same in every copy, and nothing is stored", async () => {
  const updater = new LibraryUpdater(folder);
  shareUpdateId(updater);
  expect(await numbersOf(updater)).toEqual([
    "00000000-0000-0000-0000-000000000000",
  ]);
  expect(fs.readdirSync(folder)).toEqual([]);
});

it("still finds an update, also one that only a share of the copies gets", async () => {
  for (const extra of ["", "stagingPercentage: 1\n"]) {
    const updater = new LibraryUpdater(folder, extra);
    shareUpdateId(updater);
    const found = await updater.checkForUpdates();
    expect(found).toMatchObject({
      isUpdateAvailable: true,
      updateInfo: { version: "9.9.9" },
    });
  }
});

it("deletes the number of an earlier version, and does not fail without one", async () => {
  const kept = path.join(folder, "config.json");
  for (const file of [kept, path.join(folder, ID_FILE)]) {
    fs.writeFileSync(file, "sample");
  }
  await deleteUpdateId(folder);
  await deleteUpdateId(folder);
  expect(fs.readdirSync(folder)).toEqual(["config.json"]);
});
