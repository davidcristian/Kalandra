---
title: Settings
---

The settings window holds Kalandra's options. To open it, press the overlay key in Path of Exile 2 (`Shift + Space`
by default) and click the cog icon in the main button bar, the row of icons that the overlay shows for opening
its widgets.

In a new install, Kalandra applies your changes and stores them in `config.json`
([where it is](/download#where-kalandra-keeps-your-settings)) half a second after the last one. It saves a text field when you leave it, and
everything when you close the window. With **Save Kalandra settings automatically** off on the General page, as after an update from
an older version, click **Save** at the bottom of the window to save them, or **Cancel** to close the window without them.

Drag the title bar to move the window together with the panels under it. It stays there until Kalandra restarts, and comes
back into view when the size or the scale of the screen changes.

The menu on the left lists the pages in this order: Hotkeys, Chat, General, Price check with Estimated value, Price
overlay with Stash prices, Expedition prices and Ritual prices under it, Map check, Item info, Leveling, Guided setup, Help, Debug and About. The **Quit** button under the menu closes Kalandra.

A bar under the window scrolls the names of Awakened PoE Trade's patrons, as thanks to the project that Kalandra is
built on, and thanks Kvan7, the maintainer of Exiled Exchange 2. Move the mouse over the bar to see all the names at once.
[About](#about) has a box that hides the bar.

## Hotkeys

A hotkey works only while the Path of Exile 2 window is active, so Kalandra does not take keys from other programs.
To set a hotkey, click its field, press the keys together and let go. The field shows the keys that you hold. Press Backspace in a hotkey field to clear it. **Overlay** is
marked with `*` because it is required, and it cannot be cleared. A cleared hotkey shows "Not Set". A hotkey field
does not accept a key combination that contains `F12`, which Windows reserves for debuggers.

| Label | Default | What it does |
| --- | --- | --- |
| **Price check**: **Auto-hide Mode** | `Ctrl + D` | Opens the price check window for the item under the cursor. The window closes when you move the mouse away: [Price check](/price-check#start-a-price-check) explains how to keep it open. The hotkey is `Ctrl` or `Alt` plus one key. |
| **Price check**: **Open without auto-hide** | `Ctrl + Alt + D` | Opens the price check window and keeps it open until you close it. |
| **Restore clipboard** | On | When on, Kalandra puts back the text that was on the clipboard before it copied an item. When that text was item text, such as an item you copied yourself, a key that copies an item leaves the clipboard empty instead. After a [chat command](/chat-commands#how-kalandra-types-a-command) or a [stash search](/stash-search#how-a-search-runs), the clipboard keeps the text Kalandra pasted even with this on. Kalandra cannot see when the game pastes, so a game that stalls would paste your previous text in its place, and a chat command that presses Enter would send that text to chat. |
| **Overlay** | `Shift + Space` | Switches between the game and the overlay with its widgets. `Escape` also returns to the game. |
| **Map check / Item info** | Not Set | Opens Map check for a Waystone that is not unique and for the other items that [Map check](/map-check) lists, and Item info for any other item. |
| **Enable binding controller buttons** | Off | Adds a controller field beside each hotkey in the settings, and lets you use the overlay with a controller: see [Controller buttons](#controller-buttons). |
| **Stash tab scrolling** | Ctrl + MouseWheel | While you hold `Ctrl` and the cursor is not over the stash grid, Kalandra presses the Right or Left arrow key for each step of the mouse wheel, which switches stash tabs. Turn off **Mousewheel Zoom** in the game's options (Options, UI) to use it. **Disabled** turns off Kalandra's stash tab scrolling. |

Kalandra does not register a key that the game uses: `Ctrl + C`, `Ctrl + V`, `Ctrl + A`, `Ctrl + F`,
`Ctrl + Enter`, `Home`, `Delete`, `Enter`, `ArrowUp`, `ArrowRight` and `ArrowLeft`. When two actions use the
same key, Kalandra registers neither of them, except the **Overlay** key. When another program already uses a key,
Kalandra cannot register it. In each case Kalandra writes an error to the [Debug](#debug) log, and the settings
window shows the key in red with a red outline, in each field that has it on any page, with a tooltip that says why.
A key that two actions share is marked as soon as you set it. The other keys are marked after **Save**, and a key
that another program uses only after the game window has been active, since Kalandra registers hotkeys only then.

More hotkeys are set on the Chat and Item info pages and in the settings of the Stash search, Stopwatch and Library
widgets.

### Controller buttons

With **Enable binding controller buttons** on, near the top of the Hotkeys page, every hotkey in the settings has a second
field under **Controller**. Click it and press a button on your controller, or a few together, such as both sticks. The cross beside it
removes the button. The hotkey on the keyboard still works.

- **Overlay** starts with **L3 + R3**, both sticks pressed together.
- The game also reacts to what you press, so choose something you do not use there.
- When one hotkey has a button and another has the same button with more, the first works when you let go of it.
- Two hotkeys with the same buttons are marked red, and neither works.
- A price check with **Auto-hide Mode** closes when you press another button or move a stick.
- **Circle / B** hides the stash, Expedition and Ritual prices, as `Esc` does. The game reacts to it too, so one press also closes the stash.
- Price checks and the other hotkeys for an item copy the item that you selected with the controller.

The setting also lets you use the overlay with the controller, while the overlay is open and not only shown over the game:
after a press of **Overlay** or **Open without auto-hide**. While a price check with **Auto-hide Mode** is open, the button
for **Overlay** keeps it open and lets you use it.

When you open the [stash](/stash-prices#price-an-item), Ritual or Expedition prices with the controller, the controller uses only the buttons of the prices.

| Control | What it does |
| --- | --- |
| **D-pad** or left stick | Moves the cursor, a white frame, to the next button or field. The first press shows it. |
| **Cross / A** | Clicks. On a listing, it shows the item, and on **Instant** and other menus, it opens them. On a number or a list, it starts a change: up and down change it by one, left and right change a number by ten, and **Cross / A** or **Circle / B** ends it. |
| **Square / X** | Empties a number of a filter, as a right click does. |
| **Circle / B** | Closes an open menu, or returns to the game. |
| Right stick | Scrolls. |

Text still needs a keyboard, and moving a widget by its title bar and the built-in browser need a mouse.

## Chat

This page lists the chat commands that Kalandra types into the game chat, each with an optional hotkey.
[Chat commands](/chat-commands) documents this page.

## General

| Label | Default | What it changes |
| --- | --- | --- |
| **Language** | English | The language of Kalandra's text, including times such as "5 min. ago" on listings, and of the item text it reads. Set the language of your game: when they differ, a price check shows "POE2 language doesn't match Kalandra". The settings window switches to the new language when you pick it, and **Cancel** switches it back. |
| **Preferred trade site** | The site for the language | Shown when **Language** is not English. Chooses between the trade site for your language, such as `ru.pathofexile.com`, and `www.pathofexile.com`. |
| **Realm** | International | Shown when **Language** is 正體中文 (Traditional Chinese). The other choice, **Hotcool**, is the Taiwan realm, whose trade site is `pathofexile.tw`. |
| **Font size** | 16 px | The base text size of the overlay, from 10 to 40 px. A number outside that range is stored as the nearest limit, and text that is not a number leaves the size unchanged. |
| **Font** | Fontin (the game's font) | The font of the overlay. **System font**, which is Segoe UI on Windows, and **Exo 2** have lowercase letters in place of small capitals, and line up digits in columns. **System font** is the easiest to read in small text. |
| **Color theme** | Slate | The colors of the overlay's windows and text. Choose from **Slate** (default blue-gray), **Graphite** (neutral charcoal), **Ember** (warm dark bronze), **Midnight** (deep navy), **Moss** (muted dark green), **Garnet** (dark wine), **Dusk** (soft low-glare charcoal) and **Obsidian** (high-contrast dark ink). Every theme except **Slate** has brighter gray text. The new font and colors show when you pick them, and **Cancel** switches them back. |
| **PoE window title** (Kalandra restart required) | `Path of Exile 2` | The title of the game window that Kalandra attaches the overlay to. A change takes effect after Kalandra restarts. |
| **PoE log file** | Empty | The path of the game's log file, `Client.txt`. When empty, Kalandra looks in the default install folders, and on Windows and Linux in the Steam library folders. |
| **Allow reading of Client.txt file** | Off | Lets Kalandra read the game's log file to detect area changes and level ups. The [Appraiser Overlay](#appraiser-overlay), the [XP tracker](/xp-tracker) and the [Client log file](/client-log-parser) need it. Turning it on adds the XP tracker to the main button bar. Turning it off hides the XP tracker, removes it from the menu and turns the Appraiser Overlay off. A warning under it says when Kalandra found no file. If you play through a streaming service, the file is not on your computer: leave this on anyway, since the Appraiser Overlay also works without the file. |
| **Background when the Overlay is clickable** | `rgba(129, 139, 149, 0.15)` | The color behind the widgets while the overlay is active, as a CSS color. **Transparent** removes it. |
| **Clicking on the background focuses the game** | On | Shown when the background is not transparent. A click on the background returns to the game. |
| **Show a notification when the Overlay detects a PoE window** | On | Shows "Is ready and running in background" for a few seconds when Kalandra finds the game window. When Kalandra started without your saved settings, the notification also says why and shows for 20 seconds, even with this setting off. With this setting on, it also says when Kalandra's changed terms or privacy policy pause the price cache or the sharing of your price checks. |
| **Save Kalandra settings automatically** | On | Saves your changes by itself, and hides the **Save** and **Cancel** buttons. It is off after an update from a version without it. Settings that you import still wait for **Save**. |
| **Disable the settings window sliding animation** | Off | When on, the Settings window shows at once instead of sliding in from the top for a second. |
| **Keep active widget buttons visible** | Off | When on, the main button bar also has a button for each open widget, which hides it. |
| **Always fully close the overlay instead of hiding it** | Off | When on, closing the price check window or clicking the background always returns to the game. When off, closing the price check window while it shows the [built-in browser](/quick-start#terms) closes only that window. |
| **Always show the overlay, even when the game is not active** | Off | When on, the overlay stays in view over the other programs while you use them, except for the button above the XP bar, and your clicks go through it to them. It takes clicks again when you return to the game. The hotkeys still work only while the game is active. A price check that you did not click into closes when the cursor moves away from it, as in the game. |
| **Fully hide overlay when it loses focus instead of making it transparent.** | Off | When on, Kalandra hides the overlay window while the game is active and no widget is shown. When off, the window stays over the game and draws nothing. On or off, the overlay window hides while another program is active, unless **Always show the overlay, even when the game is not active** is on. The hint under it says this can improve performance on some systems and can cause flickering. |
| **Enable the Library widget (logs items to a CSV file)** | Off | Adds the Library widget, which writes items to a CSV file while a session runs in it, to the main button bar. The line under it names the folder. [Item data](/item-data) documents it. |
| **Import settings from Exiled Exchange 2** | | Loads the settings of Exiled Exchange 2 into this window, when it has some on this computer. The font and the color theme stay as they are. **Save** uses the imported settings, also with the automatic saving on. See [Moving from Exiled Exchange 2](/download#moving-from-exiled-exchange-2). |

When **PoE log file** is empty, Kalandra looks for `Client.txt` in these folders:

- **A Steam library on another drive.** On Windows and Linux, Kalandra also looks for `Client.txt` in the library
  folders that Steam lists, such as `D:/SteamLibrary`.
- **Windows.** `Client.txt` in `C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\logs\` or
  `C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\`.
- **Linux.** `Client.txt` in `~/.wine/drive_c/Program Files (x86)/Grinding Gear Games/Path of Exile 2/logs/` or
  `~/.local/share/Steam/steamapps/common/Path of Exile 2/logs/`.
- **macOS.** `~/Library/Application Support/Path of Exile 2/Cache/Logs/`, in the folder of the Mac version of the game. When
  you run the Windows version on a Mac, enter the path yourself.

When a file exists in more than one of these folders, as with a second install of the game, Kalandra uses the one that the
game wrote last. To use another one, enter its path. Without a file, the XP tracker, the Client log file and the reminders of the hotkey do not work, and the stash prices stay when you enter another area. Press the hotkey or `Esc` to hide them.

## Price check

This page sets the league, your account name, how stat filters are filled, how prices are shown, the built-in
browser and the timing of price checks. [Price check](/price-check#settings) documents this page.

- **Estimated value** turns the [estimated value](/suggested-price) on or off. Turning it off turns the Appraiser Overlay off too. The page also has the
  [sign-in with Discord](/sign-in), with which you can cache your prices, share your price checks and get a role on Discord for the days on which you share.

## Appraiser Overlay

The settings that the stash, Expedition and Ritual prices share. **Open Price check** opens the page where you select your
league. Under it, **Allow** turns on **Allow reading of Client.txt file**, which the Appraiser Overlay
needs to know your area. When Kalandra finds no `Client.txt`, or the game wrote nothing to it for an hour before Kalandra read it,
as with one that an old install left, the box says so. When the [estimated value](/suggested-price) is off, another box has **Turn on**,
since the Appraiser Overlay needs it too.

| Label | Default | What it changes |
| --- | --- | --- |
| **Show / hide prices** | `F6` | Shows and hides the [stash prices](/stash-prices#price-an-item), the [Expedition prices](/expedition-prices) and the [Ritual prices](/ritual-prices). |
| **Currency flip** | `F7` | Reads the open Currency Exchange for a [currency flip](/currency-flip) while **Enable Appraiser Overlay** is on. |
| **Enable Appraiser Overlay** | Off | Turns on the prices over the game. The first time, it turns on the stash, Expedition and Ritual prices, and you can turn off each of them on its own page. It needs **Allow reading of Client.txt file** and the estimated value. While it is off, their switches do nothing. |
| **Show button above the XP bar** | On, **Left** | Does the same as the hotkey with a click. **Left** and **Right** choose the side of the Ritual tribute it is on. |
| **Use alternative Stash / Expedition price checking** | Off | Prices only the items and gems you click. While it is off, [a whole tab](/stash-prices#price-a-whole-tab) and [every gem](/expedition-prices#search-every-gem-at-once) get their prices without a click. It is checked and gray while Kalandra's server does not allow that. |

- **Stash prices** has the settings of the [stash prices](/stash-prices#settings).
- **Expedition prices** turns the [Expedition prices](/expedition-prices) on or off, and sets whether
  [gems](/expedition-prices#skill-and-support-gems) are compared by their exact level.
- **Ritual prices** turns the [Ritual prices](/ritual-prices) on or off.

## Map check

This page sets which map mods Map check marks with a warning, danger or good icon. It keeps the choices in profiles.
[Map check](/map-check#settings) documents this page.

## Item info

This page sets the hotkeys that open the item on the wiki, PoEDB, Craft of Exile or FilterBlade, find it in the stash, and search
for items with the same price. [Item info](/item-info#settings) documents this page.

## Leveling

This page has **Show experience gain percentage** for the XP tracker widget. A box says when the widget cannot read `Client.txt`:
**Allow** turns the reading on, and **Open General** opens the page with the path of the file. [XP tracker](/xp-tracker) documents this page.

## Guided setup

Leads you through what the prices need. It opens by itself the first time you start a version that has it, in a window of its own that
works without the game. You can skip each step and open the page again at any time.

1. **The browser extension:** how to add it to your browser. The step gets its check mark once Kalandra finds the extension. It does not work with the trade sites of Korea and Taiwan, where you skip this step and sign in with the built-in browser.
2. **Sign in to the trade site:** opens `pathofexile.com`, where you sign in. **Check** then sends up to three searches and says whether they use your sign-in.
3. **Your league and account:** the same fields as on the Price check page.
4. **Prices over the game:** **Turn on** enables the [stash](/stash-prices), [Expedition](/expedition-prices) and [Ritual](/ritual-prices) prices,
   the estimated value and the reading of `Client.txt`, which they need.
5. **Price a whole stash tab:** the name of [your public tab](/stash-prices#price-a-whole-tab). No tab is searched before you click **Start**, and until then each gem in the Expedition rewards needs a click for its price.

## Help

| Label | Default | What it changes |
| --- | --- | --- |
| **How often to show tips when price checking** | Normal | How often the price check window shows a tip: **Always** for every item; **Often**, **Normal**, **Rarely** and **Very Rarely** about once every 7, 20, 50 and 100 items; **Never** not at all. |

Under **Cycle Through All Tips:**, the arrow buttons show each tip in turn.

## Debug

The page shows the last 1000 lines of Kalandra's log. Errors appear there, such as a hotkey that Kalandra could not
register, a game file it did not find, a price file it could not download, or a league list or item list it could
not load from the trade site. Add the log when you
[report a problem on GitHub](https://github.com/davidcristian/Kalandra/issues).

| Label | Default | What it changes |
| --- | --- | --- |
| **Record all key presses** | Off | When on, Kalandra writes each key press and release to the log while the game window is active, and the action of each hotkey it runs. It records no key while the overlay or another program is active. It does record the text you type in the game's chat, so read the log before you post it. While the overlay is not active, the last lines of the log show over the game. Use it to check which keys reach Kalandra. |
| **Search on the new trade site (experimental)** | Off | When on, Kalandra searches on `pathofexile2.com` instead of the older `www.pathofexile.com`, and **Trade** opens it too. The new site needs a sign-in of its own, in the [built-in browser](/price-check#built-in-browser), and it doesn't use the sign-in of your own browser. The setting shows only while the searches use the English site. |

## About

The page shows the version of Kalandra and three links: **Release notes** opens the
[releases page](https://github.com/davidcristian/Kalandra/releases), **Report a bug on GitHub** the
[issues page](https://github.com/davidcristian/Kalandra/issues), and **Discord** the invite to
[Kalandra's Discord server](https://kalandra.ashoal.com/discord). Below them are the notice that Grinding Gear Games
asks each app to show, and the update status:

- "Last checked: never" before the first check, or "You have the latest version" and the time of the last check,
  with **Check now**.
- "Checking for updates" while Kalandra checks.
- "Update available" with the version number, and "Downloading…" while the installer or the AppImage downloads the
  update.
- "It will be installed automatically on exit" once the download is done, with **Install now**.
- "You can download it from GitHub" or "You have disabled automatic updates download" when Kalandra does not
  download the update, with **Open the Downloads page**.
- "Error while checking for updates", with **Open the Downloads page**. The [Debug](#debug) log names the error.

[Updates](/download#updates) explains which downloads update themselves. **Show the credits under the Settings window** is on by
default, and hides the bar with the thanks when it is off. The two links at the bottom of the page open
the Path of Exile 2 subreddit and its Discord server. They are not Kalandra support.

## Settings of one widget

The **edit** button of these widgets opens the settings window with only the pages of that widget:

- **Stash search**: the widget title, the searches and their hotkeys. [Stash search](/stash-search) documents it.
- **Stopwatch**: the **Start and Pause** and **Reset** hotkeys. [Extra widgets](/extra-widgets#stopwatch)
  documents it.
- **Library**: the hotkey that logs an item, the output folder and which mods a recording keeps.
  [Item data](/item-data) documents it.
- **XP tracker**: the **Leveling** page, with **Show experience gain percentage**. [XP tracker](/xp-tracker) documents it.

The **edit** button of the Map check and Item info window opens the **Item info** and **Map check** pages. A click on
the title of the price check window opens the **Price check** and **Estimated value** pages.

## Tray menu

Right-click the Kalandra icon in the system tray (the menu bar on macOS) for these items:

| Item | What it does |
| --- | --- |
| **Settings** | Opens the settings in a window of their own, also while Path of Exile 2 is not running. |
| **Open in Browser** | Opens Kalandra's page in your default web browser, at `http://127.0.0.1` and the port of Kalandra's local server, or at the single network address that `--listen` sets as its host. That browser can then use the page until it closes or Kalandra restarts. See [Command-line options](/cmd-flags). The price check then opens in that page until the overlay has the focus again, as [The price check opens in a browser page](/nothing-happens#the-price-check-opens-in-a-browser-page) explains. |
| **Copy Link** | Copies a link that opens the page in another browser. It works once, within 10 minutes. When `--listen` opens the page to your network, it lists each address of this computer, and a click copies the link at that address. See [Command-line options](/cmd-flags). |
| **Open config folder** | Opens the `apt-data` folder that holds `config.json`. |
| **Quit** | Closes Kalandra. |
