import * as os from "os";
import * as path from "path";
import { describe, expect, it, vi } from "vitest";
import { steamLibraryFile, steamLogFiles } from "../src/host-files/steam-logs";

vi.mock("electron", () => ({ app: { getPath: () => "/home/exile" } }));

describe("steamLibraryFile", () => {
  it("names the list in Steam's default folder on Windows and Linux, and none on macOS", () => {
    expect(steamLibraryFile("win32")).toBe(
      "C:\\Program Files (x86)\\Steam\\steamapps\\libraryfolders.vdf",
    );
    expect(steamLibraryFile("linux")).toBe(
      path.join("/home/exile/.local/share/Steam/steamapps/libraryfolders.vdf"),
    );
    expect(steamLibraryFile("darwin")).toBeNull();
  });
});

describe("steamLogFiles", () => {
  it("returns no log without a list of libraries", async () => {
    expect(await steamLogFiles(null)).toEqual([]);
    expect(
      await steamLogFiles(path.join(os.tmpdir(), "no-steam", "missing.vdf")),
    ).toEqual([]);
  });
});
