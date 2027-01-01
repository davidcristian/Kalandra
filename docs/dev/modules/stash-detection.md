# Screen reading and stash detection: one picture of the game per key press

**Purpose.** A hotkey reads the game window once, under the rules of [ADR-0013](../adr/ADR-0013-game-capture.md), and shows
the prices of the open Runeshape Combinations panel ([expedition-prices.md](expedition-prices.md)) or the marks over the
stash tab of the stash prices ([renderer-stash-prices.md](renderer-stash-prices.md)). This document covers the capture in
main, the hotkey, the input that closes what it showed, the notes, and how the page finds the stash tab in the picture.

## Public contract

### The capture (`app/main/src/windowing/GameCapture.ts`)

- `GameCapture.handleRequest(request, answer)` handles each `navigator.mediaDevices.getDisplayMedia()` request of
  the default session. `main.ts` passes it to `session.defaultSession.setDisplayMediaRequestHandler()`.
- `allowOnce()` allows one capture in the next 5 seconds (`PRESS_MS`). It returns false, and allows none, within 1.1
  seconds (`REPEAT_MS`) after its last call, which is a key held down. `Shortcuts.onTrigger` is `takeTrigger(target)`, which calls it
  for the targets `read-screen` and `read-exchange`, and a false result keeps the press from the page.
- It grants the game window only when all of these hold: `process.platform` is `win32`; the last `update()`
  turned it on; the request comes from the main frame of the overlay window's page (`isSameFrame()` with
  `OverlayWindow.pageFrame`), so a web view or a browser tab gets nothing; it asks for video alone; and a press allows
  it. The game window is the one that `desktopCapturer.getSources()` lists with the name in `GameWindow.title`, the title
  that the overlay follows until a restart. It lists the windows with a thumbnail size of 0, which captures none of them.
- Every other request gets `null`, which rejects the page's `getDisplayMedia()` promise.
- It writes each result to the log once, and again only after a different result: `warn [GameCapture] Denied a
  capture: <reason>`, `warn [GameCapture] Found no window named "<title>"`, `error [GameCapture] Cannot list the
  windows: <message>` or `info [GameCapture] Captures the window "<title>"`.
- `update(enabled)` takes `stashCapture`, `expeditionPrices` or `currencyFlip` of `CLIENT->MAIN::update-host-config` through
  `passHostConfig()` ([ipc.md](ipc.md)).

### The rights of the two programs (`app/main/src/windowing/administrator.ts`)

- `reportAdministrator(server, logger)` reads once whether Kalandra runs as administrator (`TokenElevation`, through `koffi`). If
  so, it logs `warn [GameCapture] Kalandra runs as administrator` and sends the page `MAIN->OVERLAY::runs-as-administrator`.
- With those rights, Electron fails to capture a window with `Could not start video source`, says
  [its issue 42882](https://github.com/electron/electron/issues/42882), which nobody has checked with Kalandra.
- When only the game has them, main finds the window, but `CreateForWindow` of Windows returns `0x80070005`, access denied, and
  the page gets the same error. Measured on 2026-12-29 one step lower: Electron 44.9.3 at low integrity, and a normal window.
- In the same test, a window that closed after main listed it gave that error (`NotReadableError`) too, a denied or
  minimized one gave `Invalid capture constraints` (`AbortError`), and six captures right after each other worked.
- Chromium 158 and newer, so Electron 46, tries an older method of capture after such a failure. That one can copy the
  screen, so check that the overlay is not in its picture before that update.

### The hotkey in the page (`app/renderer/src/web/screen-reading/`)

- `game-frame.ts`: `captureFrame(env)` asks for the capture, waits up to 3 seconds in all for its start and its first frame, copies it and stops
  every track, also after a failure. `readGameWindow()` is that with the page's video element and `OffscreenCanvas`, and
  returns a `GameFrame`: its `size`, and `read(area)`, which draws the top left part at `scale` without smoothing.
- `use-screen-reader.ts`: `useScreenReader()` is the app's one handler of `MAIN->CLIENT::widget-action` with the targets
  in `app/ipc/screen-reading.ts`. `read-screen` hides the marks when they show. Otherwise it reads one frame and gives it to
  the Expedition prices, outside a town and hideout, and then to the stash detector, in one. While the area is not known,
  as without a log file, it tries both, and also while the area is only that from before main followed the log (`isLive` of `useClientLog()` is false), since the game that wrote it can be closed. `read-exchange` goes to the check of a currency flip ([currency-flip.md](currency-flip.md)). A frame of another area without rewards or a Ritual also goes to the stash detector, since the log can be that of another install. It reads nothing when no feature can use the frame.
- It tells main what shows with `OVERLAY->MAIN::reading-shown`, hides both and the panel of a currency flip on `close-reading`, and searches the row of a
  `reading-button`. A change of the area hides all three.
- A click on the button of the pricing mode takes a new picture (`readOpenTab()` in `read-open-tab.ts`), since the player can have changed the
  tab. Without a stash in the picture the marks go.
- `button`, drawn by `OpenButton.vue` while the game is active, reads the window as the hotkey does, one picture per click: main gives
  the click to the page only when `allowOnce()` allows it. It shows with `showButton` while a feature can show something in the
  area and nothing shows yet, and never over another program, also with `alwaysShowOverlay`.
- Controller buttons start the same reading as the hotkey: [renderer-controller.md](renderer-controller.md).
- `note` is the text that `ScreenNote.vue` draws in the middle of the right edge: the key for 5 seconds
  (`REMINDER_MS`) after the player enters a hideout or a logbook, or for 8 seconds (`RESULT_MS`) what a press did not
  find or why it failed (`readingFailure()` in `reading-failure.ts`, which also logs it). After a `NotReadableError` with administrator rights it asks to restart without them. A new press or another area removes it. `OverlayWindow.vue` counts it in `render-state`.
- `price-overlay.ts`: `overlayPrices(config)` returns which prices are on: those with their own switch on while `Config.priceOverlay`
  (false, the `< 63` step) is on. Every feature reads its switch through it. `priceOverlayModel()` is the main switch: it turns all
  of them on when none is. `PriceSwitch.vue` is the switch of each page. `readLogModel()`, the switch of `readClientLog` on the General page, turns the main one off with it, and so does `suggestedPriceModel()`, the estimated value.
- `isFlipOn(config)` there returns whether a currency flip can be checked: with `flipKey` or controller buttons, while the main switch is on.
- `settings.ts`: `Config.screenReading` holds `key` (F6), `flipKey` (F7, or none when a config from before the `< 82` step uses F7), `hideStashNote` (true, and false in a config from before 0.23.0), `hideRemnantNote`
  (false), `showButton` (true, the `< 57` step) and `buttonOnRight` (false, the `< 62` step). `addScreenReading()`, the `< 51` step, takes the key from the `toggleKey` that the stash prices widget had, and
  else F6, or none when the config uses F6 for something else. `ClientLogBox.vue`, also on the Leveling page, asks for `readClientLog`, without which, or the estimated value, the main switch cannot go on, and names the `log-problem` that main sent, which it reads with `foundLogProblem()` (`log-problem.ts`), as the warning on the General page does. `settings-price-overlay.vue` is the
  page with the hotkey, the button and what else both features share, and `ScreenNoteOption.vue` the note beside
  the settings of each feature.

### The input that closes it (`ReadingInput.ts`, `ButtonShield.ts` in `app/main/src/windowing/`)

- `ReadingInput` handles `OVERLAY->MAIN::reading-shown`: `buttons` (areas of the screen in CSS pixels, each with an `id`),
  `closeOnClick` and `closeOnWheel` (`any`, `ctrl` or `never`), or null. While it is not null and the game is active it sends
  `close-reading`, and `reading-button` with the `id` and `canRead` once the left button goes down and up on a button. The list can
  change before a click arrives, so a place in it would name another item.
- `GameCapture.takeClick(id)` handles the click: the button above the experience bar and the one of the pricing mode call
  `allowOnce()`, and `canRead` tells the page whether a picture is allowed. Without one, the first gives no click to the page.
- `buttons` has the button above the experience bar, or those beside the progress bar, or those of the gems ([stash-pricing-mode.md](stash-pricing-mode.md)).
- The overlay lets every click through while the game is active. So `ButtonShield` covers each button with a nearly transparent
  window that cannot take the focus (`focusable: false`) and shows the hand cursor: the click does not reach the game, and the game stays active.
  On 2026-12-23 `WindowFromPoint()` returned such a window, and it answered `WM_MOUSEACTIVATE` with
  `MA_NOACTIVATEANDEAT`. Windows makes it at least 38 pixels high, so it can cover a little more than its button.

### The grid (`app/renderer/src/web/stash-prices/stash-grid.ts`)

- The Path of Exile 2 UI scales with the window height, and the stash panel is on the left. `GRID_LEFT`, `GRID_TOP`
  and `GRID_CELL` give a normal tab's grid as fractions of the height: at 1920 x 1080 its top left corner is at
  17, 161 and a cell is 52.5 pixels wide. The cell size and the left edge come from
  `docs/reference-images/DumpSortCurrency.jpg`, a 3840 x 2160 screenshot cropped without its top, and the top from a
  1920 x 1080 screenshot of the stash in the game with the overlay's marks in it, which put the grid 34.5 pixels under
  the first estimate from the HUD of `HoverImageStrip.jpg`. Other sizes and aspect ratios are not measured, and
  [refinement 120](../refinements/tasks/120-stash-grid-alignment.md) would find the grid from the frames.
- Those are the numbers of a tab in a folder, whose row of tabs moves the grid down by `FOLDER_ROW`, 47 / 1440 of the
  height. Two 2560 x 1440 screenshots, one of each kind, gave it. A tab outside a folder has its top at 125.75 at
  1920 x 1080.
- The controller layout has its grid elsewhere, and larger: at 2560 x 1440 the corner is at 311, 229 in a folder and 311, 224
  outside one, and a cell is 72 pixels wide, from four screenshots. `TabLayout` holds `quad`, `folder` and `controller`, the
  things that place a grid, and `GRID_PLACES` lists the four places. Beside 16:9 this layout moves right by 0.43 of the
  extra width (`CONTROLLER_SHIFT`), from one screenshot of a 3838 x 2091 game on Linux; other shapes are not measured.
- A normal tab has 12 cells on a side and a quad tab 24, in the same area.
- `stashGrid(view, layout, correction)` returns the grid (`left`, `top`, `cell`) in CSS pixels of the overlay, which
  covers the game window's client area, moved right by the black bar, for a `Viewport` (the overlay's CSS size and its device pixel ratio). A
  `GridCorrection` adds `left`, `top` and `cell` (the cell of a normal tab) in pixels of the game window (`unit`
  `px`, divided by the device pixel ratio) or in percent of the window height (`%`). A value that is not a number
  counts as 0, and a cell stays at least 1 pixel wide. A `left` of more than half the bar's width counts as one set to
  get past the bar, so the bar is not added.
- `frameMapping(frame, view)` returns where the overlay is in a captured frame: a windowed game's frame also has its
  title bar and borders, so the client area is centered across and at the bottom, and a frame smaller than the window
  scales it down. `gridInFrame()` and `scaleGrid()` move a grid into the frame and into a scaled copy of it.
- `sampleArea(frame, normal)` returns the part of the frame to read, from its top left corner to the far corner of
  the grid, and the scale that makes a quad cell 32 pixels wide (`SAMPLE_CELL`), or 1 when it is narrower in the
  frame. At 16 pixels a test put the corner samples on the grid lines.

- `wideWindowBar(size)` in `app/ipc/black-bar.ts` returns the width of the black bar on each side, which the game draws
  when its picture is narrower than the window. It comes from the window's size, since the game draws at most 2.4 times as
  wide as high, so nothing drawn over a bar can hide it. The stash grid, the places of a Ritual, the price check window,
  stash scrolling and the [expedition prices](expedition-prices.md) use it.

### The lines of the grid (`grid-lines.ts`)

- `readGridLayout(image, gridOf)` returns the `TabLayout` of the grid in a frame, for any normal or quad tab, or null. In
  the game a brown line separates the cells, 24 to 70 brighter than the empty cells beside it, also over the background of an item, and a quad tab has lines
  at half the distance.
- `lineFit()` reads each line along the whole tab, at four points per cell of a quad tab. The game draws a line straight through
  the tab, so it must show at one distance within 8% of a cell from its place, where a point shows it when it is 8 brighter
  than the pixels 1 or 2 beside it on both sides. A line shows at 50% of all its points, or at 80% of the free ones, whose
  pixels beside it are of an item's background or an empty cell. In the test pictures, item art and noise look like a line at 45% of the points or fewer.
- A line that does not show and has less than 20% free points is hidden by art, and does not count as missing. So a full tab
  of rings is read by the lines between the rings, and one of large items by the ends of the lines inside them.
- The place is the one of `GRID_PLACES` whose lines of a normal tab fit best, with at least 30% of the readable ones in each
  direction, since scaling the frame without smoothing drops some thin lines. The kind is quad when 35% of the readable lines
  between them show, and normal when fewer do or art hides them all. Different results in the two directions give null, and so does
  a direction whose lines are all hidden. A full tab is not found when square art fills about 90% of every item or more.
- A packed quad tab can be read as a normal one, when art covers so much that fewer than 35% of the readable lines between show.
- The 7 full columns of the reference screenshot also give a normal tab. A grid more than about 2 pixels off at a window height of 1125 gives
  null, so the user then needs the grid correction.

### The cells (`cell-classifier.ts`)

- In the game, a cell under an item has a navy background, or a red one for an item the character cannot use, and an
  empty cell is dark gray with a lighter clover in its middle. Item art covers the middle of a cell, so
  `classifyCells(image, grid, side)` reads four pixels of each cell, at `CORNER_INSET` (a tenth of the cell) from its
  corners, of a `PixelImage` (RGBA rows, as `ImageData`).
- `pixelKind(r, g, b)` returns `item` for blue at least 18 above red and green, or red at least 25 above green and
  blue; `empty` for a pixel no brighter than 40 whose channels differ by at most 10; and `other` for the rest, such as
  a grid line, item art or a bright scene. The thresholds fit the reference screenshot, whose navy is about
  (4, 4, 42), red (60, 4, 5) and empty corner (8, 8, 8), and its navy after a window capture, (3, 6, 40). They are
  **estimates for other screens**: a brightness setting or an HDR screen is not checked. A pixel outside the image is
  `other`.
- `cellState(kinds)` returns `filled` for two `item` pixels or more, `empty` for three `empty` pixels and no `item`
  one, and `unknown` otherwise.

### The look of an item (`item-look.ts`)

- `itemLook(image, grid, item)` returns the average color of each of 3 x 3 parts of an item, 27 numbers, and `looksLike(a, b)` whether two items have the same size and differ by at most 5 on average
  (`MAX_DIFFERENCE`). The [appraiser](appraiser.md#how-it-works) finds the user's tab again by it. The color of the background counts, since the blue of a sapphire is close to it.
- The red background of an item that the character cannot use counts as the blue one (`isUnusable()`), since it changes with the character. In a crop of 36 pieces of gear, red alone changed a look by 2.5 to 14.8.
- It leaves out an eighth of a cell at the edge, where the search of the stash draws a frame. The item under the mouse has no look, since its background is green.
- That search also makes the art of every other item gray, and a ruby and a sapphire then look the same. So `withLooks()` gives no look in a picture with a search: one with a frame on two sides of an
  item (`hasFrame()`), or with more than half of the items gray (`GRAY_SPREAD`), as when the search finds none. On 2027-01-01, in crops of real tabs, 6 of 37 and 2 of 2 items had such a frame with a
  search, and no side of 70 items without one. 30 of 37 items were gray with a search, and 6 of 34 without one.
- On 2027-01-01, in crops of real tabs, an item differed from itself by at most 1.2 with noise and mixed colors, and by 4.8 when the game window had moved by up to 5 pixels. Of the 439 pairs of items of
  one size in `full-tab-2160.png`, most of them gray, 19 of 20 differed by more than 9, and 8 pairs looked the same. `item-look.test.ts` checks the crops.
- The looks of a full quad tab took about 40 ms in Node on that day.

### The state (`stash-detector.ts`, `use-stash-detector.ts`)

- `createStashDetector(sources)` returns `{ state, update, show, showRitual, showWithoutPicture, hide }`. `state` (`DetectorState`, a `shallowReactive`)
  holds `open`, `quad`, `folder`, `controller`, `ritual`, `size`, `items` and `grid` (in CSS pixels of the overlay, from `stashGrid()`).
- `show(frame)` maps the overlay into the frame with `frameMapping()`, reads `sampleArea()`, and runs `readGridLayout()`. With a grid it takes
  the items with `findItems()` ([stash-pricing-mode.md](stash-pricing-mode.md)) and their looks, opens the marks and returns true. Without one it
  returns false and opens nothing. `showRitual(frame)` does the same for the window of a Ritual.
- `update()` places the grid for the settings and the window size, and closes the marks while their prices are off. Before a frame showed a
  grid, it is that of a normal tab outside a folder.
- `useStashDetector()` is the app's one detector, a `createGlobalState`, and calls `update()` when one of those changes.

## Invariants

- **No reading without a key press, and one per press.** Main denies a request that no press allows.
- Main grants a capture and never reads a frame. The page keeps the picture while the press is handled, and that of a Ritual in memory
  until its boxes hide or the next picture, since each click finds the items in it again. It stores, logs and sends none of it but the
  image of the reward names.
- Window capture shows the game window's own content, so the overlay window over it is not in the picture.

**Dependencies.** Electron's `session`, `desktopCapturer`, `BrowserWindow` and `screen`, `uiohook-napi` and the client log.

**Tests.** In `app/main/specs/`, `game-capture.test.ts` sends requests through a fake desktop on each platform: with and without
a press, late, twice, with a key held down, from other frames, for audio, and with no window of the title.
`reading-input.test.ts` sends mouse and key events through the fake hook, also at 150% display scale, and
`button-shield.test.ts` reads the windows that cover the buttons. `shortcuts.test.ts` checks `onTrigger`.

In `app/renderer/specs/web/`, `screen-reading/game-frame.test.ts` checks that every way out of the capture ends it, and
`screen-reading/use-screen-reader.test.ts` presses the hotkey over pictures of a panel, a stash and neither in
each kind of area, without one and with that of a closed game, counts the readings, and reads the notes and what main is told. In `stash-prices/`,
`stash-detector.test.ts` shows drawn tabs of each layout, a grid correction and a scaled
display. `cell-classifier.test.ts`
reads the corner samples of all 144 cells of the reference screenshot (`reference-cells.ts`), `grid-lines.test.ts` crops
of a real tab of each layout (`grid-captures.ts`), and `stash-grid.test.ts` checks the grid at several window sizes.
`screen-matrix.test.ts` draws every tab and every place of a Ritual at common window sizes, up to a pixel off, and checks that
the marks are on the grid and, but for quad tabs, that each item is found. When a bug report names a window size, add it to
`WINDOWS` there. It places the pictures with `stashGrid()` and `ritualGrid()`, so it does not check the measured places themselves.
`synthetic-stash.ts` draws tabs from the reference colors with noise on every pixel. `config-upgrade.test.ts` checks the
`< 46` and `< 51` steps.
