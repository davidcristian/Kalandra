# Stash detection has no capture on Linux and macOS

**Status:** open
**Area:** main
**Origin:** [app/main/src/windowing/GameCapture.ts](../../../../app/main/src/windowing/GameCapture.ts)
**Verified:** 2026-12-28

`GameCapture` grants a capture only when `process.platform` is `win32`, and `useScreenReader()` asks
for none elsewhere, so on Linux and macOS the Expedition prices do not work, and the pricing mode has no boxes around the items
([ADR-0013](../../adr/ADR-0013-game-capture.md), decision 9). Under
Wayland a window capture goes through the desktop portal, which shows its own picker, and macOS asks
for the screen recording permission. Nobody has run the game with a capture on either.

Done looks like: a decision for the maintainer whether to support either platform. For each one
supported, a run with the game shows that a window capture of the game starts without a picker each
time, and `GameCapture` and the hotkey's handler allow that platform, with tests for it.

## History

- 2026-10-28: Left for later by the stash detection, which captures on Windows only.
- 2026-12-23: Rewritten for the hotkey that reads the game window once per press.
- 2026-12-28: The pricing mode now works there without a picture, also for a Ritual.
