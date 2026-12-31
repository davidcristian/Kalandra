import net from "node:net";
import type { Duplex } from "node:stream";
import { authenticateDbus, sessionBusSocketPath } from "./dbus-auth";
import { FLAG_NO_REPLY_EXPECTED } from "./dbus-types";
import {
  type DbusMessage,
  dbusString,
  type DbusValue,
  decodeMessage,
  encodeMessage,
  messageByteLength,
  MSG_ERROR,
  MSG_METHOD_CALL,
  MSG_METHOD_RETURN,
  MSG_SIGNAL,
} from "./dbus-wire";

export { sessionBusSocketPath } from "./dbus-auth";

const DBUS_DEST = "org.freedesktop.DBus";
const DBUS_PATH = "/org/freedesktop/DBus";
const DBUS_IFACE = "org.freedesktop.DBus";

export class DbusError extends Error {
  constructor(
    public readonly errorName: string,
    message: string,
  ) {
    super(`${errorName}: ${message}`);
    this.name = "DbusError";
  }
}

export interface MethodReply {
  signature: string;
  body: DbusValue[];
}

export type MethodHandler = (
  msg: DbusMessage,
) => Promise<MethodReply | undefined> | MethodReply | undefined;

export interface DbusConnectOptions {
  stream?: Duplex;
  env?: Readonly<Record<string, string | undefined>>;
  uid?: number;
  onProtocolError?: (error: Error) => void;
}

export type SignalHandler = (msg: DbusMessage) => void;

interface PendingCall {
  resolve: (body: DbusValue[]) => void;
  reject: (error: Error) => void;
}

interface SignalSub {
  iface: string;
  member: string;
  path?: string;
  handler: SignalHandler;
}

/**
 * Minimal session D-Bus client over Node's UNIX socket stream. Supports method calls, signal subscriptions and
 * async exported methods for KWin `callDBus` callbacks.
 */
export class DbusClient {
  private serial = 1;
  private rxBuf: Buffer = Buffer.alloc(0);
  private readonly pending = new Map<number, PendingCall>();
  private readonly signals = new Set<SignalSub>();
  private readonly methods = new Map<string, MethodHandler>();
  private closed = false;

  private constructor(
    private readonly stream: Duplex,
    public readonly uniqueName: string,
    private readonly onProtocolError?: (error: Error) => void,
  ) {
    stream.on("data", (chunk: Buffer) => {
      this.onData(chunk);
    });
    stream.on("close", () => {
      this.failAll(new Error("D-Bus connection closed"));
    });
    stream.on("error", (err: Error) => {
      this.failAll(err);
    });
  }

  /** Connects to the session D-Bus, performs EXTERNAL SASL auth and calls `Hello`. */
  static async connect(options: DbusConnectOptions = {}): Promise<DbusClient> {
    const stream =
      options.stream ?? net.createConnection(sessionBusSocketPath(options.env));
    const uid = options.uid ?? process.getuid?.() ?? 0;
    try {
      const leftover = await authenticateDbus(stream, uid);
      const client = new DbusClient(stream, "", options.onProtocolError);
      if (leftover.length > 0) client.onData(leftover);
      const [name] = await client.callBus("Hello");
      (client as { uniqueName: string }).uniqueName = dbusString(name);
      return client;
    } catch (error) {
      stream.destroy();
      throw error;
    }
  }

  async call(
    destination: string,
    path: string,
    iface: string,
    member: string,
    signature = "",
    body: DbusValue[] = [],
  ): Promise<DbusValue[]> {
    if (this.closed) throw new Error("D-Bus client is closed");
    const serial = this.serial++;
    const packet = encodeMessage({
      type: MSG_METHOD_CALL,
      flags: 0,
      serial,
      destination,
      path,
      iface,
      member,
      signature: signature || undefined,
      body,
    });
    return await new Promise<DbusValue[]>((resolve, reject) => {
      this.pending.set(serial, { resolve, reject });
      this.stream.write(packet);
    });
  }

  private async callBus(
    member: string,
    sig = "",
    body: DbusValue[] = [],
  ): Promise<DbusValue[]> {
    return await this.call(DBUS_DEST, DBUS_PATH, DBUS_IFACE, member, sig, body);
  }

  async addMatch(rule: string): Promise<void> {
    await this.callBus("AddMatch", "s", [rule]);
  }

  async requestName(name: string): Promise<number> {
    const [code] = await this.callBus("RequestName", "su", [name, 0]);
    return Number(code);
  }

  onSignal(
    iface: string,
    member: string,
    handler: SignalHandler,
    path?: string,
  ): () => void {
    const sub: SignalSub = { iface, member, path, handler };
    this.signals.add(sub);
    return () => {
      this.signals.delete(sub);
    };
  }

  exportMethod(
    path: string,
    iface: string,
    member: string,
    handler: MethodHandler,
  ): void {
    this.methods.set(`${path}\0${iface}\0${member}`, handler);
  }

  close(): void {
    if (this.closed) return;
    this.failAll(new Error("D-Bus client closed"));
    this.stream.end();
    this.stream.destroy();
  }

  private onData(chunk: Buffer) {
    this.rxBuf =
      this.rxBuf.length === 0 ? chunk : Buffer.concat([this.rxBuf, chunk]);
    while (this.rxBuf.length > 0) {
      let len: number | null;
      try {
        len = messageByteLength(this.rxBuf);
      } catch (error) {
        const err = toError(error);
        this.onProtocolError?.(err);
        this.rxBuf = Buffer.alloc(0);
        this.failAll(err);
        this.stream.destroy();
        return;
      }
      if (len === null) return;
      const packet = this.rxBuf.subarray(0, len);
      this.rxBuf = this.rxBuf.subarray(len);
      try {
        this.dispatch(decodeMessage(packet));
      } catch (error) {
        this.onProtocolError?.(toError(error));
      }
    }
  }

  private dispatch(msg: DbusMessage) {
    if (msg.type === MSG_METHOD_RETURN || msg.type === MSG_ERROR) {
      if (msg.replySerial === undefined) return;
      const entry = this.pending.get(msg.replySerial);
      if (!entry) return;
      this.pending.delete(msg.replySerial);
      if (msg.type === MSG_METHOD_RETURN) {
        entry.resolve(msg.body);
      } else {
        entry.reject(
          new DbusError(
            msg.errorName ?? "org.freedesktop.DBus.Error",
            dbusString(msg.body[0]),
          ),
        );
      }
    } else if (msg.type === MSG_SIGNAL) {
      for (const sub of [...this.signals]) {
        if (
          sub.iface === msg.iface &&
          sub.member === msg.member &&
          (sub.path === undefined || sub.path === msg.path)
        ) {
          sub.handler(msg);
        }
      }
    } else if (msg.type === MSG_METHOD_CALL) {
      void this.handleMethodCall(msg);
    }
  }

  private async handleMethodCall(msg: DbusMessage): Promise<void> {
    const noReply = (msg.flags & FLAG_NO_REPLY_EXPECTED) !== 0;
    const key = `${msg.path}\0${msg.iface}\0${msg.member}`;
    const handler = this.methods.get(key);
    if (!handler) {
      if (!noReply) {
        const text = `Unknown method ${msg.iface}.${msg.member}`;
        this.sendError(msg, "org.freedesktop.DBus.Error.UnknownMethod", text);
      }
      return;
    }
    try {
      const reply = await handler(msg);
      if (noReply) return;
      this.sendReply({
        type: MSG_METHOD_RETURN,
        flags: 0,
        serial: this.serial++,
        replySerial: msg.serial,
        destination: msg.sender,
        signature: reply?.signature || undefined,
        body: reply?.body ?? [],
      });
    } catch (error) {
      if (noReply) return;
      const text = error instanceof Error ? error.message : String(error);
      this.sendError(msg, "org.freedesktop.DBus.Error.Failed", text);
    }
  }

  private sendError(msg: DbusMessage, errorName: string, text: string) {
    this.sendReply({
      type: MSG_ERROR,
      flags: 0,
      serial: this.serial++,
      replySerial: msg.serial,
      destination: msg.sender,
      errorName,
      signature: "s",
      body: [text],
    });
  }

  private sendReply(msg: DbusMessage) {
    if (!this.closed) this.stream.write(encodeMessage(msg));
  }

  private failAll(error: Error) {
    this.closed = true;
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
