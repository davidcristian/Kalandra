/** The path in main's server of the links that open the app's page in a browser. The page asks for the run key there. */
export const PAGE_LINK_ROUTE = "/open-page";

/** Writes a code for the part of an address after its `?` or `#`. */
export function codeText(code: string): string {
  return new URLSearchParams({ code }).toString();
}

/** Returns the path of the link with this code. A POST to it uses up the code for the run key. */
export function linkPath(code: string): string {
  return `${PAGE_LINK_ROUTE}?${codeText(code)}`;
}

/** Returns the code in the part of an address after its `?` or `#`, or null when it has none. */
export function codeIn(parameters: string): string | null {
  return new URLSearchParams(parameters).get("code");
}

/** The header with the run key, which main adds to the requests of its windows, and a page in a browser to its own. */
export const KEY_HEADER = "x-kalandra-run";

/**
 * The WebSocket protocol that a page in a browser names before the run key, since a page can set no header on a
 * WebSocket. Main's answer names the first protocol, which is this one and not the key.
 */
export const KEY_PROTOCOL = "kalandra-run";
