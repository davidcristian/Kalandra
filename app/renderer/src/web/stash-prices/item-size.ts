import { parseClipboard } from "@/parser";
import type { ItemPlace } from "./picture-items";

/** Returns the size of an item in cells from its copied text, or null when the game data has none for it. */
export function sizeOfText(text: string): Pick<ItemPlace, "w" | "h"> | null {
  const item = parseClipboard(text);
  if (item.isErr()) return null;
  const { w, h } = item.value.info;
  return w && h ? { w, h } : null;
}
