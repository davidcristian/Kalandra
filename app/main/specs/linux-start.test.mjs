import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import addLinuxStart from "../build/linux-start.mjs";

let appOutDir;
let program;

beforeEach(async () => {
  appOutDir = await fs.mkdtemp(path.join(os.tmpdir(), "linux start "));
  program = path.join(appOutDir, "kalandra");
  await fs.writeFile(program, '#!/bin/sh\nprintf "%s\\n" "$@"\n', {
    mode: 0o755,
  });
});

afterEach(async () => {
  await fs.rm(appOutDir, { recursive: true });
});

async function pack(electronPlatformName) {
  await addLinuxStart({
    electronPlatformName,
    appOutDir,
    packager: { executableName: "kalandra" },
  });
}

describe("addLinuxStart", () => {
  it.each(["win32", "darwin"])("changes nothing on %s", async (platform) => {
    await pack(platform);

    expect(await fs.readdir(appOutDir)).toEqual(["kalandra"]);
  });

  it("puts the script in place of the program and keeps it", async () => {
    const packed = await fs.readFile(program, "utf8");

    await pack("linux");

    expect(
      await fs.readFile(path.join(appOutDir, "kalandra-bin"), "utf8"),
    ).toBe(packed);
    expect(await fs.readFile(program, "utf8")).toContain("kalandra-bin");
  });
});

describe.runIf(process.platform === "linux")("the start script", () => {
  /** Returns the arguments that the program gets, started through a link in another folder. */
  async function start(args, display) {
    await pack("linux");
    const links = path.join(appOutDir, "links");
    await fs.mkdir(links);
    const link = path.join(links, "kalandra");
    await fs.symlink(program, link);
    const { stdout } = await promisify(execFile)(link, args, {
      env: { PATH: process.env.PATH, ...display },
    });
    return stdout.split("\n").slice(0, -1);
  }

  it("asks for X11 and keeps the user's arguments after it", async () => {
    const args = ["--no-overlay", "--listen=:9001", "a b"];

    expect(await start(args, { DISPLAY: ":0" })).toEqual([
      "--ozone-platform=x11",
      ...args,
    ]);
  });

  it("leaves the choice to Electron without an X server", async () => {
    expect(await start(["--no-overlay"], {})).toEqual(["--no-overlay"]);
  });
});
