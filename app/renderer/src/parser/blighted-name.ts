import {
  CLIENT_STRINGS as _$,
  CLIENT_STRINGS_REF as _$REF,
  ITEM_BY_REF,
  ITEM_BY_TRANSLATED,
} from "@/assets/data";

/**
 * Returns the name of a Blighted or Blight-ravaged map without that word. The name of an item in the game data stays
 * whole, since it can start with the same word, as the Russian Irradiated Tablet does.
 */
export function withoutBlight(name: string): string {
  if (ITEM_BY_REF("ITEM", name) ?? ITEM_BY_TRANSLATED("ITEM", name)) {
    return name;
  }
  for (const pattern of [
    _$REF.MAP_BLIGHTED,
    _$REF.MAP_BLIGHT_RAVAGED,
    _$.MAP_BLIGHTED,
    _$.MAP_BLIGHT_RAVAGED,
  ]) {
    const match = pattern.exec(name);
    if (match) return match[1];
  }
  return name;
}
