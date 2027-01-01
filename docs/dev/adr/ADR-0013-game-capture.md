# ADR-0013: Kalandra reads the game window once per key press, and stores no picture

**Status:** Accepted (2027-01-01)

## Context

The stash prices ([ADR-0012](ADR-0012-background-trade-searches.md)) price the items of the stash tab that the user
has open in the game, and the Expedition prices ([ADR-0014](ADR-0014-expedition-capture.md)) price the rewards
of a panel. The game tells no other program which panel or tab it shows: `Client.txt` has no line for either. What remains
is the pixels of the game window.

The [developer docs](https://www.pathofexile.com/developer/docs) of Grinding Gear Games, read on 2026-12-23, have rules
for a program that uses information from the screen: the user must know what happens with it, and the program may read the
screen or the clipboard once per manual key press. They say that a program against the guidelines can end the accounts of
its author and of its users. The oldest copy of that page with this rule in the Internet Archive is from 2026-12-08.

A capture of the game window also shows the chat with the names of other players. So what is captured, when, and what
happens to the pixels must be fixed, and a review must find every place that captures.

## Decision

**1. One press of a hotkey is one picture.** Two keys of the config read the game window: `screenReading.key`, F6 by default, for
the prices, and `screenReading.flipKey`, F7, for a currency flip ([ADR-0023](ADR-0023-currency-flip.md)). Main enforces it for both together: `GameCapture.allowOnce()` allows one capture for a press, `GameCapture` grants it
within 5 seconds, and denies every other request. A key held down repeats its event, so an event less than 1.1 seconds
after the last one is no new press. Nothing else starts a reading: no timer, no line of the log, and no click but those of decisions 10 and 10a. Another use
of the capture needs a new decision. Reason: the rule above, and a check in main that no change of the page can remove.

**1a. A press of the controller buttons counts as a press of the key.** The overlay page reads the buttons of
`Config.controller` with the Gamepad API, since the operating system has no hotkeys for them. The page tells main, which
allows a capture only while the game is active and under the same limit as for the key. Main cannot check that the buttons
were pressed, so there the page is trusted. Reason: a press of a button is a manual press too, and the Gamepad API reads
every kind of controller. On Windows it reads Xbox controllers only while the page has the focus, so main reads those with
XInput and sends their buttons to the page, which finds the presses for both.

**2. The picture is copied once, and the capture ends.** `captureFrame()` in
`app/renderer/src/web/screen-reading/game-frame.ts` copies one frame onto a canvas and stops every track before it returns.
The page reads all it needs from that copy. Reason: a stream that stays open is a reading that goes on.

**3. The game window alone, for the overlay page, on Windows, while the user turned it on.** Main grants the window that
`desktopCapturer.getSources()` lists under the window title setting, the title `electron-overlay-window` attaches to. It
grants it only to the main frame of the overlay window's page, and only while the stash prices, the Ritual prices, the Expedition prices or the currency flip are on (`stashCapture`, `expeditionPrices`
and `currencyFlip` of `HostConfig`). A window capture shows the window's own content, so the overlay over it is not in the picture.

**4. The picture stays in memory, and only the result leaves.** The page keeps the place and kind of the grid, the places of the
items, nine average colors of each item in a stash tab, the rewards, and the pairs of the exchange with their ratios. It drops each picture once it has read it, except that
of a Ritual, which stays in memory while its boxes show, since each click finds the items in it again. It goes when they hide
or with the next picture. No picture is stored, logged or sent. Main gets only the image of the reward names
([ADR-0014](ADR-0014-expedition-capture.md)), and for a currency flip the upper half of the picture, which has no chat.
Reason: the pixels can show other players' names, which the average colors of an item cannot, and a click in a Ritual already uses its one reading for the copied text.

**5. It reads, and never acts.** Kalandra presses no key and clicks nothing to open the stash, to change tabs or to check
what it read. Reason: an input that the user did not make could break the game's rules on automation.

**6. The page is told what it cannot see.** Without a second look, nothing shows that the panel or the stash closed. So
`ReadingInput` in main follows the mouse and the `Esc` key while something is shown: `Esc` closes it, and so does each
click and each turn of the wheel for the rewards, and a turn with `Ctrl`, which changes the stash tab, for the marks.
Only `Esc` closes the panel of a currency flip, since the player picks the next pair meanwhile. Entering another area closes all of them. Reason: a price beside another row is wrong, and one that goes early costs one key
press.

**7. A press that finds no stash grid shows nothing.** A note then says so. Reason: boxes beside the items would price others.

**8. A note names the key.** With `Client.txt` read, the page shows it for 5 seconds when the player enters a hideout
or an Expedition logbook. Each has a setting that leaves it out. Reason: the log is the one source that
the rules let Kalandra read without a key press, and it names those areas.

**9. Without a capture, the key shows only the buttons.** That is on Linux and macOS, where a click prices the item under the mouse
([ADR-0012](ADR-0012-background-trade-searches.md), decision 5). They are under the place of a normal tab, and in a map above that of the window of a Ritual with
mouse and keyboard, since both follow the window's height. Under Wayland a window capture goes through the
desktop portal, which shows its own picker, and macOS asks
for the screen recording permission, and no one has checked either with the game.

**10. A click on the button above the experience bar counts as the key press.** `ReadingInput` in main sees the mouse button go
down and up on it, and only then `allowOnce()` allows one picture, with the same limit as for a held key. The rules name a
manual key press and not a click, so this reads them as one deliberate input of the user for one reading. `showButton`
turns it off. Reason: a player with one hand on the mouse can then use the prices.

**10a. A click that enters the pricing mode counts as the key press too.** It allows one picture under the same limit,
and within 1.1 seconds of the hotkey it uses the picture of the hotkey. Reason: the player can change the tab after the
hotkey, and the mode would then have the items of the tab before.

**11. With a controller, a press on an item puts the mouse on it and copies it.** The user moves the overlay's own cursor to the
item, and one press gives one move of the mouse and one copy. Reason: the game copies what is under the mouse, and finding the
selection of the game would need more pictures. `SetCursorPos` of Windows moves the mouse, and nothing listens to it.

## Consequences

- The user pages say what is captured, when, and that no picture is saved or sent.
- Prices do not follow a list that scrolls or a stash that closes with a controller, of which Kalandra uses only the set
  buttons.
- After the user moves items, the boxes are at the old places until the next press.
- Windows can draw a yellow border around the game for the moment of the capture.
- On 2026-10-28, on Windows 11 with Electron 44.9.3, a fake game window was captured this way: `getDisplayMedia()`
  resolved without a user gesture, and a translucent window over the stash was not in the frames. On 2026-12-23 the
  maintainer used one reading per press in the game for both features.

## Alternatives rejected

- **A capture that runs while the game is active,** as Kalandra had it before this decision, at 5 to 10 frames per second. It
  showed and hid the prices by itself, and it reads the screen without a key press.
- **One reading per line of the log,** such as when the player enters a hideout. That is no manual key press either.
- **`OverlayController.screenshot()` of `electron-overlay-window`.** It copies the screen under the game window, overlay
  included, so the marks would change the picture, and it blocks main's thread for the copy.
- **Code loaded into the game that copies its frames.** Kalandra does not change the game's process, which could put the
  user's account at risk.

## Related

- [Stash detection module](../modules/stash-detection.md) and [Expedition prices module](../modules/expedition-prices.md).
- [ADR-0004](ADR-0004-process-boundary.md): only main reaches the operating system, so main grants the capture.
