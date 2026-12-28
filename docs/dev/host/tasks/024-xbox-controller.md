# The buttons of an Xbox controller work while the game has the focus

**Status:** never attempted
**Needs:** Path of Exile 2 on Windows and an Xbox controller
**Origin:** [app/main/src/shortcuts/XboxControllers.ts](../../../../app/main/src/shortcuts/XboxControllers.ts)
**Verified:** 2026-12-27

**Claims.** [renderer-controller.md](../../modules/renderer-controller.md) says that main reads Xbox
controllers with XInput, which works while the game has the focus, and that a press that both main and
the page read runs one action.

**Do.** Turn on **Enable binding controller buttons** and leave **Overlay** at L3 + R3. In the game, press
both sticks, use the overlay, and press them again. Bind a button to a price check and press it over an
item. Show the stash prices and press B. Do the same with Steam Input on and off.

**Pass.** Each press opens or closes the overlay once, and the price check opens. B closes the stash and hides its prices
with one press.

**Record.** The controller, how it is connected, and whether Steam Input was on.

## History

- 2026-12-27: Filed when main began to read these controllers, without one to try it with.
- 2026-12-28: Added the step with B, which now hides the prices as `Esc` does. A PlayStation controller can check it too.
