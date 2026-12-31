---
title: Currency flip
---

A flip buys an item with one currency on the Currency Exchange and sells it for another, to end with more than you started
with. Press a hotkey while the exchange is open, and Kalandra reads the market ratio and works out the gain.

It works on Windows. It only reads the screen, once for each press of the hotkey. You pick the items and place the orders.

## Turn it on

Press the overlay key (`Shift + Space` by default), click the cog icon, and on the **Appraiser Overlay** page click **Allow**, so
Kalandra can read the game's log file (`Client.txt`), and check **Enable price overlay**. The hotkey is **Currency flip** on that page,
`F7` by default. If one of your hotkeys was `F7` before you updated Kalandra, it is not set: click its field and press another key.

The first time, **Enable price overlay** also turns on the stash, Expedition and Ritual prices. Uncheck the ones you do not want on their own pages.

## Check an item

1. Open the Currency Exchange. Set **I Want** to the item and **I Have** to a currency, such as **Chaos Orb**, and press `F7`.
   This is what you pay for the item.
2. Set **I Want** to another currency, such as **Divine Orb**, and **I Have** to the item, and press `F7` again. This is what
   you get for it.

Leave a second between two presses. The two currencies can be any two of Chaos, Divine and Exalted Orbs, and you can read the sale first. The two directions of a
pair have different ratios, so read the one that you want to trade in. A panel beside the exchange shows each
ratio that Kalandra read and which one to read next.

After the second ratio it also shows the best flip, such as `+6.0% worth it`, with an example: what you spend, how many you
buy, what they sell for, what that is worth in the first currency, and the gain. Read a purchase or a sale with the third currency too,
and the panel lists the other routes under it.

| Result | What it means |
| --- | --- |
| **worth it** | A gain of 3% or more. |
| **marginal** | A gain below 3%, which the gold cost usually takes. |
| **no flip** | No gain. |
| **check the ratios** | A gain of 50% or more, which is nearly always a ratio that was read wrong or that nobody trades at. |

Press `Esc` to close the panel, or press `F7` again after you closed the exchange. Clicks do not close it, so you can pick the next
pair. It also closes when you enter another area, and 90 seconds after the last press. The ratios stay, and `F7` over the exchange
shows them again.

## What to know before you trade

- **The gold cost is not in the result.** The game shows it above **Place Order**.
- **An order at the market ratio can stay open**, above all for an item that few players trade.
- **The last step is approximate until you read it.** The panel shows the rate between the two currencies under **Worth about**. Without
  a ratio of your own it is from the **opposite direction**, or the **hourly price** of Kalandra's price file, and usually a little too good. To
  read it, set **I Want** to the currency you started with and **I Have** to the one you sold for, and press `F7`.
- A ratio counts for 15 minutes, and only in the league that is set in Kalandra.
- A ratio marked **far from the usual price** is over three times off the price file. Read it again.

## When it does not work

| Message | What to do |
| --- | --- |
| No pair found. | Pick both items, and move the mouse so that nothing covers their names. |
| Could not read the market ratio. | Move the mouse away from the ratio and press the hotkey again. Kalandra shows no ratio when it is not sure of a digit, which is common when the game window is less than 900 pixels high. |
| No ratio of this item was read yet. | Pick the item with one of the three currencies and press the hotkey again. |
| One of the two must be Chaos, Divine or Exalted Orbs. | Change one side to one of these. |
| Could not read the screen. | See [Common issues](/issues#the-stash-ritual-or-expedition-prices-cannot-read-the-screen). |

Only the English game was tried. In another language, set **Language** on the General page to the language of your game. For
Russian, Japanese, Korean and Traditional Chinese, Windows needs the [text recognition of that language](/expedition-prices#when-no-prices-show),
and if the game writes the ratio in another font there, Kalandra cannot read it. The layout of the exchange for a controller was not tried
either.

## What Kalandra captures

A press takes one picture of the game window. Kalandra sends its upper half to the text recognition of Windows on your computer to find
the two names, and reads the ratio itself. The picture stays in memory, is never saved, and does not leave your computer.
