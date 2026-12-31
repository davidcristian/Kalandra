import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import type { ClipboardBackend } from "../src/shortcuts/input-backend";
import {
  hasWlClipboard,
  runWlCopy,
  runWlPaste,
  WaylandClipboard,
} from "../src/wayland/wayland-clipboard";
import { FakeServer } from "./fake-server";

vi.mock("electron", () => ({
  clipboard: { readText: () => "", writeText: () => {} },
}));

vi.mock("uiohook-napi", async () => {
  const { hook, Key } = await import("./fake-hook");
  return { uIOhook: hook, UiohookKey: Key };
});

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kalandra-wlclip-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function makeScript(name: string, body: string): Promise<string> {
  const file = path.join(tmpDir, name);
  await fs.writeFile(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
}

describe("WaylandClipboard", () => {
  it("reads and writes through wl-paste and wl-copy", async () => {
    let buffer = "initial";
    const logger = new Logger(new FakeServer());
    const fallback: ClipboardBackend = {
      readText: () => "fallback",
      writeText: () => {},
    };
    const clip = new WaylandClipboard(
      logger,
      {
        paste: async () => buffer,
        copy: async (text) => {
          buffer = text;
        },
      },
      fallback,
    );

    expect(await clip.readText()).toBe("initial");
    await clip.writeText("Item Class: Rings");
    expect(await clip.readText()).toBe("Item Class: Rings");
  });

  it("falls back to Electron clipboard with one warning when wl-paste or wl-copy is missing", async () => {
    let fbText = "from-electron";
    const logger = new Logger(new FakeServer());
    const missing = Object.assign(new Error("spawn ENOENT"), {
      code: "ENOENT",
    });
    const fb: ClipboardBackend = {
      readText: () => fbText,
      writeText: (text) => {
        fbText = text;
      },
    };
    const clip = new WaylandClipboard(
      logger,
      {
        paste: async () => {
          throw missing;
        },
        copy: async () => {
          throw missing;
        },
      },
      fb,
    );

    expect(await clip.readText()).toBe("from-electron");
    await clip.writeText("updated");
    expect(await clip.readText()).toBe("updated");
    expect(
      logger.history
        .split("\n")
        .filter((line) => line.includes("wl-paste is not installed")),
    ).toHaveLength(1);

    // Missing on first write also switches to fallback
    const clip2 = new WaylandClipboard(
      logger,
      {
        paste: async () => "",
        copy: async () => {
          throw missing;
        },
      },
      fb,
    );
    await clip2.writeText("second");
    expect(fbText).toBe("second");
  });

  it("propagates non-ENOENT clipboard errors", async () => {
    const logger = new Logger(new FakeServer());
    const clip = new WaylandClipboard(
      logger,
      {
        paste: async () => {
          throw new Error("timeout");
        },
        copy: async () => {
          throw new Error("copy failed");
        },
      },
      { readText: () => "", writeText: () => {} },
    );

    await expect(clip.readText()).rejects.toThrow("timeout");
    await expect(clip.writeText("x")).rejects.toThrow("copy failed");
  });
});

describe.runIf(process.platform === "linux")(
  "runWlPaste and runWlCopy subprocess helpers",
  () => {
    it("detects whether both wl-paste and wl-copy executables exist in PATH", async () => {
      expect(hasWlClipboard("")).toBe(false);
      expect(hasWlClipboard(tmpDir)).toBe(false);

      await makeScript("wl-paste", "exit 0");
      expect(hasWlClipboard(tmpDir)).toBe(false);

      await fs.writeFile(path.join(tmpDir, "wl-copy"), "#!/bin/sh\n", {
        mode: 0o644,
      });
      expect(hasWlClipboard(tmpDir)).toBe(false);

      await fs.chmod(path.join(tmpDir, "wl-copy"), 0o755);
      expect(hasWlClipboard(`:${tmpDir}`)).toBe(true);

      vi.stubEnv("PATH", tmpDir);
      try {
        expect(hasWlClipboard()).toBe(true);
        delete process.env.PATH;
        expect(hasWlClipboard()).toBe(false);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("reads stdout, returns empty string for empty or non-text clipboard and rejects real errors", async () => {
      const ok = await makeScript(
        "paste-ok",
        'printf "%s\\n%s" "$*" "Item Class: Bow"',
      );
      expect(await runWlPaste(ok)).toBe(
        "--no-newline --type text\nItem Class: Bow",
      );

      const empty = await makeScript(
        "paste-empty",
        'printf "%s\\n" "Nothing is copied" >&2; exit 1',
      );
      expect(await runWlPaste(empty)).toBe("");

      const noSel = await makeScript(
        "paste-nosel",
        'printf "%s\\n" "No selection" >&2; exit 1',
      );
      expect(await runWlPaste(noSel)).toBe("");

      const imageOnly = await makeScript(
        "paste-image",
        'printf "%s\\n" \'Clipboard content is not available as requested type "text"\' >&2; exit 1',
      );
      expect(await runWlPaste(imageOnly)).toBe("");

      const imageOld = await makeScript(
        "paste-image-old",
        'printf "%s\\n" "No suitable type of content copied" >&2; exit 1',
      );
      expect(await runWlPaste(imageOld)).toBe("");

      const fail = await makeScript(
        "paste-fail",
        'printf "%s\\n" "compositor error" >&2; exit 2',
      );
      await expect(runWlPaste(fail)).rejects.toThrow();
    });

    it("writes stdin to wl-copy, handles non-zero exit, missing binary and timeout", async () => {
      const out = path.join(tmpDir, "copied.txt");
      const argsOut = path.join(tmpDir, "args.txt");
      const ok = await makeScript(
        "copy-ok",
        `printf "%s" "$*" > "${argsOut}"; cat > "${out}"`,
      );
      await runWlCopy("hello wayland", ok);
      expect(await fs.readFile(argsOut, "utf8")).toBe(
        "--type text/plain;charset=utf-8",
      );
      expect(await fs.readFile(out, "utf8")).toBe("hello wayland");

      const fail = await makeScript("copy-fail", "exit 3");
      await expect(runWlCopy("x".repeat(128 * 1024), fail)).rejects.toThrow(
        "wl-copy exited with code 3",
      );

      await expect(
        runWlCopy("x", path.join(tmpDir, "does-not-exist")),
      ).rejects.toThrow();

      const slow = await makeScript("copy-slow", "sleep 2");
      await expect(runWlCopy("x", slow, 30)).rejects.toThrow(
        "wl-copy timed out",
      );
    });
  },
);
