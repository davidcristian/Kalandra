---
title: Stash prices
---

Kalandra prices the items of your stash one by one and shows the prices over them. It is off by default.

It works on Windows, Linux and macOS. On Windows, Kalandra finds the items of the open normal or quad tab in one picture of the game and
draws a box around each. On Linux and macOS it takes no picture: you click any item, and its price shows where you clicked.

## Set it up

1. Press the overlay key (`Shift + Space` by default) and click the cog icon. On the **Price check** page, select your
   league.
2. On the **Appraiser Overlay** page, click **Allow**, so Kalandra can read the game's log file (`Client.txt`) and knows whether you are
   near a stash. Then check **Enable Appraiser Overlay**, see that **Enable stash prices** is checked on the
   **Stash prices** page, and click **Save** if it shows. The Appraiser Overlay needs the
   [estimated value](/suggested-price), which is on by default.

## Price an item

1. Open a tab, move the mouse away from the items and press `F6`, or click the price tags above the XP bar.
2. Click **Pricing Mode** under the tab. On Windows each item then gets a box, also after you changed the tab. Your clicks no longer reach the
   game, and the other widgets are hidden meanwhile.
3. Click an item, and keep the mouse still for a moment while Kalandra copies it. A warning sign means that the mouse left the
   item or that the price could not be loaded: click it to try again.

To price an item again, click the round arrow on it, or on Linux and macOS the item itself. Click **Exit
Pricing** or press `Esc` to stop.

On Linux and macOS you can also click items in your inventory. The prices go when you click **Pricing Mode** again, since you can have opened another tab.

## Price a whole tab

The appraiser can price one of your tabs in the background, without a click on each item, so the prices are there when you press `F6`. It searches the trade site by itself while Kalandra
runs, and also prices the [Expedition gems](/expedition-prices#search-every-gem-at-once).

1. On the [Appraiser Overlay](/settings#appraiser-overlay) page, see that **Use alternative Stash / Expedition price checking** is unchecked, as it is by default.
2. In the game, make a premium stash tab public and name it `kalandra`. Set no price on the tab or its items: Kalandra skips items that have one.
3. On the **Price check** page, enter your **Account name** with its number, such as `Name#1234`. This is not your character name.
4. Sign in to `pathofexile.com`: in your own browser with Kalandra's browser extension, or in the
   [built-in browser](/price-check#built-in-browser). The trade site doesn't show an account's items without a sign-in.
5. Open the tab and press `F6`. New items take a few minutes to appear on the trade site, and each item that needs [a search](#how-the-items-are-priced) takes about 8 seconds with a [sign-in to the trade site](/price-check#settings), or 15 without one.

Items without a price yet, and the items of your other tabs, still get one with a click. On Linux and macOS the prices show over any open tab,
so press `F6` only in that one.

Click the tags icon in the main button bar to see the status, the searches used and the most valuable items. **Refresh** reads the tab at once, and **Load all** reads all your
unpriced items when you have more than 50.

On Windows, you can take items out of the tab at any time. Once `F6` has shown the prices of the tab, the items that stay keep theirs, also while the trade site still lists
the ones you took out. A new item gets its price when the site has it, and none before, also in the cell of an item that you took out. Kalandra can't tell two items with the same icon apart,
so the new one then shows the price of the old one until the site has the change. After you add items, press `F6` once more when their prices show, before you take others out. Kalandra knows the tab by what its items look like, so this needs at least
6 items of different kinds, and no text in the search of the stash. It doesn't work in a tab with only a few kinds of items sorted one after another, such as jewels sorted by color, since a second tab can look the same.

If many items of your tab have changed in another way, a message says so for a few seconds when you press `F6`. Until the tab matches again, only the items that are still where the trade site
lists them have a price, and an item that you put in the place of another one of the same size can show the price of that one:

- **Many items listed in "kalandra" are not in this tab**: the site needs a few minutes after a change, and sometimes much longer, so press `F6` twice after that. If it stays, look for a
  second tab with the same name. Kalandra cannot tell the two apart, so rename one.
- **Many items from the last refresh of "kalandra" are gone**: Kalandra cannot refresh the tab now, so only the items that showed a price before have one. The status behind the tags icon says why, such as **Search limit reached**.

No message shows when Kalandra is not sure that the tab is yours, as with fewer than about 20 items or with items of one size. Clicks work in every case.

The checkbox is gray while the appraiser is turned off for everyone, or while Kalandra cannot reach its server. Clicks keep working then.

These settings are on the **Stash prices** page while the checkbox is off:

| Setting | Default | What it does |
| --- | --- | --- |
| **Stash tab name** | `kalandra` | The tab to price. |
| **Refresh at most every (minutes)** | 10 | The least time between two refreshes when you enter a hideout. The lowest is 5. When Kalandra finds no [`Client.txt`](/settings#general), the tab refreshes at the start, after you press `F6` in it and with **Refresh**. |
| **Max items to price** | 144 | The newest items in the tab. A regular tab has 144 slots and a quad tab 576. 0 means no limit. |
| **Max trade searches per 5 minutes** | 40 | The appraiser spreads its searches evenly and counts your own price checks too. It always leaves you 10 of those that the trade site allows, which are 60 with [Kalandra's browser extension or a sign-in in the built-in browser](/price-check#settings) and half of that without. |
| **Max trade searches per 6 hours** | 400 | The appraiser stops at this number, which includes your own price checks. The Expedition gems count too. The trade site allows 600. |
| **Quad tab**, **Tab in a folder**, **Controller layout** | Off | Only on Linux and macOS: what your tab is like. |

## What the marks mean

- **Yellow frame with a price**: a valuable item. The price is for the whole stack.
- **Red with a trash icon**: worth less than **Trash is worth less than**.
- **Dashed gray frame**: no price found.

The bar under the tab shows how many items are priced: of the tab, or on Linux and macOS of those you clicked. After you move items, press the hotkey twice. To hide the prices, press `F6` again, press `Esc`
(**Circle / B** on a controller) or click the cross beside the bar. Change the hotkey on the [Appraiser Overlay](/settings#appraiser-overlay)
page, which also has the field for a [controller button](/settings#controller-buttons).

**With a controller** on Windows, press your button for the hotkey. The controller then uses only the buttons under the tab: go to one
with the D-pad or left stick, and press **Cross / A**. In the pricing mode, go to an item and press **Cross / A**:
Kalandra moves the mouse onto the item, copies it and shows its price. On an item with a price, it checks the price again. **Circle / B** goes back
to the buttons, and from there it hides the prices, as your button for the hotkey does.

If nothing shows, a message says why:

| Message | What to do |
| --- | --- |
| No stash tab found. | Open the tab and press the hotkey again. If the tab is open, [adjust the position](#adjust-the-position). |
| Could not read the screen: | `Invalid capture constraints` means that **PoE window title** on the General page is wrong or the game is minimized. `Could not start video source` or a request to restart: [run Kalandra and the game without administrator rights](/issues#the-stash-ritual-or-expedition-prices-cannot-read-the-screen). |

## Settings

These are on the **Stash prices** page. The hotkey is on the [Appraiser Overlay](/settings#appraiser-overlay) page.

| Setting | Default | What it does |
| --- | --- | --- |
| **Highlight** | Valuable and Trash | Which items to highlight after Pricing Mode. |
| **Trash is worth less than** | 1 Chaos Orb | Compared with the whole stack. |
| **Remind me of the hotkey in my hideout** | Off | Shows the hotkey for 5 seconds when you enter a hideout. |
| **Adjust position** | 0 | Moves the prices when they are not over the items. Only on Windows. |
| **Show grid** | Off | Draws the grid, to help you adjust the position. Only on Windows. |

### Adjust the position

Kalandra finds the position by itself, also when the game shows black bars at the sides. If the prices are not over the items:

1. Check **Show grid** and click **Save** if it shows.
2. Open the tab and press the hotkey.
3. Change **Left**, **Top** and **Cell size** until the lines match the cells, then turn **Show grid** off.

Values in **% of screen height** stay right when you change the resolution.

## How the items are priced

- A unique, a currency stack, a gem and other items with a [price estimate](/price-check#price-estimate) get that price,
  without a search.
- A unique gets a search when at least 2 in 5 of its rolls are in the best tenth of their range, since the price estimate does not look at
  rolls. When too few such items are for sale, it keeps the price estimate and is never marked as trash.
- A magic or rare tablet gets a search with its modifiers, since the price estimate is the same for every tablet of its kind and rarity. When too
  few such tablets are for sale, it gets no price and a dashed gray frame. A normal or unidentified one gets the price estimate, without a search.
- Every other item gets one trade search and its [estimated value](/suggested-price): at most one every 3 seconds. A magic
  item is compared only with magic items, and only with those that have the same empty prefix or suffix if it has one. Its
  filters are those of the price check's **Pseudo** tab, also when the price check opens on **Base item**.

Kalandra searches the trade site only after you click an item, except for [the appraiser](#price-a-whole-tab), which **Use alternative Stash / Expedition price checking** turns off. Your price checks go first: no item is searched while the price
check is open, and a few searches always stay free for you. The bar says when the searches wait.

## What Kalandra reads from the game

The [rules for apps](https://www.pathofexile.com/developer/docs) of Grinding Gear Games allow one reading of the screen
per key press. On Windows, each press takes one picture of the game window to find the tab and its items. The picture is not saved or
sent. A click on **Pricing Mode** takes one too. In the pricing mode, each click on an item copies that item once, as `Ctrl + C` does. On Linux and macOS it takes no picture.
