# ADR-0014: The Expedition prices read the reward names of one picture in main

**Status:** Accepted (2026-12-27)

## Context

An Expedition Remnant opens the Runeshape Combinations panel, a list of rewards to choose from. The game copies no text
for them and writes none to `Client.txt`, so the pixels of the game window are the only source of their names.
[ADR-0013](ADR-0013-game-capture.md) allows one picture of the window per key press, and a price needs the name.

## Decision

**1. The Expedition prices and the stash marks share one hotkey and one picture.** In a town or hideout the picture is for
the stash, and in every other known area for the panel. Without the area it is for the panel first, and for the stash
when no row names an item. Reason: one key to learn, and the areas do not overlap.

**2. It is off by default.** It works on Windows, with its setting and `Config.priceOverlay` on. The same key hides the
prices when the picture shows the same rows, and prices the new ones when the list scrolled. Reason: the user decides,
and after a scroll one press is enough.

**3. The page finds the panel, and only the reward names leave it.** The page looks for the panel's rows of paper in the
picture scaled to 720 lines. It cuts out the names, turns everything else
white, and sends that image to main once. Reason: the rest of the frame can show other players' names, and reading text
costs far more than finding the rows.

**4. Main reads the text with the recognition built into Windows, in memory.** `TextReader` runs a `utilityProcess` of
Electron that calls `Windows.Media.Ocr` through `koffi`, and sends it each image as a message. It is a process of its own,
since a mistake in a call through `koffi` ends the process it is in. It runs as long as the setting is on, so that a
reading does not wait for its start. No image is written to a file, logged or sent to another
host, one image is read at a time, and main refuses an image while the setting is off. Reason: a web page cannot reach
that recognition ([ADR-0004](ADR-0004-process-boundary.md)), and a file would outlive a crash.

**5. An unsure reading gives no price.** A name must be equal or nearly equal to one name of the game data, and a level
must be equal. A number that cannot be read shows the price of one item, marked as such. Reason: the user chooses a
reward by the price, so a wrong one costs more than a missing one.

**6. Prices come from the price file, and for a gem that it does not price from a trade search.** Nothing acts on the game.
Reason: [ADR-0006](ADR-0006-own-price-service.md), and decision 5 of ADR-0013. The file has no skill or support gems but
the lineage ones, and a panel can list a dozen, so the user chose to search them from the same key press
([ADR-0012](ADR-0012-background-trade-searches.md), decision 7).

## Consequences

- A press while the list still scrolls can read a row that the panel cuts off, so the user presses again.
- It works in each language of the app: the game writes a row by its text `RemnantRecipieAutoDescription`, which differs
  by language, and Windows reads another alphabet than Latin only with that language's recognition installed. On
  2026-12-25 a German panel of 7 rows was read without an error. The other languages were not seen in the game.
- On 2026-12-22 the finder, the reader and the names ran on 38 captures of the panel, 31 at 998 to 2160 lines and
  7 at 720 lines, all from the fork named under Related. From 998 lines up, every name of
  an item was read except in rows cut off by the panel, and no name or number was wrong. At 720 lines 40 of 66 rows
  were read. Finding the rows took about 7 ms.
- On 2026-12-23 the maintainer used it in the game, one press per panel
  ([host task 022](../host/tasks/022-expedition-prices.md)).
- On 2026-12-27 the packaged process and the PowerShell script it replaced read the six captures of the specs and the six
  images that the page makes of them, and gave the same text and boxes for all 61 lines. Its start with the first reading
  took 125 ms, against 470 ms, and a reading of an image from the page 9 ms, against 12 ms. It used 35 MB of private memory
  after one reading and 49 MB after 1,000, with no growth after the first 750. PowerShell used 74 MB and, after 400,
  150 MB. To measure again, time `TextReader` over those images and read `app.getAppMetrics()`.

## Alternatives rejected

- **Windows PowerShell with a script,** as until 2026-12-27. It uses more memory, starts slower, and does not run on
  a PC that blocks it.
- **The same calls in main itself.** An access violation would end Kalandra.
- **A capture that runs all the time in maps.** It is against the rule in ADR-0013.
- **A recognizer shipped with the app.** It adds several megabytes and a trained file, and Windows has one.
- **A file for the image,** as the fork writes. It is not needed, and a crash would leave it behind.
- **Rating the runes.** The runes need an image library of 11 MB in the fork, and their value is opinion.

## Related

- [Expedition prices module](../modules/expedition-prices.md) and [host task 022](../host/tasks/022-expedition-prices.md).
- [ADR-0013](ADR-0013-game-capture.md): the capture's rules.
- The reading of a row's number and name is adapted from code by Endre Sølvberg Tønnessen, published under the MIT
  License in a fork of Exiled Exchange 2, whose notice is `LICENSES/MIT.txt`
  ([ADR-0002](ADR-0002-agpl-with-mit-notice.md)).
