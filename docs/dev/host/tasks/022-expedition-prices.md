# Expedition prices show beside the rewards of a stone in the game

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows in English, and an area with an Expedition stone
**Origin:** [docs/expedition-prices.md](../../../expedition-prices.md)
**Verified:** 2026-12-22

**Claims.** The user page says that with the setting on, a price shows right of each reward of the open Runeshape
Combinations panel less than a second after it opens, and goes when it closes or scrolls. The finder, the text
recognition of Windows and the names ran on captures of the panel, and the capture on a video of one, in a hidden
window ([expedition-prices.md](../../modules/expedition-prices.md)). On 2026-12-22 the maintainer
saw the prices of a full list in the game, but slowly, before the text recognition kept running. The look of the
prices, the speed since then and the border were not checked.

**Do.** The steps below, at your usual resolution and in Windowed mode.
[Section 9 of the runbook](../../runbooks/in-game-check.md#9-expedition-prices) has the setup and the log lines.
**Pass.** Each step's result holds. **Record.** In the History: the build, the game patch, the resolution, how long the
prices took, each reward that was read wrong with a screenshot, and whether the border shows.

## Steps

1. **Off.** With the setting off and stash prices off, enter a map. Pass: no border, and no `[GameCapture]` line.
2. **A stone.** Turn the setting on, Save, and open a stone. Pass: a price or `no price` stands right of each whole
   row, level with it, and covers neither the panel nor its close button. Compare three prices with a price check of
   the same item. The yellow frame is on the row worth most.
3. **Rows of both kinds.** Find a panel with names under the runes. Pass: the prices are level with their rows.
4. **Scrolling and closing.** Scroll a long list: the prices go, and new ones show once it stands still. Close the
   panel: they go within about a second. Open another stone: it is priced again.
5. **The mouse.** Hold the cursor over a row and choose runes. Pass: the prices stay, and a click on one reaches the
   game. If the panel looks different while you choose runes, take a screenshot.
6. **Towns.** With **Allow reading of Client.txt file** on, enter a town or hideout. Pass: the border goes, and comes
   back in the next map.
7. **Cost.** Record Kalandra's CPU use in Task Manager in a map with the setting on and off, and whether the frame rate
   of the game changes.
8. **Other panels.** Open the inventory, a vendor, the stash and the character panel in a map. Pass: no price shows.
9. **Gems.** Open a stone with skill gems. Pass: the other rows are priced at once; one gem shows a spinner while the
   others wait; the prices fill in from the top and match a price check of a gem. Do a price check during it: it is not
   slower, and the gems go on after it closes.

10. **A controller.** Open a stone with the controller's interface and move through the rows for 20 seconds. Pass: every
    row has one price, and no price disappears while the list stands still.

## History

- 2026-12-22: Filed with the Expedition prices.
- 2026-12-22: Step 10 passed in a test build after 0.20.1, at 2560 x 1440: the maintainer moved through the rows with a
  controller and every whole row kept its price while the selection's border pulsed.
