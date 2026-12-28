---
title: Stash prices
---

Kalandra prices the items of your stash one by one and shows the prices over them. It is off by default.

It works on Windows, Linux and macOS. On Windows, Kalandra finds the items of the open normal or quad tab in one picture of the game and
draws a box around each. On Linux and macOS it takes no picture: you click any item, and its price shows where you clicked.

## Set it up

1. Press the overlay key (`Shift + Space` by default) and click the cog icon. On the **Price check** page, select your
   league.
2. On the **Price overlay** page, click **Allow**, so Kalandra can read the game's log file (`Client.txt`) and knows whether you are
   near a stash. Then check **Enable price overlay**, see that **Enable stash prices** is checked on the
   **Stash prices** page, and click **Save** if it shows. The price overlay needs the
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

### What the marks mean

- **Yellow frame with a price**: a valuable item. The price is for the whole stack.
- **Red with a trash icon**: worth less than **Trash is worth less than**.
- **Dashed gray frame**: no price found.

The bar under the tab shows how many items are priced: of the tab, or on Linux and macOS of those you clicked. After you move items, press the hotkey twice. To hide the prices, press `F6` again, press `Esc`
(**Circle / B** on a controller) or click the cross beside the bar. Change the hotkey on the [Price overlay](/settings#price-overlay)
page, which also has the field for a [controller button](/settings#controller-buttons).

**With a controller** on Windows, press your button for the hotkey. The controller then uses only the buttons under the tab: go to one
with the D-pad or left stick, and press **Cross / A**. In the pricing mode, go to an item and press **Cross / A**:
Kalandra moves the mouse onto the item, copies it and shows its price. On an item with a price, it checks the price again. **Circle / B** goes back
to the buttons, and from there it hides the prices, as your button for the hotkey does.

If nothing shows, a message says why:

| Message | What to do |
| --- | --- |
| No stash tab found. | Open the tab and press the hotkey again. If the tab is open, [adjust the position](#adjust-the-position). |
| Could not read the screen: | `Permission denied` means that **PoE window title** on the General page is wrong, or that the game runs as administrator: then start Kalandra as administrator too. |

## Settings

These are on the **Stash prices** page. The hotkey is on the [Price overlay](/settings#price-overlay) page.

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
- Every other item gets one trade search and its [estimated value](/suggested-price): at most one every 3 seconds.

Kalandra searches the trade site only after you click an item. Your price checks go first: no item is searched while the price
check is open, and a few searches always stay free for you. The bar says when the searches wait.

## What Kalandra reads from the game

The [rules for apps](https://www.pathofexile.com/developer/docs) of Grinding Gear Games allow one reading of the screen
per key press. On Windows, each press takes one picture of the game window to find the tab and its items. The picture is not saved or
sent. A click on **Pricing Mode** takes one too. In the pricing mode, each click on an item copies that item once, as `Ctrl + C` does. On Linux and macOS it takes no picture.
