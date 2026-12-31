# Expedition prices: pricing the rewards of the Runeshape Combinations panel

**Purpose.** When the user presses the hotkey over the Runeshape Combinations panel of an Expedition Remnant, the overlay
shows a price beside each reward ([user page](../../expedition-prices.md)). The page finds the panel in one picture of the
game window ([stash-detection.md](stash-detection.md)) and prices the names, and main reads the text
([ADR-0014](../adr/ADR-0014-expedition-capture.md)).

## Public contract

- `expeditionPrices` of `PriceCheckWidget` (false by default, the `< 49` step) turns it on, with `Config.priceOverlay`.
  `settings-expedition-prices.vue` is its page, under Appraiser Overlay. `HostConfig.expeditionPrices`
  lets main grant the picture (`GameCapture`) and read text (`TextReader`).
- `useExpeditionPrices()` returns `rows`, `read(frame)`, `hide()` and `searchRow(row, askedBy)`, where `askedBy` is `click` or `appraiser`. `rows` has the place of
  each whole row in CSS pixels of the overlay, its `price` (null without one), `each` when the price is for one item,
  `search` and `best`. `OverlayWindow.vue` draws `ExpeditionPrices.vue` while it has entries, and counts it in `render-state`.
- `read(frame)` returns whether the frame shows the panel: one row names an item of the game data. It shows its prices, or hides
  them when the frame shows no panel or the list that they already show.
- `OVERLAY->MAIN::read-text` sends `id` and `image`, a PNG in base64. `MAIN->OVERLAY::text-read` answers with the `id`
  and a `TextReading`: `lines`, each with its `text`, its place in pixels of the image (`left`, `right`, `top`, `bottom`) and
  its `words`, which have the same, or `error`.

## The page (`app/renderer/src/web/expedition-prices/`)

- `reward-reader.ts`: `readRewards(frame, viewport, readText)` finds the rows in the frame scaled to a window of 720 lines and
  without a windowed game's title bar, which can be brighter than the paper. In a window wider than the game's widest
  picture, it starts at the picture, which `wideWindowBar()` places ([stash-detection.md](stash-detection.md)). It cuts the names out of the same frame at
  full size and reads them once. An error of the text recognition is thrown, and the hotkey's handler shows and logs it.
- `price-place.ts` gives the place of each price and button. A button has a fixed width of 9 times its font size, since main
  needs its place to take the click.
- `panel-rows.ts`: `findPanelRows(image, windowHeight, pictureLeft)` finds the rows by their paper, right of `pictureLeft`. Every row is 0.456 of the window
  height wide, and 0.037 high, or 0.068 with the name under the runes. It tries each left edge, takes the longest list
  of bright spans with those heights and small gaps, and keeps the place with the sharpest edges. It does so for each
  brightness in `PAPER_SHARES`, since the empty paper under a short list is brighter than the darkest rows of a long
  one, and returns the rows that cover the most lines. A row that the panel cuts off has another height and is left
  out. The line between the runes and the name is lighter than the gap between two rows, so `DIVIDER_LEVEL` tells the
  two apart. The controller's selection draws a pulsing border around a row, which is thinner than `BORDER_HEIGHT`.
- `reward-text-image.ts`: `rewardTextBox()` finds the name from the right edge of a row to the first gap wider than a
  space, so the runes stay out. `textOnlyImage()` returns those boxes in gray on white, with the strokes darkened.
- `read-text.ts` encodes the image and waits up to 20 seconds for main's answer.
- `reward-names.ts` splits a line into quantity, name and level, and finds the name among the items, uniques and gems
  of the game data. The quantity is where the client string `EXPEDITION_REWARD` has `{0}`, such as `{0}x {1}` in English and
  `{1} ({0})` in Russian. The game's own texts write 5,000 in English and the East Asian languages, 5.000 in German and Portuguese,
  5 000 in French and Russian, and 5000 in Spanish, so a dot, a comma, a space or nothing can be before each three digits, in
  every language. At the start of a row, `1 500` and `1500` give no quantity, since the edge of a rune can read as the 1, and `1 000` does,
  since no quantity starts with 0. `1.5x` gives none. The edge can also read as a word of up to three signs, but not when the next word can
  start a name: `3x Ox Idol` is three of an Ox Idol, and not an edge and `Ox` as the quantity 0. Brackets without a number stay in the name, as in the Japanese `カオスオーブ (上級)`. A row with a colon names a gem, as `Skill Level 20: Rain of Blades` does,
  unless its whole text matches one of the names with a colon (`RewardIndex.withColon`), such as `Zarokh's Reliquary Key: Temporalis`. A name matches with equal letters first, then the one name with at least 84% equal letters. Two equally close names,
  an unread level, another level, or a word of the game that the close name lacks give none, and so does a name of two items.
- `reward-price.ts` asks the price file ([renderer-price-check.md](renderer-price-check.md)) with the English name, a
  unique's base as its variant, and `(Level N)` for an uncut gem, and multiplies by the quantity.
- `gem-pricer.ts`: `createGemPricer()` is the search queue of the stash prices (`createSearchQueue()`) with a gem's name, level and
  `exactLevel` (`Config.exactGemLevels`) as its key. With it, `searchPrice()` sets the level filter's `min` and `max` to the gem's level. `ask(gem)` adds a gem, and the gems are searched one after another, every 3 seconds at most (`PACE_MS`). Each
  price is kept for an hour, and a failed gem leaves the queue until it is asked for again. `dropQueue()` stops it after
  the running search.
- Each gem in the queue has `askedBy`, since the server's switch can change while it waits. Only a clicked gem is
  [shared](price-samples.md). One of the appraiser names itself to the trade site and is saved in the account.
- `use-gem-pricer.ts` connects it to `searchPrice()` of the [stash prices](renderer-stash-prices.md) and to `searchHold()`: it waits while the
  price check is shown, and leaves 5
  requests of each longer window free (`LEFT_FREE`). `state.nextSearchAt` is the time of the next search from the pace and
  from `searchWait()`, the wait for those limits, which `ExpeditionPrices.vue` counts down on the first row that waits (`searchAt`).
- `search` of a row without a price is `offer` or `failed` until the user clicks its button in
  `ExpeditionPrices.vue`, then `queued`, `searching` or `too-few`. While the [appraiser](appraiser.md) runs, it is `upcoming` instead of
  `offer`, without a button, until the appraiser has asked for the saved prices and queues it
  ([stash-pricing-mode.md](stash-pricing-mode.md)). `ReadingInput` and `ButtonShield` in main take the click
  ([stash-detection.md](stash-detection.md)).

## Main (`app/main/src/windowing/`)

- `TextReader` answers `read-text` on Windows while the setting or the [currency flip](currency-flip.md) is on, one image at a time. It starts the process that
  reads text with the setting, or for the currency flip alone with the first image, stops it when both are off, and starts another after a failure.
- `text-process-client.ts`: `startTextProcess(language)` runs `dist/text-process.js` in Electron's `utilityProcess`. A
  process that is stopped before it has started ends on its `spawn` event, since `kill()` does nothing until then.
- `app/main/src/text-process.ts` is that process. It answers each image with a `TextReading`. An access violation ends it
  and not Kalandra.
- `text-recognizer.ts`: `openRecognizer(language)` asks Windows for the recognizer of `HostConfig.language`, or for the
  Latin alphabet else for another one with it, and returns the function that reads an image with `Windows.Media.Ocr`.
  Windows turns an image whose text looks crooked to it and gives the places in the turned image, so `turnBack()` moves them back. On
  2026-12-30 it turned none of the captures of the panel, but game windows of random pixels by up to 22 degrees.
- `winrt.ts` calls the objects of the Windows Runtime through `koffi`. `method()` describes a method by its slot in the
  object's table, as the headers of the Windows SDK list them after the six of every WinRT object. A `Scope` releases
  everything that its calls gave. A wrong slot or type is an access violation, so only `text-process.ts` loads this file.

## Invariants

- No frame and no image is stored or logged, and only the white image with the names leaves the page.
- A price is never guessed: an unsure name, level or number is shown as such.
- It sends no input to the game, and a trade request only for a gem that the user clicked or that the [appraiser](appraiser.md) searches
  ([ADR-0012](../adr/ADR-0012-background-trade-searches.md)).

**Dependencies.** The `GameFrame` of the hotkey and `frameMapping()` ([stash-detection.md](stash-detection.md)),
`usePoeninja()`, `koffi` and the text recognition of Windows.

**Tests.** `app/renderer/specs/web/expedition-prices/`: `captures.ts` reads six gray captures of the panel from the game,
at 998, 1124 and 1440 (both with a controller), 1124 (in German), 1125 and 2160 lines, and draws them into a game window of random dark pixels. `panel-rows.test.ts` finds their rows
and none in other bright bars, `reward-names.test.ts` reads lines that Windows wrote for real captures,
`reward-price.test.ts` uses the real game data and reads every name of each language with seven quantities, `gem-pricer.test.ts` a fake search, `use-gem-pricer.test.ts` the fake
trade site of the stash prices, `reward-reader.test.ts` reads whole pictures of the game, `read-text.test.ts` answers as
main, `use-expedition-prices.test.ts` reads pictures one after another and renders the prices and buttons, and `expedition-prices.client.test.ts` clicks one. The tests of main are in [main-tests.md](main-tests.md). CI runs them on Linux with a fake Windows, so run them on
Windows after a change of `winrt.ts` or `text-recognizer.ts`: one test there reads a capture with the real recognition.
