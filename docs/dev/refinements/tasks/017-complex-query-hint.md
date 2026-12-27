# The complex query hint names a setting that does not exist

**Status:** done 2026-10-27
**Area:** trade
**Origin:** [app/renderer/src/web/price-check/trade/TradeListing.vue](../../../../app/renderer/src/web/price-check/trade/TradeListing.vue)
**Verified:** 2026-10-27

When an item search fails with an error that starts with `Query is too complex.`, `errorFix` in
`TradeListing.vue` shows `trade_result.fix_complex_query`. The English `app_i18n.json` gives it as
`Disable "Use pseudo mods" in settings or log in with builtin browser`. Settings, Price check has no
such option: `settings-price-check.vue` renders no checkbox for it.
[docs/complex-query.md](../../../complex-query.md) tells the reader that Kalandra has no such setting.

The translations of `fix_complex_query` in six other `app_i18n.json` files name the same setting.

Done looks like: the English hint names only what works, signing in to the trade site in the
built-in browser. The old translations of `fix_complex_query` are removed, so those languages show
the English hint until a speaker translates it, and docs/complex-query.md drops its note in the same
commit.

## History

- 2026-10-18: Found while docs/complex-query.md was rewritten, by searching `app/renderer/src/` for the
  setting the hint names.
- 2026-10-22: `price_check.use_pseudo`, the label of the setting the hint names, was removed from every
  `app_i18n.json` with the other keys that no code reads.
- 2026-10-27: fix(trade): remove the nonexistent setting from the complex query hint
