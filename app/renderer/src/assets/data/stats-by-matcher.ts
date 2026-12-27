import fnv1a from "@sindresorhus/fnv1a";
import { lineStartsByHash } from "./hash-index";
import type { Stat, StatGroup, StatMatcher, StatOrGroup } from "./interfaces";

export interface StatMatch {
  stat: Stat;
  matcher: StatMatcher;
  group?: StatGroup;
}

/** Returns the stats of a line of `stats.ndjson`: the members of a group, or the one stat. */
export function statsOfRecord(record: StatOrGroup): Stat[] {
  return "stats" in record ? record.stats : [record];
}

/** Returns every stat with a matcher whose text or advanced text is `text`, in the order of `stats.ndjson`. */
export function statsByMatcherText(
  ndjson: string,
  index: Uint32Array,
  text: string,
): StatMatch[] {
  const hash = Number(fnv1a(text, { size: 32 }));
  const out: StatMatch[] = [];
  let previous = -1;
  for (const start of lineStartsByHash(index, hash, 2)) {
    if (start === previous) continue;
    previous = start;
    const end = ndjson.indexOf("\n", start);
    const record = JSON.parse(ndjson.slice(start, end)) as StatOrGroup;
    for (const stat of statsOfRecord(record)) {
      const matcher = stat.matchers.find(
        (m) => m.string === text || m.advanced === text,
      );
      if (!matcher) continue;
      out.push(
        "stats" in record
          ? { stat, matcher, group: record }
          : { stat, matcher },
      );
    }
  }
  return out;
}
