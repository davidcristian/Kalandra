# The stash grid's place is a fixed estimate that only the user corrects

**Status:** open
**Area:** renderer
**Origin:** [renderer/src/web/stash-prices/stash-grid.ts](../../../../renderer/src/web/stash-prices/stash-grid.ts)
**Verified:** 2026-12-23

`GRID_LEFT`, `GRID_TOP` and `GRID_CELL` in `stash-grid.ts` place the grid of a normal tab from
screenshots at 16:9. A user at another aspect ratio or UI scale, or with a grid a few pixels off,
sets the **Grid correction** by hand with the **Grid alignment view**. A grid off by half a cell
matches no picture (`tab-match.test.ts`), so the hotkey shows no marks until the user corrects it.

Done looks like: first the numbers that [host task 021](../../host/tasks/021-stash-detection.md)
measures. Then, when the picture of a key press matches no layout, the detector tries offsets and
cell sizes around the estimate on the same picture and keeps the best layout at or above
`MIN_AGREEMENT`, within a time the task measures. A decision for the maintainer: whether
the correction found is saved in the config, which is a config change under the one hard rule, or
kept for the session.

Without a capture, as on Linux and macOS, nothing tells a tab in a folder from one outside, so the
hotkey places the grid of a tab in a folder. A setting for it is part of this decision.

## History

- 2026-10-28: Left for later by the stash detection, which places the grid from estimates.
- 2026-12-22: The capture now tells a tab in a folder from one outside it.
- 2026-12-23: The places of the controller layout were added, also from screenshots at 16:9.
- 2026-12-23: The detector now reads one picture per key press, so the search has to work on that one.
