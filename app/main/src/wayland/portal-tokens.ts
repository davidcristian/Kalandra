import fs from "node:fs/promises";
import path from "node:path";
import { safeStorage } from "electron";
import type { Encryption } from "../account/key-store";
import type { Logger } from "../RemoteLogger";

/** Stored XDG portal restore tokens (machine-local, encrypted, never logged). */
export interface PortalTokens {
  remoteDesktop?: string;
}

/**
 * Reads and writes XDG portal restore tokens encrypted through Electron's `safeStorage` (KWallet on KDE).
 * Without system keyring encryption it stores nothing on disk so the session ends when Kalandra closes.
 */
export class PortalTokenStore {
  private readonly filePath: string;

  constructor(
    aptDataDir: string,
    private readonly logger?: Pick<Logger, "write">,
    private readonly encryption: Encryption = safeStorage,
  ) {
    this.filePath = path.join(aptDataDir, "wayland-portal.token");
  }

  async load(): Promise<PortalTokens> {
    if (!this.canEncrypt()) return {};
    let encrypted: Buffer;
    try {
      encrypted = await fs.readFile(this.filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.report("read", error);
      }
      return {};
    }
    try {
      const parsed: unknown = JSON.parse(
        this.encryption.decryptString(encrypted),
      );
      if (typeof parsed !== "object" || parsed === null) return {};
      const record = parsed as Record<string, unknown>;
      const tokens: PortalTokens = {};
      if (typeof record.remoteDesktop === "string") {
        tokens.remoteDesktop = record.remoteDesktop;
      }
      return tokens;
    } catch (error) {
      this.report("decrypt", error);
      return {};
    }
  }

  async save(tokens: PortalTokens): Promise<void> {
    if (!this.canEncrypt()) {
      this.logger?.write(
        "warn [Wayland] The system cannot encrypt portal tokens, so keyboard permission ends when Kalandra closes",
      );
      return;
    }
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = this.encryption.encryptString(JSON.stringify(tokens));
    try {
      await fs.writeFile(tmpPath, payload, { mode: 0o600 });
      await fs.chmod(tmpPath, 0o600);
      await fs.rename(tmpPath, this.filePath);
    } catch (error) {
      await fs.rm(tmpPath, { force: true });
      throw error;
    }
  }

  private canEncrypt(): boolean {
    // Linux without a keyring encrypts with a fixed password that is the same everywhere
    const backend = this.encryption.getSelectedStorageBackend?.();
    return this.encryption.isEncryptionAvailable() && backend !== "basic_text";
  }

  private report(what: string, error: unknown): void {
    this.logger?.write(
      `warn [Wayland] Cannot ${what} portal tokens: ${(error as Error).message}`,
    );
  }
}
