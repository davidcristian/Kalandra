/** Builds the config that the app saved in any earlier version, from the ones in saved-configs/. */

import fs from "node:fs";
import path from "node:path";
import { vi } from "vitest";
import type { Config } from "@/web/Config";

// The test setup replaces the config module, and these configs need its real steps
export const realConfig =
  await vi.importActual<typeof import("@/web/Config")>("@/web/Config");

export const CURRENT = realConfig.defaultConfig().configVersion;

/** The version of each file in saved-configs/. */
const FILES = [36, 32, 28, 25, 16, 2];

/** The oldest version that the steps upgrade. */
export const OLDEST = FILES[FILES.length - 1];

export const copyOf = (config: Config): Config =>
  JSON.parse(JSON.stringify(config));

/** Returns what the steps alone make of a saved config, without what the page does to it before them. */
export const upgradedCopy = (config: Config): Config =>
  copyOf(realConfig.upgradeConfig(copyOf(config)));

/** Returns a config of this version: the file of the last version up to it, upgraded by the steps in between. */
export function configOfVersion(version: number): Config {
  const from = FILES.find((file) => file <= version) ?? version;
  const file = path.resolve(__dirname, `../saved-configs/version-${from}.json`);
  const config: Config = JSON.parse(fs.readFileSync(file, "utf8"));
  runStepsUntil(config, version);
  return copyOf(config);
}

/** Runs the steps up to this version. A step first compares the version, so one of Infinity skips the later steps. */
function runStepsUntil(config: Config, version: number) {
  let stored = config.configVersion;
  const property = { configurable: true, enumerable: true };
  Object.defineProperty(config, "configVersion", {
    ...property,
    get: () => (stored >= version ? Infinity : stored),
    set: (value: number) => {
      stored = value;
    },
  });
  realConfig.upgradeConfig(config);
  Object.defineProperty(config, "configVersion", {
    ...property,
    writable: true,
    value: stored,
  });
}
