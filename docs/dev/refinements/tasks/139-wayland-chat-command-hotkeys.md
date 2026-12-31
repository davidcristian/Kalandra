# Chat command hotkeys are skipped on native Linux Wayland

**Status:** open
**Area:** main
**Origin:** [docs/dev/modules/wayland.md](../../modules/wayland.md)
**Verified:** 2026-12-29

`portalActions()` in `app/main/src/wayland/global-shortcuts-helpers.ts` filters out `paste-in-chat` entries
so `GlobalShortcutsPortal` registers only overlay, price-check, item-check and stash-search
hotkeys on native Linux Wayland.

Chat commands can be added, edited and removed freely in Settings, Chat, and XDG GlobalShortcuts
persists each registered ID in the desktop environment (`kglobalshortcutsrc` on KDE). Supporting
them cleanly requires deciding how dynamic chat command IDs are named, approved and cleaned up
when the user adds or deletes commands.

Done looks like: `GlobalShortcutsPortal` handles `paste-in-chat` hotkeys with tests covering
add, edit and remove flows, `UIOHOOK_TO_EVDEV` in `app/main/src/wayland/evdev-keys.ts` adds the
remaining chat paste keys (`A`, `Home`, `Delete`, `ArrowUp`, `Escape`), and
[docs/linux.md](../../../linux.md) and [docs/dev/modules/wayland.md](../../modules/wayland.md) drop
the limitation.

## History

- 2026-12-29: Filed when initial opt-in KDE Plasma 6 native Wayland support left chat command
  hotkeys out of scope.
