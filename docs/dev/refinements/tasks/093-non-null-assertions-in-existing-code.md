# Existing code in main and the renderer uses non-null assertions

**Status:** done 2026-10-27
**Area:** rules
**Origin:** [app/main/eslint.config.mjs](../../../../app/main/eslint.config.mjs)
**Verified:** 2026-10-27

A non-null assertion (`value!`) tells TypeScript that a value is not `null` or `undefined` without
checking it, so a missing value fails later, at the line that reads it. ESLint checks
`@typescript-eslint/no-non-null-assertion` in both processes, except for the code that broke it
when it was turned on. In main, `existingOffenders` in `app/main/eslint.config.mjs` turns a rule off
for the files listed, and lists none for this rule. In the renderer,
`app/renderer/eslint-suppressions.json` holds the count of each file, and only `web/Config.ts` is left,
in `upgradeConfig()` steps, which never change.

Done looks like: each place narrows the value with a check that handles the missing case, uses
optional chaining where `undefined` is fine, or gets a type that cannot be missing. Then its file
leaves `existingOffenders`, and `npm run lint -- --prune-suppressions` in `app/renderer/` lowers its
count.

## History

- 2026-10-26: Filed when the rule was turned on in both ESLint configs: 11 assertions in 9 files
  in main and 485 in 104 files in the renderer, specs included.
- 2026-10-26: The 6 in `app/main/src/` were replaced by checks and by a `STATIC` type in
  `app/main/src/env.d.ts`, so only 3 spec files stay in the main list.
- 2026-10-26: 68 in the parser were replaced by checks and optional chaining, which leaves 6 in
  `parser/Parser.ts` and none in `parser/advanced-mod-desc.ts`.
- 2026-10-26: 41 in the price check filters were replaced by checks and optional chaining. Most
  of the rest there assert a filter's `roll`.
- 2026-10-26: `updateConfig()` and `saveConfig()` in `web/Config.ts` dropped theirs. The rest of
  that file is in `upgradeConfig()` steps, which never change, and in `AppConfig()`.
- 2026-10-26: The 16 in `web/client-log/client-log-parser.ts` were replaced by reading the named
  groups of each match with optional chaining.
- 2026-10-27: The rest of the app code, the specs and the two main specs dropped theirs, through
  `requireWidget()`, `priceCheckConfig()`, the inject helpers, `hasRoll()` for the filters and
  `present()` in the specs. `existingOffenders` in main is empty, and the renderer keeps 26 in
  `web/Config.ts`, all in `upgradeConfig()` steps, which never change. Closing the task needs a
  decision: add this rule to the `eslint-disable` line at the top of `upgradeConfig()`.
- 2026-10-27: The maintainer chose to add the rule to the `eslint-disable` line at the top of
  `upgradeConfig()`, whose old steps never change. Left: that line with its reason, and
  `--prune-suppressions` to empty `eslint-suppressions.json`.
- 2026-10-27: Done in `chore(renderer): allow non-null assertions in old config steps`. The
  `eslint-disable` line at the top of `upgradeConfig()` names the rule, and
  `eslint-suppressions.json` is empty. The file stays as the renderer's list for a rule turned on
  after code broke it, as the empty `existingOffenders` does in main.
