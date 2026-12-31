# Settings window: the settings without the game

**Purpose.** The tray item Settings opens the settings in a normal window, so that a user can change them while Path of
Exile 2 is not running. The overlay's own Settings window ([renderer-widgets.md](renderer-widgets.md)) is the same
component.

## Files

- [SettingsWindow.ts](../../../app/main/src/windowing/SettingsWindow.ts): `open()` creates the window, or brings the open
  one to the front. `pageUrl` is set once the server listens, and main adds the key of the run to the requests of the
  window ([ADR-0009](../adr/ADR-0009-local-server-accepts-only-its-own-page.md)). It keeps the app running when it was the last window, as
  with `--no-overlay`.
- [settings-window.ts](../../../app/ipc/settings-window.ts): the end of the page's address, `#settings`, or `#setup` for the
  [guided setup](guided-setup.md), which the message `open-setup` of the overlay opens, and the path of its
  WebSocket, `/events?settings`.
- [SettingsPage.vue](../../../app/renderer/src/web/settings/SettingsPage.vue): what `App.vue` shows for that address, in
  place of `OverlayWindow.vue`. It provides the widget manager that `SettingsWindow.vue` needs.

## Invariants

- **It is never the last active client.** Main sends copied items to that client, so the overlay still gets them while
  this window is open. `server.ts` also ignores its `OVERLAY->MAIN::` messages.
- **It runs no background work.** Without `OverlayWindow.vue` the page loads no prices and starts no stash or Expedition
  reader, so the trade searches are not sent twice.
- **A save of the overlay does not close it.** The saved config has the settings hidden, so `SettingsPage.vue` shows them
  again. With the automatic saving it edits the new config. Without it, the changes that wait for Save stay, and Save
  writes them over what the overlay saved.
- **Its last change is saved** when the window loses the focus or closes.

**Tests.** `app/main/specs/settings-window.test.ts`, `app/main/specs/event-clients.test.ts`,
`app/renderer/specs/web/settings/settings-page.client.test.ts` and `app/renderer/specs/web/host-events.test.ts`.
