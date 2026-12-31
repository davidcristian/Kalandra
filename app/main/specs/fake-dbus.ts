import { Duplex } from "node:stream";
import { DbusClient } from "../src/wayland/dbus-client";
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
} from "../src/wayland/dbus-wire";

export interface FakeDbusReply {
  signature?: string;
  body?: DbusValue[];
  errorName?: string;
  errorMessage?: string;
}

export type FakeDbusHandler = (
  msg: DbusMessage,
) => Promise<FakeDbusReply> | FakeDbusReply;

/** Creates a pair of connected in-memory Duplex streams. */
function streamPair(): [Duplex, Duplex] {
  const a = new Duplex({
    read() {},
    write(chunk, _enc, cb) {
      b.push(chunk);
      cb();
    },
    final(cb) {
      b.push(null);
      cb();
    },
  });
  const b = new Duplex({
    read() {},
    write(chunk, _enc, cb) {
      a.push(chunk);
      cb();
    },
    final(cb) {
      a.push(null);
      cb();
    },
  });
  return [a, b];
}

/**
 * In-memory D-Bus daemon that speaks real SASL EXTERNAL auth and D-Bus wire framing, used to test `DbusClient`,
 * XDG portals and the KWin overlay host without a live session bus.
 */
export class FakeDbusDaemon {
  readonly clientStream: Duplex;
  private readonly serverStream: Duplex;
  private rxBuf = Buffer.alloc(0);
  private authPhase: "auth" | "begin" | "ready" = "auth";
  private serial = 1;
  readonly matches: string[] = [];
  readonly ownedNames: string[] = [];
  readonly receivedReplies = new Map<number, DbusMessage>();
  private readonly replyWaiters = new Map<number, (msg: DbusMessage) => void>();
  private readonly handlers = new Map<string, FakeDbusHandler>();

  constructor(
    readonly uniqueName = ":1.42",
    private readonly rejectAuth = false,
  ) {
    const [client, server] = streamPair();
    this.clientStream = client;
    this.serverStream = server;
    server.on("data", (chunk: Buffer) => {
      this.onData(chunk);
    });
  }

  async connectClient(): Promise<DbusClient> {
    return await DbusClient.connect({ stream: this.clientStream, uid: 1000 });
  }

  handle(iface: string, member: string, fn: FakeDbusHandler): void {
    this.handlers.set(`${iface}.${member}`, fn);
  }

  emitSignal(
    path: string,
    iface: string,
    member: string,
    signature = "",
    body: DbusValue[] = [],
  ): void {
    this.send({
      type: MSG_SIGNAL,
      flags: 0,
      serial: this.serial++,
      path,
      iface,
      member,
      signature: signature || undefined,
      body,
    });
  }

  async callClient(
    path: string,
    iface: string,
    member: string,
    signature = "",
    body: DbusValue[] = [],
  ): Promise<DbusMessage> {
    const serial = this.serial++;
    const promise = new Promise<DbusMessage>((resolve) => {
      this.replyWaiters.set(serial, resolve);
    });
    this.send({
      type: MSG_METHOD_CALL,
      flags: 0,
      serial,
      sender: ":1.99",
      destination: this.uniqueName,
      path,
      iface,
      member,
      signature: signature || undefined,
      body,
    });
    return await promise;
  }

  private send(msg: DbusMessage) {
    this.serverStream.write(encodeMessage(msg));
  }

  private onData(chunk: Buffer) {
    this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
    if (this.authPhase === "auth") {
      if (this.rxBuf.length > 0 && this.rxBuf[0] === 0) {
        this.rxBuf = this.rxBuf.subarray(1);
      }
      const crlf = this.rxBuf.indexOf("\r\n");
      if (crlf === -1) return;
      this.rxBuf = this.rxBuf.subarray(crlf + 2);
      if (this.rejectAuth) {
        this.serverStream.write("REJECTED EXTERNAL\r\n");
        return;
      }
      this.authPhase = "begin";
      this.serverStream.write("OK deadbeef\r\n");
    }
    if (this.authPhase === "begin") {
      const crlf = this.rxBuf.indexOf("\r\n");
      if (crlf === -1) return;
      const line = this.rxBuf.subarray(0, crlf).toString("ascii");
      this.rxBuf = this.rxBuf.subarray(crlf + 2);
      if (line === "BEGIN") this.authPhase = "ready";
    }
    if (this.authPhase !== "ready") return;

    while (true) {
      const len = messageByteLength(this.rxBuf);
      if (len === null) break;
      const packet = this.rxBuf.subarray(0, len);
      this.rxBuf = this.rxBuf.subarray(len);
      void this.onMessage(decodeMessage(packet));
    }
  }

  private async onMessage(msg: DbusMessage) {
    if (
      (msg.type === MSG_METHOD_RETURN || msg.type === MSG_ERROR) &&
      msg.replySerial !== undefined
    ) {
      this.receivedReplies.set(msg.replySerial, msg);
      const waiter = this.replyWaiters.get(msg.replySerial);
      if (waiter) {
        this.replyWaiters.delete(msg.replySerial);
        waiter(msg);
      }
      return;
    }
    if (msg.type !== MSG_METHOD_CALL) return;

    if (msg.iface === "org.freedesktop.DBus") {
      if (msg.member === "Hello") {
        this.replyOk(msg.serial, "s", [this.uniqueName]);
        return;
      }
      if (msg.member === "AddMatch") {
        this.matches.push(dbusString(msg.body[0]));
        this.replyOk(msg.serial);
        return;
      }
      if (msg.member === "RequestName") {
        this.ownedNames.push(dbusString(msg.body[0]));
        this.replyOk(msg.serial, "u", [1]);
        return;
      }
    }

    const handler = this.handlers.get(`${msg.iface}.${msg.member}`);
    if (!handler) {
      this.replyErr(
        msg.serial,
        "org.freedesktop.DBus.Error.UnknownMethod",
        `No handler for ${msg.iface}.${msg.member}`,
      );
      return;
    }
    const res = await handler(msg);
    if (res.errorName) {
      this.replyErr(msg.serial, res.errorName, res.errorMessage ?? "");
    } else {
      this.replyOk(msg.serial, res.signature, res.body);
    }
  }

  private replyOk(replySerial: number, signature = "", body: DbusValue[] = []) {
    this.send({
      type: MSG_METHOD_RETURN,
      flags: 0,
      serial: this.serial++,
      replySerial,
      signature: signature || undefined,
      body,
    });
  }

  private replyErr(replySerial: number, errorName: string, message: string) {
    this.send({
      type: MSG_ERROR,
      flags: 0,
      serial: this.serial++,
      replySerial,
      errorName,
      signature: "s",
      body: [message],
    });
  }
}
