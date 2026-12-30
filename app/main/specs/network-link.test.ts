import type { NetworkInterfaceInfo } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageAddresses, printNetworkLink } from "../src/network-link";
import { RunKey } from "../src/run-key";

const network = (address: string, internal = false): NetworkInterfaceInfo => ({
  address,
  netmask: "255.255.255.0",
  family: "IPv4",
  mac: "00:00:00:00:00:00",
  internal,
  cidr: `${address}/24`,
});
const ADAPTERS = {
  "Loopback": [network("127.0.0.1", true)],
  "Ethernet": [
    {
      address: "2001:db8::20",
      netmask: "ffff:ffff:ffff:ffff::",
      family: "IPv6" as const,
      mac: "00:00:00:00:00:00",
      internal: false,
      cidr: "2001:db8::20/64",
      scopeid: 0,
    },
    network("192.168.1.20"),
  ],
  "Not connected": [network("169.254.26.247")],
  "VPN": [network("10.2.0.2")],
  "Removed": undefined,
};
let printed: string[] = [];

beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((text: string) => {
    printed.push(...text.split("\n"));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const HEADING = expect.stringContaining("another device, once");
const linkAt = (host: string) =>
  expect.stringContaining(`http://${host}:9001/open-page?code=`);

describe("printNetworkLink", () => {
  it.each(["127.0.0.1", "127.0.0.2", "::1"])(
    "prints nothing for a server on %s, which only this computer reaches",
    (host) => {
      printNetworkLink({ host, port: 9001 }, new RunKey(), ADAPTERS);
      expect(printed).toEqual([]);
    },
  );

  it.each([
    ["192.168.1.20", "192.168.1.20"],
    ["2001:db8::20", "[2001:db8::20]"],
  ])("prints the link of a server on %s", (host, named) => {
    printNetworkLink({ host, port: 9001 }, new RunKey(), ADAPTERS);
    expect(printed).toEqual([HEADING, linkAt(named)]);
  });

  it.each(["0.0.0.0", "::"])(
    "prints one link at each address of the computer on a network for a server on %s",
    (host) => {
      printNetworkLink({ host, port: 9001 }, new RunKey(), ADAPTERS);

      expect(printed).toEqual([
        HEADING,
        linkAt("192.168.1.20"),
        linkAt("10.2.0.2"),
      ]);
      const codes = printed.slice(1).map((link) => link.split("code=")[1]);
      expect(new Set(codes).size).toBe(1);
    },
  );

  it("prints nothing while the computer has no network", () => {
    const { Loopback } = ADAPTERS;
    const server = { host: "0.0.0.0", port: 9001 };
    printNetworkLink(server, new RunKey(), { Loopback });
    expect(printed).toEqual([]);
  });
});

describe("pageAddresses", () => {
  const urls = (host: string) =>
    pageAddresses({ host, port: 9001 }, ADAPTERS).map(({ url }) => url);

  it("names this computer first, and then each address on the network", () => {
    const address = { host: "0.0.0.0", port: 9001 };
    expect(pageAddresses(address, ADAPTERS)).toEqual([
      { label: "This computer", url: "http://127.0.0.1:9001" },
      { label: "192.168.1.20", url: "http://192.168.1.20:9001" },
      { label: "10.2.0.2", url: "http://10.2.0.2:9001" },
    ]);
  });

  it("names the only address of a server on one host once", () => {
    expect(urls("127.0.0.1")).toEqual(["http://127.0.0.1:9001"]);
    expect(urls("::1")).toEqual(["http://[::1]:9001"]);
    expect(urls("192.168.1.20")).toEqual(["http://192.168.1.20:9001"]);
    expect(urls("2001:db8::20")).toEqual(["http://[2001:db8::20]:9001"]);
  });
});
