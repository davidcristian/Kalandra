# No run on a Mac has checked updates, the Accessibility prompt or the game's file paths

**Status:** open
**Area:** main
**Origin:** [docs/download.md](../../../download.md)
**Verified:** 2026-10-27

Kalandra builds a macOS dmg, but no agent can run it, and [host/](../../host/index.md) holds only
checks on Windows. These macOS behaviors come from reading the code and have never run on a Mac:

- **Update state.** On macOS, `AppUpdater` in `app/main/src/AppUpdater.ts` sets `noAutoUpdatesReason`
  to `not-supported` and turns off `autoUpdater.autoDownload`, because the dmg build has no zip
  file for `MacUpdater`. `app/main/specs/AppUpdater.test.ts` checks this through a fake
  electron-updater. With a published release newer than the installed one, Settings, About and the
  price check window should show "Update available" and "You can download it from GitHub", and the
  log should have no `error [AppUpdater]` line.
- **Accessibility prompt.** [docs/download.md](../../../download.md) says that macOS asks for the
  Accessibility permission at the first start, that Kalandra waits 15 seconds and starts once it is
  granted, and that it quits otherwise. `ensureAccessibilityPermission()` in `app/main/src/main.ts`
  and `startWhenReady()` in `app/main/src/startup.ts` do this.
- **Game file paths.** `defaultLogFiles()` and `defaultConfigFiles()` return the paths of the native
  Mac client, which come from the source of Vaalcore, a Mac fork of Kalandra.
- **A click with Ctrl held.** `clickWithCtrlOnMac()` in `app/renderer/src/web/ui/mac-ctrl-click.ts` clicks what
  the user clicks while Ctrl keeps the price check open. The reason comes from Chromium's source.

Done looks like: someone on a Mac with Path of Exile 2 and a published release checks each claim
above, fixes each page the run proves wrong and files a task for each bug. A path the
run proves wrong changes in `GameLogWatcher.ts`, `GameConfig.ts` and docs/settings.md.

## History

- 2026-10-27: Filed when [009](009-macos-updater-auto-download.md) closed, for the part of it that
  needs a Mac.
- 2026-12-27: The paths of the native Mac client added from the source of Vaalcore, whose author uses
  a Mac. No run of Kalandra has checked them.
