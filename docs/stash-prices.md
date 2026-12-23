---
title: Stash prices
---

Stash prices reads one public stash tab of yours from the official trade site while Kalandra runs, lists the items in
it that have no price, and prices each of them as a [price check](/price-check) would. You put items into that tab,
and Kalandra finds and prices them there without a key press. When you open the tab in the game and press a hotkey,
Kalandra marks each item over the stash with its price or as trash. Its widget shows what it read and priced, when it searches next and how
many trade searches it may still use. It is off until you turn it on, and it needs the
[estimated value](/suggested-price), which prices its items.

## Set up the tab

1. In Path of Exile 2, make a premium stash tab public, a normal or a quad one, and name it `kalandra`,
   or the name you set in **Stash tab name**. On Windows, the hotkey finds out by itself that a tab is a quad one.
2. Put the items in it without a price: set no price on the tab and none on the items. Kalandra reads only listings
   without a price.
3. Press the overlay key (`Shift + Space` by default), click the cog icon to open the Settings window, and enter your
   **Account name** with its number, such as `Name#1234`, on the **Price check** page.
4. On the same page, under **Show an estimated value (experimental)**, check **Price a stash tab in the background**
   and click **Save**. The **Stash prices** page holds its other settings.

Kalandra checks the tab once it has loaded the league list from the trade site, and then when you enter a hideout, at
most once per **Check the tab at most every** time. It sees that you enter one only with **Allow reading of Client.txt
file** on, on the General page. The trade site lists an item some time after it reaches a public tab, so an item can
first appear at a later check. An item you move, within the tab or into it, keeps its old place until the next check.
You do not have to wait for the next hideout:

- Press the [hotkey](#show-the-marks) with the tab open: Kalandra checks at once, up to 3 times, a minute apart, until
  it finds a change.
- Click **Check now** in the widget.

These checks count toward your search budget.

## The widget

Click the tags icon in the main button bar to show the widget. The button is there only while **Price a stash tab in
the background** is on. The widget shows:

- **Stash tab**: the name of the tab it reads.
- **Items in the tab**: the items without a price that the last check found in the tab.
- **Last check**, and **Next check** while one is planned.
- **Searches in the last 6 hours**: the trade searches that the trade site counted from your IP address in the last 6
  hours, of your **Search budget**. It shows `?` until the first trade search since Kalandra started has
  returned, a price check search included.
- A line that says what it does or why it waits, from the table below.
- **Priced 23 of 60, next search in 12 s.**: the items priced so far, and when the next pricing search goes out.
- **Not priced:** the items with too few listings to price, the items Kalandra cannot read, and the searches that
  failed, which it tries again later.
- A line that says why pricing waits, from the [pricing table](#how-kalandra-prices-the-items).
- **Most valuable:** the 8 items with the highest price, each with its price after `~`, written as the
  [estimated value](/suggested-price) writes it, and its reliability, or **price file** for a price from there.
- **Check now**: checks at once. The budget and the pauses below still apply.

Its **edit** button opens the **Stash prices** page of the Settings window.

| Line | What it means |
| --- | --- |
| Off. Turn it on under Show an estimated value on the Price check page. | **Price a stash tab in the background** is off. |
| Set your account name on the Price check page of the settings. | The **Account name** on the Price check page is empty. |
| Waiting for the league list. | Kalandra has not loaded the league list from the trade site yet. It tries again every 30 seconds. |
| Paused while the price check is open. | It tries again every 30 seconds, and checks once the price check window is closed. |
| Paused while your own price checks wait for the rate limit. | Your price checks go first. It tries again 30 seconds later. |
| Paused: the searches of the last 6 hours reached the budget. | It tries again in the next hideout. |
| Paused by the trade site's rate limit. | The rate limit holds the next search, for example after a `Rate limit exceeded` error. It tries again 30 seconds later. |
| Reading the tab. | A check runs. |
| The tab is read. | The last check worked. |
| The trade site lists no item without a price in the tab | The last check found nothing, so there is nothing to mark. Check that the **league** is the one of your character, that **Stash tab name** is the tab's name, and that the tab is public. |
| The trade site failed: | The last check ended with the trade site's error after the colon. It checks again in the first hideout after the **Check the tab at most every** time, and the [Debug](/settings#debug) log has the same message. |

## Show the marks

Open the tab in the game and press the hotkey **Read the game window**, `F6` by default. The marks show over the
items. Press it again to hide them, or click the cross right of the bar. The price tags above the experience bar do
the same as the hotkey. They also go when you press `Esc`, turn the mouse wheel with `Ctrl` to change the tab, or
enter another area. Kalandra cannot see that you close the stash or open another tab in another way, so press the
hotkey then.

**With a controller**, set a [controller button](/settings#controller-buttons) for the hotkey. Kalandra finds the grid of the
controller layout by itself on Windows. It cannot see that you change the tab with a controller, so press the button
again to hide the marks.

The [rules for apps](https://www.pathofexile.com/developer/docs) of Grinding Gear Games allow one reading of the screen
per key press, so Kalandra never looks at the game by itself. For each press, on Windows:

- It takes one picture of the game window alone, the window named as **PoE window title** on the General page says, and
  ends the capture at once. Holding the key counts as one press, and so does a second press within a second.
- It finds the grid by the lines between the cells, which shows a normal or a quad tab, in a folder or not, with
  mouse and keyboard or the controller layout. Then it reads
  4 pixels near the corners of each cell: a cell under an item has a navy background, or a red one for an item your
  character cannot use, and an empty cell is dark gray.
- When at least 90% of the cells under the items it read from the trade site look filled, and 90% of all cells look as
  those items say, this is your tab and the marks show. With items on fewer than 3 cells, 99% of all cells must match.
- The picture stays in memory for that moment: nothing is stored, logged or sent. Kalandra never presses a key or clicks
  for this.

When the marks do not show, a note at the right edge says why:

| Note | What to do |
| --- | --- |
| No normal or quad stash tab on the screen. | Open the tab. When it is open, the grid is in the wrong place: see the grid correction below. |
| This does not look like your stash tab. | Open the right tab. If you moved items in it, wait: Kalandra checks the trade site once more, and the site lists a change after about a minute. Then press the hotkey again. |
| The trade site lists no item in your stash tab yet. | Wait a minute and press the hotkey again. |
| Kalandra cannot read the game window: | `Permission denied` means that no window has the title in **PoE window title**, `Path of Exile 2` by default, or that the game runs as administrator: then start Kalandra as administrator too. The [Debug](/settings#debug) log has the reason. |

Items that Kalandra did not read count against the match, such as new ones and ones with a price: up to 14 such cells of
a normal tab and 57 of a quad tab still match. When your account has more than the 100 listings that Kalandra reads,
only the cells under the items it did read count.

**The note in the hideout** names the hotkey when you enter one, and goes after a few seconds. Check **Do not show the
note when I enter my hideout** to leave it out. It needs **Allow reading of Client.txt file**.

**Linux and macOS**, and Windows with **Find the grid of the tab in the game window (Windows)** off: the hotkey shows the
marks without a look at the game, where the settings place them.

**Grid correction**: Kalandra places the grid of the tab from the height of the game window. A tab in a folder is a
little lower than one outside, and on Windows the hotkey finds which one yours is. On Linux and macOS, Kalandra places
the grid for a tab in a folder: for one outside, set **Top** to -3.26 percent there. For the
controller layout, set **Left** to 20.02, **Top** to 1 and **Cell size** to 0.14 percent. When the marks do not lie on the
items, point at the last line about the marks in the widget: its tooltip says where the grid starts and how wide a cell
is, in pixels of the game window. Compare that with a screenshot of the game, and set the difference on the **Stash
prices** page, in pixels of the game window or in percent of its height, which stays right when you change the
resolution. **Cell size** is added to the width of a cell of a normal tab.

**Grid alignment view**: turn it on, under the grid correction, to see where Kalandra places the grid. It draws the line
of every cell over the game while stash prices is on. Open the tab and press the hotkey: on Windows the grid follows the
tab, normal or quad, in a folder or not, also one that is not yours. Change the grid correction until the lines match
the cells, and turn the view off.

## The marks over the stash

From the press of the hotkey, Kalandra draws over the tab:

- Always: a bar under the grid, filled by the share of the items done, that says **Priced 14 of 40, next search in 12 s.**,
  with the seconds to the next pricing search, and why pricing waits, as the
  [pricing table](#how-kalandra-prices-the-items) says. Before the trade site lists an item, it says what it waits for.
- On a **valuable** item, whose whole stack is worth the trash threshold or more: a yellow frame with its price,
  written as the [estimated value](/suggested-price) writes it.
- On a **trash** item, whose whole stack is worth less than the threshold: a red fill with a trash icon.
- On an item without a price, with too few listings, unreadable or after a failed search: a dashed gray frame, so you
  know Kalandra tried it.
- On the item that a search prices now: a thin blue frame. An item that waits for its search has no mark.

**Highlight** on the **Stash prices** page has two buttons, **Valuable** and **Trash**, each on by default: turn one
off to leave out its marks. The other marks stay. The **Trash threshold** is 1 Chaos Orb by default, and can be an
amount of Chaos Orbs, Exalted Orbs or Divine Orbs. It is compared with the value of the whole stack, not of one item: a
stack of 20 Chaos Orbs is worth 20 Chaos Orbs. Kalandra converts it with the price of that currency in the price file,
and when the price file has none, no item is trash. Holding `Alt` hides the marks with the rest of the overlay.

### Price items one by one

On Windows, with **Use alternative Stash / Expedition price checking** on, on the [Debug](/settings#debug) page, Kalandra
searches nothing by itself. It works in any normal or quad tab, public or not:

1. Open a tab, move the mouse away from the items and press the hotkey. Kalandra finds the items in the one picture it takes.
2. Click **Pricing Mode**, right of the bar under the grid. Each item gets a box, and the game no longer gets your clicks.
3. Click anywhere on an item and keep the mouse there for a moment. Kalandra copies it and shows its price,
   which does not count toward the **Search budget**.

The round arrow on a priced item searches it again. An hourglass waits for the items before it, and a
round arrow tries a failed one again. A thin item can get several boxes: any works. After you move items, press the
hotkey twice. **Exit Pricing** or `Esc` ends the mode.

## How it uses the trade site

Each check sends one trade search for the listings of your account without a price, newest first, and then reads the
listings it returned, 10 per request, which is how it finds where each item is now. The trade site allows 600 searches
in 6 hours from one IP address,
for your price checks, the trade website and these checks together, and an address that sends more gets only rate
limit errors for up to an hour. So Kalandra checks the tab only:

- while **Price a stash tab in the background** is on and the account name is set,
- when it starts, when you enter a hideout, at most once per **Check the tab at most every** time, up to 3 times after you
  press the hotkey, or when you click **Check now**,
- while the count of searches in the last 6 hours is below your **Search budget**,
- while the price check window is closed and none of your own searches waits for the rate limit.

The count is the trade site's count for your IP address, so your own price checks and the trade website fill it too.
The budget is where Kalandra stops its own searches, and the rest up to 600 stays for you: 200 with the default 400.
When you price check a lot, the count reaches the budget sooner, and the checks wait until it falls below the budget
again. A longer time between checks and a lower budget leave more searches for your price checks.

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
  check starts with, and the valuable stats of a rare turned on, as with the [estimated value](/suggested-price). Its
  price is the estimated value of the 20 cheapest listings, with its range and reliability, or **too few listings**.
- Kalandra cannot read some items from the trade site, such as an Expedition Logbook, and does not price an item that
  the trade site lists only for a bulk exchange when the price file has no price for it.

Kalandra sends at most one pricing search every 15 seconds, so 60 items that need a search take at least 15 minutes.
It prices the items only while the count of searches in the last 6 hours is below your **Search budget** less the
searches the checks of the tab need in 6 hours: 36 with a check at most every 10 minutes, 72 with 5 minutes. A trade site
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
- Only Windows can show Kalandra which tab is open. On Linux and macOS the hotkey shows the marks over any tab.
- Kalandra places the grid from screenshots of the game at 16:9, such as 1920 x 1080. At another aspect ratio, or
  when the grid is off, set the **Grid correction**.
- The text of the widget, the marks and the settings page is in English in every app language.

## Settings

**Price a stash tab in the background**, under **Show an estimated value (experimental)** on the **Price check** page,
turns stash prices on and adds the widget's button to the main button bar. It is off by default, and unchecking the
estimated value turns it off too. The **Stash prices** page of the Settings window, which the menu lists after
**Price check**, says whether it is on and holds the other settings:

| Setting | Default | What it changes |
| --- | --- | --- |
| **Stash tab name** | `kalandra` | The name of the tab to read, as the game shows it. |
| **The tab is a quad tab** | Off | Uses the 24 x 24 cells of a quad tab. On Windows the hotkey finds that out by itself, so check it on Linux and macOS, with **Find the grid of the tab** off, or when the grid over a quad tab has the large cells of a normal one. |
| **Check the tab at most every** | 10 minutes | The least time between two checks when you enter a hideout, at least 5 minutes. |
| **Search budget for 6 hours** | 400 | Kalandra checks the tab only while the count of searches from your IP address in the last 6 hours is below this number, from 0 to 600, and prices its items only below this number less the searches of the checks. 0 stops both. |
| **Read the game window** | `F6` | [Shows and hides the marks](#show-the-marks). The [Expedition prices](/expedition-prices) use the same key. |
| **Do not show the note when I enter my hideout** | Off | Leaves out the note that names the hotkey. |
| **Find the grid of the tab in the game window (Windows)** | On | Lets the hotkey look at the game window to find the tab and its grid. |
| **Grid correction** | 0 pixels | Moves the grid: its left edge, its top edge and the width of a cell, in pixels of the game window or in percent of its height. |
| **Grid alignment view** | Off | Draws every cell of the grid over the game, to check the grid correction ([how](#show-the-marks)). |
| **Highlight** | Valuable and Trash | Marks valuable items with their price and trash items with a trash icon over the tab ([marks](#the-marks-over-the-stash)). |
| **Trash threshold** | 1 Chaos Orb | An item whose whole stack is worth less than this is trash. |
