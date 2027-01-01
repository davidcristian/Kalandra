# The data tool's client strings are behind the app's

**Status:** open
**Area:** gamedata
**Origin:** [tools/gamedata/src/constants/client_string_data.py](../../../../tools/gamedata/src/constants/client_string_data.py)
**Verified:** 2026-12-23

`client_strings.js` in `app/renderer/public/data/<lang>/` has more than the data tool writes, so `--push` does not copy it:

- The build lacks 33 keys. The app reads 20 of them, such as `WAYSTONE_EFFECTIVENESS`, `CORRUPTED_MODIFIER` and
  `FIRE_TAG`. No code in `app/renderer/src/` reads the other 13, such as `HEIST_TARGET`.
- `ITEM_SUPERIOR`, `ITEM_EXCEPTIONAL` and `ITEM_SYNTHESISED` match one word form in the build and every gender and
  number in the app, in German, French, Russian, Spanish and Portuguese.
- `MODIFIER_LINE` in Spanish lacks the type after the name in the build.

The strings that both have are the same in English for game version 1.0.1. A patch that changes a client string
needs an edit by hand until this is done, against the rule on generated files.

Done looks like: a build writes the app's `client_strings.js` for each language apart from the unread keys, `--push`
copies it again, and the unread keys are gone from `TranslationDict`.

## History

- 2026-12-23: Found when the data for game version 1.0.1 was built.
- 2027-01-01: The build writes the app's French `MODIFIER_LINE`.
