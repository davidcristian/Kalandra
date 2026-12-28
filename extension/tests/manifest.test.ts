import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddressError, Host } from "../src/app/host.ts";

const manifest = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../manifest.json"), "utf8"),
) as { host_permissions: string[]; permissions: string[] };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the manifest", () => {
  it("asks for storage and for the two addresses, and for nothing else", () => {
    expect(manifest.permissions).toEqual(["storage"]);
    expect(manifest.host_permissions).toEqual([
      "https://www.pathofexile.com/api/trade2/*",
      "https://kalandra.ashoal.com/prices/*",
    ]);
  });
});

describe("a request", () => {
  it.each([
    "www.pathofexile.com/api/trade2/search/Standard",
    "www.pathofexile.com/api/trade2/fetch/ab12,cd34?query=ef",
    "kalandra.ashoal.com/prices/standard.json",
  ])("goes to %s without cookies", async (address) => {
    const fetch = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    await Host.proxy(address);
    expect(fetch).toHaveBeenCalledWith(
      new URL(`https://${address}`),
      expect.objectContaining({ credentials: "omit" }),
    );
  });

  it.each([
    "www.pathofexile.com/api/trade2/search/../../account",
    "www.pathofexile.com/api/trade2/data/leagues",
    "www.pathofexile.com/my-account",
    "www.pathofexile.com@other.example/api/trade2/search/Standard",
    "kalandra.ashoal.com/en/account",
    "other.example/prices/standard.json",
  ])("never goes to %s", async (address) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(Host.proxy(address)).rejects.toThrow(AddressError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
