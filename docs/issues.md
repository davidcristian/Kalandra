---
title: Common issues
---

Try these steps in order when Kalandra does not work. The sections after them cover specific problems.

## First steps

1. **Check the [requirements](/download#requirements).** The game must run in Windowed or Windowed Fullscreen mode,
   not Fullscreen, in a language Kalandra supports. Check the display mode again after a graphics driver update.
2. **Check that Kalandra finds the game.** When it does, Kalandra shows a notification with the text "Is ready and
   running in background". If it never appears, read
   [Kalandra does not find the game](/nothing-happens#kalandra-does-not-find-the-game).
3. **Read the logs**, as [Where can I find the logs?](/faq#where-can-i-find-the-logs) describes. Each line starts
   with the time. A line with `error` or `warn` after the time names the problem.
4. **Update the graphics drivers** if Kalandra works with the DirectX 11 or DirectX 12 renderer of the game but not
   with the Vulkan renderer.
5. **Close every program you can**, in the system tray and in Task Manager. Then start them again one at a time.
   When Kalandra stops working after a program starts, close that program or change its shortcuts so that it does
   not use the same keys as Kalandra.
   [Another program takes the copy keys](/nothing-happens#another-program-takes-the-copy-keys) lists programs that
   players have reported.
6. **Restart Kalandra.** Quit it first with **Quit** in the tray icon menu or in the settings. Starting Kalandra
   while it runs does nothing, because the second copy exits at once.
7. **Reset the settings.** Quit Kalandra, then delete the folder `%APPDATA%\kalandra`. This resets every setting. To
   keep a copy of your settings, first copy the `apt-data` folder inside it, which holds `config.json`. The tray menu
   item **Open config folder** opens `apt-data`.
8. **Report the problem** if none of this helps: [open an issue](https://github.com/davidcristian/Kalandra/issues)
   on GitHub. Include what you did and what happened, the Kalandra version from the **About** settings page and the
   lines from the **Debug** settings page. If the problem is about an item, also include its text: hover over the item
   in the game, press `Ctrl + C` and paste.

## Starting Kalandra

### Kalandra does not start and shows no message

On Windows, no tray icon appears and Task Manager does not list Kalandra. The known cause is an entry that another
program left in the permissions of the folder Kalandra is installed in, or of a folder above it. Windows then stops
Kalandra from reading its own files.

The Windows installer of a version newer than 1.1.2 sets the permission that Kalandra needs. To repair an installed
copy of 1.1.2 or older, open PowerShell, run this command and start Kalandra again:

```powershell
icacls "$env:LOCALAPPDATA\Programs\Kalandra" /grant "*S-1-15-2-1:(OI)(CI)(RX)"
```

The path is the installer's default folder. If you chose another folder, write that one instead. The command lets the
Windows group **ALL APPLICATION PACKAGES** read and run the files in that folder, and changes nothing else.

The command does not help the portable download, which creates its folder again at each start. Use the
[Windows installer](/download) instead: it uses the same settings.

If Kalandra still does not start, [open an issue](https://github.com/davidcristian/Kalandra/issues).

## Price check

- [No stats to select](/no-item-mods)
- [Nothing happens](/nothing-happens)
- [Failed to load leagues](/failed-load-leagues)
- [Query is too complex](/complex-query)
- [Invalid JSON](/invalid-json)

### The price check window is cut off or in the wrong place

Older versions could draw the overlay with the wrong size and show only a part of the price check window: Kalandra
0.20.0 and older after a change of the display scale in Windows, and Kalandra 1.1.2 and older on Linux at any display
scale but 100%. Newer versions correct the overlay by themselves on both, at the latest at the next price check. When the
window is still in the wrong place, restart Kalandra while the game runs, then
[open an issue](https://github.com/davidcristian/Kalandra/issues) with a screenshot of the whole screen and:

- the resolution and the scale of each display, from the display settings of your system, and which one shows the game,
- the display mode and the resolution in the game's options,
- the **Font size** on the **General** settings page,
- the lines from the **Debug** settings page, copied before you quit Kalandra. A line with `Moved the overlay from`
  or `Cannot move the overlay` names the place the overlay had and the place of the game window.

When the [stash prices](/stash-prices) are not over the items and the price check window is in the right place,
[adjust the position](/stash-prices#adjust-the-position).

### A price check sends an old whisper to chat again

Turn off **Restore clipboard** on the **Hotkeys** settings page. When it is on, as in a new install, Kalandra writes
the previous clipboard text back after each price check, unless that text was item text. If that text is a whisper
copied from the trade site, a trade tool that watches the clipboard for whispers sends it again.

## Appraiser Overlay

### The stash, Ritual or Expedition prices cannot read the screen

The message at the right edge says "Could not read the screen", with `Could not start video source` or a request to restart
without administrator rights. Windows then gave Kalandra no picture of the game window, which these prices and the
[currency flip](/currency-flip) need. The
price check needs none, so it can still work.

The known cause is that Kalandra or the game runs as administrator. Run both without:

1. Quit Kalandra, the game, and Steam if it starts the game. A program that starts another one passes its
   administrator rights on.
2. For each of them, right-click the program file or its shortcut, click **Properties**, and uncheck **Run this program as an
   administrator** on the **Compatibility** tab.
3. Start them again.

To check, open the **Details** page of Task Manager, right-click a column header, click **Select columns** and check
**Elevated**. The column says `Yes` for a program with administrator rights. If it says `No` for both,
[open an issue](https://github.com/davidcristian/Kalandra/issues) with that and the lines from the **Debug** settings page.

## Overlay and tray

### A stopwatch or another widget stays on the screen

Open the overlay with the overlay key (`Shift + Space` by default), hover over the widget, then press and hold
**delete** for one second. [Delete](/widgets#delete) on the Widgets page describes it.

### The tray menu does not open while the game is active

On Windows, the tray menu of Kalandra can open behind the game window. This is a bug in Electron, the framework
Kalandra is built on. Open another window first, for example File Explorer with `Win + E`, then click the tray icon.
You do not need the tray for the settings: in the game, press the overlay key and click the cog icon.

## Linux

### The tray icon is not shown

Some desktop environments do not show the tray icons of Electron apps. Open the settings in the game with the overlay
key and the cog icon instead. **Quit** is also in the settings.

### The screen is black

The overlay is a transparent window that covers the game window, so it needs compositing: the desktop feature that
draws transparent windows. Turn on compositing in your desktop settings. On KDE Plasma, players fixed the black screen
by turning off **Allow applications to block compositing** in the compositor settings. More reports from players with
other desktops are in [an Awakened PoE Trade issue](https://github.com/SnosMe/awakened-poe-trade/issues/185).

### The overlay does not show under Wayland

Kalandra defaults to XWayland (`--ozone-platform=x11`) when an X server runs. On **KDE Plasma 6 (KWin)**, you can opt
into native Wayland with `--ozone-platform=wayland`; on other Wayland desktops, run the game through XWayland or start
Kalandra with `--no-overlay`. See [Linux](/linux) for setup and limitations.

More reports are in [an Exiled Exchange 2 issue](https://github.com/Kvan7/Exiled-Exchange-2/issues/673). Report
Kalandra problems in [Kalandra's issues](https://github.com/davidcristian/Kalandra/issues), not there.
