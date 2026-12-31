# Controller buttons: a second way to start the action of each hotkey

**Purpose.** Players bind controller buttons to any hotkey, and a press runs the same action as the key. They also use the
overlay with the controller. This document covers `app/renderer/src/web/controller/` and what main does with a press. Why the page reads the controller:
[ADR-0013](../adr/ADR-0013-game-capture.md), decision 1a.

## Public contract

- `bindings.ts`: `Config.controller` holds `enabled` (false) and `bindings` (L3 and R3 for the overlay key), the buttons of each `BindingSlot`, a hotkey that
  every config has. A chat command and a stash search entry keep theirs in `buttons`, and a stopwatch in `toggleButtons` and
  `resetButtons`, so they go with the thing the user deletes. Buttons are their numbers in the Gamepad API's standard
  layout, from low to high. `boundButtons()` returns none while `enabled` is false.
- `hotkeyActions(config)` in `shortcut-actions.ts` returns `shortcuts`, the hotkeys main registers, and `controller`, a
  `ControllerAction` (`buttons`, `action`) for each binding. Both go to main in `HostConfig`.
- `buttons.ts`: `heldButtons()` reads every connected controller, and adds the Xbox controllers that main read last
  (`setPadsOfMain()`). One that both read is in it twice, which still counts as one press. `pressDetector(bindings)` returns a function that takes the
  held buttons and returns the bindings pressed: all buttons down on one controller, once until one is up. A binding
  whose buttons are part of a longer one counts at its release, unless the longer one was pressed. `recordPress(done)` gives
  the buttons of the next press to one field of the settings, and `isRecording()` is true until then.
- `controller-actions.ts`: `startControllerActions()`, which `OverlayWindow.vue` calls once, reads the controllers every 16 ms
  (`POLL_MS`) in the Electron page while there is a binding, and sends `OVERLAY->MAIN::controller-press`. After a press of the
  price check that closes by itself, the next other button or stick move hides it, as a move of the mouse does. The buttons of
  `toggle-overlay` do not, and neither does any button once the page has the focus.
  The back button sends the page `MAIN->OVERLAY::close-reading`, as main does for `Esc`, while the page does not have the focus and
  no copy of an item runs, unless a hotkey has this button alone. With a hotkey that has it and more, it counts at its release.
- `navigation.ts`: `startNavigation()`, which `startControllerActions()` calls, reads the controllers while `enabled` is true
  in the config or in the edited copy of the settings,
  and uses them while the page has the focus, in the overlay or a browser tab, and no field records. A click counts at its
  release. Back closes a change, then a menu, and then sends `OVERLAY->MAIN::focus-game`.
- `navigation-input.ts`: `navigationReader()` turns the pads into steps, presses, releases and scrolling. What is held at its
  first reading counts only after a release.
- `cursor.ts` keeps the element that the controller points at, marked with `data-controller-cursor`, hides the arrow of the mouse
  meanwhile (`data-controller-in-use`), and sends the mouse events
  that components listen for. It stops at buttons, fields, links, `role="button"`, `.cursor-pointer` and
  `data-controller-stop`: give one of these to an element that a click changes. `mouseenter` is sent after a click and not at a
  step, so a menu does not open on the way past it.
- `nearest.ts`: `nearestIn()` picks the next element from the boxes. `field-edit.ts` changes a number or a choice.
- `prices-use.ts`: while `pricesUse` is set, the controller uses only the prices ([stash-pricing-mode.md](stash-pricing-mode.md)). A press on a
  stop clicks the button with `data-controller-click` in it, if there is one.
- `BindingInput.vue` puts the controller field beside the hotkey field in its slot, and `BindingLabels.vue` the labels above
  both, while `enabled` is true in the edited copy of the settings. `ControllerInput.vue` is the field.
- `binding-text.ts`: `buttonsText()` names buttons, and `readKeyText()` the key and buttons that show the prices, and `flipKeyText()` those that check a currency flip.

In main, `XboxControllers` (`app/main/src/shortcuts/XboxControllers.ts`) reads Xbox controllers on Windows while a binding exists,
every 16 ms, and sends `MAIN->OVERLAY::controller-state` at each change. It looks at a place without a controller every
2 seconds. `xinput.ts` calls XInput through `koffi` and turns its bits into the numbers of the Gamepad API.

`Shortcuts` finds the `ControllerAction` with exactly those buttons and runs its action as for the hotkey. It runs none
for buttons that two actions share, and none while the game is not active, except `toggle-overlay` over the overlay.

## Invariants

- One press runs one action, once. Holding the buttons is one press.
- Without a binding, no action is started, and with the setting off the page reads no controller.
- The navigation sends events only to Kalandra's own page. The one input to the game is the copy of an item in the pricing mode.

**Dependencies.** The browser's Gamepad API, which needs a visible page and not the focus: a window without the focus kept its
16 ms timer in Electron 44 on 2026-12-23. On Windows, Chromium 152 reads PlayStation 5 controllers with Raw Input, which works
without the focus, and Xbox controllers with `Windows.Gaming.Input`,
[which does not](https://learn.microsoft.com/uwp/api/windows.gaming.input). `settings/draft.ts` and `settings/hotkey-conflicts.ts` for the fields.

**Tests.** `app/renderer/specs/web/controller/` holds buttons on fake controllers for the detector, the recording, the messages and
the fields, and `navigation.test.ts` moves the cursor over the fake elements of `fake-page.ts`. `shortcut-actions.test.ts` checks the actions of every kind of binding, `config-upgrade.test.ts` the `< 54` step, and
`app/main/specs/shortcuts.test.ts` the presses that main runs. `xbox-controllers.test.ts` there reads fake controllers, and
`xinput.test.ts` the bytes that XInput gives.
