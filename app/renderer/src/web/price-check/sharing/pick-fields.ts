/** Copies the allowed fields of a JSON value, so that a field the trade site adds can never leave the computer unnoticed. */

import type { Json } from "@ipc/price-sample";

export type Fields =
  /** Kept when it is a text, a number, a boolean, null, or a list of these. */
  | "keep"
  /** Known, and left out. */
  | "drop"
  /** The fields of an object or of each object in a list. `*` stands for every other name. */
  | { [name: string]: Fields };

const NAME = /^\w{1,40}$/;

/**
 * Returns the parts of `value` that `fields` allows, or undefined when nothing of it is allowed. The path of each field
 * that `fields` does not have goes to `unknown`.
 */
export function pickFields(
  value: unknown,
  fields: Fields,
  path: string,
  unknown: Set<string>,
): Json | undefined {
  if (fields === "drop") return undefined;
  if (Array.isArray(value)) {
    // A left out entry becomes null, so that the others keep their places
    return value.map(
      (entry) => pickFields(entry, fields, path, unknown) ?? null,
    );
  }
  if (typeof value === "object" && value !== null) {
    if (fields === "keep") {
      unknown.add(path);
      return undefined;
    }
    return pickObject(value, fields, path, unknown);
  }
  return isSimple(value) ? value : undefined;
}

function pickObject(
  value: object,
  fields: Exclude<Fields, string>,
  path: string,
  unknown: Set<string>,
): Json {
  const kept: Record<string, Json> = {};
  for (const [name, entry] of Object.entries(value)) {
    const isNamed = name !== "*" && Object.hasOwn(fields, name);
    const allowed: Fields | undefined = fields[isNamed ? name : "*"];
    if (allowed === undefined) {
      unknown.add(`${path}.${NAME.test(name) ? name : "?"}`);
      continue;
    }
    const picked = pickFields(
      entry,
      allowed,
      `${path}.${isNamed ? name : "*"}`,
      unknown,
    );
    if (picked !== undefined) kept[name] = picked;
  }
  return kept;
}

function isSimple(value: unknown): value is string | number | boolean | null {
  return (
    value === null || ["string", "number", "boolean"].includes(typeof value)
  );
}
