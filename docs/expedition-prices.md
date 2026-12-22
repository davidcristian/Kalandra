---
title: Expedition prices
---

When you click an Expedition stone, the game opens the **Runeshape Combinations** panel: a list of rewards, each with
the runes it takes. With Expedition prices on, Kalandra shows a price beside each reward while that panel is open,
without a key press. It is off until you turn it on.

It works on Windows, with the game and the app **Language** in English, with mouse and keyboard or a controller.

## Turn it on

Press the overlay key (`Shift + Space` by default), click the cog icon, and on the **Price check** page check **Price
the rewards of Expedition stones (Windows)**, above **Show a suggested price (experimental)**. Click **Save**.

Open a stone in the game. Less than a second later the prices show right of the panel. They go when you close
the panel or scroll it, and the new rows are priced once the list stands still.

![The Runeshape Combinations panel in the game, with a price beside each reward and a yellow frame around the highest](/reference-images/ExpeditionPrices.png)

## What it shows

- **12 ex**: the price of the whole reward, so `3x Divine Orb` shows the price of three. It is in the most
  valuable of Divine, Chaos and Exalted Orbs that the reward is worth at least one of.
- **12 ex each**: Kalandra could not read the number before the `x`, so this is the price of one.
- **A yellow frame**: no other reward in the list with a price is worth more.
- **no price**: the price file has no price for the reward, or Kalandra could not read it. `Random Currency`,
  `Verisium Pile`, whose size the panel does not name, and rewards such as `Unique Belt`, which can be any belt, have no price.
  Neither has an `Uncut Skill Gem` that the panel names without a level, since the price depends on the level.

A row that the edge of the panel cuts off gets no price until you scroll to it. Kalandra prices the reward alone: it
does not say which runes to choose or how hard they make the monsters.

The prices come from Kalandra's price file for your league, as the
[price estimate](/price-check#price-estimate) does. A private league has no price file, so
nothing shows there.

## Skill and support gems

The price file has no price for most gems, so Kalandra searches the trade site for them while the panel is open. The
other rows get their prices at once and do not wait for the gems.

- **A spinner with `searching`**: this gem's search runs now. **`waiting`**: it is searched after the ones above it.
- The price is the [suggested price](/suggested-price) of the cheapest listings. A `Skill Level 20` gem is compared with
  gems of level 20 and up, and a gem without a level in the panel with every level of it.
- **`few listings`**: fewer than three sellers list the gem, so there is no price to suggest.
- **`search budget reached`**: the searches of the last 6 hours reached your **Search budget** on the
  [Stash prices](/stash-prices#how-it-uses-the-trade-site) page of the settings. It counts here also with stash prices off, and a
  budget of 0 turns the gem searches off.

A gem takes one search, at most one every 3 seconds, and its price is kept for an hour. Your own price checks go first:
no gem is searched while the price check is open, and the gems always leave a few searches free for you.

## What Kalandra captures

While the setting is on and the game window is active, Kalandra captures the game window and looks for the rows of the
panel 5 times a second. When it finds them, it cuts out the names of the rewards and lets the text recognition built
into Windows read them on your PC. That runs in a Windows PowerShell process, which uses about 100 MB of memory
while the setting is on.

- It captures the game window alone, not your screen, other windows or its own overlay.
- The captures stay in memory. No picture is stored, logged or sent to another computer.
- It never presses a key and never clicks for this.
- When **Allow reading of Client.txt file** is on, on the General page, the capture stops in towns and hideouts, which
  have no Expedition. Otherwise, and until the log names your area after Kalandra starts, it runs in every area.
- It shows nothing when none of the text it reads names an item, since other parts of the game can look like the panel.

**A yellow border around the game:** Windows can draw one around a window while a program captures it, here the whole
time you are in a map. To hide it, allow desktop apps to turn off the border in Windows Settings, Privacy & security,
Screenshot borders, and restart Kalandra. With the setting off there is no capture and no border, unless
[Stash prices](/stash-prices) captures the stash.

## When no prices show

- Settings, [Debug](/settings#debug) shows a line that starts with `Expedition prices stopped for 30 seconds:` and the
  reason. Kalandra tries again after that time.
- `Windows has no language with text recognition installed`: add English in Windows Settings, Time & language,
  Language & region, with its optional text recognition feature.
- `Found no window named`: **PoE window title** on the General page is not the title of the game window,
  `Path of Exile 2` by default. When the game runs as administrator, start Kalandra as administrator too.
- At 1280 x 720 the text is small, and many names are not read. From 1920 x 1080 up, Kalandra read all but a few of
  the rewards in the captures it was tested with.
