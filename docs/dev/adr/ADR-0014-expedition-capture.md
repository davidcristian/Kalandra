# ADR-0014: The Expedition prices capture the game window in maps and read the reward names in main

**Status:** Accepted (2026-12-22)

## Context

An Expedition stone opens the Runeshape Combinations panel, a list of rewards to choose from. The game copies no text
for them and writes none to `Client.txt`, so the pixels of the game window are the only source of their names.
[ADR-0013](ADR-0013-game-capture.md) lets stash detection capture the window, only where the player has a stash, and
reads no text. The panel opens in maps, and a price needs the name.

The user chose a capture that runs all the time in maps over one that starts with a key press, knowing that Windows can
draw a yellow border around the game while it runs.

## Decision

**1. The Expedition prices are the second and last user of `GameCapture`.** They use the same request and the same window,
and read 5 frames per second of the capture they share with stash detection, or 10 while the panel is open. Main grants
the capture while `stashCapture` or `expeditionPrices` of `HostConfig` is on. Another use of the capture needs a new decision. Reason: one handler keeps the rules of ADR-0013 for both.

**2. It is off by default, and runs only while the panel can open.** That is on Windows, with the setting on, the app
language English and the game window active, and outside towns and hideouts while the user lets Kalandra read
`Client.txt`. Reason: the user decides, and a capture that cannot show the panel changes nothing.

**3. The page finds the panel, and only the reward names leave it.** The page looks for the panel's rows of paper in a
frame scaled to 720 lines. When 2 frames in a row show the same rows, it cuts out the names, turns everything else
white, and sends that image to main once. Reason: the rest of the frame can show other players' names, and reading text
costs far more than finding the rows.

**4. Main reads the text with the recognition built into Windows, in memory.** `TextReader` runs Windows PowerShell
with a fixed script and passes each image through its input. It runs as long as the setting is on, and uses about
100 MB, since on 2026-12-22 its start took 500 ms and a reading in the running one 5 to 17 ms. No image is written to a file, logged or sent to another
host, one image is read at a time, and main refuses an image while the setting is off. Reason: a web page cannot reach
that recognition ([ADR-0004](ADR-0004-process-boundary.md)), and a file would outlive a crash.

**5. An unsure reading gives no price.** A name must be equal or nearly equal to one name of the game data, and a level
must be equal. A number that cannot be read shows the price of one item, marked as such. Reason: the user chooses a
reward by the price, so a wrong one costs more than a missing one.

**6. Prices come from the price file, and for a gem that it does not price from a trade search. Nothing acts on the
game.** There is no key press or click. Reason: [ADR-0006](ADR-0006-own-price-service.md), and decision 5 of ADR-0013.
The file has no skill or support gems but the lineage ones, and a panel can list a dozen, so the user chose to search
them, within decision 7 of [ADR-0012](ADR-0012-background-trade-searches.md).

## Consequences

- The border can show in every map while the setting is on. [The user page](../../expedition-prices.md) says so.
- Only an English client works: the reader asks for English, and only the English panel was seen.
- On 2026-12-22 the finder, the reader and the names ran on 38 captures of the panel, 31 at 998 to 2160 lines and
  7 at 720 lines, all from the fork named under Related. From 998 lines up, every name of
  an item was read except in rows cut off by the panel, and no name or number was wrong. At 720 lines 40 of 66 rows
  were read. Finding the rows took about 7 ms.
- The capture itself ran in a hidden window with a video of the panel, not in the game
  ([host task 022](../host/tasks/022-expedition-prices.md)).

## Alternatives rejected

- **A capture that starts with a key press.** The border would only flash, but the user chose no key press.
- **`OverlayController.screenshot()`.** It draws no border, but it copies the screen, so the overlay's own prices would
  be in it, and it blocks main's thread for each copy, 5 times a second here.
- **A recognizer shipped with the app.** It adds several megabytes and a trained file, and Windows has one.
- **A file for the image,** as the fork writes. It is not needed, and a crash would leave it behind.
- **Rating the runes.** The runes need an image library of 11 MB in the fork, and their value is opinion.

## Related

- [Expedition prices module](../modules/expedition-prices.md) and [host task 022](../host/tasks/022-expedition-prices.md).
- [ADR-0013](ADR-0013-game-capture.md): the capture's rules.
- The reading of a row's number and name is adapted from code by Endre Sølvberg Tønnessen, published under the MIT
  License in a fork of Exiled Exchange 2, whose notice is `LICENSES/MIT.txt`
  ([ADR-0002](ADR-0002-agpl-with-mit-notice.md)).
