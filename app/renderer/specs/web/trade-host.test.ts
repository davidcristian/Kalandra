import { describe, expect, it } from "vitest";
import type { Config } from "@/web/Config";
import { tradeHost, tradeSite } from "@/web/trade-host";

describe("tradeHost", () => {
  it.each<[Config["language"], string]>([
    ["en", "www.pathofexile.com"],
    ["ru", "ru.pathofexile.com"],
    ["cmn-Hant", "www.pathofexile.com"],
    ["ko", "poe.kakaogames.com"],
    ["ja", "jp.pathofexile.com"],
    ["de", "de.pathofexile.com"],
    ["es", "es.pathofexile.com"],
    ["pt", "br.pathofexile.com"],
    ["fr", "fr.pathofexile.com"],
  ])("returns the %s trade site on the international realm", (lang, host) => {
    expect(tradeHost(lang, "pc-ggg")).toBe(host);
  });

  it("returns the Taiwanese site for Traditional Chinese on pc-garena", () => {
    expect(tradeHost("cmn-Hant", "pc-garena")).toBe("pathofexile.tw");
  });

  it("returns the language's site for other languages on pc-garena", () => {
    expect(tradeHost("ru", "pc-garena")).toBe("ru.pathofexile.com");
  });
});

describe("tradeSite", () => {
  const siteFor = (config: Partial<Parameters<typeof tradeSite>[0]>) =>
    tradeSite({
      language: "en",
      realm: "pc-ggg",
      preferredTradeSite: "default",
      ...config,
    });

  it.each<[Config["language"], string]>([
    ["en", "https://pathofexile2.com/trade"],
    ["ru", "https://pathofexile2.com/ru/trade"],
    ["cmn-Hant", "https://pathofexile2.com/trade"],
    ["ko", "https://poe2.kakaogames.com/trade"],
    ["ja", "https://pathofexile2.com/jp/trade"],
    ["de", "https://pathofexile2.com/de/trade"],
    ["es", "https://pathofexile2.com/es/trade"],
    ["pt", "https://pathofexile2.com/br/trade"],
    ["fr", "https://pathofexile2.com/fr/trade"],
  ])("returns the %s site on the international realm", (language, site) => {
    expect(siteFor({ language })).toBe(site);
  });

  it("returns the English site when it is the preferred one", () => {
    expect(siteFor({ language: "ko", preferredTradeSite: "www" })).toBe(
      "https://pathofexile2.com/trade",
    );
  });

  it("returns no site for Traditional Chinese on pc-garena", () => {
    expect(
      siteFor({ language: "cmn-Hant", realm: "pc-garena" }),
    ).toBeUndefined();
  });
});
