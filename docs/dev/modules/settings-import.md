# The import of the settings of Exiled Exchange 2

**Purpose.** Settings, General has a button that loads the settings of Exiled Exchange 2 into the open Settings window, when
that app has a settings file on the computer. Save then uses them, and Cancel leaves everything as it was.

## Public contract

- `IMPORT_ROUTE` in `app/ipc/settings-import.ts` is `/config/import`. `addSettingsImportRoutes(routes, logger, backUp)` in
  `app/main/src/host-files/settings-import.ts` answers it. `GET` returns `{ found }`. `POST` checks that
  `exiled-exchange-2/apt-data/config.json` in Electron's `appData` folder is a config, calls `backUp()`, copies the images
  that Kalandra lacks into `apt-data/files/`, and returns `{ contents }`. A failure returns 500 and logs `error [settings-import]`.
- `backUp()` of `ConfigStore` copies the saved config to `config-before-import-<time>.json` beside it. Nothing deletes the copy.
- `convertSettings(contents, settingsId)` in `app/renderer/src/web/settings/import-settings.ts` returns the settings as a config of
  this version. `useSettingsImport()` has the state of the button, and puts the result into the copy that the window edits
  with `settingsDraft.replace()`.

## Invariants

- **The import changes no file of Exiled Exchange 2.**
- **A config of the other app runs every step after version 35.** Both apps share the steps up to 35 (`SHARED_VERSION`) and use 36
  and later for changes of their own, so the import lowers a higher version to 35. A copy of the file by hand skips the steps
  that have the same number.
- The Settings window keeps its `wmId`, since Save hides the window by that id. A widget of the import with the same id gets
  the id that its own Settings window had.
- A language that Kalandra lacks, Thai, becomes English, and `repairConfig()` gives a missing part its default
  ([config.md](config.md#public-contract)).

**Dependencies.** `upgradeConfig()` and `defaultConfig()` ([config.md](config.md)), the draft of the Settings window, and the
routes of `server.ts` ([main.md](main.md)).

**Tests.** `app/main/specs/settings-import.test.ts` imports from real files in a temporary folder.
`app/renderer/specs/web/settings/import-settings.test.ts` converts a config as Exiled Exchange 2 1.0 saves it.
