# The currency flip hotkey reads the Currency Exchange in the game

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows, a town or hideout with the Currency Exchange, and a character that can trade there
**Origin:** [docs/currency-flip.md](../../../currency-flip.md)
**Verified:** 2026-12-30

**Claims.** The user page says that one press over the open exchange reads both items and the market ratio, that two presses
give the gain of a flip, and how the panel closes. The reader ran on one capture of 1440 lines, scaled to 900 to 2160 lines, with the
real text recognition, and on ratios drawn in the game's font ([currency-flip.md](../../modules/currency-flip.md)).

**Do.** The steps below, at your usual resolution. No step needs an order.
[Section 10 of the runbook](../../runbooks/in-game-check.md#10-currency-flip) has the setup and the log lines.
**Pass.** Each step's result holds. **Record.** In the History: the build, the game patch, the resolution, how long a press takes, and a
screenshot of each pair or ratio that was read wrong or not at all.

## Steps

1. **Off.** With **Enable price overlay** off, press F7 over the exchange: nothing shows, and there is no `[GameCapture]` line.
2. **The purchase.** Turn it on. Set **I Want** to a cheap orb and **I Have** to Chaos Orb, and press F7. Pass: the panel is right of the
   exchange and covers none of it, the ratio after **Buy** is the market ratio of the game, digit by digit, and the panel asks for the sale.
3. **The sale.** Set **I Want** to Divine Orb and **I Have** to the same orb, and press F7. Pass: the ratio after **Sell** is right.
   Work the gain out by hand from the two ratios and the rate under **Worth about**: the panel has the same.
4. **The last step.** Set **I Want** to Chaos Orb and **I Have** to Divine Orb, and press F7. Pass: the rate changes to that ratio, and
   the text **(hourly price)** goes.
5. **Ratios of each form.** Read a pair with decimals, one above 1,000 and one of a name on two lines, such as a Perfect Orb of
   Transmutation. Pass: each is right, or the panel says that it could not read it. A wrong number is a bug, also a rare one. Note how the
   game writes 1,000.
6. **The mouse.** Put the mouse on the ratio and press F7: the panel shows no wrong ratio.
7. **Closing.** Click in the exchange and turn the wheel: the panel stays. Press Esc: it goes. Press F7, close the exchange and press F7
   again: it goes. Press F7 without the exchange twice: the panel says that it found no pair, and then goes. Enter another area with
   it open, and wait 90 seconds with it open: it goes each time.
8. **The other prices.** Press F6 over a stash tab, at a Remnant and in a Ritual: they work as before, also right after F7.
9. **A held key.** Without the exchange and the panel, hold F7 for 3 seconds: the panel comes once and stays.
10. **Another language, a controller, another window size.** Not tried by anyone. Note what happens in each.

## History

- 2026-12-30: Filed with the check of a currency flip.
