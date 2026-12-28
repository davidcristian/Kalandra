import { usesPicture } from "@/web/stash-prices/picture-mode";
import type { TabSeen } from "@/web/stash-prices/stash-detector";
import { useStashDetector } from "@/web/stash-prices/use-stash-detector";
import { useStashReader } from "@/web/stash-prices/use-stash-reader";
import { type GameFrame, readGameWindow } from "./game-frame";

/** Shows the marks over the stash tab in a frame, or without one where the last tab was, and checks its listings. */
export function showStashTab(frame: GameFrame | null): TabSeen {
  const reader = useStashReader();
  const seen = useStashDetector().show(frame);
  if (seen === "tab") {
    if (!usesPicture()) reader.tabOpened();
  } else if (seen !== "no-grid") {
    // The items can have changed since the last check
    reader.tabOpened(1);
  }
  return seen;
}

/** Takes a picture for the pricing mode, since the player can have changed the tab, and returns whether it shows one. */
export async function readOpenTab(): Promise<boolean> {
  const detector = useStashDetector();
  const frame = await readGameWindow();
  if (detector.state.ritual && detector.showRitual(frame)) return true;
  if (showStashTab(frame) !== "no-grid") return true;
  detector.hide();
  return false;
}
