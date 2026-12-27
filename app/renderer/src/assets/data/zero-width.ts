const ZERO_WIDTH_SPACE = "\u200b";

/** Returns `text` without zero-width spaces, which some game texts contain. */
export function withoutZeroWidth(text: string): string {
  return text.replaceAll(ZERO_WIDTH_SPACE, "");
}
