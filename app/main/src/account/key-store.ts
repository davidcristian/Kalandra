import fs from "fs/promises";
import path from "path";
import { app, safeStorage } from "electron";
import type { Logger } from "../RemoteLogger";
import { isKey } from "./website";

/** The part of Electron's safeStorage that encrypts with a key of the system. */
export type Encryption = Pick<
  typeof safeStorage,
  "isEncryptionAvailable" | "encryptString" | "decryptString"
> & { getSelectedStorageBackend?: () => string };

/** Returns the file with the encrypted key. A dev run has its own, since it uses another website. */
function keyFile(): string {
  const name = process.env.VITE_DEV_SERVER_URL ? "account.dev" : "account";
  return path.join(app.getPath("userData"), "apt-data", `${name}.key`);
}

/** Keeps the key of the user's account, encrypted by the system. The page, the config and the log never get it. */
export class KeyStore {
  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly encryption: Encryption = safeStorage,
    private readonly file = keyFile(),
  ) {}

  /** Returns the stored key, or null without one or when it cannot be read. */
  async load(): Promise<string | null> {
    let encrypted: Buffer;
    try {
      encrypted = await fs.readFile(this.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.report("read", error);
      }
      return null;
    }
    let key: string;
    try {
      key = this.encryption.decryptString(encrypted);
    } catch (error) {
      this.report("decrypt", error);
      return null;
    }
    if (isKey(key)) return key;
    // Its text is not logged: an edited file can still hold most of a key
    this.report("use", new Error("the file does not hold a key"));
    return null;
  }

  /** Stores the key. Without encryption by the system it stores nothing, so the sign-in ends with the app. */
  async save(key: string): Promise<void> {
    if (!this.canEncrypt()) {
      this.logger.write(
        "warn [Account] The system cannot encrypt the key of the account, so the sign-in ends when Kalandra closes",
      );
      return;
    }
    try {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(this.file, this.encryption.encryptString(key));
    } catch (error) {
      this.report("store", error);
    }
  }

  async remove(): Promise<void> {
    await fs.rm(this.file, { force: true }).catch((error: unknown) => {
      this.report("delete", error);
    });
  }

  private canEncrypt(): boolean {
    // Linux without a keyring encrypts with a password that is the same everywhere
    const backend = this.encryption.getSelectedStorageBackend?.();
    return this.encryption.isEncryptionAvailable() && backend !== "basic_text";
  }

  private report(what: string, error: unknown): void {
    this.logger.write(
      `error [Account] Cannot ${what} the key of the account: ${(error as Error).message}`,
    );
  }
}
