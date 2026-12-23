import type { Config } from "@/web/Config";

/** Returns the trade site host for the game language and realm. */
export function tradeHost(
  language: Config["language"],
  realm: Config["realm"],
): string {
  switch (language) {
    case "en":
      return "www.pathofexile.com";
    case "ru":
      return "ru.pathofexile.com";
    case "cmn-Hant":
      return realm === "pc-garena" ? "pathofexile.tw" : "www.pathofexile.com";
    case "ko":
      return "poe.kakaogames.com";
    case "ja":
      return "jp.pathofexile.com";
    case "de":
      return "de.pathofexile.com";
    case "es":
      return "es.pathofexile.com";
    case "pt":
      return "br.pathofexile.com";
    case "fr":
      return "fr.pathofexile.com";
  }
}

/**
 * Returns the address of the Path of Exile 2 trade site, or undefined for the Taiwan realm, which has no such site.
 * The API stays on the host that `tradeHost()` returns.
 */
export function tradeSite(
  config: Pick<Config, "language" | "realm" | "preferredTradeSite">,
): string | undefined {
  const { language, realm, preferredTradeSite } = config;
  const site = "https://pathofexile2.com";
  if (preferredTradeSite === "www") return `${site}/trade`;
  switch (language) {
    case "en":
      return `${site}/trade`;
    case "cmn-Hant":
      return realm === "pc-garena" ? undefined : `${site}/trade`;
    case "ko":
      return "https://poe2.kakaogames.com/trade";
    case "ja":
      return `${site}/jp/trade`;
    case "pt":
      return `${site}/br/trade`;
    case "ru":
    case "de":
    case "es":
    case "fr":
      return `${site}/${language}/trade`;
  }
}
