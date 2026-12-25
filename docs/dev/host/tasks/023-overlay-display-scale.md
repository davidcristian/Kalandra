# The overlay covers the game window at every display scale

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows. Step 4 needs a second display, step 5 a 21:9 display or a report from a user with one
**Origin:** [docs/issues.md](../../../issues.md)
**Verified:** 2026-12-22

**Claims.** The user page says that Kalandra corrects an overlay with the wrong size by itself. The correction ran in
Electron without the game, on displays at 100% and 175%
([overlay-placement.md](../../modules/overlay-placement.md)). It is an assumption that this error is the one a user with
a 5120 x 2160 display reported for 0.20.0: only a sliver of the price check window on the screen every few price checks.

**Do.** The steps below, in Windowed Fullscreen.
[Section 1 of the runbook](../../runbooks/in-game-check.md#1-the-overlay-attaches-to-the-game) has the log line.
**Pass.** Each step's result holds. **Record.** In the History: the build, the displays with their resolution and scale,
and each `Moved the overlay from` line.

## Steps

1. **No change.** At your usual setup, do 10 price checks on items at the left and the right. Pass: the window is where
   it was in 0.20.0, and the log has no `Moved the overlay from` line.
2. **A new scale.** With the game and Kalandra running, change the scale of the game's display in Windows Settings, for
   example from 100% to 150%, and return to the game. Pass: the price check window is whole and beside the game's
   panel on both sides. Record whether the log has the line. Do it once in 0.20.0 too: the window is then cut off or
   in the wrong place.
3. **The edges.** Make the overlay active, and drag each edge and corner of the screen with the mouse. Pass: the cursor
   stays an arrow and the overlay does not move.
4. **Two displays.** With another scale on each display, move the game in Windowed mode from one to the other and do a
   price check on each. Pass: as in step 2.
5. **21:9.** At 5120 x 2160 or 3440 x 1440, open the stash and the inventory. Pass: the price check window starts at
   the inner edge of each panel. Kalandra takes 986/1600 of the height as the panel's width at every aspect ratio.
   Record a screenshot of the stash and one of the Runeshape Combinations panel: no screenshot shows yet where the game
   places them at 21:9.

## History

- 2026-12-22: Filed with the check of the overlay's place.
- 2026-12-25: The overlay's edges cannot be dragged any more, so step 3 checks that.
