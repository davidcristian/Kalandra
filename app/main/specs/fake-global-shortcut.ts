import { isModKey, KeyToElectron } from "../../ipc/KeyToCode";

const ELECTRON_NAMES = new Set<string>(Object.values(KeyToElectron));

/**
 * Stands in for Electron's globalShortcut: keeps the registered accelerators. As Electron 44 does on Windows, it throws
 * for an unknown key name and for only modifier keys, and returns false for an accelerator that is registered already.
 */
export class FakeGlobalShortcut {
  readonly registered = new Map<string, () => void>();
  /** Accelerators another application has registered, for which register() returns false. */
  readonly taken = new Set<string>();
  /** Accelerators of known keys for which register() throws. */
  readonly failing = new Set<string>();

  register(accelerator: string, callback: () => void) {
    const names = accelerator.split("+");
    if (
      !names.every((name) => ELECTRON_NAMES.has(name)) ||
      names.every(isModKey) ||
      this.failing.has(accelerator)
    ) {
      throw new TypeError(
        `Error processing argument at index 0, conversion failure from ${accelerator}`,
      );
    }
    if (this.taken.has(accelerator) || this.registered.has(accelerator)) {
      return false;
    }
    this.registered.set(accelerator, callback);
    return true;
  }

  unregister(accelerator: string) {
    this.registered.delete(accelerator);
  }

  unregisterAll() {
    this.registered.clear();
  }
}

export const globalShortcut = new FakeGlobalShortcut();
