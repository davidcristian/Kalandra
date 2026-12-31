---
title: Download
---

<script setup>
import { useData } from 'vitepress'

const { theme } = useData()
const version = theme.value.downloadVersion ?? theme.value.appVersion
const macVersion = theme.value.macVersion ?? version
</script>

Download Kalandra only from this page or from the
[releases page on GitHub](https://github.com/davidcristian/Kalandra/releases). A copy from any other site can
contain malware.

| Download | Updates itself |
| --- | --- |
| <a :href="`${theme.github.releasesUrl}/download/v${version}/Kalandra-Setup-${version}.exe`">Windows 10 or later (installer)</a> | Yes |
| <a :href="`${theme.github.releasesUrl}/download/v${version}/Kalandra-${version}.exe`">Windows 10 or later (portable)</a> | No |
| <a :href="`${theme.github.releasesUrl}/download/v${version}/Kalandra-${version}.AppImage`">Linux (AppImage)</a> | Yes |
| <a :href="`${theme.github.releasesUrl}/download/v${macVersion}/Kalandra-${macVersion}-universal.dmg`">macOS 13 or later (dmg)</a> | No |

These links download version {{ version }}, and version {{ macVersion }} for macOS, whose file is added some time after the
others. The [releases page](https://github.com/davidcristian/Kalandra/releases) lists every published version.

The portable download runs without being installed. It starts slower than an installed copy because it unpacks
itself on each start. The macOS file is a universal build that runs on both Intel and Apple silicon Macs.

*Kalandra is not code signed, so Windows SmartScreen and macOS Gatekeeper show a warning before its first start. On
Windows, click More info and then Run anyway. On macOS, follow
[Apple's steps to open an app anyway](https://support.apple.com/en-us/HT202491#openanyway).*{:.text-sm}

## After installing

Kalandra runs in the background with an icon in the system tray (the menu bar on macOS). Right-click the icon for the
[tray menu](/settings#tray-menu). When Kalandra finds the Path of Exile 2 window, it shows "Is ready and running in
background" over the game for a few seconds. [Quick start](/quick-start) shows the default hotkeys.

## Requirements

- Path of Exile 2 display mode: Windowed or Windowed Fullscreen. The overlay does not work in Fullscreen mode.
- Path of Exile 2 language: English, Russian, Portuguese (Brazil), French, German, Spanish, Korean, Traditional
  Chinese or Japanese. Kalandra does not support Thai. Set the same language in Kalandra under Settings, General,
  **Language**.
- Kalandra does not need administrator rights. Run Kalandra and Path of Exile 2 without them. Windows does not let a
  program without administrator rights send key presses to one that has them. When Kalandra finds the game window but
  cannot reach it, it shows the error "Path of Exile 2 is running with administrator rights." When both have them, the price
  check works, but the stash, Ritual and Expedition prices [can fail](/issues#the-stash-ritual-or-expedition-prices-cannot-read-the-screen).
- Kalandra reads the item text from the clipboard of the computer it runs on. It does not work with GeForce NOW or
  any other cloud gaming service that does not copy the game's clipboard to your computer.

Some parts depend on the operating system:

- **macOS.** Kalandra needs the Accessibility permission to read hotkeys and send key presses. When it starts without
  the permission, macOS asks you to grant it. Kalandra waits 15 seconds for the permission and starts when you grant
  it. If you do not grant it in that time, Kalandra quits: grant it in System Settings under Privacy & Security,
  Accessibility, then start Kalandra again.
- **Linux.** See [Linux](/linux) for AppImage startup, X11 / XWayland (default), opt-in native Wayland on KDE
  Plasma 6, and setting the game's log or config path.

## Updates

Kalandra checks GitHub for a new version shortly after it starts and every 16 hours while it runs. **Check now** in
Settings, About checks at once. What happens when a new version exists depends on the download you installed:

- **Windows installer and Linux AppImage.** Kalandra downloads the update in the background and installs it when you
  quit Kalandra. Settings, About then shows "It will be installed automatically on exit" and an **Install now**
  button, which closes Kalandra and installs the update at once.
- **Windows portable and macOS.** These downloads do not update themselves. Download the new version from the
  releases page yourself: **Open the Downloads page** in Settings, About opens it. Settings, About and the price check
  window show "Update available" with the version number and "You can download it from GitHub".

The [`--no-updates` option](/cmd-flags) turns off the download on the installer and the AppImage. Kalandra still
checks for updates and shows "You have disabled automatic updates download" when one exists.

An update keeps your settings. An older version installed over a newer one uses the newer version's `config.json` as
it is, and writes a warning with both config versions to the [log](/faq#where-can-i-find-the-logs).

## Where Kalandra keeps your settings

Kalandra stores its settings in `config.json` in a folder named `apt-data`. On Windows this folder is
`%APPDATA%\kalandra\apt-data\`. To open it, type `%APPDATA%\kalandra` in the File Explorer address bar, or use the
tray menu item **Open config folder**, which opens `apt-data` on every operating system. The same folder holds the
other files Kalandra saves, such as uploaded images.

Kalandra writes new settings to `config.json.new` first and then renames that file to `config.json`, so a crash or
a power loss during a save keeps your previous settings. When a save fails, for example because another program
keeps `config.json` open, Kalandra keeps running and writes the reason to the
[log](/faq#where-can-i-find-the-logs). The next save writes all your settings again.

When Kalandra cannot read `config.json` at start, for example because another program holds it open, it starts with
the default settings and names the file and the reason in the log and in the banner it shows when it finds the game
window. It then saves no settings, so your file stays as it was. Restart Kalandra to load your settings again.

When `config.json` is not a valid settings file, for example after an edit by hand went wrong, Kalandra renames it to
`config-broken-<date and time>.json` in the same folder and starts with the default settings. It never deletes that
file, and it names it in the log and in the same banner. The log also says what is wrong with the file. To get your
settings back, quit Kalandra, fix that file and rename it to `config.json`. When only a part of the settings is missing
or not valid, Kalandra uses the default of that part, keeps the rest and names the part in the log. Before its next save,
it copies the file as it was to `config-before-repair-<date and time>.json` in the same folder, names the copy in the log
and keeps the newest five of these copies.

## Moving from Exiled Exchange 2

Kalandra installs beside Exiled Exchange 2 and keeps its settings in its own folder. To bring your settings over, with
your widgets, their searches and your images:

1. Quit Exiled Exchange 2, so that the two do not use the same hotkeys.
2. In Kalandra, open Settings, **General** and click **Import settings from Exiled Exchange 2** at the end of the page. The
   button shows only when Kalandra finds those settings on your computer.
3. Click **Save** to use them, or **Cancel** to keep yours.

The import replaces all your Kalandra settings. Kalandra first saves a copy of them as
`config-before-import-<date and time>.json` in [its settings folder](#where-kalandra-keeps-your-settings). To go back, quit
Kalandra and rename that file to `config.json`. The files of Exiled Exchange 2 do not change.

## Moving from Awakened PoE Trade (Path of Exile 1)

Awakened PoE Trade is the Path of Exile 1 overlay that Exiled Exchange 2 was forked from. To copy its settings on
Windows:

1. Download the Windows installer above and install Kalandra.
2. Start Kalandra.
3. Start Path of Exile 2.
4. When the notification "Is ready and running in background" appears over the game, quit Path of Exile 2 and
   Kalandra.
5. Copy the `apt-data` folder from `%APPDATA%\awakened-poe-trade` to `%APPDATA%\kalandra`, replacing the one there if
   it exists. Your settings are then in `%APPDATA%\kalandra\apt-data\config.json`.
6. Open `config.json` in a text editor and change `"windowTitle": "Path of Exile"` to
   `"windowTitle": "Path of Exile 2"`. Awakened PoE Trade saved the Path of Exile 1 window title, and Kalandra
   attaches the overlay to the window with this title. Later you can change it in Settings, General,
   **PoE window title**.
7. Start Kalandra and Path of Exile 2.
