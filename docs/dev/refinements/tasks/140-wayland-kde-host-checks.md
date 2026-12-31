# Manual verification checklist for native Linux Wayland on KDE Plasma 6

**Status:** open
**Area:** main
**Origin:** [docs/linux.md](../../../linux.md)
**Verified:** 2026-12-29

[host/](../../host/index.md) holds only checks on Windows, while Linux native Wayland behavior
depends on a live KDE Plasma 6 (`kwin_wayland`) session, `xdg-desktop-portal-kde`, `wl-clipboard`
and Path of Exile 2 running on Wayland (for example with Proton-GE or Proton-CachyOS).

Checks to verify on KDE Plasma 6 after changes to `app/main/src/wayland/` or `linux-start.sh`:

- **Default X11 launch.** Running the AppImage without `--ozone-platform=wayland` when `DISPLAY`
  is set uses X11/XWayland (`PROTON_ENABLE_WAYLAND=0`) with `uiohook-napi` hotkeys.
- **First-run Wayland setup.** With `--ozone-platform=wayland` and no prior KDE entries, Kalandra
  shows the overlay setup notice once, does not pop up `BindShortcuts` or `RemoteDesktop` over the
  game, and **Settings, Hotkeys** approves hotkeys (**Configure desktop shortcuts**) and keyboard
  access (**Grant keyboard access**) without saving unrelated Settings tabs.
- **In-game price check and multi-monitor placement.** `Ctrl + D` copies item text after keyboard
  access is approved in Settings (or drops the press and reminds the user when not approved), places
  the price-check window on the correct side on both primary and secondary monitors, auto-hides when
  the cursor leaves, and `Ctrl + Alt + D` and `Shift + Space` switch focus cleanly.
- **Steam UI filter and fullscreen rule cleanup.** Opening Steam's Path of Exile 2 Properties
  dialog does not attach the overlay, the overlay stays above fullscreen games via
  `[kalandra-wayland-overlay]`, and quitting Kalandra removes `[kalandra-wayland-overlay]` from
  `~/.config/kwinrulesrc` without altering other rules.

Done looks like: each check passes on a packaged AppImage in Path of Exile 2 on KDE Plasma 6
after a Wayland change, with any bug filed as its own refinement task.

## History

- 2026-12-29: Filed alongside the opt-in KDE Plasma 6 native Wayland backend so Linux live checks
  are tracked next to [107](107-macos-run-not-checked.md).
