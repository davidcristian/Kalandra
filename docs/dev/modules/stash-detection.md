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
  seconds (`REPEAT_MS`) after its last call, which is a key held down. `main.ts` calls it through `Shortcuts.onTrigger`
  for the target `read-screen`, and a false result keeps the press from the page.
- It grants the game window only when all of these hold: `process.platform` is `win32`; the last `update()`
  turned it on; the request comes from the main frame of the overlay window's page (`isSameFrame()` with
  `OverlayWindow.pageFrame`), so a web view or a browser tab gets nothing; it asks for video alone; and a press allows
  it. The game window is the one that `desktopCapturer.getSources()` lists with the name of the `windowTitle` setting. It
  lists the windows with a thumbnail size of 0, which captures none of them.
- Every other request gets `null`, which rejects the page's `getDisplayMedia()` promise.
- It writes each result to the log once, and again only after a different result: `warn [GameCapture] Denied a
  capture: <reason>`, `warn [GameCapture] Found no window named "<title>"`, `error [GameCapture] Cannot list the
  windows: <message>` or `info [GameCapture] Captures the window "<title>"`.
- `update(enabled, windowTitle)` takes `stashCapture` or `expeditionPrices`, and `windowTitle`, of
  `CLIENT->MAIN::update-host-config` through `passHostConfig()` ([ipc.md](ipc.md)).

### The hotkey in the page (`app/renderer/src/web/screen-reading/`)

- `game-frame.ts`: `captureFrame(env)` asks for the capture, waits up to 3 seconds in all for its start and its first frame, copies it and stops
  every track, also after a failure. `readGameWindow()` is that with the page's video element and `OffscreenCanvas`, and
  returns a `GameFrame`: its `size`, and `read(area)`, which draws the top left part at `scale` without smoothing.
- `use-screen-reader.ts`: `useScreenReader()` is the app's one handler of `MAIN->CLIENT::widget-action` with the targets
  in `app/ipc/screen-reading.ts`. `read-screen` hides the marks when they show. Otherwise it reads one frame and gives it to
  the Expedition prices, outside a town and hideout, and then to the stash detector, in one. While the area is not known,
  as after a start without an area in the end of the log, it tries both. A frame of another area without rewards or a Ritual also goes to the stash detector, since the log can be that of another install. It reads nothing when no feature can use the frame.
- It tells main what shows with `OVERLAY->MAIN::reading-shown`, hides both on `close-reading`, and searches the row of a
  `reading-button`. A change of the area hides both, and a hideout calls `enterHideout()` of the reader.
- A click on the button of the pricing mode takes a new picture (`readOpenTab()` in `read-open-tab.ts`), since the player can have changed the
  tab. The listed tab then shows its prices without the mode, and without a stash in the picture the marks go.
- `button`, drawn by `OpenButton.vue` while the game is active, reads the window as the hotkey does, one picture per click: main gives
  the click to the page only when `allowOnce()` allows it. It shows with `showButton` while a feature can show something in the
  area and nothing shows yet.
- Controller buttons start the same reading as the hotkey: [renderer-controller.md](renderer-controller.md).
- `note` is the text that `ScreenNote.vue` draws in the middle of the right edge: the key for 5 seconds
  (`REMINDER_MS`) after the player enters a hideout or a logbook, or for 8 seconds (`RESULT_MS`) what a press did not
  find or why it failed. For 10 seconds (`BLOCKED_MS`) after the last block, once per start, it says that the trade site refused a search of the
  queue with status 403 (`queueBlocks` in `stash-prices/queue-block.ts`), and names the alternative price checking where
  that can help. A new press or another area removes it. `OverlayWindow.vue` counts it in `render-state`.
- `price-overlay.ts`: `overlayPrices(config)` returns which prices are on: those with their own switch on while `Config.priceOverlay`
  (false, the `< 63` step) is on. Every feature reads its switch through it. `priceOverlayModel()` is the main switch: it turns all
  of them on when none is, and sets the menu button of the stash prices widget. `PriceSwitch.vue` is the switch of each page. `readLogModel()`, the switch of `readClientLog` on the General page, turns the main one off with it, and so does `suggestedPriceModel()`, the estimated value.
- `settings.ts`: `Config.screenReading` holds `key` (F6), `hideStashNote` (true, and false in a config from before 0.23.0), `hideRemnantNote`
  (false), `showButton` (true, the `< 57` step) and `buttonOnRight` (false, the `< 62` step). `addScreenReading()`, the `< 51` step, takes the key from the `toggleKey` that the stash prices widget had, and
  else F6, or none when the config uses F6 for something else. `ClientLogBox.vue`, also on the Leveling page, asks for `readClientLog`, without which, or the estimated value, the main switch cannot go on, and names the `log-problem` that main sent. `settings-price-overlay.vue` is the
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
- A normal tab has 12 cells on a side and a quad tab 24, in the same area. `needsQuad(listings)` returns true when a
  listing reaches past the 12th column or row (`x + w` or `y + h` above 12). The trade site does not name the kind of a
  tab, so other tabs need the frame or the setting.
- `stashGrid(view, layout, correction, blackBar)` returns the grid (`left`, `top`, `cell`) in CSS pixels of the overlay, which
  covers the game window's client area, moved right by the black bar, for a `Viewport` (the overlay's CSS size and its device pixel ratio). A
  `GridCorrection` adds `left`, `top` and `cell` (the cell of a normal tab) in pixels of the game window (`unit`
  `px`, divided by the device pixel ratio) or in percent of the window height (`%`). A value that is not a number
  counts as 0, and a cell stays at least 1 pixel wide.
- `frameMapping(frame, view)` returns where the overlay is in a captured frame: a windowed game's frame also has its
  title bar and borders, so the client area is centered across and at the bottom, and a frame smaller than the window
  scales it down. `gridInFrame()` and `scaleGrid()` move a grid into the frame and into a scaled copy of it.
- `sampleArea(frame, normal)` returns the part of the frame to read, from its top left corner to the far corner of
  the grid, and the scale that makes a quad cell 32 pixels wide (`SAMPLE_CELL`), or 1 when it is narrower in the
  frame. At 16 pixels a test put the corner samples on the grid lines.

- `leftBlackBar(frame, mapping)` in `black-bar.ts` returns the width of the black bar on the left, which the game draws when
  its picture is narrower than the window: the columns whose pixels are all at 10 or less. It reads the left half.
  It is tested on drawn pictures only, and finds no bar under something bright, such as a frame counter.
- `wideWindowBar(size)` returns the width of that bar from the window's size, since the game draws at most 2.4 times as wide as
  high. Only the [expedition prices](expedition-prices.md) use it ([refinement 133](../refinements/tasks/133-black-bars-outside-the-stash.md)).

### The lines of the grid (`grid-lines.ts`)

- `readGridLayout(image, gridOf)` returns the `TabLayout` of the grid in a frame, for any normal or quad tab, or null. In
  the game a brown line separates the cells, 24 to 70 brighter than the empty cells beside it, also over the background of an item, and a quad tab has lines
  at half the distance.
- It reads each side of the 24 x 24 cells at four points, with the brightest pixel within 8% of a cell, and skips a side
  unless the pixels at 15% of a cell on both sides of it are of an item's background or an empty cell, since item art hides
  the line. A side has a line when it is 10 brighter.
- The place is the one of `GRID_PLACES` with the most lines of a normal tab in both directions, with at least 50% of the
  horizontal ones, since scaling the frame without smoothing drops some thin lines, and 15% of the vertical ones: over a
  controller stash, a wrong place had up to 81% of the horizontal lines and at most 3% of the vertical ones. The kind is quad when 50% of the lines between them are there and normal
  when at most 20% are, in both directions. Fewer than 12 readable sides, as when art covers a full tab, or anything else gives null.
- In screenshots of all four layouts, empty, the right layout had 63% or more of its lines, also at 0.61 of the size, and
  the horizontal lines at the other folder position none. The 7 full columns of the reference screenshot also give a
  normal tab. A grid more than about 2 pixels off at a window height of 1125 gives
  null, so the user then needs the grid correction.

### The cells and the match (`cell-classifier.ts`, `tab-match.ts`)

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
- `expectedCells(listings, side)` marks the cells under each listing (`x`, `y`, `w`, `h`), and
  `compareLayout(states, expected)` returns `itemCells` (the cells under the listings), `items` (their share that is
  `filled`) and `cells` (the share of all cells that is `filled` under a listing and `empty` elsewhere).
- `showsTab(match)` holds for at least one item cell and at least 90% (`MIN_AGREEMENT`) of `items` and of `cells`, or
  99% of `cells` (`MIN_FEW_AGREEMENT`) with fewer than 3 item cells, since other tabs can be nearly as empty. The item share keeps a mostly empty tab or a dark scene from matching a tab with few items, and the
  cell share keeps another tab with items in the same places from matching. Items the listings do not have, such as
  new ones and ones with a price, count against `cells`: 14 such cells of a normal tab and 57 of a quad tab still match.
- `readLayouts(image, gridOf, listings, shown)` compares the image with the layout `shown` that `readGridLayout()`
  returned, or, when it is null, at each of `GRID_PLACES`, as a quad tab, and also as a normal tab when the listings
  fit one (`needsQuad()`). Listings that need a quad tab are compared with that alone. It returns a reading for each layout, with its `TabLayout`,
  `seen` and the `states` of its cells. `bestReading()` returns the one that shows the tab, or else the one with the
  higher `cells`.

### The state (`stash-detector.ts`, `use-stash-detector.ts`)

- `createStashDetector(sources)` returns `{ state, update, show, hide }`. `state` (`DetectorState`, a `shallowReactive`)
  holds `open`, `quad`, `folder`, `controller` and `grid` (in CSS pixels of the overlay, from `stashGrid()`).
- `show(frame)` maps the overlay into the frame with `frameMapping()`, reads `sampleArea()`, and runs `readGridLayout()` and
  `readLayouts()`. It returns `tab` and opens the marks when a layout shows the tab. When the account has more listings
  than were read (`hasUnread()`), 90% of the item cells are enough, since each cell of an unread item looks like a
  difference. Otherwise it returns `other-tab`, or `no-items` before there is a listing, and opens the grid that the frame shows with
  the items of the picture. `mismatch` holds that result until the marks hide or another picture shows, and listings that need a quad
  tab do not change such a grid. Without a grid it returns `no-grid` and opens nothing. On `no-grid` it measures the black
  bar and looks once more beside it, in the same frame. It keeps a bar that showed a grid until the window size changes. Without a frame, `show(null)`
  opens the marks where the state is.
- `update()` places the grid for the settings, the listings and the window size, and closes the marks while the widget is
  off. Listings that need a quad tab set `quad`, and it stays when the item past the 12th column goes. Before both, and
  after the tab name or `quadTab` changes, `quad` is the `quadTab` setting. Before a frame showed a grid, `folder` and `controller` are the `folderTab` and `controllerLayout` settings.
- `useStashDetector()` is the app's one detector, a `createGlobalState`, and calls `update()` when one of those changes.
- After `tab`, the screen reader calls `tabOpened()` of the stash reader, for up to 3 checks, and after `other-tab` and
  `no-items` for one, since the listings can be older than the tab.
- `DetectionLine.vue` is the panel's line under the status, which names the key that shows or hides the marks. Its tooltip
  gives the grid in pixels of the game window.

### The settings (`widget.ts`, `DetectionSettings.vue`)

- `StashPricesWidget` has `captureEnabled` (true, **Detect tab automatically**), `quadTab` (false), `folderTab` (false), `controllerLayout` (false) and
  `gridCorrection` (`unit` `px`, `left`, `top` and `cell` 0), which the `< 46`, `< 50`, `< 64` and `< 65` steps set
  ([config.md](config.md)).
- `DetectionSettings.vue` has the capture checkbox, the quad tab, folder and controller settings while the capture does not find the tab, and the grid correction: a unit and the left,
  top and cell size values, each limited to -1000 to 1000 by `clampCorrection()`, a value that is not a number being 0.
  Under them, **Show grid** sets `alignmentView`, which draws every cell of the grid over the game.

## Invariants

- **No reading without a key press, and one per press.** Main denies a request that no press allows.
- Main grants a capture and never reads a frame. The page keeps the picture while the press is handled, and stores, logs and
  sends none of it but the image of the reward names.
- Window capture shows the game window's own content, so the overlay window over it is not in the picture.

**Dependencies.** Electron's `session`, `desktopCapturer`, `BrowserWindow` and `screen`, `uiohook-napi`, the client log,
and the listings of the reader ([renderer-stash-prices.md](renderer-stash-prices.md)).

**Tests.** In `app/main/specs/`, `game-capture.test.ts` sends requests through a fake desktop on each platform: with and without
a press, late, twice, with a key held down, from other frames, for audio, and with no window of the title.
`reading-input.test.ts` sends mouse and key events through the fake hook, also at 150% display scale, and
`button-shield.test.ts` reads the windows that cover the buttons. `shortcuts.test.ts` checks `onTrigger`.

In `app/renderer/specs/web/`, `screen-reading/game-frame.test.ts` checks that every way out of the capture ends it, and
`screen-reading/use-screen-reader.test.ts` presses the hotkey over pictures of a panel, a stash, another tab and neither in
each kind of area, counts the readings, and reads the notes and what main is told. In `stash-prices/`,
`stash-detector.test.ts` shows drawn tabs of each layout, another tab, unread items, a grid correction and a scaled
display. `tab-match.test.ts` matches drawn tabs with new items, scenes and grids that are off. `cell-classifier.test.ts`
reads the corner samples of all 144 cells of the reference screenshot (`reference-cells.ts`), `grid-lines.test.ts` crops
of a real tab of each layout (`grid-captures.ts`), and `stash-grid.test.ts` checks the grid at several window sizes.
`synthetic-stash.ts` draws tabs from the reference colors with noise on every pixel. `config-upgrade.test.ts` checks the
`< 46` and `< 51` steps.
