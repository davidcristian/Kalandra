# Traditional Chinese stat refs and the random keystone stat still differ from English

**Status:** done 2026-12-23
**Area:** data
**Origin:** [app/renderer/specs/data/stat-refs.test.ts](../../../../app/renderer/specs/data/stat-refs.test.ts)
**Verified:** 2026-12-23

Every language's `stats.ndjson` has the refs of the English file except Traditional Chinese. Its
file lacks 34 English refs, such as `#% Chance to Block` and some `Grants Skill:` and `Bonded:`
stats, which `stat-refs.test.ts` lists as the expected difference. The data for game version 1.0
lacked 95: the other 61 are records of the data before it, which came from this copy of the data
tool. The parser does not recognize the lines of the 34 stats in Traditional Chinese.

The random keystone stat `#(Ancestral Bond-Zealot's Oath)` has the English keystone names, such as
`Vaal Pact`, as its matchers in all eight other languages, so its line in another language matches
no stat. This copy of the data tool does not write that stat
([052](052-dataparser-older-than-committed-data.md)).

Done looks like: a data update that gives Traditional Chinese the refs of the English file, with
the two lists removed from `stat-refs.test.ts`, and translated matchers for the random keystone
stat with a test that reads one in another language. Both wait for
[052](052-dataparser-older-than-committed-data.md) or for the maintainer's go-ahead to replace
these records alone.

## History

- 2026-10-26: Left by [065](065-stat-refs-differ-between-languages.md), whose data update changed
  only the records that the English stat list changes.
- 2026-12-22: The data for game version 1.0 changed the missing refs from 25 to 34 and removed the
  two that English does not have.
- 2026-12-23: The data for game version 1.0.1 has every English ref in Traditional Chinese and the keystone names in
  each language, and `stat-refs.test.ts` lists no exception.
