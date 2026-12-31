# Currency flip: checking a flip on the Currency Exchange

**Purpose.** A flip buys an item with one currency and sells it for another. A press of a hotkey reads the two items and the market ratio
of the open Currency Exchange from one picture of the game window ([stash-detection.md](stash-detection.md)), and a panel shows the gain
([user page](../../currency-flip.md)). Reasons: [ADR-0023](../adr/ADR-0023-currency-flip.md).

## Public contract

- `screenReading.flipKey` is the hotkey, F7 by default, and `read-exchange` the slot of its controller buttons. `isFlipOn()` in
  `price-overlay.ts` returns whether one of them is set while `Config.priceOverlay` is on. Then the hotkey goes to main, and `HostConfig.currencyFlip` lets
  main grant the picture (`GameCapture`) and read text (`TextReader`), which starts its process with the first image.
- Main broadcasts `widget-action` with the target `read-exchange`, after `GameCapture.takeTrigger()` allowed the press.
  `useScreenReader()` passes it to `useCurrencyFlip().press()`.
- `useCurrencyFlip()` returns `isShown`, `item`, `rates`, `flips`, `problem`, `place`, `press()` and `hide()`.
  `OverlayWindow.vue` draws `FlipPanel.vue` while `isShown` is true, and counts it in `render-state`.
- While the panel shows, `reading-shown` has neither a close at a click nor one at the wheel, so `ReadingInput` in main closes it only at
  `Esc`. Another area, another league, 90 seconds without a press, and turning the check off close it too, and so does a press
  that finds no exchange. Such a press with the panel closed shows the reason.

## The reading (`app/renderer/src/web/currency-flip/`)

- `exchange-reader.ts`: `readExchange(frame, viewport, sources)` returns the English names of `want` and `have`, the `ratio`, or null
  when it is not sure, and the place of the `window`. It returns null when the frame shows no exchange with two items.
- It sends the upper half of the frame to the text recognition. `findPair()` looks there for two item names side by side,
  665 / 1440 of the window's height apart, so it needs no fixed place and no text of one language. The ratio is at a fixed
  place from the names. The distances were measured on one capture of 1440 lines.
- It goes by the `words` of each line, since Windows joined the name of an NPC behind the exchange with an item's name. It leaves out the
  tier `III` of the icon. A name starts at no later word (`isLaterWord()`): `Greater Exalted Orb` and `Perfect Chaos Orb` hold
  two other items that are just as far apart, and one word read wrong would make those two the pair.
- When only one name is an item, `rereadPair()` sends the box of the other name alone, from the same frame.
- `ratio-digits.ts`: `readRatioText()` compares each shape of the ratio with the digits of Fontin SmallCaps, the font of the game.
  `ink.ts` finds the shapes. The text recognition of Windows is not used for it: on 2026-12-27 it found nothing in
  `1 : 2` and read `1 : 2.33` as `1 : 233`.
- `parse-ratio.ts`: `parseRatio(text, language)` returns the two amounts.

## The calculation (`flip-math.ts`)

- A `PairRate` is one direction of a pair: `wantAmount` of `want` for `haveAmount` of `have`, as the game shows them from left to
  right. The opposite direction has another ratio, so it never stands in for a purchase or a sale of the item.
- `findFlips(item, rates, valueOf)` returns each route whose purchase and sale were both read, the best first. An item has six:
  bought with one of Chaos, Divine and Exalted Orbs and sold for another.
- `baseRate()` turns the second currency back into the first: with the ratio of that direction, else the opposite one, else the two
  values of the price file. `baseSource` says which. The last two are approximate, and usually a little too good.
- `flipResult()` names a margin by its percentage with one decimal, which the panel shows: from 3% `worth-it`, from 50% `check`, below 3%
  `marginal`, and `loss` at 0.0% or less. The gold cost is not in it.
- `nextTrade()` returns which trade to read next, and `exampleStake()` the amount that the panel shows a flip with.

## The state and the panel (`use-currency-flip.ts`, `FlipPanel.vue`)

- A press keeps the ratio of each direction for 15 minutes, with the league that was set at the press, and uses only those of the
  current league. A new ratio replaces the one of its direction, and one that cannot be read removes it.
- `item` is what the last pair has beside one of the three currencies. A pair of two of them is for the last step of that item.
- `isFarOff` marks a ratio more than three times off the price file. The file prices everything in Divine Orbs and has no line for that
  orb, so its value is 1.
- Names come from the game data in its language. The code uses the English ones, and the panel shows those of the game.

## Invariants

- **A digit or a point that is not certain gives no ratio.** One lost digit turns a loss into a large gain. So a digit must be
  clearly closer to its shape than to the next one, nothing may be cut by the edge, too weak, or too large for a point, and the
  digits beside a point must be close to it.
- `1.234` gives no ratio in any language, since a comma looks like a point in a small window, and neither does `1,234` in a language that can
  write decimals with a comma.
- One key press reads one frame, with at most two calls of the text recognition. No frame is stored or logged, and only main gets
  the image.

**Measured on 2026-12-30** with ratios drawn in Fontin SmallCaps on a canvas, 500 for each height at random places between two
pixels: every one was read at 1080, 1200, 1440, 1600 and 2160 lines, 496 at 1000, 474 at 900 and 179 at 768, and none was wrong. In Arial and
Malgun Gothic most gave no ratio.

**Dependencies.** The `GameFrame` of [stash-detection.md](stash-detection.md), the `readText()` and the item names of
[expedition-prices.md](expedition-prices.md), and `usePoeninja()`.

**Tests.** `app/renderer/specs/web/currency-flip/`: `exchange.ts` draws a capture of the exchange at 1440 lines into a game window, with
the lines that Windows read in the game. `ratios-<height>.png` has ratios drawn in Fontin at the size of three game windows.
`use-currency-flip.test.ts` presses the hotkey over pairs and ratios and renders the panel. `use-screen-reader.test.ts` checks what main is told and what
closes the panel. `text-recognizer-windows.test.ts` in `app/main/specs/` reads the capture with the real recognition, on Windows alone.
