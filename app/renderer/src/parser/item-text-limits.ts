/** The limits of the item text that the parser reads. */

/** The longest item text in characters. The longest one in the tests has under 1,400. */
export const LONGEST_ITEM_TEXT = 10_000;

/** The most lines that the parser joins into one stat. The longest stat of any language has 4. */
export const MOST_STAT_LINES = 8;

/** The most augment stats whose augments the parser looks for. A helmet with 5 augments of 8 stats has 40. */
export const MOST_AUGMENT_STATS = 40;

/** The most augment sockets that the parser counts. `getMaxSockets` gives at most 6. */
export const MOST_SOCKETS = 10;

/** The most characters read of a magic item's name, in which the parser looks up every run of words. */
export const LONGEST_MAGIC_NAME = 150;

/** The most characters read of a requirements line. Its pattern takes long on a longer one. */
export const LONGEST_REQUIREMENTS = 200;

/** The most lines that match no stat that the item keeps. The items in the tests have at most 1. */
export const MOST_UNKNOWN_MODIFIERS = 50;

/** Throws for an item text that is longer than the parser reads. */
export function checkTextLength(text: string): void {
  if (text.length > LONGEST_ITEM_TEXT) {
    throw new Error(
      `The text has ${text.length} characters, more than ${LONGEST_ITEM_TEXT}`,
    );
  }
}

/** Removes the lines above the most that an item keeps, and logs how many. */
export function dropUnknownModifiers(item: { unknownModifiers: unknown[] }) {
  const dropped = item.unknownModifiers.splice(MOST_UNKNOWN_MODIFIERS);
  if (dropped.length) {
    console.warn("Dropped lines that match no stat:", dropped.length);
  }
}
