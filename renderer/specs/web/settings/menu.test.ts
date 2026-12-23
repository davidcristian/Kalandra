import { describe, expect, it } from "vitest";
import { isSubPage, menuPages } from "@/web/settings/menu";

describe("the pages the Settings window menu lists", () => {
  it("lists every page in its groups for the whole window", () => {
    expect(menuPages()).toEqual([
      ["hotkeys", "chat"],
      ["general"],
      ["price-check", "estimated-value"],
      ["price-overlay", "stash-prices", "expedition-prices", "ritual-prices"],
      ["maps", "item-check"],
      ["leveling"],
      ["help", "debug", "about"],
    ]);
  });

  it("lists only the pages of a widget that has its own settings", () => {
    expect(menuPages("stash-search")).toEqual([["stash-search"]]);
    expect(menuPages("timer")).toEqual([["stopwatch"]]);
    expect(menuPages("item-check")).toEqual([["item-check", "maps"]]);
    expect(menuPages("price-check")).toEqual([
      ["price-check", "estimated-value"],
    ]);
    expect(menuPages("library")).toEqual([["library"]]);
  });

  it("lists only the Leveling page for the XP tracker", () => {
    expect(menuPages("experience-tracker")).toEqual([["leveling"]]);
  });

  it("lists the Stash prices page and the one with the shared settings for the stash prices widget", () => {
    expect(menuPages("stash-prices")).toEqual([
      ["stash-prices", "price-overlay"],
    ]);
  });

  it("puts the estimated value under Price check and each kind of prices under Price overlay", () => {
    const subPages = (type?: string) =>
      menuPages(type).flatMap((group) =>
        group.filter((page) => isSubPage(page, group)),
      );
    expect(subPages()).toEqual([
      "estimated-value",
      "stash-prices",
      "expedition-prices",
      "ritual-prices",
    ]);
    expect(subPages("price-check")).toEqual(["estimated-value"]);
    expect(subPages("stash-prices")).toEqual([]);
  });

  it("lists every page for a widget without its own settings", () => {
    expect(menuPages("notepad")).toEqual(menuPages());
    expect(menuPages("item-search")).toEqual(menuPages());
  });
});
