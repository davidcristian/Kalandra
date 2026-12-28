---
title: Stash prices
---

Kalandra prices the items in one of your public stash tabs while you play. Open that tab, press a hotkey, and the
prices show over the items. It is off by default.

## Set it up

1. In the game, make a premium stash tab public and name it `kalandra`. A normal or a quad tab works. Set no price on
   the tab or its items, not even a very high one: Kalandra skips items that have one.
2. Press the overlay key (`Shift + Space` by default) and click the cog icon. On the **Price check** page, select your
   league and enter your **Account name** with its number, such as `Name#1234`. This is not your character name.
3. On the **Price overlay** page, click **Allow**, so Kalandra can read the game's log file (`Client.txt`) and refresh the
   tab when you enter your hideout. Then check **Enable price overlay**, see that **Enable stash prices** is checked on the
   **Stash prices** page, and click **Save** if it shows. The price overlay needs the
   [estimated value](/suggested-price), which is on by default.

New items take a few minutes to appear on the trade site, so Kalandra cannot price them before that.

## Show the prices

Open the tab and press `F6`, or click the price tags above the XP bar. To hide the prices, press `F6` again, press `Esc`
(**Circle / B** on a controller) or click the cross beside the bar. Change the hotkey on the [Price overlay](/settings#price-overlay) page, which also has
the field for a [controller button](/settings#controller-buttons).

- **Yellow frame with a price**: a valuable item. The price is for the whole stack.
- **Red with a trash icon**: worth less than **Trash is worth less than**.
- **Dashed gray frame**: no price found.
- **Blue frame**: being priced now.

The bar under the tab shows how many items are priced.

When you change to another tab with the mouse or a controller, press `F6` twice: Kalandra looks at the game only
[when you press the hotkey](#what-kalandra-reads-from-the-game) or click **Pricing Mode**.

On Windows, a tab that does not match `kalandra` opens in the [alternative price checking](#price-items-one-by-one), and a note
under the bar says so: click **Pricing Mode**, then the items to price. `kalandra` itself opens this way for a few minutes after you
change its items, and while none of them are loaded. Press the hotkey twice to look again.

If nothing shows, a message says why:

| Message | What to do |
| --- | --- |
| No stash tab found. | Open the tab and press the hotkey again. If the tab is open, [adjust the position](#adjust-the-position). |
| Could not read the screen: | `Permission denied` means that **PoE window title** on the General page is wrong, or that the game runs as administrator: then start Kalandra as administrator too. |

**The trade site blocked the stash and Expedition price searches** can show at any time: the trade site refused such a search, for a
reason other than its rate limit. A bot check or a league that your account cannot enter can cause it too. On Windows, try
[pricing the items you click](#price-items-one-by-one), which the trade site sees as normal price checks.

## Price items one by one

**Use alternative Stash / Expedition price checking**, on the [Price overlay](/settings#price-overlay) page, prices only the
items you click. It works in any normal or quad tab, public or not, on Windows. With it off, only the tabs that do not match
`kalandra` work this way.

1. Open a tab, move the mouse away from the items and press the hotkey.
2. Click **Pricing Mode**. Each item of the open tab gets a box, also after you changed the tab, and your clicks no longer reach the
   game. The other widgets are hidden meanwhile.
3. Click an item, and keep the mouse still for a moment while Kalandra copies it. A warning sign means that the mouse left the
   item or that the price could not be loaded: click it to try again.

Click the round arrow on an item to price it again. After you move items, press the hotkey twice. Click **Exit
Pricing** or press `Esc` to stop.

**With a controller**, press your button for the hotkey. The controller then uses only the two buttons: go to **Pricing Mode** or the
cross with the D-pad or left stick, and press **Cross / A**. In the pricing mode, go to an item and press **Cross / A**:
Kalandra moves the mouse onto the item, copies it and shows its price. On an item with a price, it checks the price again. **Circle / B** goes back
to the two buttons, and from there it hides the prices, as your button for the hotkey does.

These searches do not count toward **Max trade searches per 6 hours**.

## The widget

Click the tags icon in the main button bar to see the status, the last and next refresh, the searches used, and the 8
most valuable items. **Refresh** reads the tab at once. **Load all** reads all your unpriced items, when you have more than
one refresh reads.

| Status | What it means |
| --- | --- |
| Set your account name on the Price check page. | The **Account name** is empty. |
| No unpriced items found for Name#1234 in Standard. | Check the account name and the league, and that the tab is public. |
| Your items in "kalandra" have a price. | Remove the price of the tab and of its items, also a very high one that nobody pays. |
| No unpriced items in "kalandra". Yours are in: | Rename your tab, or enter its name as **Stash tab name**. |
| Your account name needs its number. | Enter it with the number, such as `Name#1234`. |
| Paused during price check | It continues when you close the price check. |
| Waiting for your price check | Your price checks go first. |
| Search limit reached | It continues when the searches of the last 6 hours fall below your limit. |
| Rate limited by the trade site | It tries again after 30 seconds. |
| Loading prices... | It stays so in a private league, which has no price file. |
| Trade site error: | It tries again later. The [Debug](/settings#debug) log has the same message. |

## Settings

These are on the **Stash prices** page. The hotkey is on the [Price overlay](/settings#price-overlay) page. With the
alternative price checking on, the first four are hidden, since it does not use them.

| Setting | Default | What it does |
| --- | --- | --- |
| **Stash tab name** | `kalandra` | The tab to price. |
| **Refresh at most every** | 10 minutes | The least time between two refreshes when you enter a hideout. The lowest is 5 minutes. |
| **Max items to price** | 144 | Kalandra reads and prices this many of the newest items in the tab. 100 items take approximately 25 minutes due to trade site rate limits. A regular tab has 144 slots and a quad tab 576. 0 means no limit (not recommended). |
| **Max trade searches per 6 hours** | 400 | Kalandra stops its automatic searches at this number, which includes your own price checks. The trade site allows 600. The [Expedition prices](/expedition-prices) use it too. 0 turns the automatic searches off. |
| **Highlight** | Valuable and Trash | Which items to highlight. |
| **Trash is worth less than** | 1 Chaos Orb | Compared with the whole stack. |
| **Remind me of the hotkey in my hideout** | Off | Shows the hotkey for 5 seconds when you enter a hideout. |
| **Detect tab automatically (Windows)** | On | Finds the open tab and its position when you press the hotkey. |
| **Quad tab** | Off | Set it when the tab is a quad one and is not detected, as on Linux and macOS. |
| **Tab in a folder** | Off | Set it when the tab is in a folder and is not detected. |
| **Controller layout** | Off | Set it when the game shows its controller layout and the tab is not detected. |
| **Adjust position** | 0 | Moves the prices when they are not over the items. |
| **Show grid** | Off | Draws the grid, to help you adjust the position. |

### Adjust the position

On Windows, Kalandra finds the position by itself, also when the game shows black bars at the sides. On Linux and macOS
it uses the size of the game window and the settings above: **Quad tab**, **Tab in a folder** and **Controller layout**. If the prices
are still not over the items:

1. Check **Show grid** and click **Save** if it shows.
2. Open the tab and press the hotkey.
3. Change **Left**, **Top** and **Cell size** until the lines match the cells, then turn **Show grid** off.

Values in **% of screen height** stay right when you change the resolution. If you set **Left** to 20.02% before for the controller layout, set the
three values to 0 and turn **Controller layout** on instead.

## How the items are priced

- A unique, a currency stack, a gem and other items with a [price estimate](/price-check#price-estimate) get that price,
  without a search.
- A unique gets a search when at least 2 in 5 of its rolls are in the best tenth of their range, since the price estimate does not look at
  rolls. When too few such items are for sale, it keeps the price estimate and is never marked as trash.
- Every other item gets one trade search, at most one every 15 seconds, and its
  [estimated value](/suggested-price). The newest item goes first.
- An item keeps its price while it stays in the tab.

The trade site allows 600 searches in 6 hours from one IP address, and blocks an address that sends more for up to an
hour. Your price checks and the trade website count too. Kalandra stops its own searches at 400 by default, so the rest
stays for you.

## What Kalandra reads from the game

The [rules for apps](https://www.pathofexile.com/developer/docs) of Grinding Gear Games allow one reading of the screen
per key press. On Windows, each press takes one picture of the game window to find the tab. The picture is not saved or
sent. A click on **Pricing Mode** takes one too. With the alternative price checking, each click on an item copies that item once, as `Ctrl + C` does.

## Limits

- A refresh reads your newest 50 items without a price, in all your public tabs together, and keeps the items of the tab
  that it read before. With at most 100 such items it usually reads them all.
- **Load all** reads the rest, once, until the tab has as many items as **Max items to price** in the
  [settings](#settings): 144 by default, so raise it to 576 for a full quad tab. It takes about 7 minutes and 25 trade searches for 600 items, and waits during your price
  checks. It can miss some items when more than 100 have the same category and item level.
- If your other public tabs have many items, make them private, so new items of your tab stay among the newest 50.
- An Expedition Logbook and an item with mutated modifiers cannot be priced.
- With an app **Language** other than English, set **Preferred trade site** on the General page to the site for your
  language.
- On Linux and macOS the hotkey shows the prices over any open tab.
