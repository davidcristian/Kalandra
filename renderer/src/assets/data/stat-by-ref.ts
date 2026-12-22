import fnv1a from "@sindresorhus/fnv1a";
import { lineStartsByHash } from "./hash-index";
import type { Stat, StatOrGroup } from "./interfaces";
import { statsOfRecord } from "./stats-by-matcher";

/**
 * Returns the first stat in `stats.ndjson` whose ref is `ref`, or undefined when no stat has it. The stats of a
 * group can share a ref, so with `type` a stat that has a trade id of that type comes first.
 */
export function statByRef(
  ndjson: string,
  index: Uint32Array,
  ref: string,
  type?: string,
): Stat | undefined {
  const hash = Number(fnv1a(ref, { size: 32 }));
  let first: Stat | undefined;
  for (const start of lineStartsByHash(index, hash, 2)) {
    const end = ndjson.indexOf("\n", start);
    const record = JSON.parse(ndjson.slice(start, end)) as StatOrGroup;
    for (const stat of statsOfRecord(record)) {
      if (stat.ref !== ref) continue;
      if (type === undefined || stat.trade.ids?.[type]) return stat;
      first ??= stat;
    }
  }
  return first;
}
