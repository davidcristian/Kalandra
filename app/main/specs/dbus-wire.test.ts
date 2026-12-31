import { describe, expect, it } from "vitest";
import {
  alignmentOf,
  dbusDict,
  dbusString,
  decodeMessage,
  encodeMessage,
  messageByteLength,
  MSG_METHOD_CALL,
  MSG_SIGNAL,
  splitSignature,
  variant,
} from "../src/wayland/dbus-wire";

describe("dbus-wire", () => {
  it("splits nested D-Bus signatures into top-level tokens", () => {
    expect(splitSignature("oa(sa{sv})sa{sv}")).toEqual([
      "o",
      "a(sa{sv})",
      "s",
      "a{sv}",
    ]);
    expect(splitSignature("ybnqiuxtdsogv")).toHaveLength(13);
    expect(() => splitSignature("(sa{sv}")).toThrow("Unclosed D-Bus type");
  });

  it("round-trips every scalar, array, struct and variant type", () => {
    const encoded = encodeMessage({
      type: MSG_METHOD_CALL,
      flags: 0,
      serial: 7,
      destination: "org.freedesktop.portal.Desktop",
      path: "/org/freedesktop/portal/desktop",
      iface: "org.freedesktop.portal.GlobalShortcuts",
      member: "BindShortcuts",
      signature: "ybnqiuxtdsoa(sa{sv})a{sv}",
      body: [
        255,
        true,
        -12,
        65000,
        -123456,
        987654,
        -9007199254740993n,
        18000000000000000n,
        3.25,
        "héllo",
        "/org/test/path",
        [
          [
            "kalandra-price",
            {
              description: variant("s", "Price check"),
              preferred_trigger: variant("s", "CTRL+d"),
            },
          ],
        ],
        {
          empty: variant("as", []),
          flag: variant("b", false),
        },
      ],
    });

    expect(messageByteLength(encoded.subarray(0, 10))).toBeNull();
    expect(
      messageByteLength(encoded.subarray(0, encoded.length - 1)),
    ).toBeNull();
    expect(messageByteLength(encoded)).toBe(encoded.length);

    const decoded = decodeMessage(encoded);
    expect(decoded.type).toBe(MSG_METHOD_CALL);
    expect(decoded.serial).toBe(7);
    expect(decoded.destination).toBe("org.freedesktop.portal.Desktop");
    expect(decoded.path).toBe("/org/freedesktop/portal/desktop");
    expect(decoded.iface).toBe("org.freedesktop.portal.GlobalShortcuts");
    expect(decoded.member).toBe("BindShortcuts");
    expect(decoded.body).toEqual([
      255,
      true,
      -12,
      65000,
      -123456,
      987654,
      -9007199254740993n,
      18000000000000000n,
      3.25,
      "héllo",
      "/org/test/path",
      [
        [
          "kalandra-price",
          {
            description: variant("s", "Price check"),
            preferred_trigger: variant("s", "CTRL+d"),
          },
        ],
      ],
      {
        empty: variant("as", []),
        flag: variant("b", false),
      },
    ]);
  });

  it("handles empty and typed arrays with 1, 2, 4 and 8-byte element alignments", () => {
    const encoded = encodeMessage({
      type: MSG_SIGNAL,
      flags: 0,
      serial: 2,
      path: "/p",
      iface: "org.test.Iface",
      member: "Empty",
      signature: "a{sv}uayauad",
      body: [{}, 42, [1, 2, 3], [10, 20], [1.5, 2.5]],
    });

    const decoded = decodeMessage(encoded);
    expect(decoded.body).toEqual([{}, 42, [1, 2, 3], [10, 20], [1.5, 2.5]]);
  });

  it("decodes UNIX file descriptor index ('h') fields as uint32", () => {
    expect(alignmentOf("h")).toBe(4);
    const encoded = encodeMessage({
      type: MSG_SIGNAL,
      flags: 0,
      serial: 3,
      path: "/p",
      iface: "org.test.Iface",
      member: "Fd",
      signature: "u",
      body: [7],
    });
    const sigIdx = encoded.indexOf(
      Buffer.from([0x08, 0x01, 0x67, 0x00, 0x01, 0x75, 0x00]),
    );
    expect(sigIdx).toBeGreaterThan(0);
    encoded[sigIdx + 5] = 0x68; // 'h'
    expect(decodeMessage(encoded).body).toEqual([7]);
  });

  it("rejects unsupported types, non-little-endian buffers and coerces non-matching helpers", () => {
    expect(alignmentOf("n")).toBe(2);
    expect(alignmentOf("q")).toBe(2);
    expect(() => alignmentOf("z")).toThrow('Unsupported D-Bus type "z"');
    expect(() =>
      encodeMessage({
        type: MSG_SIGNAL,
        flags: 0,
        serial: 1,
        signature: "z",
        body: [0],
      }),
    ).toThrow('Unsupported D-Bus write type "z"');
    const badEndian = Buffer.alloc(16);
    badEndian[0] = 0x42; // 'B'
    expect(() => messageByteLength(badEndian)).toThrow(
      "Only little-endian D-Bus is supported",
    );
    expect(() => decodeMessage(badEndian)).toThrow(
      "Only little-endian D-Bus is supported",
    );
    expect(dbusString(123)).toBe("");
    expect(dbusDict("not-a-dict")).toEqual({});
    expect(dbusDict([1, 2])).toEqual({});
  });
});
