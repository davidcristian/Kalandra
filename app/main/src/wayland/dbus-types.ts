/** D-Bus wire protocol constants, value types and signature helpers. */

export const MSG_METHOD_CALL = 1;
export const MSG_METHOD_RETURN = 2;
export const MSG_ERROR = 3;
export const MSG_SIGNAL = 4;

export const FLAG_NO_REPLY_EXPECTED = 0x01;

export const HDR_PATH = 1;
export const HDR_INTERFACE = 2;
export const HDR_MEMBER = 3;
export const HDR_ERROR_NAME = 4;
export const HDR_REPLY_SERIAL = 5;
export const HDR_DESTINATION = 6;
export const HDR_SENDER = 7;
export const HDR_SIGNATURE = 8;

export interface DbusVariant {
  readonly signature: string;
  readonly value: DbusValue;
}

export interface DbusDict {
  readonly [key: string]: DbusValue;
}

export type DbusValue =
  | number
  | bigint
  | boolean
  | string
  | DbusVariant
  | readonly DbusValue[]
  | DbusDict;

export interface DbusMessage {
  type: number;
  flags: number;
  serial: number;
  path?: string;
  iface?: string;
  member?: string;
  errorName?: string;
  replySerial?: number;
  destination?: string;
  sender?: string;
  signature?: string;
  body: DbusValue[];
}

export function variant(signature: string, value: DbusValue): DbusVariant {
  return { signature, value };
}

/** Returns `value` when it is a string, or `""` otherwise. */
export function dbusString(value: DbusValue | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Returns `value` when it is a dictionary object, or an empty dictionary otherwise. */
export function dbusDict(value: DbusValue | undefined): DbusDict {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as DbusDict)
    : {};
}

/** Splits a D-Bus signature string into its top-level complete type tokens. */
export function splitSignature(sig: string): string[] {
  const types: string[] = [];
  let i = 0;
  while (i < sig.length) {
    const start = i;
    i = skipSingleType(sig, i);
    types.push(sig.slice(start, i));
  }
  return types;
}

function skipSingleType(sig: string, start: number): number {
  const ch = sig[start];
  if (ch === "a") return skipSingleType(sig, start + 1);
  if (ch === "(" || ch === "{") {
    const close = ch === "(" ? ")" : "}";
    let depth = 1;
    let i = start + 1;
    while (i < sig.length && depth > 0) {
      if (sig[i] === ch) depth++;
      else if (sig[i] === close) depth--;
      i++;
    }
    if (depth !== 0) throw new Error(`Unclosed D-Bus type in "${sig}"`);
    return i;
  }
  return start + 1;
}

/** Returns the byte alignment boundary of a D-Bus type token. */
export function alignmentOf(type: string): number {
  switch (type[0]) {
    case "y":
    case "g":
    case "v":
      return 1;
    case "n":
    case "q":
      return 2;
    case "b":
    case "i":
    case "u":
    case "h":
    case "s":
    case "o":
    case "a":
      return 4;
    case "x":
    case "t":
    case "d":
    case "(":
    case "{":
      return 8;
    default:
      throw new Error(`Unsupported D-Bus type "${type}"`);
  }
}
