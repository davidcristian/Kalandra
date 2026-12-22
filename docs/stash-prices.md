---
title: Stash prices
---

Stash prices reads one public stash tab of yours from the official trade site while Kalandra runs, lists the items in
it that have no price, and prices each of them as a [price check](/price-check) would. You put items into that tab,
and Kalandra finds and prices them there without a key press. When you open the tab in the game, Kalandra marks each
item over the stash with its price or as trash. Its widget shows what it read and priced, when it searches next and how
many trade searches it may still use. It is off until you turn it on, and it needs the
[suggested price](/suggested-price), which prices its items.

## Set up the tab

1. In Path of Exile 2, make a premium stash tab public, a normal or a quad one, and name it `kalandra`,
   or the name you set in **Stash tab name**. On Windows, Kalandra sees by itself that a tab is a quad one.
2. Put the items in it without a price: set no price on the tab and none on the items. Kalandra reads only listings
   without a price.
3. Press the overlay key (`Shift + Space` by default), click the cog icon to open the Settings window, and enter your
   **Account name** with its number, such as `Name#1234`, on the **Price check** page.
4. On the same page, under **Show a suggested price (experimental)**, check **Price a stash tab in the background**
   and click **Save**. The **Stash prices** page holds its other settings.

Kalandra checks the tab once it has loaded the league list from the trade site, and again after each **Check the tab
every** interval. The trade site lists an item some time after it reaches a public tab, so an item can first appear at
a later check. An item you move, within the tab or into it, keeps its old place and mark until the next check. You do not have
to wait for the interval:

- Press the [hotkey](#how-kalandra-sees-the-open-tab) with the tab open: Kalandra checks at once.
- Close the tab after you moved items: on Windows, Kalandra checks a minute later.
- Click **Check now** in the widget.

After the first two, it checks up to 3 times, a minute apart, until it finds a change. These checks count toward your
search budget.

## The widget

Click the tags icon in the main button bar to show the widget. The button is there only while **Price a stash tab in
the background** is on. The widget shows:

- **Stash tab**: the name of the tab it reads.
- **Items in the tab**: the items without a price that the last check found in the tab.
- **Last check** and **Next check**: the time of the last check and of the next one.
- **Searches in the last 6 hours**: the trade searches that the trade site counted from your IP address in the last 6
  hours, of your **Search budget**. It shows `?` until the first trade search since Kalandra started has
  returned, a price check search included.
- A line that says what it does or why it waits, from the table below.
- **Priced 23 of 60, next search in 12 s.**: the items priced so far, and when the next pricing search goes out.
- **Not priced:** the items with too few listings to price, the items Kalandra cannot read, and the searches that
  failed, which it tries again later.
- A line that says why pricing waits, from the [pricing table](#how-kalandra-prices-the-items).
- **Most valuable:** the 8 items with the highest price, each with its price after `~`, written as the
  [suggested price](/suggested-price) writes it, and its reliability, or **estimate** for a price from the price file.
- **Check now**: checks at once. The budget and the pauses below still apply.

Its **edit** button opens the **Stash prices** page of the Settings window.

| Line | What it means |
| --- | --- |
| Off. Turn it on under Show a suggested price on the Price check page. | **Price a stash tab in the background** is off. |
| Set your account name on the Price check page of the settings. | The **Account name** on the Price check page is empty. |
| Waiting for the league list. | Kalandra has not loaded the league list from the trade site yet. It tries again every 30 seconds. |
| Paused while the price check is open. | It tries again every 30 seconds, and checks once the price check window is closed. |
| Paused while your own price checks wait for the rate limit. | Your price checks go first. It tries again 30 seconds later. |
| Paused: the searches of the last 6 hours reached the budget. | It tries again after the interval. |
| Paused by the trade site's rate limit. | The rate limit holds the next search, for example after a `Rate limit exceeded` error. It tries again 30 seconds later. |
| Reading the tab. | A check runs. |
| The tab is read. | The last check worked. |
| The trade site lists no item without a price in the tab | The last check found nothing, so there is nothing to mark or to detect. Check that the **league** is the one of your character, that **Stash tab name** is the tab's name, and that the tab is public. The bar over the stash says it too when you press the hotkey. |
| The trade site failed: | The last check ended with the trade site's error after the colon. It checks again after the interval, and the [Debug](/settings#debug) log has the same message. |

## How Kalandra sees the open tab

To mark the items in the game, Kalandra must detect when the stash shows this tab. On Windows it looks at the game
window: while **Price a stash tab in the background** is on, the game window is active and the trade site lists an
item in the tab, the overlay captures the game window 10 times a second. It finds the grid by the lines between the
cells, which a quad tab has at half the distance, and reads 4 pixels near the corners of each cell: a cell under an item has a navy background, or a red one for an item your character cannot use, and an empty cell
is dark gray. When at least 90% of the cells under the items it read from the trade site look filled, and 90% of all
cells look as those items say, in 2 captures in a row, the tab counts as open. After 2 captures that do not match, it
counts as closed. With items on fewer than 3 cells, 99% of all cells must match.

- Kalandra captures the game window alone, the window named as **PoE window title** on the General page says, not
  your screen, other windows or its own overlay.
- The captures stay in memory, Kalandra reads a few pixels of each and keeps none: nothing is stored, logged or sent.
- Kalandra never presses a key or clicks for this.
- When **Allow reading of Client.txt file** is on, the capture runs only in towns and hideouts, where you can open the
  stash. Until the log names your area, or with the setting off, it runs in every area.
- Items that Kalandra did not read count against the match: new ones, ones with a price, and in a full quad tab those past
  the newest 100. Up to 14 such cells of a normal tab and 57 of a quad tab still match. Once Kalandra has seen the tab, it keeps the look of its cells in memory and
  follows the items you move while the tab is open, until you restart it.
- When it does not see a tab that changed a lot or has more items, open it and press the hotkey below once: Kalandra learns
  how it looks and sees it by itself until you restart. Another tab that is as full can then look the same.
- Linux and macOS have no capture: there, and when you turn the capture off, use the hotkey below.

**Hotkey that marks the tab open or closed**: press it when you open the tab and again when you close it. On Windows,
press it after the tab opens: the capture then learns the tab within 2 seconds, and the marks go by themselves when you
close it. If it cannot read the cells, the marks stay until you press the hotkey again or enter an area without a
stash. When the marks show over another tab, press the hotkey to hide them, and Kalandra forgets what it learned. It has no key by default; set one
on the **Stash prices** page. It works only while **Price a stash tab in the background** is on.

**Grid correction**: Kalandra places the grid of the tab from the height of the game window. A tab in a folder is a
little lower than one outside, and on Windows the capture finds which one yours is. Until it has seen the tab, and on
Linux and macOS, Kalandra places the grid for a tab in a folder: for one outside, set **Top** to -3.26 percent there.
If you set **Top** in an older version to make up for this on Windows, set it back to 0. When the widget's percentages
stay low with the tab open, point at that line: its tooltip says where the grid starts and how wide a cell is, in
pixels of the game window. Compare that with a screenshot of the game, and set the difference on the **Stash prices**
page, in pixels of the game window or in percent of its height, which stays right when you change the resolution.
**Cell size** is added to the width of a cell of a normal tab.

**Grid alignment view**: turn it on, under the grid correction, to see where Kalandra places the grid. It draws the line
of every cell over the game while stash prices is on, and captures the game window also without listings. It follows the
tab in the game, normal or quad, in a folder or not, from the lines between its cells. Open the tab, change the
grid correction until the lines match the cells, and turn the view off.

The widget's line under the status says what Kalandra sees, and what the capture does:

| Line | What it means |
| --- | --- |
| Stash tab seen. / Stash tab not seen. | Whether the stash shows the tab now. |
| Capture: 96% of the item cells and 98% of all cells match. | The last capture: the share of the cells under the items that look filled, and of all cells that look as the items say. Both must be 90% or more. After you move items, it compares with the last capture that showed the tab instead. |
| Capture paused while the game window is not active. | The capture runs again when you return to the game. The widget shows only while the overlay is active, so it also names the shares of the last capture. |
| Capture off: the trade site lists no item in the tab yet. | Kalandra has no items to know the tab by. Open the tab and press the hotkey: Kalandra learns how it looks, and sees it by itself until you restart. |
| Capture off: this area has no stash. It starts in a town or a hideout. | Client.txt says you are somewhere else. In an area with a stash that Kalandra does not know, use the hotkey. |
| Capture off: it works only on Windows, so use the hotkey. | Linux and macOS. |
| Capture off: turned off in the settings, so use the hotkey. | **Find the open tab in the game window (Windows)** is off. |
| Stash tab shown with the hotkey. / Stash tab hidden with the hotkey. | You pressed the hotkey last. |
| Capture off: | Any other reason after the colon, such as a game window that Kalandra cannot find. It tries again every 30 seconds, and the [Debug](/settings#debug) log has the reason. |

**When the capture does not see the tab:**

- The line says `Capture off:` with a reason: open the [Debug](/settings#debug) page. `Found no window named` means
  that **PoE window title** on the General page is not the title of the game window, `Path of Exile 2` by default.
  When the game runs as administrator, start Kalandra as administrator too.
- The capture runs, but the percentages stay low with the tab open: the grid is in the wrong place. Turn on **Grid
  alignment view** and set the **Grid correction**, as above.
- Nothing helps: turn off **Find the open tab in the game window (Windows)** and use the hotkey, as on Linux and macOS.

**A yellow border around the game:** Windows can draw one around a window while a program captures it. Turn on
**Allow reading of Client.txt file**, so it shows only in towns and hideouts. To hide it there too, allow desktop apps
to turn off the border in Windows Settings, Privacy & security, Screenshot borders, and restart Kalandra. With **Find
the open tab in the game window (Windows)** off there is no capture and no border.

## The marks over the stash

While the stash shows the tab, Kalandra draws over it:

- Always, so you know that Kalandra sees the tab: a bar under the grid, filled by the share of the items done, that says **Priced 14 of 40, next search in 12 s.**,
  with the seconds to the next pricing search, and why pricing waits, as the
  [pricing table](#how-kalandra-prices-the-items) says. Before the trade site lists an item, it says what it waits for.
- On a **valuable** item, whose whole stack is worth the trash threshold or more: a yellow frame with its price,
  written as the [suggested price](/suggested-price) writes it.
- On a **trash** item, whose whole stack is worth less than the threshold: a red fill with a trash icon.
- On an item without a price, with too few listings, unreadable or after a failed search: a dashed gray frame, so you
  know Kalandra tried it.
- On the item that a search prices now: a thin blue frame. An item that waits for its search has no mark.

**Highlight** on the **Stash prices** page has two buttons, **Valuable** and **Trash**, each on by default: turn one
off to leave out its marks. The other marks stay. The **Trash threshold** is 1 Chaos Orb by default, and can be an
amount of Chaos Orbs, Exalted Orbs or Divine Orbs. It is compared with the value of the whole stack, not of one item: a
stack of 20 Chaos Orbs is worth 20 Chaos Orbs. Kalandra converts it with the price of that currency in the price file,
and when the price file has none, no item is trash.

The marks show while the game window is active, and stay while you use the overlay, since the capture then pauses.
They show and go a fraction of a second after the tab opens or closes, or when you press the hotkey. Holding `Alt`
hides them with the rest of the overlay. They never take a click.

## How it uses the trade site

Each check sends one trade search for the listings of your account without a price, newest first, and then reads the
listings it returned, 10 per request, which is how it finds where each item is now. The trade site allows 600 searches
in 6 hours from one IP address,
for your price checks, the trade website and these checks together, and an address that sends more gets only rate
limit errors for up to an hour. So Kalandra checks the tab only:

- while **Price a stash tab in the background** is on and the account name is set,
- once per **Check the tab every** interval, up to 3 times after you change the tab, or when you click **Check now**,
- while the count of searches in the last 6 hours is below your **Search budget**,
- while the price check window is closed and none of your own searches waits for the rate limit.

The count is the trade site's count for your IP address, so your own price checks and the trade website fill it too.
The budget is where Kalandra stops its own searches, and the rest up to 600 stays for you: 200 with the default 400.
When you price check a lot, the count reaches the budget sooner, and the checks wait until it falls below the budget
again. A longer interval and a lower budget leave more searches for your price checks.

A search returns the newest 100 listings, and Kalandra reads only those: reading more would take more searches and
fetches each check than the trade site allows. When your account has more listings without a price, for example in
other public tabs, the widget says `Only the newest 100 of your N listings without a price are read`, and an item in
the tab that is older than those 100 is not found. Set a price on the items in your other public tabs, or make those
tabs private, to keep the count at 100 or less.

## How Kalandra prices the items

Kalandra prices the newest item first, and keeps each price while the item stays in the tab.

- An item that has a [price estimate](/price-check#price-estimate) in a price check, such as a unique, a currency
  stack or a gem, gets that estimate, for the whole stack, without a trade search.
- Every other item, such as a normal, magic, rare or unidentified item, gets one trade search with the filters a price
  check starts with, and the valuable stats of a rare turned on, as with the [suggested price](/suggested-price). Its
  price is the suggested price of the 20 cheapest listings, with its range and reliability, or **too few listings**.
- Kalandra cannot read some items from the trade site, such as an Expedition Logbook, and does not price an item that
  the trade site lists only for a bulk exchange when the price file has no price for it.

Kalandra sends at most one pricing search every 15 seconds, so 60 items that need a search take at least 15 minutes.
It prices the items only while the count of searches in the last 6 hours is below your **Search budget** less the
searches the checks of the tab need in 6 hours: 36 when it checks every 10 minutes, 72 every 5 minutes. A trade site
error, such as `Rate limit exceeded`, stops the pricing for one check interval, and the item is priced again after
the others.

| Line | What it means |
| --- | --- |
| Pricing waits for the league list. | Kalandra has not loaded the league list yet. |
| Pricing waits for the price file of the league. | The prices of the league are not loaded, as in a private league. |
| Pricing waits while the tab is read. | A check of the tab runs. Pricing tries again 30 seconds later. |
| Pricing paused while the price check is open. | It tries again every 30 seconds, and prices once the price check window is closed. |
| Pricing paused while your own price checks wait for the rate limit. | Your price checks go first. |
| Pricing paused: the searches of the last 6 hours reached the budget less the 36 kept for the checks of the tab. | It tries again after the check interval. |
| Pricing paused by the trade site's rate limit. | It tries again 30 seconds later. |
| Pricing Hunter Hood. | A search prices this item now. |
| Pricing failed: | The trade site's error after the colon. The [Debug](/settings#debug) log has the same message. |

## What it does not do yet

- It cannot read an Expedition Logbook or an item with mutated modifiers from the trade site, so these count as
  unreadable.
- With an app **Language** other than English, the items come from the trade site in the language of
  **Preferred trade site** on the General page. Keep it on the site for your language: from `www.pathofexile.com`
  the items come in English, and Kalandra cannot read them.
- The capture works only on Windows. Linux and macOS use the hotkey.
- Kalandra places the grid from screenshots of the game at 16:9, such as 1920 x 1080. At another aspect ratio, or
  when the grid is off, set the **Grid correction**.
- The text of the widget, the marks and the settings page is in English in every app language.

## Settings

**Price a stash tab in the background**, under **Show a suggested price (experimental)** on the **Price check** page,
turns stash prices on and adds the widget's button to the main button bar. It is off by default, and unchecking the
suggested price turns it off too. The **Stash prices** page of the Settings window, which the menu lists after
**Price check**, says whether it is on and holds the other settings:

| Setting | Default | What it changes |
| --- | --- | --- |
| **Stash tab name** | `kalandra` | The name of the tab to read, as the game shows it. |
| **The tab is a quad tab** | Off | Uses the 24 x 24 cells of a quad tab. The capture finds that out by itself, so check it on Linux and macOS, with the capture off, or when the grid over a quad tab has the large cells of a normal one. |
| **Check the tab every** | 10 minutes | The time between two checks, at least 5 minutes. |
| **Search budget for 6 hours** | 400 | Kalandra checks the tab only while the count of searches from your IP address in the last 6 hours is below this number, from 0 to 600, and prices its items only below this number less the searches of the checks. 0 stops both. |
| **Find the open tab in the game window (Windows)** | On | Captures the game window to see when the stash shows the tab ([how](#how-kalandra-sees-the-open-tab)). |
| **Hotkey that marks the tab open or closed** | None | Marks the tab open or closed by hand. |
| **Grid correction** | 0 pixels | Moves the grid that Kalandra reads: its left edge, its top edge and the width of a cell, in pixels of the game window or in percent of its height. |
| **Grid alignment view** | Off | Draws every cell of the grid over the game, to check the grid correction ([how](#how-kalandra-sees-the-open-tab)). |
| **Highlight** | Valuable and Trash | Marks valuable items with their price and trash items with a trash icon over the open tab ([marks](#the-marks-over-the-stash)). |
| **Trash threshold** | 1 Chaos Orb | An item whose whole stack is worth less than this is trash. |
