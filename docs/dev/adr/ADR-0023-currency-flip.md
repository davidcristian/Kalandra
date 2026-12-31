# ADR-0023: The check of a currency flip reads the Currency Exchange and never trades

**Status:** Accepted (2026-12-30)

## Context

A flip buys an item with one currency on the Currency Exchange and sells it for another. Its gain depends on the market ratio
of each direction, which only the screen shows: the price file has one value per item and hour
([ADR-0006](ADR-0006-own-price-service.md)), and two directions of a pair differ. The game's rules allow one reading of the screen per
manual key press ([ADR-0013](ADR-0013-game-capture.md)) and no program that plays for the user.

## Decision

**1. A hotkey of its own, with the same limits.** `screenReading.flipKey`, F7 by default, allows one picture per press through
`GameCapture.allowOnce()`, which the two hotkeys share. Reason: the hotkey of the prices would have to read the text of the whole
window in every town before it looks for a stash tab.

**2. It works only with `Config.priceOverlay` on.** Reason: that switch is off by default, and it is where the user decides whether
Kalandra reads the game window at all. So the hotkey can have a default, also for a config from before it
(the `< 82` step), as F6 has. A config that uses F7 for something else gets none.

**3. It reads, and the user trades.** Nothing picks an item, fills in an amount or places an order. Reason: an input that the user
did not make breaks the game's rules and can end the user's account.

**4. The upper half of the window goes to the text recognition of Windows, in memory.** The two item names have no fixed place that
was checked, so Kalandra looks for them by their distance. The chat is in the lower half. Nothing is stored, logged or
sent to another host, as for the reward names ([ADR-0014](ADR-0014-expedition-capture.md)).

**5. The page reads the ratio itself, and a digit or point that is not certain gives no ratio.** It compares the shapes with the digits
of the game's font, since the recognition of Windows leaves out decimal points. Reason: one lost point turns a loss into a large
gain, and the user trades by the result.

**6. A purchase and a sale count only in the direction that was read.** Only the last step, between two of the three
currencies, can take the opposite direction or the price file, and the panel says so. Reason: that step has a small spread, and the user
should not need a third press to see whether a flip is worth a closer look.

## Consequences

- A check takes two presses, and three with the current rate between the currencies.
- The distances were measured on one capture of 1440 lines with mouse and keyboard, in English. A patch that moves the exchange makes
  the check find no pair or no ratio, not a wrong one.
- The text recognition starts at the first press when the Expedition prices are off, so the hotkey costs no memory before it is used.

## Alternatives rejected

- **Placing the orders for the user.** Decision 3.
- **Reading the ratios on a timer while the exchange is open.** That reads the screen without a key press.
- **One hotkey for this and the prices.** Decision 1.

## Related

- [Currency flip module](../modules/currency-flip.md), and [host task 025](../host/tasks/025-currency-flip.md) for the check in the game.
- [ADR-0003](ADR-0003-config-survives-updates.md): the upgrade step.
