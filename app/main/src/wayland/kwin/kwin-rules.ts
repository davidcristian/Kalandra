import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Logger } from "../../RemoteLogger";
import { DbusClient } from "../dbus-client";
import { KWIN_OVERLAY_TITLE, unloadKwinScript } from "./kwin-script";

const KWIN_DEST = "org.kde.KWin";
const KWIN_PATH = "/KWin";
const KWIN_IFACE = "org.kde.KWin";

export const KWIN_OVERLAY_RULE_ID = "kalandra-wayland-overlay";

const RULE_LINES = [
  `[${KWIN_OVERLAY_RULE_ID}]`,
  "Description=Kalandra Wayland Overlay",
  "layer=overlay",
  "layerrule=2",
  `title=${KWIN_OVERLAY_TITLE}`,
  "titlematch=1",
];

/** Returns the path to KDE's `kwinrulesrc` config file. */
export function kwinRulesPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
  homeDir: string = os.homedir(),
): string {
  const base = env.XDG_CONFIG_HOME || path.join(homeDir, ".config");
  return path.join(base, "kwinrulesrc");
}

interface IniSection {
  header: string | null;
  lines: string[];
}

function parseSections(text: string): IniSection[] {
  const sections: IniSection[] = [];
  let current: IniSection = { header: null, lines: [] };
  for (const line of text.split(/\r?\n/)) {
    const match = /^\[([^\]]+)\]\s*$/.exec(line);
    if (match) {
      if (current.header !== null || current.lines.length > 0) {
        sections.push(current);
      }
      current = { header: match[1], lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.header !== null || current.lines.length > 0) {
    sections.push(current);
  }
  return sections;
}

function serializeSections(sections: IniSection[]): string {
  const joined = sections.map((s) => s.lines.join("\n").trimEnd()).join("\n\n");
  return joined ? `${joined.replace(/^\n+/, "")}\n` : "";
}

function updateGeneralIndex(
  lines: string[],
  ruleId: string,
  action: "add" | "remove",
): { lines: string[]; foundIndex: boolean; modified: boolean } {
  let foundIndex = false;
  let modified = false;
  let countValue: number | null = null;
  const next = lines.map((line) => {
    const m = /^(Order|rules)=(.*)$/.exec(line);
    if (!m) return line;
    const key = m[1];
    const items = m[2].split(",").filter((v) => v !== "");
    const present = items.includes(ruleId);
    if (action === "add" && !present) {
      items.push(ruleId);
      modified = true;
    } else if (action === "remove" && present) {
      items.splice(items.indexOf(ruleId), 1);
      modified = true;
    }
    foundIndex = true;
    if (key === "rules") countValue = items.length;
    return `${key}=${items.join(",")}`;
  });
  if (countValue !== null) {
    const targetCount = countValue;
    let foundCount = false;
    for (let i = 0; i < next.length; i++) {
      if (/^count=/.test(next[i])) {
        if (next[i] !== `count=${targetCount}`) modified = true;
        next[i] = `count=${targetCount}`;
        foundCount = true;
      }
    }
    if (!foundCount) {
      next.push(`count=${targetCount}`);
      modified = true;
    }
  }
  return { lines: next, foundIndex, modified };
}

/** Inserts Kalandra's `OverlayLayer` rule into `kwinrulesrc` text without altering any existing rule. */
export function addKwinRuleToText(text: string): {
  text: string;
  changed: boolean;
} {
  const sections = parseSections(text);
  const existingRule = sections.find((s) => s.header === KWIN_OVERLAY_RULE_ID);
  const otherRuleIds = sections
    .map((s) => s.header)
    .filter(
      (h): h is string =>
        h !== null && h !== "General" && h !== KWIN_OVERLAY_RULE_ID,
    );
  const fallbackIds = [...otherRuleIds, KWIN_OVERLAY_RULE_ID];
  let general = sections.find((s) => s.header === "General");
  let generalChanged = false;
  if (!general) {
    general = {
      header: "General",
      lines: [
        "[General]",
        `count=${fallbackIds.length}`,
        `rules=${fallbackIds.join(",")}`,
      ],
    };
    sections.push(general);
    generalChanged = true;
  } else {
    const res = updateGeneralIndex(general.lines, KWIN_OVERLAY_RULE_ID, "add");
    if (res.foundIndex) {
      general.lines = res.lines;
      generalChanged = res.modified;
    } else {
      general.lines = [
        ...general.lines.filter((line) => !/^count=/.test(line)),
        `count=${fallbackIds.length}`,
        `rules=${fallbackIds.join(",")}`,
      ];
      generalChanged = true;
    }
  }
  const sectionAdded = !existingRule;
  if (sectionAdded) {
    sections.push({ header: KWIN_OVERLAY_RULE_ID, lines: [...RULE_LINES] });
  }
  const changed = sectionAdded || generalChanged;
  return { text: changed ? serializeSections(sections) : text, changed };
}

/** Removes Kalandra's `OverlayLayer` rule from `kwinrulesrc` text while leaving all other rules untouched. */
export function removeKwinRuleFromText(text: string): {
  text: string;
  changed: boolean;
} {
  const sections = parseSections(text);
  const filtered = sections.filter((s) => s.header !== KWIN_OVERLAY_RULE_ID);
  const general = filtered.find((s) => s.header === "General");
  const isListed = general?.lines.some(
    (line) =>
      /^(Order|rules)=/.test(line) &&
      line.split(/[=,]/).includes(KWIN_OVERLAY_RULE_ID),
  );
  if (filtered.length === sections.length && !isListed) {
    return { text, changed: false };
  }
  if (general) {
    general.lines = updateGeneralIndex(
      general.lines,
      KWIN_OVERLAY_RULE_ID,
      "remove",
    ).lines;
  }
  return { text: serializeSections(filtered), changed: true };
}

/** Replaces a file, or the target of a symlink, and keeps its mode. A new file gets the private mode that KDE uses. */
async function writeFileAtomically(filePath: string, content: string) {
  const target = await fs.realpath(filePath).catch(() => filePath);
  const old = await fs.stat(target).catch(() => null);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmpPath = `${target}.kalandra-${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmpPath, content, { mode: 0o600 });
    await fs.chmod(tmpPath, old ? old.mode & 0o777 : 0o600);
    await fs.rename(tmpPath, target);
  } catch (error) {
    await fs.rm(tmpPath, { force: true });
    throw error;
  }
}

async function reconfigureKwin(dbus: DbusClient): Promise<void> {
  await dbus.call(KWIN_DEST, KWIN_PATH, KWIN_IFACE, "reconfigure");
}

/**
 * Ensures KWin 6 places `Kalandra Wayland Overlay` in `OverlayLayer` (above fullscreen games). Returns true when this
 * call added the rule so `removeKwinOverlayRule()` removes only what Kalandra added.
 */
export async function ensureKwinOverlayRule(
  dbus: DbusClient,
  logger: Pick<Logger, "write">,
  rulesPath: string = kwinRulesPath(),
): Promise<boolean> {
  try {
    let before = "";
    try {
      before = await fs.readFile(rulesPath, "utf8");
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const { text, changed } = addKwinRuleToText(before);
    if (!changed) return false;
    await writeFileAtomically(rulesPath, text);
    await reconfigureKwin(dbus);
    logger.write("info [Wayland] Configured KWin OverlayLayer rule");
    return true;
  } catch (error: unknown) {
    logger.write(
      `warn [Wayland] Cannot configure KWin OverlayLayer rule: ${(error as Error).message}`,
    );
    return false;
  }
}

/** Removes Kalandra's `OverlayLayer` rule from `kwinrulesrc` and reloads KWin rules. */
export async function removeKwinOverlayRule(
  dbus: DbusClient,
  rulesPath: string = kwinRulesPath(),
): Promise<boolean> {
  try {
    const before = await fs.readFile(rulesPath, "utf8");
    const { text, changed } = removeKwinRuleFromText(before);
    if (!changed) return false;
    await writeFileAtomically(rulesPath, text);
    await reconfigureKwin(dbus);
    return true;
  } catch {
    return false;
  }
}

/**
 * Cleans up a leftover KWin overlay rule and script after a crash when starting in X11 mode on Linux.
 * Makes no D-Bus call when `[kalandra-wayland-overlay]` is absent from `kwinrulesrc`.
 */
export async function cleanupStaleKwinState(
  logger: Pick<Logger, "write">,
  options: {
    rulesPath?: string;
    connectDbus?: () => Promise<DbusClient>;
  } = {},
): Promise<boolean> {
  const rulesPath = options.rulesPath ?? kwinRulesPath();
  let before: string;
  try {
    before = await fs.readFile(rulesPath, "utf8");
  } catch {
    return false;
  }
  const { text, changed } = removeKwinRuleFromText(before);
  if (!changed) return false;
  try {
    await writeFileAtomically(rulesPath, text);
  } catch (error: unknown) {
    logger.write(
      `warn [Wayland] Cannot clean up stale KWin rule: ${(error as Error).message}`,
    );
    return false;
  }
  let dbus: DbusClient | undefined;
  try {
    dbus = await (
      options.connectDbus ?? (async () => await DbusClient.connect())
    )();
    await reconfigureKwin(dbus);
    await unloadKwinScript(dbus);
  } catch (error: unknown) {
    logger.write(
      `warn [Wayland] Cannot reload KWin after stale rule cleanup: ${(error as Error).message}`,
    );
  } finally {
    dbus?.close();
  }
  logger.write(
    "info [Wayland] Cleaned up leftover KWin overlay rule from a previous Wayland run",
  );
  return true;
}
