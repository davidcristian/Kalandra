---
title: Linux
---

Kalandra is distributed as an AppImage on Linux. Make the file executable (`chmod +x Kalandra-<version>.AppImage`) and
run it. If your distribution does not ship FUSE 2 (`libfuse.so.2`), start it with `APPIMAGE_EXTRACT_AND_RUN=1`.

Settings are stored in `~/.config/kalandra/apt-data/`. If Kalandra does not find the game's log file or config file,
set its path in Settings, **General** ([Settings](/settings)).

## X11 and XWayland (default)

When an X server runs (`DISPLAY` is set), the AppImage passes `--ozone-platform=x11` by default.

- Works on X11 desktops and on Wayland desktops when Path of Exile 2 runs through XWayland (the default in standard
  Steam Proton, or with `PROTON_ENABLE_WAYLAND=0` on builds that enable Wayland by default).
- Supports all desktop hotkeys and input features (chat command hotkeys, `Ctrl + MouseWheel` stash tab scrolling, and
  holding `Alt` to hide the overlay).

## Native Wayland (KDE Plasma 6, opt-in)

Pass `--ozone-platform=wayland` to opt into native Wayland on **KDE Plasma 6.6+ (KWin)**, for example when running
Path of Exile 2 natively on Wayland (such as with Proton-GE or Proton-CachyOS).

### Requirements

- `xdg-desktop-portal-kde` (Global Shortcuts and Remote Desktop portals).
- `wl-clipboard` (`wl-paste` and `wl-copy`), required to copy items while the game has focus. If missing, Kalandra
  shows a one-time notice on the overlay and logs an error.

### One-time setup

Wayland does not let applications register global hotkeys or send key presses without user consent, so Kalandra never
pops up a desktop dialog while you are in the game. Open **Settings, Hotkeys** from the tray icon to approve both:

1. **Global hotkeys.** Click **Configure desktop shortcuts** to approve Kalandra's hotkeys in KDE. Once registered,
   KDE manages those bindings: Kalandra shows them read-only in Settings, and clicking **Configure desktop shortcuts**
   opens KDE's shortcut settings to change or re-enable them.
2. **Keyboard access.** Click **Grant keyboard access** to approve **Remote Desktop** keyboard access once so Kalandra
   can press `Ctrl + C`, the keys of a stash search (`Ctrl + F`, `Ctrl + V`, `Enter`) and the keys of a
   [chat command](/chat-commands#how-kalandra-types-a-command). Without this permission, pressing a hotkey sends no keys
   and shows the overlay notice.

Both approvals persist across reboots: KDE saves hotkeys in `kglobalshortcutsrc`, and Kalandra stores the rotating
portal `restore_token` encrypted through the system keyring (KWallet on KDE) in
`~/.config/kalandra/apt-data/wayland-portal.token`. Without system keyring encryption, nothing is written to disk and
keyboard access lasts for the current run only.

### Launcher and KWin window rule

- The AppImage embeds `io.github.davidcristian.kalandra.desktop`, but AppImage integrators such as `Gear Lever` and
  `AppImageLauncher` install the `.desktop` file under their own name. Create
  `~/.local/share/applications/io.github.davidcristian.kalandra.desktop` by hand so KDE's portal accepts Kalandra's
  app ID and lists hotkeys under Kalandra:

  ```ini
  [Desktop Entry]
  Type=Application
  Name=Kalandra
  Exec=/path/to/Kalandra.AppImage --ozone-platform=wayland
  Terminal=false
  Categories=Game;Utility;
  ```

- While running, Kalandra adds a temporary `[kalandra-wayland-overlay]` (`layer=overlay`) rule to
  `~/.config/kwinrulesrc` (supporting both Plasma 6.6-6.7 `rules=`/`count=` and Plasma 6.8 `Order=` formats) so the
  overlay displays above fullscreen games, and removes only that section on clean exit without changing other rules.
  If Kalandra crashes, the next Linux startup (even in X11 mode) cleans up the leftover rule automatically.
  If `kwinrulesrc` is a symlink, Kalandra writes to its target without replacing the symlink (on read-only setups such
  as NixOS or Home Manager, it logs a warning and leaves the file untouched).

### Limitations and other compositors

- Click-to-price in the stash and in Rituals, chat command hotkeys, stash tab scrolling (`Ctrl + MouseWheel`), holding
  `Alt` to hide the overlay, and holding `Ctrl` or `Alt` to keep the auto-hide price check open while crossing the
  screen are not available on native Wayland. Use `Ctrl + Alt + D` (open without auto-hide) to interact with a price
  check.
- Other Wayland compositors (GNOME, Hyprland, Sway) are not supported natively; Kalandra logs a warning when started
  with `--ozone-platform=wayland` there. Omit that flag (or pass `--ozone-platform=x11`) to run through XWayland, or
  pass `--no-overlay` ([Command-line options](/cmd-flags)).
