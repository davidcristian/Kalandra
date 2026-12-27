import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { requireWidget } from "@/web/settings/utils";
import {
  ItemRarity,
  ParsedItem,
  itemIsModifiable,
  parseClipboard,
} from "@/parser";
import { ItemCheckWidget } from "./widget";
import { ARMOUR, SHIELD, ItemCategory } from "@/parser/meta";
import { offersItemImport } from "./item-import";

const POEDB_LANGS = {
  "en": "us",
  "ru": "ru",
  "cmn-Hant": "tw",
  "ko": "kr",
  "ja": "jp",
  "de": "de",
  "es": "sp",
  "pt": "pt",
  "fr": "fr",
};

const POE2DB_CONVERSIONS = new Map([
  // One handed
  [ItemCategory.Claw, "Claws"],
  [ItemCategory.Dagger, "Daggers"],
  [ItemCategory.Wand, "Wands"],
  [ItemCategory.OneHandedSword, "One_Hand_Swords"],
  [ItemCategory.OneHandedAxe, "One_Hand_Axes"],
  [ItemCategory.OneHandedMace, "One_Hand_Maces"],
  [ItemCategory.Sceptre, "Sceptres"],
  [ItemCategory.Spear, "Spears"],
  [ItemCategory.Flail, "Flails"],
  // Two handed
  [ItemCategory.Bow, "Bows"],
  [ItemCategory.Staff, "Staves"],
  [ItemCategory.TwoHandedSword, "Two_Hand_Swords"],
  [ItemCategory.TwoHandedAxe, "Two_Hand_Axes"],
  [ItemCategory.TwoHandedMace, "Two_Hand_Maces"],
  [ItemCategory.Warstaff, "Quarterstaves"],
  [ItemCategory.Crossbow, "Crossbows"],
  [ItemCategory.Talisman, "Talismans"],
  [ItemCategory.Trap, "Traps"],
  // Jewelery
  [ItemCategory.Amulet, "Amulets"],
  [ItemCategory.Ring, "Rings"],
  [ItemCategory.Belt, "Belts"],
  // Armours
  [ItemCategory.BodyArmour, "Body_Armours"],
  [ItemCategory.Helmet, "Helmets"],
  [ItemCategory.Gloves, "Gloves"],
  [ItemCategory.Boots, "Boots"],
  // offhand
  [ItemCategory.Quiver, "Quivers"],
  [ItemCategory.TowerShield, "Tower_Shields"],
  [ItemCategory.Targe, "Targes"],
  [ItemCategory.CrestShield, "Crest_Shields"],
  [ItemCategory.Focus, "Foci"],
  [ItemCategory.Buckler, "Bucklers"],
  // Jewels
  ["Ruby", "Ruby"],
  ["Emerald", "Emerald"],
  ["Sapphire", "Sapphire"],
  ["Time-Lost Ruby", "Time-Lost_Ruby"],
  ["Time-Lost Emerald", "Time-Lost_Emerald"],
  ["Time-Lost Sapphire", "Time-Lost_Sapphire"],
  // Charms
  [ItemCategory.Charm, "Charms"],
  // Relics
  ["Urn Relic", "Urn_Relic"],
  ["Amphora Relic", "Amphora_Relic"],
  ["Vase Relic", "Vase_Relic"],
  ["Seal Relic", "Seal_Relic"],
  ["Coffer Relic", "Coffer_Relic"],
  ["Tapestry Relic", "Tapestry_Relic"],
  ["Incense Relic", "Incense_Relic"],
]);

const POE2DB_FLASK_PAGES = [
  [" Life Flask", "Life_Flasks"],
  [" Mana Flask", "Mana_Flasks"],
] as const;

/** Returns the poe2db page of a flask by the kind that ends its English base name. */
function flaskPage(refName: string) {
  return POE2DB_FLASK_PAGES.find(([kind]) => refName.endsWith(kind))?.[1];
}

export function registerActions() {
  Host.onEvent("MAIN->CLIENT::item-text", (e) => {
    if (
      ![
        "open-wiki",
        "open-craft-of-exile",
        "open-filterblade",
        "open-poedb",
        "search-similar",
        "search-same-priced",
      ].includes(e.target)
    ) {
      return;
    }
    const parsed = parseClipboard(e.clipboard);
    if (!parsed.isOk()) return;

    if (e.target === "open-wiki") {
      openWiki(parsed.value);
    } else if (e.target === "open-craft-of-exile") {
      openCoE(parsed.value);
    } else if (e.target === "open-filterblade") {
      openFilterBlade(parsed.value);
    } else if (e.target === "open-poedb") {
      openPoedb(parsed.value);
    } else if (e.target === "search-similar") {
      findSimilarItems(parsed.value);
    } else if (e.target === "search-same-priced") {
      findSamePricedItems(parsed.value);
    }
  });
}

export function openWiki(item: ParsedItem) {
  window.open(`https://www.poe2wiki.net/wiki/${item.info.refName}`);
}
export function openPoedb(item: ParsedItem) {
  window.open(poe2dbUrl(item));
}
export function openCoE(item: ParsedItem) {
  const encodedClipboard = encodeURIComponent(item.rawText);
  window.open(
    `https://craftofexile.com/?game=poe2&eimport=${encodedClipboard}`,
  );
}

export function openFilterBlade(item: ParsedItem) {
  const encodedClipboard = encodeURIComponent(item.rawText);
  window.open(
    `https://www.filterblade.xyz/?game=Poe2&importItem=${encodedClipboard}`,
  );
}

/** Returns whether the app offers FilterBlade: for an item copied in English. */
export function canOpenFilterBlade(): boolean {
  return offersItemImport(AppConfig().language);
}

/** Returns whether Item info offers Craft of Exile for the item: a modifiable item, in English. */
export function canOpenCoE(item: ParsedItem): boolean {
  return (
    offersItemImport(AppConfig().language) && Boolean(itemIsModifiable(item))
  );
}

export function findSimilarItems(item: ParsedItem) {
  const text = JSON.stringify(item.info.name);
  Host.sendEvent({
    name: "CLIENT->MAIN::user-action",
    payload: { action: "stash-search", text },
  });
}

export function findSamePricedItems(item: ParsedItem) {
  if (!item.note) return;
  const note = JSON.stringify(item.note);
  const name = JSON.stringify(item.info.name);
  const useName =
    requireWidget<ItemCheckWidget>("item-check", AppConfig()).samePricedType ===
    "both";

  const text =
    useName && note.length + name.length < 51 ? `${note}${name}` : note;

  Host.sendEvent({
    name: "CLIENT->MAIN::user-action",
    payload: { action: "stash-search", text },
  });
}

function encodePoe2dbUri(text: string) {
  return text.replaceAll(/ /g, "_").replaceAll(/'/g, "");
}

function poe2dbUrl(item: ParsedItem) {
  return `https://poe2db.tw/${POEDB_LANGS[AppConfig().language]}/${getPoe2dbPath(item)}`;
}

function getPoe2dbPath(item: ParsedItem) {
  const category = item.category;
  const refName = item.info.refName;

  if (item.rarity === ItemRarity.Unique) {
    return encodePoe2dbUri(refName);
  }

  const refPage = POE2DB_CONVERSIONS.get(refName);
  if (refPage !== undefined) return refPage + "#ModifiersCalc";
  const flask = category === ItemCategory.Flask && flaskPage(refName);
  if (flask) {
    return flask + "#ModifiersCalc";
  }
  // poe2db shows the modifiers of each tablet base on that base's own page
  if (category === ItemCategory.Tablet) {
    return encodePoe2dbUri(refName) + "#ModifiersCalc";
  }
  // an item without a category, or of a category with no modifiers page
  let path = category && POE2DB_CONVERSIONS.get(category);
  if (!category || path === undefined) return encodePoe2dbUri(refName);

  if (
    ARMOUR.has(category) &&
    category !== ItemCategory.Focus &&
    !SHIELD.has(category)
  ) {
    if (item.armourAR) {
      path += "_str";
    }
    if (item.armourEV) {
      path += "_dex";
    }
    if (item.armourES) {
      path += "_int";
    }
  }

  return path + "#ModifiersCalc";
}

// eslint-disable-next-line @typescript-eslint/naming-convention -- the name marks an object exported only for tests
export const __testExports = {
  encodePoe2dbUri,
  poe2dbUrl,
};
