# Controller buttons: a second way to start the action of each hotkey

**Purpose.** Players bind controller buttons to any hotkey, and a press runs the same action as the key. This document covers
`renderer/src/web/controller/` and what main does with a press. Why the page reads the controller:
[ADR-0013](../adr/ADR-0013-game-capture.md), decision 1a.

## Public contract

- `bindings.ts`: `Config.controller` holds `enabled` (false) and `bindings`, the buttons of each `BindingSlot`, a hotkey that
  every config has. A chat command and a stash search entry keep theirs in `buttons`, and a stopwatch in `toggleButtons` and
  `resetButtons`, so they go with the thing the user deletes. Buttons are their numbers in the Gamepad API's standard
  layout, from low to high. `boundButtons()` returns none while `enabled` is false.
- `hotkeyActions(config)` in `shortcut-actions.ts` returns `shortcuts`, the hotkeys main registers, and `controller`, a
  `ControllerAction` (`buttons`, `action`) for each binding. Both go to main in `HostConfig`.
- `buttons.ts`: `heldButtons()` reads every connected controller. `pressDetector(bindings)` returns a function that takes the
  held buttons and returns the bindings pressed: all buttons down on one controller, once until one is up. A binding
  whose buttons are part of a longer one counts at its release, unless the longer one was pressed. `recordPress(done)` gives
  the buttons of the next press to one field of the settings, and `isRecording()` is true until then.
- `controller-actions.ts`: `startControllerActions()`, which `OverlayWindow.vue` calls once, reads the controllers every 16 ms
  (`POLL_MS`) in the Electron page while there is a binding, and sends `OVERLAY->MAIN::controller-press`. After a press of the
  price check that closes by itself, the next other button or stick move hides it, as a move of the mouse does.
- `BindingInput.vue` puts the controller field beside the hotkey field in its slot, and `BindingLabels.vue` the labels above
  both, while `enabled` is true in the edited copy of the settings. `ControllerInput.vue` is the field.
- `binding-text.ts`: `buttonsText()` names buttons, and `readKeyText()` the key and buttons that read the game window.

In main, `Shortcuts` finds the `ControllerAction` with exactly those buttons and runs its action as for the hotkey. It runs none
for buttons that two actions share, and none while the game is not active, except `toggle-overlay` over the overlay.

## Invariants

- One press runs one action, once. Holding the buttons is one press.
- Without a binding, or with the setting off, the page reads no controller.

**Dependencies.** The browser's Gamepad API, which needs a visible page and not the focus: a window without the focus kept its
16 ms timer in Electron 44 on 2026-12-23. `settings/draft.ts` and `settings/hotkey-conflicts.ts` for the fields.

**Tests.** `renderer/specs/web/controller/` holds buttons on fake controllers for the detector, the recording, the messages and
the fields. `shortcut-actions.test.ts` checks the actions of every kind of binding, `config-upgrade.test.ts` the `< 54` step, and
`main/specs/shortcuts.test.ts` the presses that main runs.
