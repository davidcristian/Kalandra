import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type Encryption, KeyStore } from "../src/account/key-store";
import { Logger } from "../src/RemoteLogger";
import { FakeServer } from "./fake-server";

vi.mock("electron", () => ({
  app: { getPath: () => os.tmpdir() },
  safeStorage: {},
}));

let folder = "";
let file = "";
let logger: Logger;
let backend: string;
let isAvailable: boolean;

/** Stands in for the encryption of the system: it writes each byte the other way round. */
const flip = (bytes: Buffer) => Buffer.from(bytes.map((byte) => byte ^ 255));
const encryption: Encryption = {
  isEncryptionAvailable: () => isAvailable,
  encryptString: (text) => flip(Buffer.from(`ok${text}`)),
  decryptString: (bytes) => {
    const text = flip(bytes).toString();
    if (!text.startsWith("ok")) throw new Error("not encrypted here");
    return text.slice(2);
  },
  getSelectedStorageBackend: () => backend,
};

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "kalandra-key-"));
  file = path.join(folder, "apt-data", "account.key");
  logger = new Logger(new FakeServer());
  [backend, isAvailable] = ["gnome_libsecret", true];
});
afterEach(() => {
  fs.rmSync(folder, { recursive: true });
});

const store = (changes: Partial<Encryption> = {}) =>
  new KeyStore(logger, { ...encryption, ...changes }, file);

it("keeps a key encrypted, until it is removed", async () => {
  expect(await store().load()).toBeNull();
  await store().save("sample-key");
  expect(fs.readFileSync(file, "latin1")).not.toContain("sample-key");
  expect(await store().load()).toBe("sample-key");
  await store().remove();
  await store().remove();
  expect(await store().load()).toBeNull();
  expect(logger.history).toBe("");
});

it("stores nothing when the system cannot encrypt it", async () => {
  isAvailable = false;
  await store().save("sample-key");
  [backend, isAvailable] = ["basic_text", true];
  await store().save("sample-key");
  expect(fs.existsSync(file)).toBe(false);
  expect(logger.history.match(/cannot encrypt the key/g)).toHaveLength(2);
  // Only Linux has several places for the key of the system
  await store({ getSelectedStorageBackend: undefined }).save("sample-key");
  expect(await store().load()).toBe("sample-key");
});

it.each(["", "two\nlines", "with space", "k".repeat(201)])(
  "has no key when the file holds %j, which has not the form of one",
  async (text) => {
    await store().save(text);
    expect(await store().load()).toBeNull();
    expect(logger.history).toContain(
      "error [Account] Cannot use the key of the account: the file does not hold a key",
    );
    expect(logger.history).not.toContain("lines");
  },
);

it("has no key when the file cannot be read or is of another computer", async () => {
  fs.mkdirSync(file, { recursive: true });
  expect(await store().load()).toBeNull();
  await store().save("sample-key");
  fs.rmdirSync(file);
  fs.writeFileSync(file, "from another computer");
  expect(await store().load()).toBeNull();
  expect(logger.history).toMatch(
    /Cannot read the key[\s\S]*Cannot store the key[\s\S]*Cannot decrypt the key of the account: not encrypted here/,
  );
  expect(logger.history).not.toContain("sample-key");
});
