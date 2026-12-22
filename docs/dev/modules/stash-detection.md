# Stash detection: finding the open stash tab in the game

**Purpose.** The stash prices feature ([renderer-stash-prices.md](renderer-stash-prices.md)) marks the items of one
stash tab while the user has that tab open in the game. On Windows the overlay page finds that out from a capture of
the game window, which only main can grant ([ADR-0004](../adr/ADR-0004-process-boundary.md)), under the rules of
[ADR-0013](../adr/ADR-0013-game-capture.md). The [Expedition prices](expedition-prices.md) use the same capture. This document covers the capture handler in main, and the grid, the
cells, the match and the capture loop in the renderer. Code that marks the items over the stash reads `open`, `quad`,
`grid` and `source` from `useStashDetector().state`.

## Public contract

### The capture handler (`main/src/windowing/GameCapture.ts`)

- `GameCapture.handleRequest(request, answer)` handles each `navigator.mediaDevices.getDisplayMedia()` request of
  the default session. `main.ts` passes it to `session.defaultSession.setDisplayMediaRequestHandler()` after it
  creates the overlay window.
- It grants the game window only when all of these hold: `process.platform` is `win32`; the last `update()`
  turned it on; the request comes from the main frame of the overlay window's page (`isSameFrame()` with
  `OverlayWindow.pageFrame`, by process and routing number), so a web view or a browser tab gets nothing; and the
  request asks for video alone. The game window is the window that `desktopCapturer.getSources()` lists with the
  name of the `windowTitle` setting, the title `electron-overlay-window` attaches to. It lists the windows with a
  thumbnail size of 0, which captures none of them.
- Every other request gets `null`, which rejects the page's `getDisplayMedia()` promise.
- It writes each result to the log once, and again only after a different result: `warn [GameCapture] Denied a
  capture: <reason>`, `warn [GameCapture] Found no window named "<title>"`, `error [GameCapture] Cannot list the
  windows: <message>` or `info [GameCapture] Captures the window "<title>"`.
- `update(enabled, windowTitle)` takes `stashCapture` or `expeditionPrices`, and `windowTitle`, of `CLIENT->MAIN::update-host-config`
  through `passHostConfig()` ([ipc.md](ipc.md)). The renderer sets `stashCapture` when the stash prices widget's
  `enabled` and `captureEnabled` are both on.

### The grid (`renderer/src/web/stash-prices/stash-grid.ts`)

- The Path of Exile 2 UI scales with the window height, and the stash panel is on the left. `GRID_LEFT`, `GRID_TOP`
  and `GRID_CELL` give a normal tab's grid as fractions of the height: at 1920 x 1080 its top left corner is at
  17, 161 and a cell is 52.5 pixels wide. The cell size and the left edge come from
  `docs/reference-images/DumpSortCurrency.jpg`, a 3840 x 2160 screenshot cropped without its top, and the top from a
  1920 x 1080 screenshot of the stash in the game with the overlay's marks in it, which put the grid 34.5 pixels under
  the first estimate from the HUD of `HoverImageStrip.jpg`. Other sizes and aspect ratios are not measured, and
  [refinement 120](../refinements/tasks/120-stash-grid-alignment.md) would find the grid from the frames.
- Those are the numbers of a tab in a folder, whose row of tabs moves the grid down by `FOLDER_ROW`, 47 / 1440 of the
  height. Two 2560 x 1440 screenshots, one of each kind, gave it. A tab outside a folder has its top at 125.75 at
  1920 x 1080. `TabLayout` holds `quad` and `folder`, the two things that place a grid.
- A normal tab has 12 cells on a side and a quad tab 24, in the same area. `needsQuad(listings)` returns true when a
  listing reaches past the 12th column or row (`x + w` or `y + h` above 12). The trade site does not name the kind of a
  tab, so other tabs need the frame or the setting.
- `stashGrid(view, layout, correction)` returns the grid (`left`, `top`, `cell`) in CSS pixels of the overlay, which
  covers the game window's client area, for a `Viewport` (the overlay's CSS size and its device pixel ratio). A
  `GridCorrection` adds `left`, `top` and `cell` (the cell of a normal tab) in pixels of the game window (`unit`
  `px`, divided by the device pixel ratio) or in percent of the window height (`%`). A value that is not a number
  counts as 0, and a cell stays at least 1 pixel wide.
- `frameMapping(frame, view)` returns where the overlay is in a captured frame: a windowed game's frame also has its
  title bar and borders, so the client area is centered across and at the bottom, and a frame smaller than the window
  scales it down. `gridInFrame()` and `scaleGrid()` move a grid into the frame and into a scaled copy of it.
- `sampleArea(frame, normal)` returns the part of the frame to read, from its top left corner to the far corner of
  the grid, and the scale that makes a quad cell 32 pixels wide (`SAMPLE_CELL`), or 1 when it is narrower in the
  frame. At 16 pixels a test put the corner samples on the grid lines.

### The lines of the grid (`grid-lines.ts`)

- `readGridLayout(image, gridOf)` returns the `TabLayout` of the grid in a frame, for any normal or quad tab, or null. In
  the game a brown line separates the cells, 24 to 70 brighter than the empty cells beside it, also over the background of an item, and a quad tab has lines
  at half the distance.
- It reads each side of the 24 x 24 cells at four points, with the brightest pixel within 8% of a cell, and skips a side
  unless the pixels at 15% of a cell on both sides of it are of an item's background or an empty cell, since item art hides
  the line. A side has a line when it is 10 brighter.
- The place is the folder position where at least 50% of the horizontal lines of a normal tab are there: scaling the
  frame without smoothing drops some thin lines. The kind is quad when 50% of the lines between them are there and normal
  when at most 20% are, in both directions. Fewer than 12 readable sides, as when art covers a full tab, or anything else gives null.
- In screenshots of all four layouts, empty, the right layout had 63% or more of its lines, also at 0.61 of the size, and
  the horizontal lines at the other folder position none. The 7 full columns of the reference screenshot also give a
  normal tab. A grid more than about 2 pixels off at a window height of 1125 gives
  null, so the user then needs the grid correction, and `quadTab` for a quad tab.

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
  cell share keeps another tab with items in the same places from matching. Items the listings do not have yet, such as
  new items before the next check of the tab, count against `cells`: 14 such cells of a normal tab and 57 of a quad tab still
  match. So a quad tab with many more items than the newest 100 is not seen by its listings, and the hotkey teaches it
  ([refinement 130](../refinements/tasks/130-full-quad-tab-not-seen-by-listings.md)).
- `readLayouts(image, gridOf, listings, shown)` compares the image with the layout `shown` that `readGridLayout()`
  returned, or, when it is null, in a folder and outside one, as a quad tab, and also as a normal tab when the listings
  fit one (`needsQuad()`). Listings that need a quad tab are compared with that alone. It returns a reading for each layout, with `quad`, `folder`,
  `seen` and the `states` of its cells. `bestReading()` returns the one that shows the tab, or else the one with the
  higher `cells`.

### The memory of the tab (`tab-memory.ts`)

- The listings are as old as the last check, so they stop matching once the user moves items. `createTabMemory()`
  keeps the cell states of the last frame that showed the tab, in memory only. `match(readings, open)` returns the
  reading that the listings match, else the one that those states match. For the saved states, 90% of all cells must
  be the same, and 90% of the item cells, or 50% (`MIN_KEPT_ITEMS`) while the tab is open, since one frame can miss a
  large item. Each match saves the frame, so the memory follows the items that the user moves.
  It keeps the last 4 frames, and compares with the oldest too, since the last ones can show the stash half closed.
- `learn()` lets the next 20 frames (`FRAMES_TO_LEARN`) save a tab that the listings do not match, when 90% of its cells
  are readable and one holds an item. `active()` says that a frame can show the tab without listings. `forget()` drops the saved states. The detector calls `learn()` when the
  hotkey opens the tab, and `forget()` when the hotkey hides it, when the first listing comes or the
  last one goes, when the tab name changes, and on `stop()`. An open tab is learned again once its first listing comes.

### The capture in the page (`frame-source.ts`, `stash-detector.ts`, `detector-state.ts`, `use-stash-detector.ts`)

- `openGameCapture(env, frameRate)` calls `getDisplayMedia()` for video alone at that frame rate, plays the
  stream in a video element that is never in the page, and returns a `FrameSource`: `size()` (null before the first
  frame), `read(area)`, which draws the top left `width` by `height` pixels of the newest frame at `scale` without
  smoothing on one canvas per size, 3 at most, and returns its `ImageData`, `ended()` (every video track ended, as when the game
  window closes) and `close()`, which stops every track. A video that does not play stops the stream and rejects.
  `openCapture()` in `shared-capture.ts` opens it for the app, at 10 frames per second (`FRAME_RATE`). Stash detection
  and the Expedition prices get the same capture, which closes 2 seconds (`LINGER_MS`) after the last of them closed
  it. `browserCapture()` there is the page's `CaptureEnvironment`: `navigator.mediaDevices`, a
  `<video>` element and an `OffscreenCanvas` with `willReadFrequently`.
- `createStashDetector(sources)` returns `{ state, update, toggle, stop }`. `state` (`DetectorState`, a
  `shallowReactive`) holds `open`, `source` (`capture` or `hotkey`), `quad`, `folder`, `grid` (in CSS pixels of the overlay,
  from `stashGrid()`), `capture` (a `CaptureStatus`), `error` and `match` (the last frame's `TabMatch`).
- `update()` runs the capture only while a frame can change the result. Its `capture` is otherwise, in this order: `off`
  (the stash prices widget is off), `browser` (the page is not in Electron, `Host.isElectron`), `not-windows` (the
  user agent has no `Windows`), `setting-off` (`captureEnabled` is off), `no-items` (there are no listings, the
  memory is not `active()` and the alignment view is off), `no-stash` (`Client.txt` is read and the last area it names is no town or hideout, `isTownOrHideout()` in
  `client-log.ts`) or `paused` (the game window is not active). Each of these closes the capture. `off` closes the tab; the
  others but `paused` close a tab that the capture opened, and `paused` keeps it.
- While it may run, it asks once (`starting`), and then reads a frame every 100 ms (`FRAME_MS`, `running`): it maps
  the overlay into the frame with `frameMapping()`, reads `sampleArea()` and runs `readLayouts()` and the memory's `match()`. The
  tab opens after 2 frames in a row show it and closes after 2 miss it (`FRAMES_TO_CHANGE`). A request that fails or
  a frame that cannot be read is `failed` with its message; a capture that ends is `failed` with `the capture ended`.
  It sends each new message once to main's log as `Stash detection cannot capture the game window: <message>`, and
  asks again after 30 seconds (`RETRY_MS`). A capture that main grants after the detector stopped wanting it is
  closed at once.
- A tab that the hotkey opened and a frame shows changes to `source` `capture` at once, so the capture closes it. A
  failed capture closes a tab that the capture opened, and an area without a stash closes any tab as the player enters
  it.
- `quad` and `folder` are as the last frame that showed a grid had them, also a grid of another tab, for the alignment
  view and the hotkey. While the capture has the tab open, only a frame that shows the tab changes them. Listings that
  need a quad tab also set `quad`, and it stays when the item past the 12th column goes. Before both, and after the tab
  name or `quadTab` changes, `quad` is the `quadTab` setting. Before a frame showed a grid, `folder` is true.
- `toggle()` opens or closes the tab with `source` `hotkey`, and does nothing while the widget is off.
- `tabChanged()` runs when the capture sees the tab close and the memory's `changed(listings)` finds a new difference
  from the listings. The app then calls the reader's `expectChange(false)`, and `expectChange(true)` when the hotkey
  opens the tab.
- `useStashDetector()` is the app's one detector, a `createGlobalState`. It reads the widget's `enabled`,
  `captureEnabled` and `gridCorrection`, the reader's listings, the game's focus from `Host.focus` and the window's
  size and `devicePixelRatio`, and calls `update()` when one of them changes. `Host.focus` is the last
  `MAIN->OVERLAY::focus-change`, which main also sends to a page when it connects, so the capture of a reloaded page
  does not wait for the focus to move. It calls `toggle()` on `MAIN->CLIENT::widget-action` with the target
  `stash-prices-toggle` (`TOGGLE_TARGET` in `widget.ts`). `OverlayWindow.vue` creates it through
  `useStashHighlights()`.
- `DetectionLine.vue` is the panel's line under the status: `Stash tab seen.`, `Stash tab not seen.`, or `shown`
  or `hidden with the hotkey`, then what the capture does, such as `Capture: 96% of the item cells and 98% of all
  cells match.` or `Capture off: <reason>.` The panel shows only while the overlay is active, when the capture is
  `paused`, so the line then names the last capture's shares. Its tooltip gives the grid in pixels of the game window.

### The settings (`widget.ts`, `DetectionSettings.vue`)

- `quadTab` (false) is **The tab is a quad tab** on the page's reading settings, which the `< 50` step adds.
- `StashPricesWidget` has `captureEnabled` (true), `toggleKey` (null) and `gridCorrection` (`unit` `px`, `left`,
  `top` and `cell` 0). The `< 46` step adds them to a saved config ([config.md](config.md)).
- `shortcutActions()` adds `toggleKey` as a `trigger-event` with the target `stash-prices-toggle` and `keepModKeys`,
  so a held `Ctrl` stays down, while the widget is on ([ipc.md](ipc.md)).
- `DetectionSettings.vue`, under the reading settings of the Stash prices page, has the capture checkbox, the hotkey
  and the grid correction: a unit (pixels of the game window or percent of the window height) and the left, top and
  cell size values, each limited to -1000 to 1000 by `clampCorrection()`, a value that is not a number being 0. Under
  them, **Grid alignment view** sets `alignmentView`, which draws every cell of the grid over the game while the
  widget is on, also before the tab is seen ([renderer-stash-prices.md](renderer-stash-prices.md)).

## Invariants

- Main grants a capture and never reads a frame: the frames go to the page that asked, and main stores nothing.
- The page keeps one frame at a time in memory and reads a few pixels of it. No frame is stored, logged or sent; only
  the match leaves the detector.
- A capture that main granted runs until the page stops it. Turning the feature off denies the next request only.
- Window capture shows the game window's own content, so the overlay window over it is not in the frames.

**Dependencies.** Electron's `session`, `desktopCapturer` and `WebFrameMain` (types only in `GameCapture.ts`), and
`Logger`. The grid reads the listings' places from the reader ([renderer-stash-prices.md](renderer-stash-prices.md)).

**Tests.** `main/specs/game-capture.test.ts` sends requests through a fake desktop on each platform, with the
feature off and on, from the overlay page, a web view, another frame and a frame that is gone, for audio and without
video, with no window of the title and with a list that fails, and reads the log lines.
`overlay-window.test.ts` checks `OverlayWindow.pageFrame` with and without the overlay window, and
`host-config.test.ts` checks that `stashCapture` and `windowTitle` reach `GameCapture.update()`.
`renderer/specs/web/stash-prices/stash-grid.test.ts` checks the grid at several window sizes, both tab kinds, each
correction unit, a frame of a borderless, a windowed and a scaled game, and the reference screenshot's cells.
`cell-classifier.test.ts` reads the colors of a tab and the corner samples of all 144 cells of the reference
screenshot (`reference-cells.ts`), and classifies drawn tabs. `SyntheticFrame` in `synthetic-stash.ts` draws them from
the reference colors: navy and red items with art in their middle, clover in the empty cells, grid lines, noise on
every pixel, over a scene of random colors. `tab-match.test.ts` matches a drawn tab, the same tab with 10 and 20 new
items, a scene, a dark scene, an empty tab, another tab, a grid off by half a cell, quad tabs, tabs in a folder and outside one, and too few items.
`frame-source.test.ts` opens the capture with a fake stream, video and canvas, and `shared-capture.test.ts` shares one. `stash-detector.test.ts` drives the
detector with fake timers and `FakeScreen` in `fake-capture.ts`, which shows drawn frames and scales them as a canvas
does: each reason the capture does not run, 2 frames to open and to close, a windowed game, a quad tab, a frame of
twice the size, failures, retries and their log lines, an ended capture, a late grant, the hotkey and the layout it
gives a quad tab. `stash-detector-hotkey.test.ts` moves items after the last check, opens tabs that the listings do not
match with the hotkey, and closes the stash after each. `stash-detector-layout.test.ts` checks the grid of a quad and a
normal tab: the alignment view on an empty tab without listings, the setting, the hotkey without a capture, items in the top left
quarter, moves between the two kinds, and the tab that the hotkey teaches.
`grid-lines.test.ts` reads crops of a real tab of each of the four layouts (`grid-captures.ts`) at three scales, and drawn tabs from empty to full, and the full columns of the
reference screenshot. `stash-detector-layout.test.ts` also teaches a full and an almost full quad tab with 100 listings.
`use-stash-detector.test.ts` runs the app's detector with a fake page, the hotkey, the settings and a focus that main
sent before the detector started, and `stash-prices-widget.test.ts` renders the line. `stash-prices-settings.test.ts`
sets the detection settings, `shortcut-actions.test.ts` reads the hotkey, and `config-upgrade.test.ts` checks the
`< 46` step.
