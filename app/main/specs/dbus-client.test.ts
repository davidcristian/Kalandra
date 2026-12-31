import { describe, expect, it } from "vitest";
import {
  DbusClient,
  DbusError,
  sessionBusSocketPath,
} from "../src/wayland/dbus-client";
import { FLAG_NO_REPLY_EXPECTED } from "../src/wayland/dbus-types";
import {
  dbusString,
  encodeMessage,
  MSG_ERROR,
  MSG_METHOD_CALL,
  MSG_METHOD_RETURN,
  MSG_SIGNAL,
} from "../src/wayland/dbus-wire";
import { FakeDbusDaemon } from "./fake-dbus";

describe("sessionBusSocketPath", () => {
  it("parses unix path and abstract addresses and falls back to XDG_RUNTIME_DIR", () => {
    expect(
      sessionBusSocketPath({
        DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus",
      }),
    ).toBe("/run/user/1000/bus");
    expect(
      sessionBusSocketPath({
        DBUS_SESSION_BUS_ADDRESS:
          "tcp:host=127.0.0.1;unix:noequals,abstract=/tmp/dbus%20bus,guid=1",
      }),
    ).toBe("\0/tmp/dbus bus");
    expect(sessionBusSocketPath({ XDG_RUNTIME_DIR: "/run/user/1000" })).toBe(
      "/run/user/1000/bus",
    );
    expect(() => sessionBusSocketPath({})).toThrow(
      "No D-Bus session socket address found",
    );
  });
});

describe("DbusClient", () => {
  it("authenticates, resolves method calls, rejects D-Bus errors and delivers signals", async () => {
    const daemon = new FakeDbusDaemon(":1.77");
    daemon.handle("org.test.Echo", "Ping", (msg) => ({
      signature: "s",
      body: [`pong:${dbusString(msg.body[0])}`],
    }));
    daemon.handle("org.test.Echo", "Boom", () => ({
      errorName: "org.test.Failed",
      errorMessage: "broken",
    }));

    const client = await daemon.connectClient();
    expect(client.uniqueName).toBe(":1.77");

    expect(
      await client.call(
        "org.test.Echo",
        "/echo",
        "org.test.Echo",
        "Ping",
        "s",
        ["hi"],
      ),
    ).toEqual(["pong:hi"]);

    await expect(
      client.call("org.test.Echo", "/echo", "org.test.Echo", "Boom"),
    ).rejects.toThrow(DbusError);

    const received: string[] = [];
    const unsub = client.onSignal(
      "org.test.Echo",
      "Changed",
      (msg) => {
        received.push(dbusString(msg.body[0]));
      },
      "/echo",
    );
    await client.addMatch("type='signal',interface='org.test.Echo'");
    expect(daemon.matches).toEqual(["type='signal',interface='org.test.Echo'"]);

    const anyPath: string[] = [];
    const unsubAny = client.onSignal("org.test.Echo", "Changed", (msg) => {
      anyPath.push(dbusString(msg.body[0]));
    });
    daemon.emitSignal("/other", "org.test.Echo", "Changed", "s", ["ignored"]);
    daemon.emitSignal("/echo", "org.test.Echo", "Changed", "s", ["kept"]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(received).toEqual(["kept"]);
    expect(anyPath).toEqual(["ignored", "kept"]);
    unsubAny();

    // Fragmented incoming message split across two chunks
    const fragmented = encodeMessage({
      type: MSG_SIGNAL,
      flags: 0,
      serial: 99,
      path: "/echo",
      iface: "org.test.Echo",
      member: "Changed",
      signature: "s",
      body: ["split"],
    });
    daemon.clientStream.push(fragmented.subarray(0, 10));
    daemon.clientStream.push(fragmented.subarray(10));
    await new Promise((resolve) => setImmediate(resolve));
    expect(received).toEqual(["kept", "split"]);

    unsub();
    daemon.emitSignal("/echo", "org.test.Echo", "Changed", "s", ["after"]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(received).toEqual(["kept", "split"]);

    client.close();
    await expect(
      client.call("org.test.Echo", "/echo", "org.test.Echo", "Ping"),
    ).rejects.toThrow("D-Bus client is closed");
  });

  it("handles exported async methods, unknown methods and method exceptions", async () => {
    const daemon = new FakeDbusDaemon(":1.88");
    const client = await daemon.connectClient();

    expect(await client.requestName("io.github.davidcristian.kalandra")).toBe(
      1,
    );
    expect(daemon.ownedNames).toEqual(["io.github.davidcristian.kalandra"]);

    client.exportMethod("/obj", "org.test.Bridge", "Next", async (msg) => {
      await Promise.resolve();
      return { signature: "s", body: [`cmd:${dbusString(msg.body[0])}`] };
    });
    client.exportMethod("/obj", "org.test.Bridge", "Fail", () => {
      throw new Error("bad request");
    });
    client.exportMethod(
      "/obj",
      "org.test.Bridge",
      "FailString",
      // eslint-disable-next-line prefer-promise-reject-errors -- testing non-Error rejection handling
      async () => await Promise.reject("string failure"),
    );

    const ok = await daemon.callClient("/obj", "org.test.Bridge", "Next", "s", [
      "1",
    ]);
    expect(ok.type).toBe(MSG_METHOD_RETURN);
    expect(ok.body).toEqual(["cmd:1"]);

    const fail = await daemon.callClient("/obj", "org.test.Bridge", "Fail");
    expect(fail.type).toBe(MSG_ERROR);
    expect(fail.body).toEqual(["bad request"]);

    const failStr = await daemon.callClient(
      "/obj",
      "org.test.Bridge",
      "FailString",
    );
    expect(failStr.type).toBe(MSG_ERROR);
    expect(failStr.body).toEqual(["string failure"]);

    const missing = await daemon.callClient("/obj", "org.test.Bridge", "Nope");
    expect(missing.type).toBe(MSG_ERROR);
    expect(missing.errorName).toBe("org.freedesktop.DBus.Error.UnknownMethod");

    client.exportMethod("/obj", "org.test.Bridge", "Void", () => undefined);
    const voidReply = await daemon.callClient(
      "/obj",
      "org.test.Bridge",
      "Void",
    );
    expect(voidReply.type).toBe(MSG_METHOD_RETURN);
    expect(voidReply.body).toEqual([]);

    client.close();
    client.close();
  });

  it("rejects when authentication is refused or the stream closes or errors early", async () => {
    const daemon = new FakeDbusDaemon(":1.99", true);
    await expect(
      DbusClient.connect({ stream: daemon.clientStream, uid: 1000 }),
    ).rejects.toThrow("D-Bus authentication failed: REJECTED EXTERNAL");
    expect(daemon.clientStream.destroyed).toBe(true);

    const daemon2 = new FakeDbusDaemon(":1.100");
    const pendingAuth = DbusClient.connect({
      stream: daemon2.clientStream,
      uid: 1000,
    });
    daemon2.clientStream.destroy();
    await expect(pendingAuth).rejects.toThrow(
      "D-Bus closed during authentication",
    );

    const daemon3 = new FakeDbusDaemon(":1.102");
    const errAuth = DbusClient.connect({
      stream: daemon3.clientStream,
      uid: 1000,
    });
    daemon3.clientStream.destroy(new Error("socket reset"));
    await expect(errAuth).rejects.toThrow("socket reset");

    // Split auth response arriving in two chunks still authenticates
    const daemon4 = new FakeDbusDaemon(":1.103");
    const origPush = daemon4.clientStream.push.bind(daemon4.clientStream);
    let splitDone = false;
    daemon4.clientStream.push = (chunk: unknown) => {
      if (
        !splitDone &&
        Buffer.isBuffer(chunk) &&
        chunk.toString().startsWith("OK ")
      ) {
        splitDone = true;
        origPush(chunk.subarray(0, 4));
        return origPush(chunk.subarray(4));
      }
      return origPush(chunk);
    };
    const c4 = await DbusClient.connect({
      stream: daemon4.clientStream,
      uid: 1000,
    });
    expect(c4.uniqueName).toBe(":1.103");
    c4.close();
  });

  it("rejects pending calls when the stream drops or errors mid-flight", async () => {
    const daemon = new FakeDbusDaemon(":1.101");
    daemon.handle("org.test.Slow", "Hang", async () => {
      await new Promise(() => {});
      return {};
    });
    const client = await daemon.connectClient();
    const call = client.call("org.test.Slow", "/slow", "org.test.Slow", "Hang");
    daemon.clientStream.destroy(new Error("broken pipe"));
    await expect(call).rejects.toThrow("broken pipe");
  });

  it("handles malformed packets without throwing and skips replies for NO_REPLY_EXPECTED calls", async () => {
    const daemon = new FakeDbusDaemon(":1.104");
    const protocolErrors: string[] = [];
    const client = await DbusClient.connect({
      stream: daemon.clientStream,
      uid: 1000,
      onProtocolError: (err) => {
        protocolErrors.push(err.message);
      },
    });

    // Validly framed packet whose body fails decoding is dropped without crashing the connection
    const badBody = encodeMessage({
      type: MSG_SIGNAL,
      flags: 0,
      serial: 50,
      path: "/bad",
      iface: "org.test.Bad",
      member: "Broken",
      signature: "s",
      body: ["x"],
    });
    // Corrupt the signature byte 's' -> 'z' so framing succeeds while decodeMessage throws
    const badPacket = Buffer.from(badBody);
    const sigIdx = badPacket.indexOf(
      Buffer.from([0x08, 0x01, 0x67, 0x00, 0x01, 0x73, 0x00]),
    );
    expect(sigIdx).toBeGreaterThan(0);
    badPacket[sigIdx + 5] = 0x7a; // 'z'
    daemon.clientStream.push(badPacket);
    await new Promise((resolve) => setImmediate(resolve));
    expect(protocolErrors.length).toBe(1);
    expect(protocolErrors[0]).toContain('Unsupported D-Bus read type "z"');

    // NO_REPLY_EXPECTED calls invoke the handler without writing a reply packet
    let called = 0;
    client.exportMethod("/obj", "org.test.Bridge", "Notify", () => {
      called++;
      return undefined;
    });
    const origWrite = daemon.clientStream.write.bind(daemon.clientStream);
    let writtenAfter = 0;
    daemon.clientStream.write = ((...args: Parameters<typeof origWrite>) => {
      writtenAfter++;
      return origWrite(...args);
    }) as typeof origWrite;

    const noReplyPacket = encodeMessage({
      type: MSG_METHOD_CALL,
      flags: FLAG_NO_REPLY_EXPECTED,
      serial: 77,
      path: "/obj",
      iface: "org.test.Bridge",
      member: "Notify",
      body: [],
    });
    daemon.clientStream.push(noReplyPacket);
    await new Promise((resolve) => setImmediate(resolve));
    expect(called).toBe(1);
    expect(writtenAfter).toBe(0);

    // NO_REPLY_EXPECTED also suppresses error replies for unknown methods and throwing handlers
    client.exportMethod("/obj", "org.test.Bridge", "Boom", () => {
      throw new Error("silent fail");
    });
    daemon.clientStream.push(
      encodeMessage({
        type: MSG_METHOD_CALL,
        flags: FLAG_NO_REPLY_EXPECTED,
        serial: 78,
        path: "/obj",
        iface: "org.test.Bridge",
        member: "Missing",
        body: [],
      }),
    );
    daemon.clientStream.push(
      encodeMessage({
        type: MSG_METHOD_CALL,
        flags: FLAG_NO_REPLY_EXPECTED,
        serial: 79,
        path: "/obj",
        iface: "org.test.Bridge",
        member: "Boom",
        body: [],
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(writtenAfter).toBe(0);

    // Big-endian garbage header fails framing cleanly without throwing an uncaught error
    const bigEndian = Buffer.alloc(16);
    bigEndian[0] = "B".charCodeAt(0);
    daemon.clientStream.push(bigEndian);
    await new Promise((resolve) => setImmediate(resolve));
    expect(protocolErrors.at(-1)).toContain(
      "Only little-endian D-Bus is supported",
    );
  });

  it("filters signals by path, ignores stray replies, and rejects calls after close or stream error", async () => {
    const daemon = new FakeDbusDaemon(":1.44");
    const client = await daemon.connectClient();
    const seen: string[] = [];
    const unsub = client.onSignal(
      "org.test.Sig",
      "Ping",
      (msg) => seen.push(msg.path ?? ""),
      "/wanted",
    );
    daemon.emitSignal("/ignored", "org.test.Sig", "Ping");
    daemon.emitSignal("/wanted", "org.test.Sig", "Ping");
    await new Promise((resolve) => setImmediate(resolve));
    expect(seen).toEqual(["/wanted"]);
    unsub();

    // Stray replies without a matching pending serial or without replySerial are ignored
    daemon.clientStream.push(
      encodeMessage({
        type: MSG_METHOD_RETURN,
        flags: 0,
        serial: 90,
        replySerial: 99999,
        body: [],
      }),
    );
    daemon.clientStream.push(
      encodeMessage({
        type: MSG_METHOD_RETURN,
        flags: 0,
        serial: 91,
        body: [],
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));

    // Stream error rejects pending calls
    daemon.handle(
      "org.test.Slow",
      "Wait",
      async () => await new Promise(() => undefined),
    );
    const pendingErr = client.call(
      "org.test.Slow",
      "/slow",
      "org.test.Slow",
      "Wait",
    );
    daemon.clientStream.emit("error", new Error("socket reset"));
    await expect(pendingErr).rejects.toThrow("socket reset");

    // Calling after close throws and closing twice is a no-op
    client.close();
    client.close();
    await expect(
      client.call("org.test.Slow", "/slow", "org.test.Slow", "Wait"),
    ).rejects.toThrow("D-Bus client is closed");
  });
});
