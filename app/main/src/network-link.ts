import { type NetworkInterfaceInfo, networkInterfaces } from "node:os";
import { type ListenAddress, pageUrl } from "./listen-option";
import type { RunKey } from "./run-key";

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

const ALL_INTERFACES = new Set(["0.0.0.0", "::"]);
/** The start of the addresses that Windows and macOS give an adapter without a network. */
const NO_NETWORK = "169.254.";

/** Returns the hosts at which another device reaches a server that listens on `host`, or none for a loopback address. */
export function networkHosts(host: string, interfaces: Interfaces): string[] {
  if (ALL_INTERFACES.has(host)) {
    return Object.values(interfaces)
      .flatMap((addresses) => addresses ?? [])
      .filter(({ family, internal }) => family === "IPv4" && !internal)
      .map(({ address }) => address)
      .filter((address) => !address.startsWith(NO_NETWORK));
  }
  if (host === "::1" || host.startsWith("127.")) return [];
  return [host.includes(":") ? `[${host}]` : host];
}

/** An address of the page, with the label of its entry in the tray menu. */
export interface PageAddress {
  label: string;
  url: string;
}

/** Returns the address of the page on this computer, and then each other address that the server has on the network. */
export function pageAddresses(
  address: ListenAddress,
  interfaces: Interfaces = networkInterfaces(),
): PageAddress[] {
  const own = { label: "This computer", url: pageUrl(address) };
  const others = networkHosts(address.host, interfaces)
    .map((name) => ({ label: name, url: `http://${name}:${address.port}` }))
    .filter(({ url }) => url !== own.url);
  return [own, ...others];
}

/** Prints a link for one browser on another device when the server listens on the network, at each address it has there. It works until it is used. */
export function printNetworkLink(
  { host, port }: ListenAddress,
  runKey: Pick<RunKey, "createLinkPath">,
  interfaces: Interfaces = networkInterfaces(),
): void {
  const hosts = networkHosts(host, interfaces);
  if (hosts.length === 0) return;
  const path = runKey.createLinkPath(Infinity);
  const links = hosts.map((name) => `http://${name}:${port}${path}`);
  // eslint-disable-next-line no-console -- the terminal is the only place for the link, since every page gets the log
  console.log(
    [
      "This link opens Kalandra on another device, once. Each line has it with one address of this computer:",
      ...links,
    ].join("\n"),
  );
}
