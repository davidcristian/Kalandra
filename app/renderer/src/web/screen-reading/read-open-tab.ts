import { useStashDetector } from "@/web/stash-prices/use-stash-detector";
import { readGameWindow } from "./game-frame";

/** Takes a picture for a button of the prices, since the player can have changed the tab, and returns whether it shows one. */
export async function readOpenTab(): Promise<boolean> {
  const detector = useStashDetector();
  detector.state.reading = true;
  try {
    const frame = await readGameWindow();
    if (detector.state.ritual && detector.showRitual(frame)) return true;
    if (detector.show(frame)) return true;
    detector.hide();
    return false;
  } finally {
    detector.state.reading = false;
  }
}
