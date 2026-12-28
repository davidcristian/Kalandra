# Expedition prices show beside the rewards of a stone in the game

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows, and an area with an Expedition Remnant
**Origin:** [docs/expedition-prices.md](../../../expedition-prices.md)
**Verified:** 2026-12-22

**Claims.** The user page says that a press of the hotkey over the open Runeshape Combinations panel shows a price right of
each reward in less than a second; that any click, the wheel, `Esc` or another area hides them; that a gem without a price
has a button that searches it on the trade site; and that a note names the key in a logbook. The
finder, the text recognition of Windows and the names ran on captures of the panel ([expedition-prices.md](../../modules/expedition-prices.md)).

**Do.** The steps below, at your usual resolution and in Windowed mode.
[Section 9 of the runbook](../../runbooks/in-game-check.md#9-expedition-prices) has the setup and the log lines.
**Pass.** Each step's result holds. **Record.** In the History: the build, the game patch, the resolution, how long the
prices took, each reward that was read wrong with a screenshot, and whether the border shows.

## Steps

1. **Off.** With the setting and stash prices off, press the key in a map: nothing shows, and there is no `[GameCapture]`
   line.
2. **A Remnant.** Turn the setting on, Save, open a Remnant and press the key. Pass: a price or `no price` is shown
   right of each whole row, level with it, and covers neither the panel nor its close button. Compare three prices with a
   price check of the same item. The yellow frame is on the row worth most.
3. **Rows of both kinds.** Find a panel with names under the runes. Pass: the prices are level with their rows.
4. **Hiding.** Click a row, click beside the panel, scroll, press `Esc` and enter another area: the prices go each time. After
   a scroll, one press shows the new rows. A press over the same rows hides the prices.
5. **Gems.** Read a panel with skill gems. Pass: the other rows are priced at once, and nothing is searched. Click the buttons of two gems: one shows a spinner while the other
   waits, and the prices match a price check of a gem. Do a price check during it: it is not slower.
6. **Hiding during a search.** Click while gems still wait, then read the panel again: the gems that were searched have
   their price at once, and the others are searched.
7. **The note.** Enter a logbook: the note names the key, and goes after 5 seconds or when you press the key. It does not
   show in a map, or with **Remind me of the hotkey in logbooks** unchecked.
8. **Nothing there.** Press the key in a map without a panel: the note says so. Do it with the inventory and the character
   panel open: no price shows.
9. **Towns.** Press the key in a town with stash prices off: nothing shows.
10. **A controller.** With the keys on controller buttons, price a panel, move through its rows for 20 seconds, scroll and
    press again. Pass: every whole row has one price that stays, and one press prices the new rows.
11. **Another language.** Set the game and the app to it, and price a panel with a stack, a gem with a level and an uncut gem
    with a level. Pass: each has the price of the same reward in English. Not done in any language but English.

## History

- 2026-12-22: Filed with the Expedition prices.
- 2026-12-22: Step 10 passed in a test build after 0.20.1, at 2560 x 1440: the maintainer moved through the rows with a
  controller and every whole row kept its price while the selection's border pulsed.
- 2026-12-23: Rewritten for the hotkey that reads the game window once per press. The maintainer used it in the game, with
  a button for each gem, and found it working. The gems are now searched from the key press, which is not checked.
