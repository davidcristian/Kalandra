# The config: Config.ts defines it, ConfigStore stores it

**Purpose.** The config is every setting Kalandra keeps for a user: the overlay key, the chat commands, the
league, the language, and each widget's settings and position. `app/renderer/src/web/Config.ts` defines it, gives its
defaults and upgrades a saved one, and `app/main/src/host-files/ConfigStore.ts` reads and writes it as
`apt-data/config.json` (`%APPDATA%\kalandra\apt-data\config.json` on Windows). Users install a new version over the
old one and keep that file, so a saved config must survive every update: this is
[the one hard rule](../../../app/AGENTS.md#the-one-hard-rule), and
[ADR-0003](../adr/ADR-0003-config-survives-updates.md) gives its reasons. The flow from file to settings is in
[architecture.md](../architecture.md#the-config-from-file-to-settings).

## Public contract

`app/renderer/src/web/Config.ts`:

- `Config` is the type of the whole config. Its fields: `configVersion`, `leagueId?`, `overlayKey`,
  `overlayBackground`, `overlayBackgroundClose`, `overlayAlwaysClose`, `alwaysShowOverlay`, `disableSettingsAnimation`, `autoSaveSettings`, `hideOverlayOnBlur`, `restoreClipboard`,
  `showAttachNotification`, `commands` (each with `text`, `hotkey` and `send`), `clientLog`,
  `windowTitle`, `logKeys`, `accountName`, `stashScroll`, `language`, `preferredTradeSite`, `newTradeSite`, `realm`, `fontSize`, `fontFamily`, `theme`,
  `widgets`, `logItems` (whether the Library widget can write items to a CSV file), `exactGemLevels`,
  `setupShown`, `tipsFrequency` (a `TipsFrequency`) and `readClientLog`.
- `defaultConfig()` returns a new default config with `configVersion` 86. Among its defaults: `overlayKey` is
  `Shift + Space`, `windowTitle` is `Path of Exile 2`, `language` is `en`, `realm` is `pc-ggg`, `fontSize` is 16, `fontFamily` is `fontin`, `theme` is `slate`,
  `stashScroll`, `restoreClipboard` and `autoSaveSettings` are true, and `alwaysShowOverlay`, `hideOverlayOnBlur`, `readClientLog` and `logItems` are false.
  `commands` has six entries: `/hideout` on `F5`, `/exit` on `F9`, and `@last ty`, `/invite @last`,
  `/tradewith @last` and `/hideout @last` with no hotkey. `widgets` has one `initInstance()` of each single
  instance widget and the `defaultInstances()` of each multi instance one, in the order of
  `app/renderer/src/web/overlay/widget-registry.ts`, with `wmId` numbered from 1.
- `upgradeConfig(config)`, exported for the tests, runs each `if (config.configVersion < N)` step in order on a parsed config.
  A step sets what version N added and ends with `config.configVersion = N`. A step that adds a widget adds that
  widget's default instance from `defaultConfig()` with the next free `wmId`, and takes the index to insert at from
  `findIndex()`. The `< 29` and `< 30` steps pass the item search `wmId` to `splice()` as an index instead, and the
  `< 45` step appends its widget.
  `defaultConfig()` has no image strip and no Delve grid, so the `< 3` step takes its `Cheat sheets` strip, with
  the Path of Exile 1 syndicate sheet, and its Delve grid from `cheatSheetsDefault()` and `delveGridDefault()` in
  `app/renderer/src/web/removed-widgets.ts`. `DelveGridWidget` there is the type the `< 16` step reads. The `< 30`
  step takes its library widget from `libraryDefaultWithModOptions()` in
  `app/renderer/src/web/library/saved-mod-options.ts`, the default of version 42, whose profile has the `modOpts`
  that the `< 33` step sets. `LibraryWidgetWithModOptions` there is the type the `< 33` step reads.
- `repairSavedConfig(config)` in `app/renderer/src/web/config-repair.ts` is what the `< 36` step runs. It sets
  `overlayAlwaysClose` to false when it is missing, since no step adds it to a config from Awakened PoE Trade. It
  keeps the first library widget, which the settings window and the hotkeys read, and removes the others: a v0.14.0
  install saved version 29 with its library widget, so the `< 30` step added a second one. When neither the library
  nor the XP tracker follows item search, as in some configs from before version 12, it moves both there.
- `nameDefaultMarksByRef(config)` in `app/renderer/src/web/map-check/saved-marks.ts` is what the `< 37` step runs. Map
  check marks name a modifier by its stat ref from version 37 on, and older ones by its text in the language of that
  time. The step names the four default marks of earlier versions, which are English text, by ref. The other marks
  need the game data, which loads after `upgradeConfig()`, so `app/renderer/src/main.ts` converts them after each data
  load ([renderer-widgets.md](renderer-widgets.md#invariants)).
- `addKeysWithoutStep(config, defaults)` in `config-repair.ts` is what the `< 38` step runs. Awakened PoE Trade
  added `language`, `restoreClipboard`, `clientLog`, `gameConfig` and two hotkeys to its defaults without a new
  version, and a new install of versions 15 to 21 has no item search `ocrGemsKey`. The step sets those four keys,
  the item check `craftOfExileKey`, the Delve grid `toggleKey` and the item search `ocrGemsKey` to their values in
  `defaultConfig()` where the saved config has none, and keeps a saved value, `null` included. `defaultConfig()`
  has no Delve grid, so the step sets its `toggleKey` to `undefined`, which the saved file leaves out.
- `namePresetEntries(config, englishDefaults)` in `app/renderer/src/web/stash-search/presets.ts` gives each stash
  search entry whose text is one of the English defaults the `preset` that makes it search that game text in the
  game language ([renderer-widgets.md](renderer-widgets.md#stash-search-presets)). It keeps the entry's text. The
  `< 39` step names `Currency`, `"Rarity: Normal"` and `Trials:`, and the `< 40` step `"Martial Weapon"` and
  `"Waystone Tier"` (`ENGLISH_DEFAULTS_40`).
- `removePathOfExile1Widgets(config)` in `removed-widgets.ts` is what the `< 41` step runs. It removes every
  `delve-grid` widget and every image strip image whose `url` is `syndicate.jpg`, the Path of Exile 1 sheet that
  `app/renderer/public/images/` no longer has. A strip whose only images were that sheet goes too when its title is
  `Cheat sheets`, the default strip's, or empty, a strip added from the menu; a strip the user named or emptied
  stays. An uploaded image is named by its MD5 hash, so the step keeps every image the user added.
- `moveMartialWeaponAugments(config)` in `app/renderer/src/web/price-check/saved-augments.ts` is what the `< 42` step
  runs. The item editor saved the martial weapon set of augments under `maritalWeapon`, while the price check reads
  `martialWeapon`. On each price check widget the step moves that set to `martialWeapon` and removes the old key.
  A `martialWeapon` set that is already there stays, since it is the one the price check applied.
- `removeModOptions(config)` in `app/renderer/src/web/library/saved-mod-options.ts` is what the `< 43` step runs. It
  deletes `modOpts`, mod options that no code read, from each profile of each library widget and keeps the other
  profile fields. A library widget without profiles, and a profile that is not an object, stay as they are.
- The `< 44` step sets `suggestedPrice` to true on each price check widget that has no value for it, so the
  estimated value is on after an update, as in a new config.
- The `< 45` step passes `stashPricesDefault()` from `app/renderer/src/web/stash-prices/widget.ts` to `addNewWidget()` in
  `missing-widgets.ts`, which appends it with the next free `wmId` unless the config has a stash prices widget. It
  is off and has `menu::skip` ([renderer-stash-prices.md](renderer-stash-prices.md)).
- The `< 46` and `< 47` steps run `addDetectionSettings()` and `addHighlightSettings()` from
  `stash-prices/saved-settings.ts`, which give a stash prices widget each setting it lacks: `captureEnabled` true, `toggleKey`
  null and `gridCorrection` in pixels with 0 for each value, then `highlightValuable` and `highlightTrash` true, `trashThreshold` 1 `chaos` and `alignmentView` false. The `< 48` step
  runs `addWaystoneMarks()` in `map-check/saved-marks.ts`: Gold found and Abyss marks get a copy under their Waystone ref.
  The `< 49` step sets `expeditionPrices` of a price check widget to false ([expedition-prices.md](expedition-prices.md)),
  `addQuadTab()` in `< 50` sets a stash prices widget's `quadTab` to false, `addTabPlace()` in `< 64` its `folderTab` to true and `controllerLayout` to false, and `addScreenReading()` in `< 51` moves its `toggleKey` to `screenReading`.
  `< 53` sets `showReferral` to true, and `addControllerConfig()` in `< 54` adds `controller` with the buttons of `< 52`, and `addOverlayButtons()` in `< 55` gives the overlay key L3 and R3 when both are free. `< 56` sets `alternativePricing` to false, and `< 57` `screenReading.showButton` to true. `< 58` removes `screenReading.searchKey` and its controller buttons, `< 59` sets `ritualPrices` to false, `< 60` `alwaysShowOverlay` to false, `< 61` `disableSettingsAnimation` to false, `< 62` `screenReading.buttonOnRight` to false, and `addPriceOverlay()` in `< 63` `priceOverlay` to whether any prices over the game are on. `resetUnusedFolder()` in `< 65` sets `folderTab` to false while stash prices are off and the grid correction is 0, since a config in use keeps its place. `< 66` removes `showReferral`, `< 67` sets `autoSaveSettings` to false, `< 68` replaces `enableAlphas` and `alphas` by `logItems`, `< 69` sets `exactGemLevels` to false, and `addSearchDefaults()` in `< 70` replaces the price check's `rememberCurrency` and `rememberListingType` by `defaultCurrency` and `listingType`. `< 71` sets the item check `filterBladeKey` to null, `< 72` the price check `showItemCheck` to false, and `addMaxItems()` in `< 73` the stash prices `maxItems` to the slots of a regular or a quad tab. `< 74` removes `gameConfig`. `addAppraiser()` in `< 75` moves the settings of the searches in the background to the widget of the [appraiser](appraiser.md), on unless `alternativePricing` was, and `removeListingSettings()` then removes `alternativePricing` and the stash prices `intervalMinutes`, `searchBudget`, `maxItems` and `captureEnabled`, and hides the panel they had. `removeTabSettings()` in `< 76` removes the stash prices `tabName`, `quadTab`, `folderTab` and `controllerLayout`. `< 77` adds that widget to a config without it, and `< 78` sets the price check `browserLink` to true. `< 79` sets `newTradeSite` to false, `addSavedPrices()` in `< 80` adds the settings of the saved prices to the price check, and `< 81` sets `showCredits` to true. `addFlipKey()` in `< 82` sets `screenReading.flipKey` to F7, or to null when the config uses F7 for anything. `addSearchPace()` in `< 83` sets the appraiser's `searchPace` to 40. `< 84` sets `setupShown` to false, so the [guided setup](guided-setup.md) opens once. `< 85` sets `fontFamily` to `fontin` and `theme` to `slate`. `< 86` sets the price check `showDpsRange` to false.
- `initConfig()` loads the config at start and listens for `MAIN->CLIENT::config-changed`. With no contents from
  main it uses `defaultConfig()`, and otherwise `upgradeConfig()` of the parsed file. `Host.configProblem` keeps
  the `ConfigProblem` main sent, and `LoadingAnimation.vue` names it, with the file's path, in the banner it shows
  when the overlay first attaches to the game, for 20 seconds and even when that banner is turned off in
  Settings. Before the steps, `warnIfNewerConfig()` in `newer-config.ts` compares the file's `configVersion` with
  `defaultConfig().configVersion`, and when the file's is higher it sends `warn config.json is from a newer version
  of Kalandra: its config version is <saved>, above this version's <current>. Kalandra uses it as it is and runs no
  upgrade step.` to main's log through `logToMain()`. Then `addMissingWidgets()` in
  `missing-widgets.ts` adds the default of each single instance widget that the file lacks and a config of its
  version has, also the map check and the Delve grid of older versions, with the next free `wmId`, and logs `[config] Added the default widgets that the saved config
  lacks:` and their types to the console. A widget that a later step adds, such as the library to a config before
  version 30, is left to that step. To a config below version 33 it adds `libraryDefaultWithModOptions()`, since
  the `< 33` step sets its `modOpts`. main sends only a JSON object with a number as its `configVersion` and a list
  of `widgets`, so `initConfig()` parses the text without a check.
- `AppConfig()` returns the current config, and throws before `initConfig()` loads it. `AppConfig<T>(type)`
  returns the first widget config whose `wmType` is `type`, or `undefined`. `requireWidget(type, config)` in
  `settings/utils.ts`, and `priceCheckConfig()` in `price-check/price-check-config.ts`, throw instead when the
  config has no widget of the type. The config is a deep `reactive` object in a `shallowRef`, and components change its fields
  in place. The settings window edits a deep copy. On Save, `saveSettings()` in `settings/save-settings.ts`
  applies it and hides the window before it calls `saveConfig()`, so the save is sent at once
  ([architecture.md](../architecture.md#the-config-from-file-to-settings)). `settings/draft.ts` holds the copy. While the window is open, Language, Preferred trade site, Font and Color theme also go into the
  current config, so the window shows them at once and **Refresh** on its Price check page uses the new trade
  site. Closing the window without Save puts back the old values. With `autoSaveSettings` on, `useAutosave()` in `settings/autosave.ts` runs `applySettings()` instead, which keeps the window open: 500 ms after the last change, or after the user leaves the text field, and at once when the window closes. An imported config waits for Save. `settings/hotkey-conflicts.ts` runs
  `shortcutActions()` on the copy, and `HotkeyInput.vue` outlines in red a field whose hotkey another action has,
  or that main did not register for the saved config (`Host.unregisteredHotkeys`), with a tooltip for the reason.
- `updateConfig(config)` replaces the current config with a deep copy and sets the page's root font size from
  `fontSize`. `connectAppearance()` in `settings/appearance.ts` sets `data-theme` and `data-font` on the root element, for which `assets/themes.css` has the grays of each theme and `assets/font.css` the font families. A value that neither file has shows the default. `readableConfig()` in `readable-config.ts` reads the saved text at the start, and `repairConfig()` there repairs the values that would end the start before the overlay is shown or keep the settings from main. A `language` without data becomes `en`, and a `windowTitle` loses the spaces around it or, when nothing is left, becomes the default. A `controller`, `screenReading`, `accountName` or `language` that is missing or has another form gets its default, and `commands` become none. `readableWidgets()` in `readable-widgets.ts` does the same for the title and each list and object of a widget, such as its `wmFlags` and `anchor`: from the default of its type, but with an empty list for the searches of a stash search, the images of an image strip and the marks of the item check. An entry of these lists with another form is left out, and so are controller buttons that are no list. A widget whose `wmId` is no whole number, or is the one of a widget before it in the list, gets the next free one: a widget that is added gets the highest `wmId` plus one, and the overlay shows, hides and removes widgets by it. `fillParts()` in `saved-parts.ts` gives the defaults and writes `The saved settings have no usable <part>, so Kalandra uses its default` to main's log, and `RepairLog` there also names what is left out. After such a line, `readableConfig()` sends `CLIENT->MAIN::config-repaired`, so that main copies the file before the next save. `fillParts()` leaves a part to the step that adds it in a config from before that step (`ADDED_BY_STEP`). The import of settings runs `repairConfig()` too. `withUsableValues()` in `typed-values.ts` makes the copy: it removes the spaces around `leagueId` and `accountName`, and the quotes around `clientLog` and `libraryOutputPath` that Windows adds to a copied path, as the fields of the settings do. Its `validFontSize()` in `settings/font-size.ts` limits `fontSize` to 10 to 40 px, and replaces a
  value that is not a number, such as text an older Settings field saved, with 16.
- `saveConfig()` sends `CLIENT->MAIN::save-config` with `JSON.stringify(AppConfig())` when the config differs
  from the last one sent or received, and does nothing while an exclusive widget is shown. It also takes another config, which `applySettings()` uses for the one with the Settings window closed. `initConfig()` skips a `config-changed` with the page's own save. In `unread-config.ts`, `sendConfig()` marks the save of a page that got no `config.json` because the read failed. A page with the user's settings ignores such a save (`takesConfig()`), and one without them takes the next save of a page that has them. `UnreadConfigNotice.vue` says in the Settings window that nothing is saved, and then starts the open copy again from the user's settings.
- `pushHostConfig()` sends `CLIENT->MAIN::update-host-config` with `getConfigForHost()`, which builds the
  `HostConfig` main reads: every hotkey as a `ShortcutAction`, and the settings main uses. `shortcutActions(config)`
  in `shortcut-actions.ts` builds the hotkey list from any config, so the Settings window can check its edited copy.
  [ipc.md](ipc.md) lists each field and each action with the setting it comes from.
- `poeWebApi()` returns the trade site host: `www.pathofexile.com` when `preferredTradeSite` is `www`, and
  otherwise `tradeHost(language, realm)` from `trade-host.ts`, the site for `language`, with `pathofexile.tw` for
  `cmn-Hant` on the `pc-garena` realm. While `newTradeSite` is on, the searches go to `pathofexile2.com` in place of `www.pathofexile.com` (`trade/search-site.ts`). `tradeSite(config)` returns the new site for the language, undefined on `pc-garena`.

`app/renderer/src/web/overlay/widgets.ts` and the widget folders:

- `Widget` has the fields the overlay manages for every widget: `wmId`, `wmType`, `wmTitle`, `wmWants` (`show` or
  `hide`), `wmZorder` (a number, `exclusive` or `null`) and `wmFlags`. Each widget's config type extends it:
  `WidgetMenu`, `PriceCheckWidget`, `StopwatchWidget`, `ImageStripWidget` and `NotepadWidget`
  in `widgets.ts`, and `ItemCheckWidget`, `ItemSearchWidget`, `StashSearchWidget`, `XpWidget`, `LibraryWidget` and
  `StashPricesWidget` in the `widget.ts` of their folders. A widget's defaults are in its component's `initInstance()` or
  `defaultInstances()` ([renderer-widgets.md](renderer-widgets.md)).

`app/main/src/host-files/ConfigStore.ts`:

- `ConfigStore` keeps the file at `apt-data/config.json` under Electron's `userData` folder. `load()` returns a
  `LoadedConfig`: the file's text, or `null` when there is no file, and `problem` null. Any other read error, such as
  `EBUSY` while another program holds the file, gives `null` and a `ConfigProblem` with reason `unreadable`, the path
  and the error message, and logs `error [ConfigStore] Failed to read <path>: <message>`. That page runs on the defaults and marks
  its saves with `isFileUnread`, and main skips each of them with `warn [ConfigStore] Did not save the config`, so they never
  replace the file, also after another page read it. `server.ts` returns both in `HostState` from `GET /config`. On `CLIENT->MAIN::save-config` it sends
  the text to every client as `MAIN->CLIENT::config-changed` at once and queues the write. Reads and writes of the file
  run one at a time in the order they arrive, so the last save is the one on disk, and `load()` returns the text of a
  save that is still being written. A file that is no config moves to `config-broken-<time>.json` beside it: one that
  is not a JSON object, such as one cut short or emptied, or whose `configVersion` is no number or `widgets` are no list
  (`configFault()` in `payload-checks.ts`). The log has `warn [ConfigStore] <path> is no config, because <reason>, so it was moved to <backup>`,
  and `load()` returns `null` and a `ConfigProblem` with reason `no-config` and the `backup` path. The page then
  starts from the defaults, and its first save writes a new `config.json`. A move that fails is handled as a read error. After `CLIENT->MAIN::config-repaired`, the next save first copies the file as it was to `config-before-repair-<time>.json` beside it, logs the name of the copy and deletes the oldest of these copies above five. While the copy fails, no save replaces the file.
  It creates `apt-data` when it is missing. A write goes to the file's name with `.new` added, is flushed to disk and is
  renamed over the file, so a crash or a power loss during a save leaves the previous file whole. Windows fails a rename
  over a file that another program has open, so the rename is tried again for up to 750 ms. When the write or the rename
  fails, the file stays as it was, `error [ConfigStore] Failed to save the config: <message>` goes to the log and the
  app keeps running; the next save writes the whole config to the `.new` file again. In development
  (`VITE_DEV_SERVER_URL` is set) the file is `apt-data/config.dev.json`, and while it is missing, `load()` returns the
  text of `config.json` when that is a config, so a dev run never writes `config.json`.

## Invariants

- A change to the config shape follows [the one hard rule](../../../app/AGENTS.md#the-one-hard-rule). A widget's
  default goes in its `initInstance()` or `defaultInstances()`, which `defaultConfig()` calls.
- `defaultConfig()` returns `configVersion` 86, so the next step is `if (config.configVersion < 87)`, ending with
  `config.configVersion = 87`, and `defaultConfig()` then returns 87. No `< 20` and no `< 34` step exists. The code between the `< 21` and `< 22` steps runs on every
  load and sets two fields when they are missing: `enableHotkeys`
  on each stash search widget, and `logKeys`.
- The `< 29` step sets `tipsFrequency` to Never on every config older than version 29, which Exiled Exchange 2
  v0.12.x and earlier saved, while `defaultConfig()` gives Normal. Those users see no tips until they change the
  setting under Help. Exiled Exchange 2 added that line in v0.13.0 with no recorded reason. No new step sets
  Normal: a saved Never does not show whether the user chose it, and such a step would override the users who did.
- A config from an older version keeps keys that no type or default has and no code outside `upgradeConfig()`
  reads. On the price check widget, the `< 4` and `< 10` steps set `chaosPriceThreshold`, the `< 11` step
  `requestPricePrediction`, which the defaults also had until the price prediction was removed, the `< 22` step
  `autoFillEmptyRuneSockets` and the `< 25` step `openItemEditorAbove`. The top-level keys that the `< 10`, `< 14`
  and `< 16` steps copy into widgets, such as `priceCheckKey` and `itemCheckKey`, also stay. These keys change
  nothing, so no step deletes them: such a step would raise `configVersion` and rewrite every saved config with no
  change in behavior. The item search `ocrGemsKey`, the key of the removed Heist gem OCR, is read by no code either,
  but it stays in `ItemSearchWidget` and in the widget's default as `null`: the `< 15` and `< 38` steps set it, and
  the config upgrade spec checks the value the `< 38` step gives it.
- The steps and the start read the widgets and their parts without a check, so `initConfig()` repairs the config and
  adds the missing widgets first. `defaultConfig()` has no map check and no Delve grid, which the steps below 7 and 16
  read, so `removedWidgets()` gives them. `damaged-config.test.ts` fails for a new part that the start needs until
  `repairConfig()` or `readableWidgets()` repairs it. Both run before the steps, so they must leave a value in the form of an older version to the step that converts it: a step that changes the form, the name or the place of a value adds the older form to `OLDER_FORMS` in `older-config-forms.test.ts`.
- Field names and `wmType` values are keys in saved files. Renaming one takes an upgrade step that moves the value,
  as the `< 7` step does when it turns the `map-check` widget into `item-check`. Removing a widget type takes a
  step that removes its entries, as the `< 26` and `< 41` steps do: the overlay draws nothing for an entry of an
  unknown type and keeps it in every save ([renderer-widgets.md](renderer-widgets.md#invariants)). An older step
  that copies the widget from `defaultConfig()` then takes it from `removed-widgets.ts`, as the `< 3` step does.
- A new widget type also takes an upgrade step that adds its default instance to saved configs, as the `< 29` and
  `< 30` steps do for `experience-tracker` and `library`. Without one, `AppConfig(type)` returns `undefined` for a
  user whose saved config is older than the widget. A single instance type also gets that step's version in
  `SAVED_SINCE` in `missing-widgets.ts`, and the config upgrade spec fails for a type missing there.
- A saved config with a higher `configVersion` than the app's, from a newer version, runs no step, only
  `addMissingWidgets()` and the code between the `< 21` and `< 22` steps, and is used as it is: its `configVersion`
  stays, and the fields and widgets the app does not have stay in every save. `initConfig()` writes a warning with
  both numbers to main's log ([ADR-0003](../adr/ADR-0003-config-survives-updates.md), decision 8).
- main reads no setting from the config: it parses the text only to check that it is a config, stores it, and reads
  only `HostConfig`. A setting main needs goes through `getConfigForHost()` into `HostConfig` ([ipc.md](ipc.md)).
- No `config.json` is committed to the repo ([AGENTS.md](../../../AGENTS.md#safety)).

**Dependencies.** `HostConfig` and `ShortcutAction` from `app/ipc/types.ts`, `Host` from
`app/renderer/src/web/background/IPC.ts`, `logToMain()` from `background/log-to-main.ts`, the widget registry for the
default widgets, `vue` and `fast-deep-equal`.
`ConfigStore` uses Electron's `app` and Node's `fs/promises`, and takes `ServerEvents` from `app/main/src/server.ts` and
the `Logger` from `app/main/src/RemoteLogger.ts`. Its tests also pass the file functions (`ConfigFiles`) and the wait
between rename retries.

**Tests.** `app/renderer/specs/vitest.setup.ts` replaces `@/web/Config` with a mock in every test: `AppConfig()` returns the
config `defaultConfigMock()` builds, a typed `Config` literal with `configVersion` 99999999 and only the price check
widget, so `tsc` fails on it when a new required `Config` field is missing from it. `priceCheckWidgetMock()` builds that
widget with the settings a test passes, as in `setupTests({ widgets: [priceCheckWidgetMock({ apiLatencySeconds: 2 })]
})`. `app/renderer/specs/web/widget-registry.test.ts` loads the real module with `vi.importActual`, checks the widgets of
`defaultConfig()` and checks that the mock has each top-level field of `defaultConfig()`.
`app/renderer/specs/web/config-upgrade.test.ts` runs the real `upgradeConfig()` on the saved configs in
`app/renderer/specs/saved-configs/`: a new install's config of versions 2, 16, 25, 28, 32 and 36, each built from the
defaults at that version's commits, with a changed league, hotkeys and widget position. It checks that each ends at the
current version with every key of `defaultConfig()`, gets the default of each key the `< 38` step sets, keeps the user's
choices, and runs each step once and in order, with the same result when every version in between saved the file. It
also checks that a current config stays unchanged, that the `< 38` step keeps each saved value, that the `< 39` and `<
40` steps name the default stash searches of a version 36 config by preset, that the `< 39` step leaves the two that the
`< 40` step names, and that a widget of an unknown type stays. For the `< 41` step it checks that no saved config keeps
a Delve grid or the default `Cheat sheets` strip, that a version 40 config loses a Delve grid with a hotkey, which
strips keep their own images and which go, and that the step runs only at version 41. For the `< 42` step it checks that
a version 41 config gets each saved `maritalWeapon` set, an empty one too, under `martialWeapon` on every price check
widget, keeps a `martialWeapon` set already there, and skips a price check widget without saved augments. For the `< 43`
step it checks that a version 42 config loses `modOpts` from every profile of every library widget and keeps the other
fields, that a config without a library widget, with `modOpts` on a widget of another type, or with missing or malformed
profiles stays the same, and that a version 28 or 32 config still gets `generation` from the `< 33` step before the `<
43` step removes `modOpts`. For the `< 44` step it checks that a version 43 config gets `suggestedPrice` on every price
check widget. For the `< 45` step it checks that a version 44 config gets the stash prices widget with the `wmId` after
a widget the user added, and that a stash prices widget it has stays without a second one. For the `< 46` and `< 47`
steps it checks that a version 45 config gets the grid correction and a version 46 config the four of
the marks, and keeps the ones it has. It runs the real `initConfig()` with a fake `Host.getConfig()` and checks that a
saved config loads as `upgradeConfig()` returns it, that a config without the price check or another single instance
widget gets the default one with a new `wmId` and a log line, that a version 32 config without a library widget gets the
one with `modOpts`, and that a version 2 config without its map check widget and one of version 3, 6 or 15 without its
Delve grid load with one. `damaged-config.test.ts` beside it removes or replaces each part of configs of twelve versions, and starts the page with each. It also loads a config of every version since 2, which sends main nothing. `older-config-forms.test.ts` does the same with each value that a later step converts, and with every widget type of each version. Both take the configs from `config-of-version.ts`. `config-upgrade.test.ts` reads the `log-entry` events that `initConfig()` sends: a config one version above the current one,
with a field and a widget the app does not have, loads unchanged and sends one warning with both numbers, and a saved or
current config sends none. It takes the last step version from `defaultConfig()`, so a new step needs no change to the
spec. `app/renderer/specs/web/host-config.test.ts` sets configs with the real `updateConfig()` and checks the `HostConfig`
that `pushHostConfig()` sends: each field, from the config and its price check and library widgets. `typed-values.test.ts` beside it checks the values that `withUsableValues()` changes and the fields for the two paths.
`app/renderer/specs/web/settings/save-settings.test.ts` runs `saveSettings()` on the real module and checks that Save sends
`save-config` with the edited copy and the window hidden, then `update-host-config`. `autosave.test.ts` beside it runs the automatic saving on that module.
`app/renderer/specs/web/shortcut-actions.test.ts` checks the hotkey list that `shortcutActions()` builds.
`app/renderer/specs/web/config-repair.test.ts` checks `repairSavedConfig()` on the widget lists that the `< 29` and `< 30`
steps left in saved configs, and `app/renderer/specs/web/map-check-marks.test.ts` checks `nameDefaultMarksByRef()`, and
`trade-host.test.ts` beside it the host `tradeHost()` and the site `tradeSite()` return for each language and realm.
`app/main/specs/ConfigStore.test.ts` checks `ConfigStore` in a temporary folder: the order of its reads and writes, a write
that stops partway, a rename that fails while another program has the file open, with the 750 ms of retries on a fake
clock and the log line of each failed save, a dev run's own file and its copy of `config.json`, the copy from before a repair, a `config.json` that is
no config and one whose move to a backup fails, a `config.json` that is a folder, and a read that fails with
`EBUSY`, after which no save of that page replaces the file. `app/main/specs/start-server.test.ts` reads `GET
/config` after a `save-config` message, and `app/renderer/specs/web/host-events.test.ts` checks that `Host.getConfig()`
keeps the `ConfigProblem`.
