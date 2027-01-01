import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { dbusString } from "../src/wayland/dbus-wire";
import {
  addKwinRuleToText,
  cleanupStaleKwinState,
  ensureKwinOverlayRule,
  KWIN_OVERLAY_RULE_ID,
  kwinRulesPath,
  removeKwinOverlayRule,
  removeKwinRuleFromText,
} from "../src/wayland/kwin/kwin-rules";
import { FakeDbusDaemon } from "./fake-dbus";
import { FakeServer } from "./fake-server";

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kalandra-kwinrules-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("kwin-rules text helpers", () => {
  it("resolves kwinrulesrc under XDG_CONFIG_HOME or ~/.config", () => {
    expect(kwinRulesPath({ XDG_CONFIG_HOME: "/xdg" }, "/home/u")).toBe(
      path.join("/xdg", "kwinrulesrc"),
    );
    expect(kwinRulesPath({}, "/home/u")).toBe(
      path.join("/home/u", ".config", "kwinrulesrc"),
    );
  });

  it("preserves existing Plasma 6.8 Order rules verbatim on add and remove", () => {
    const existing = [
      "[uuid-vlc]",
      "Description=vlc",
      "screen=1",
      "screenrule=3",
      "",
      "[General]",
      "Order=uuid-vlc",
      "",
    ].join("\n");

    const added = addKwinRuleToText(existing);
    expect(added.changed).toBe(true);
    expect(added.text).toContain("Order=uuid-vlc,kalandra-wayland-overlay");
    expect(added.text).toContain(`[${KWIN_OVERLAY_RULE_ID}]`);
    expect(added.text).toContain("layer=overlay");
    expect(added.text).toContain("layerrule=2");
    expect(added.text).toContain(
      "[uuid-vlc]\nDescription=vlc\nscreen=1\nscreenrule=3",
    );

    // Re-adding is a no-op so user overrides in our section are never clobbered
    expect(addKwinRuleToText(added.text).changed).toBe(false);

    const removed = removeKwinRuleFromText(added.text);
    expect(removed.changed).toBe(true);
    expect(removed.text).toBe(existing);
    expect(removeKwinRuleFromText(existing).changed).toBe(false);
  });

  it("includes every existing rule section when writing a new rules= list (Plasma 6.8 safety)", () => {
    const withoutOrder = [
      "[uuid-a]",
      "Description=Rule A",
      "",
      "[uuid-b]",
      "Description=Rule B",
      "",
    ].join("\n");

    const added = addKwinRuleToText(withoutOrder);
    expect(added.changed).toBe(true);
    expect(added.text).toContain("count=3");
    expect(added.text).toContain(`rules=uuid-a,uuid-b,${KWIN_OVERLAY_RULE_ID}`);
    const removed = removeKwinRuleFromText(added.text);
    expect(removed.text).toContain("count=2");
    expect(removed.text).toContain("rules=uuid-a,uuid-b");
    expect(removed.text).toContain("[uuid-a]\nDescription=Rule A");
    expect(removed.text).toContain("[uuid-b]\nDescription=Rule B");

    const emptyGeneral = `[General]\ncount=0\n\n${withoutOrder}`;
    const addedEmpty = addKwinRuleToText(emptyGeneral);
    expect(addedEmpty.text).toContain("count=3");
    expect(addedEmpty.text).toContain(
      `rules=uuid-a,uuid-b,${KWIN_OVERLAY_RULE_ID}`,
    );
    expect(addedEmpty.text).not.toContain("count=0");
  });

  it("supports Plasma 6.6-6.7 rules= and count= format and empty [General] sections", () => {
    const legacy = [
      "[General]",
      "count=1",
      "rules=1",
      "",
      "[1]",
      "Description=existing",
      "",
    ].join("\n");

    const added = addKwinRuleToText(legacy);
    expect(added.changed).toBe(true);
    expect(added.text).toContain("rules=1,kalandra-wayland-overlay");
    expect(added.text).toContain("count=2");

    const removed = removeKwinRuleFromText(added.text);
    expect(removed.changed).toBe(true);
    expect(removed.text).toContain("rules=1");
    expect(removed.text).toContain("count=1");
    expect(removed.text).not.toContain(KWIN_OVERLAY_RULE_ID);

    const emptyGeneral = "[General]\n";
    const fromEmptyGeneral = addKwinRuleToText(emptyGeneral).text;
    expect(fromEmptyGeneral).toContain(`rules=${KWIN_OVERLAY_RULE_ID}`);
    expect(fromEmptyGeneral).toContain("count=1");

    const fromScratch = addKwinRuleToText("").text;
    expect(fromScratch).toContain(`rules=${KWIN_OVERLAY_RULE_ID}`);
    expect(fromScratch).toContain("count=1");

    const rulesNoCount = "[General]\nrules=1\n";
    expect(addKwinRuleToText(rulesNoCount).text).toContain("count=2");

    // Existing section missing from [General] still reports changed=true and repairs [General]
    const orphanSection = [
      "[General]",
      "Order=uuid-vlc",
      "",
      `[${KWIN_OVERLAY_RULE_ID}]`,
      "Description=Custom",
      "layer=overlay",
      "",
    ].join("\n");
    const repaired = addKwinRuleToText(orphanSection);
    expect(repaired.changed).toBe(true);
    expect(repaired.text).toContain(`Order=uuid-vlc,${KWIN_OVERLAY_RULE_ID}`);
    expect(repaired.text).toContain("Description=Custom");
    expect(addKwinRuleToText(repaired.text).changed).toBe(false);
  });
});

describe("ensureKwinOverlayRule and removeKwinOverlayRule", () => {
  it("creates, reconfigures, leaves pre-existing rules alone and cleans up", async () => {
    const daemon = new FakeDbusDaemon(":1.210");
    let reconfigures = 0;
    daemon.handle("org.kde.KWin", "reconfigure", () => {
      reconfigures++;
      return {};
    });
    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const rulesFile = path.join(tmpDir, "kwinrulesrc");

    expect(await ensureKwinOverlayRule(dbus, logger, rulesFile)).toBe(true);
    expect(reconfigures).toBe(1);
    expect(await fs.readFile(rulesFile, "utf8")).toContain("layer=overlay");

    // Second call sees the rule already exists and skips rewriting/reconfigure
    expect(await ensureKwinOverlayRule(dbus, logger, rulesFile)).toBe(false);
    expect(reconfigures).toBe(1);

    expect(await removeKwinOverlayRule(dbus, rulesFile)).toBe(true);
    expect(reconfigures).toBe(2);
    expect(await fs.readFile(rulesFile, "utf8")).not.toContain(
      KWIN_OVERLAY_RULE_ID,
    );

    // Removing again is a no-op
    expect(await removeKwinOverlayRule(dbus, rulesFile)).toBe(false);

    // Non-ENOENT read error is logged as a warning without throwing
    const badPath = tmpDir; // reading a directory fails with EISDIR
    expect(await ensureKwinOverlayRule(dbus, logger, badPath)).toBe(false);
    expect(logger.history).toContain(
      "warn [Wayland] Cannot configure KWin OverlayLayer rule:",
    );
    expect(
      await removeKwinOverlayRule(dbus, path.join(tmpDir, "missing")),
    ).toBe(false);

    dbus.close();
  });

  // Windows needs a special right for a symlink, and a file in a read-only folder can be replaced there
  it.runIf(process.platform === "linux")(
    "updates the target of a symlink, and leaves a read-only target alone",
    async () => {
      const daemon = new FakeDbusDaemon(":1.212");
      daemon.handle("org.kde.KWin", "reconfigure", () => ({}));
      const dbus = await daemon.connectClient();
      const logger = new Logger(new FakeServer());

      // Writable symlink target is updated in place without replacing the symlink itself
      const targetFile = path.join(tmpDir, "dotfiles-kwinrulesrc");
      const linkFile = path.join(tmpDir, "linked-kwinrulesrc");
      await fs.writeFile(targetFile, "[General]\nOrder=existing\n", "utf8");
      await fs.symlink(targetFile, linkFile);
      expect(await ensureKwinOverlayRule(dbus, logger, linkFile)).toBe(true);
      expect((await fs.lstat(linkFile)).isSymbolicLink()).toBe(true);
      expect(await fs.readFile(targetFile, "utf8")).toContain("layer=overlay");
      expect(await removeKwinOverlayRule(dbus, linkFile)).toBe(true);
      expect((await fs.lstat(linkFile)).isSymbolicLink()).toBe(true);
      expect(await fs.readFile(targetFile, "utf8")).not.toContain(
        KWIN_OVERLAY_RULE_ID,
      );

      // Read-only symlink target (such as NixOS /nix/store) logs a warning without replacing the symlink
      const roDir = path.join(tmpDir, "ro-store");
      await fs.mkdir(roDir);
      const roTarget = path.join(roDir, "kwinrulesrc");
      const roLink = path.join(tmpDir, "ro-kwinrulesrc");
      await fs.writeFile(roTarget, "[General]\nOrder=nix\n", "utf8");
      await fs.chmod(roDir, 0o555);
      await fs.symlink(roTarget, roLink);
      try {
        expect(await ensureKwinOverlayRule(dbus, logger, roLink)).toBe(false);
        expect((await fs.lstat(roLink)).isSymbolicLink()).toBe(true);
      } finally {
        await fs.chmod(roDir, 0o755);
      }

      dbus.close();
    },
  );

  // Windows has no such modes
  it.runIf(process.platform === "linux").each([
    ["keeps the private mode of KDE's file", 0o600, 0o600],
    ["keeps a mode that the user set", 0o664, 0o664],
    ["makes a new file private", null, 0o600],
  ])("%s", async (_name, before, after) => {
    const daemon = new FakeDbusDaemon(":1.213");
    daemon.handle("org.kde.KWin", "reconfigure", () => ({}));
    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const rulesFile = path.join(tmpDir, "mode-kwinrulesrc");
    const modeNow = async () => (await fs.stat(rulesFile)).mode & 0o777;
    if (before !== null) {
      await fs.writeFile(rulesFile, "[General]\nOrder=a\n", "utf8");
      await fs.chmod(rulesFile, before);
    }

    expect(await ensureKwinOverlayRule(dbus, logger, rulesFile)).toBe(true);
    expect(await modeNow()).toBe(after);
    expect(await removeKwinOverlayRule(dbus, rulesFile)).toBe(true);
    expect(await modeNow()).toBe(after);

    dbus.close();
  });

  it.each([
    [
      "a comment and blank lines",
      "# mine\n\n\n[a]\nx=1\n\n\n[General]\nOrder=a",
    ],
    ["no line between sections", "[a]\nx=1\n[General]\nOrder=a\n"],
    ["another count", "[1]\nx=1\n\n[General]\ncount=3\nrules=1\n"],
    ["no count", "[1]\nx=1\n\n[General]\nrules=1\n"],
    ["Windows line ends", "[a]\r\nx=1\r\n\r\n[General]\r\nOrder=a\r\n"],
  ])(
    "leaves a file without Kalandra's rule as it is in X11 mode: %s",
    async (_name, text) => {
      const logger = new Logger(new FakeServer());
      const rulesPath = path.join(tmpDir, "foreign-kwinrulesrc");
      await fs.writeFile(rulesPath, text, "utf8");
      let dbusConnects = 0;
      const connectDbus = async () => {
        dbusConnects++;
        return await new FakeDbusDaemon().connectClient();
      };

      expect(
        await cleanupStaleKwinState(logger, { rulesPath, connectDbus }),
      ).toBe(false);
      expect(await fs.readFile(rulesPath, "utf8")).toBe(text);
      expect(dbusConnects).toBe(0);
      expect(logger.history).toBe("");
    },
  );

  it("removes an ID that only [General] still lists", () => {
    const text = `[General]\nOrder=a,${KWIN_OVERLAY_RULE_ID}\n`;
    expect(removeKwinRuleFromText(text)).toEqual({
      text: "[General]\nOrder=a\n",
      changed: true,
    });
  });

  it("cleans up leftover crash artifacts in X11 mode and makes no D-Bus call when absent", async () => {
    const logger = new Logger(new FakeServer());
    let dbusConnects = 0;

    // Missing file makes no D-Bus call
    expect(
      await cleanupStaleKwinState(logger, {
        rulesPath: path.join(tmpDir, "missing-kwinrulesrc"),
        connectDbus: async () => {
          dbusConnects++;
          throw new Error("should not connect");
        },
      }),
    ).toBe(false);
    expect(dbusConnects).toBe(0);

    // File without Kalandra's rule makes no D-Bus call
    const cleanFile = path.join(tmpDir, "clean-kwinrulesrc");
    await fs.writeFile(cleanFile, "[General]\nOrder=other\n", "utf8");
    expect(
      await cleanupStaleKwinState(logger, {
        rulesPath: cleanFile,
        connectDbus: async () => {
          dbusConnects++;
          throw new Error("should not connect");
        },
      }),
    ).toBe(false);
    expect(dbusConnects).toBe(0);

    // File with stale Kalandra rule removes it, calls reconfigure and unloadScript
    const staleFile = path.join(tmpDir, "stale-kwinrulesrc");
    const staleText = addKwinRuleToText("[General]\nOrder=other\n").text;
    await fs.writeFile(staleFile, staleText, "utf8");
    const daemon = new FakeDbusDaemon(":1.211");
    let reconfigures = 0;
    const unloaded: string[] = [];
    daemon.handle("org.kde.KWin", "reconfigure", () => {
      reconfigures++;
      return {};
    });
    daemon.handle("org.kde.kwin.Scripting", "unloadScript", (msg) => {
      unloaded.push(dbusString(msg.body[0]));
      return { signature: "b", body: [true] };
    });

    expect(
      await cleanupStaleKwinState(logger, {
        rulesPath: staleFile,
        connectDbus: async () => {
          dbusConnects++;
          return await daemon.connectClient();
        },
      }),
    ).toBe(true);
    expect(dbusConnects).toBe(1);
    expect(reconfigures).toBe(1);
    expect(unloaded).toEqual([KWIN_OVERLAY_RULE_ID]);
    expect(await fs.readFile(staleFile, "utf8")).toBe(
      "[General]\nOrder=other\n",
    );

    // D-Bus failure during reload still removes the rule file and logs a warning
    await fs.writeFile(staleFile, staleText, "utf8");
    expect(
      await cleanupStaleKwinState(logger, {
        rulesPath: staleFile,
        connectDbus: async () => {
          throw new Error("kwin not running");
        },
      }),
    ).toBe(true);
    expect(await fs.readFile(staleFile, "utf8")).toBe(
      "[General]\nOrder=other\n",
    );
    expect(logger.history).toContain(
      "warn [Wayland] Cannot reload KWin after stale rule cleanup: kwin not running",
    );
  });

  // A file in a read-only folder can be replaced on Windows
  it.runIf(process.platform === "linux")("logs a failed cleanup", async () => {
    const logger = new Logger(new FakeServer());
    // Write failure logs a warning and returns false without calling D-Bus
    const roCleanupDir = path.join(tmpDir, "ro-cleanup");
    await fs.mkdir(roCleanupDir);
    const roStaleFile = path.join(roCleanupDir, "kwinrulesrc");
    const staleText = addKwinRuleToText("[General]\nOrder=other\n").text;
    await fs.writeFile(roStaleFile, staleText, "utf8");
    await fs.chmod(roCleanupDir, 0o555);
    try {
      expect(
        await cleanupStaleKwinState(logger, { rulesPath: roStaleFile }),
      ).toBe(false);
      expect(logger.history).toContain(
        "warn [Wayland] Cannot clean up stale KWin rule:",
      );
    } finally {
      await fs.chmod(roCleanupDir, 0o755);
    }
  });
});
