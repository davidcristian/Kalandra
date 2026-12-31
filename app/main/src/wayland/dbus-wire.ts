/** D-Bus binary wire protocol marshalling, unmarshalling and message framing. */

import {
  alignmentOf,
  type DbusDict,
  type DbusMessage,
  dbusString,
  type DbusValue,
  type DbusVariant,
  HDR_DESTINATION,
  HDR_ERROR_NAME,
  HDR_INTERFACE,
  HDR_MEMBER,
  HDR_PATH,
  HDR_REPLY_SERIAL,
  HDR_SENDER,
  HDR_SIGNATURE,
  splitSignature,
  variant,
} from "./dbus-types";

export * from "./dbus-types";

class Writer {
  private chunks: Buffer[] = [];
  length = 0;

  align(boundary: number) {
    const rem = this.length % boundary;
    if (rem !== 0) this.push(Buffer.alloc(boundary - rem));
  }

  push(buf: Buffer) {
    this.chunks.push(buf);
    this.length += buf.length;
  }

  u8(v: number) {
    this.push(Buffer.from([v & 0xff]));
  }

  u32(v: number) {
    this.align(4);
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(v >>> 0, 0);
    this.push(b);
  }

  writeType(type: string, value: DbusValue) {
    const ch = type[0];
    if (ch === "y") {
      this.u8(Number(value));
    } else if (ch === "b") {
      this.u32(value ? 1 : 0);
    } else if (ch === "n" || ch === "q") {
      this.align(2);
      const b = Buffer.allocUnsafe(2);
      if (ch === "n") b.writeInt16LE(Number(value), 0);
      else b.writeUInt16LE(Number(value), 0);
      this.push(b);
    } else if (ch === "i") {
      this.align(4);
      const b = Buffer.allocUnsafe(4);
      b.writeInt32LE(Number(value) | 0, 0);
      this.push(b);
    } else if (ch === "u") {
      this.u32(Number(value));
    } else if (ch === "x" || ch === "t") {
      this.align(8);
      const b = Buffer.allocUnsafe(8);
      const big = typeof value === "bigint" ? value : BigInt(Number(value));
      if (ch === "x") b.writeBigInt64LE(big, 0);
      else b.writeBigUInt64LE(big, 0);
      this.push(b);
    } else if (ch === "d") {
      this.align(8);
      const b = Buffer.allocUnsafe(8);
      b.writeDoubleLE(Number(value), 0);
      this.push(b);
    } else if (ch === "s" || ch === "o") {
      const bytes = Buffer.from(dbusString(value), "utf8");
      this.u32(bytes.length);
      this.push(bytes);
      this.u8(0);
    } else if (ch === "g") {
      const bytes = Buffer.from(dbusString(value), "ascii");
      this.u8(bytes.length);
      this.push(bytes);
      this.u8(0);
    } else if (ch === "v") {
      const item = value as DbusVariant;
      this.writeType("g", item.signature);
      this.writeType(item.signature, item.value);
    } else if (ch === "a") {
      this.writeArray(type.slice(1), value);
    } else if (ch === "(" || ch === "{") {
      this.align(8);
      const fields = splitSignature(type.slice(1, -1));
      const items = value as readonly DbusValue[];
      for (let i = 0; i < fields.length; i++) {
        this.writeType(fields[i], items[i]);
      }
    } else {
      throw new Error(`Unsupported D-Bus write type "${type}"`);
    }
  }

  private writeArray(elemType: string, value: DbusValue) {
    const items: readonly DbusValue[] =
      elemType[0] === "{" && !Array.isArray(value)
        ? Object.entries(value as DbusDict)
        : (value as readonly DbusValue[]);
    this.align(4);
    const lenBuf = Buffer.alloc(4);
    this.push(lenBuf);
    this.align(alignmentOf(elemType));
    const start = this.length;
    for (const item of items) this.writeType(elemType, item);
    lenBuf.writeUInt32LE((this.length - start) >>> 0, 0);
  }

  toBuffer(): Buffer {
    return Buffer.concat(this.chunks, this.length);
  }
}

class Reader {
  offset = 0;

  constructor(private readonly buf: Buffer) {}

  align(boundary: number) {
    const rem = this.offset % boundary;
    if (rem !== 0) this.offset += boundary - rem;
  }

  u32(): number {
    this.align(4);
    const v = this.buf.readUInt32LE(this.offset);
    this.offset += 4;
    return v;
  }

  readType(type: string): DbusValue {
    const ch = type[0];
    if (ch === "y") return this.buf.readUInt8(this.offset++);
    if (ch === "b") return this.u32() !== 0;
    if (ch === "n" || ch === "q") {
      this.align(2);
      const v =
        ch === "n"
          ? this.buf.readInt16LE(this.offset)
          : this.buf.readUInt16LE(this.offset);
      this.offset += 2;
      return v;
    }
    if (ch === "i") {
      this.align(4);
      const v = this.buf.readInt32LE(this.offset);
      this.offset += 4;
      return v;
    }
    if (ch === "u" || ch === "h") return this.u32();
    if (ch === "x" || ch === "t") {
      this.align(8);
      const v =
        ch === "x"
          ? this.buf.readBigInt64LE(this.offset)
          : this.buf.readBigUInt64LE(this.offset);
      this.offset += 8;
      return v;
    }
    if (ch === "d") {
      this.align(8);
      const v = this.buf.readDoubleLE(this.offset);
      this.offset += 8;
      return v;
    }
    if (ch === "s" || ch === "o") {
      const len = this.u32();
      const s = this.buf.toString("utf8", this.offset, this.offset + len);
      this.offset += len + 1;
      return s;
    }
    if (ch === "g") {
      const len = this.buf.readUInt8(this.offset++);
      const s = this.buf.toString("ascii", this.offset, this.offset + len);
      this.offset += len + 1;
      return s;
    }
    if (ch === "v") {
      const sig = dbusString(this.readType("g"));
      return variant(sig, this.readType(sig));
    }
    if (ch === "a") return this.readArray(type.slice(1));
    if (ch === "(" || ch === "{") {
      this.align(8);
      return splitSignature(type.slice(1, -1)).map((f) => this.readType(f));
    }
    throw new Error(`Unsupported D-Bus read type "${type}"`);
  }

  private readArray(elemType: string): DbusValue {
    const byteLen = this.u32();
    this.align(alignmentOf(elemType));
    const end = this.offset + byteLen;
    if (elemType[0] === "{" && elemType[1] === "s") {
      const out: Record<string, DbusValue> = {};
      while (this.offset < end) {
        const [k, v] = this.readType(elemType) as [string, DbusValue];
        out[k] = v;
      }
      return out;
    }
    const items: DbusValue[] = [];
    while (this.offset < end) items.push(this.readType(elemType));
    return items;
  }
}

/** Encodes a complete D-Bus message into its little-endian wire buffer. */
export function encodeMessage(msg: DbusMessage): Buffer {
  const bodyWriter = new Writer();
  if (msg.signature) {
    const types = splitSignature(msg.signature);
    for (let i = 0; i < types.length; i++) {
      bodyWriter.writeType(types[i], msg.body[i]);
    }
  }
  const bodyBuf = bodyWriter.toBuffer();

  const headers: Array<[number, DbusVariant]> = [];
  if (msg.path !== undefined) headers.push([HDR_PATH, variant("o", msg.path)]);
  if (msg.iface !== undefined)
    headers.push([HDR_INTERFACE, variant("s", msg.iface)]);
  if (msg.member !== undefined)
    headers.push([HDR_MEMBER, variant("s", msg.member)]);
  if (msg.errorName !== undefined)
    headers.push([HDR_ERROR_NAME, variant("s", msg.errorName)]);
  if (msg.replySerial !== undefined)
    headers.push([HDR_REPLY_SERIAL, variant("u", msg.replySerial)]);
  if (msg.destination !== undefined)
    headers.push([HDR_DESTINATION, variant("s", msg.destination)]);
  if (msg.signature) headers.push([HDR_SIGNATURE, variant("g", msg.signature)]);

  const w = new Writer();
  w.u8(0x6c); // 'l' little-endian
  w.u8(msg.type);
  w.u8(msg.flags);
  w.u8(1); // protocol version
  w.u32(bodyBuf.length);
  w.u32(msg.serial);
  w.writeType("a(yv)", headers);
  w.align(8);
  w.push(bodyBuf);
  return w.toBuffer();
}

/** Returns the byte length of the next complete D-Bus message in `buf`, or null when incomplete. */
export function messageByteLength(buf: Buffer): number | null {
  if (buf.length < 16) return null;
  if (buf[0] !== 0x6c) throw new Error("Only little-endian D-Bus is supported");
  const bodyLen = buf.readUInt32LE(4);
  const fieldsLen = buf.readUInt32LE(12);
  const headerEnd = 16 + fieldsLen;
  const bodyStart = headerEnd + ((8 - (headerEnd % 8)) % 8);
  const total = bodyStart + bodyLen;
  return buf.length >= total ? total : null;
}

/** Decodes one complete D-Bus message from `buf`. */
export function decodeMessage(buf: Buffer): DbusMessage {
  if (buf[0] !== 0x6c) throw new Error("Only little-endian D-Bus is supported");
  const r = new Reader(buf);
  const type = buf[1];
  const flags = buf[2];
  const bodyLen = buf.readUInt32LE(4);
  const serial = buf.readUInt32LE(8);
  r.offset = 12;
  const fields = r.readType("a(yv)") as Array<[number, DbusVariant]>;
  r.align(8);

  const msg: DbusMessage = { type, flags, serial, body: [] };
  for (const [code, { value }] of fields) {
    if (code === HDR_PATH) msg.path = dbusString(value);
    else if (code === HDR_INTERFACE) msg.iface = dbusString(value);
    else if (code === HDR_MEMBER) msg.member = dbusString(value);
    else if (code === HDR_ERROR_NAME) msg.errorName = dbusString(value);
    else if (code === HDR_REPLY_SERIAL) msg.replySerial = Number(value);
    else if (code === HDR_DESTINATION) msg.destination = dbusString(value);
    else if (code === HDR_SENDER) msg.sender = dbusString(value);
    else if (code === HDR_SIGNATURE) msg.signature = dbusString(value);
  }
  if (bodyLen > 0 && msg.signature) {
    msg.body = splitSignature(msg.signature).map((t) => r.readType(t));
  }
  return msg;
}
