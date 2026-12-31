import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Host } from "../src/app/host.ts";
import { AddressError } from "../src/trade-site.ts";
import { EXTENSION_ID } from "@ipc/browser-link";
import { createHash } from "node:crypto";
import { buildFor, type Manifest, manifestOf } from "../manifest.ts";

const read = (file: string) =>
  readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");
const manifest = JSON.parse(read("manifest.json")) as {
  key: string;
  host_permissions: string[];
  permissions: string[];
  content_scripts: Array<{ matches: string[] }>;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the manifest", () => {
  it("asks for storage, alarms and the two addresses, and for nothing else", () => {
    expect(manifest.permissions).toEqual(["storage", "alarms"]);
    expect(manifest.host_permissions).toEqual([
      "https://*.pathofexile.com/api/trade2/*",
      "https://kalandra.ashoal.com/prices/*",
    ]);
  });

  it("runs its script only on the stash page of the website", () => {
    const [script, ...others] = manifest.content_scripts;
    expect(others).toEqual([]);
    expect(script.matches).toEqual(["https://kalandra.ashoal.com/stash*"]);
  });

  it("gives the extension the ID that the app expects", () => {
    // Chromium writes the first 128 bits of the key's hash with the letters a to p
    const hash = createHash("sha256")
      .update(Buffer.from(manifest.key, "base64"))
      .digest("hex");
    const id = [...hash.slice(0, 32)].map((digit) =>
      String.fromCharCode(97 + parseInt(digit, 16)),
    );
    expect(id.join("")).toBe(EXTENSION_ID);
  });
});

describe("the builds", () => {
  const { scripts } = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  /** Returns the build of a script in package.json. */
  const buildOf = (script: string) => {
    const [node, file, ...args] = scripts[script].split(" ");
    expect([node, file]).toEqual(["node", "build.ts"]);
    return buildFor(args);
  };

  it("adds only the version to the manifest of the one for Chrome", () => {
    const build = buildOf("build");
    expect(build.folder).toBe("dist");
    const built = manifestOf(build, manifest, "1.2.3");
    expect(built).toEqual({ ...manifest, version: "1.2.3" });
  });

  it("asks for the same permissions and pages in Firefox", () => {
    const build = buildOf("build:firefox");
    expect(build.folder).toBe("dist-firefox");
    const built = manifestOf(build, manifest, "1.2.3");
    expect(built).toMatchObject({
      version: "1.2.3",
      permissions: manifest.permissions,
      host_permissions: manifest.host_permissions,
      content_scripts: manifest.content_scripts,
    });
  });

  it("gives Firefox no key and no service worker, and its own fields", () => {
    const built = manifestOf(buildOf("build:firefox"), manifest, "1.2.3");
    // As build.ts writes it
    const written = JSON.parse(JSON.stringify(built)) as Manifest;
    expect(written).not.toHaveProperty("key");
    expect(written).not.toHaveProperty("minimum_chrome_version");
    expect(written.background).toEqual({
      scripts: ["background.js"],
      type: "module",
    });
    expect(written).toMatchObject({
      browser_specific_settings: {
        gecko: { id: "link@kalandra.ashoal.com" },
      },
    });
  });

  it("lets the extension reach the app without encryption in Firefox", () => {
    const built = manifestOf(buildOf("build:firefox"), manifest, "1.2.3");
    expect(built).toHaveProperty("content_security_policy", {
      extension_pages: expect.not.stringContaining("upgrade-insecure-requests"),
    });
  });

  it.each([
    ["build:dev", "build", "dist-dev"],
    ["build:firefox:dev", "build:firefox", "dist-firefox-dev"],
  ])("adds the test site in %s, in a folder of its own", (dev, own, folder) => {
    const build = buildOf(dev);
    expect(build.folder).toBe(folder);
    const { content_scripts: built, ...others } = manifestOf(
      build,
      manifest,
      "1.2.3",
    );
    const released = manifestOf(buildOf(own), manifest, "1.2.3");
    const { content_scripts: scripts, ...known } = released;
    expect(others).toEqual(known);
    expect(built).toEqual([
      {
        ...scripts[0],
        matches: [
          "https://kalandra.ashoal.com/stash*",
          "https://dev-kalandra.ashoal.com/stash*",
        ],
      },
    ]);
  });

  it("puts the ones for Chrome and Firefox into the zips of a release", () => {
    const workflow = read("../.github/workflows/main.yml").replaceAll("\r", "");
    const steps = [
      ...workflow.matchAll(
        /^ {4}- run: (.+)\n {6}working-directory: \.\/(extension.*)$/gm,
      ),
    ].map(([, command, folder]) => [folder, command]);
    expect(steps).toContainEqual(["extension", "npm run build"]);
    expect(steps).toContainEqual(["extension", "npm run build:firefox"]);
    const zip = "zip -r -X ../Kalandra-Extension.zip .";
    expect(steps).toContainEqual(["extension/dist", zip]);
    const forFirefox = "zip -r -X ../Kalandra-Extension-Firefox.zip .";
    expect(steps).toContainEqual(["extension/dist-firefox", forFirefox]);
    expect(workflow).not.toMatch(/:dev|build\.ts|-dev/);
  });
});

describe("a request", () => {
  it.each([
    [
      "www.pathofexile.com/api/trade2/search/Standard",
      "include",
      "kalandra-web",
    ],
    [
      "de.pathofexile.com/api/trade2/exchange/Standard",
      "include",
      "kalandra-web",
    ],
    [
      "www.pathofexile.com/api/trade2/fetch/ab12,cd34?query=ef",
      "include",
      "kalandra-web",
    ],
    ["kalandra.ashoal.com/prices/standard.json", "omit", null],
  ])(
    "goes to %s with the cookies: %s, and names Kalandra: %s",
    async (address, credentials, name) => {
      const sent: Array<[string, RequestInit | undefined]> = [];
      vi.stubGlobal("fetch", async (url: URL, init?: RequestInit) => {
        sent.push([url.href, init]);
        return new Response("{}");
      });
      await Host.proxy(address, { headers: { Accept: "application/json" } });
      const [[url, init]] = sent;
      expect(url).toBe(`https://${address}`);
      expect(init).toMatchObject({ credentials, redirect: "error" });
      const headers = new Headers(init?.headers);
      expect(headers.get("Accept")).toBe("application/json");
      expect(headers.get("X-Kalandra")).toBe(name);
    },
  );

  it.each([
    "www.pathofexile.com/api/trade2/search/../../account",
    "www.pathofexile.com/api/trade2/data/leagues",
    "www.pathofexile.com/api/trade2/whisper",
    "pathofexile.tw/api/trade2/search/Standard",
    "pathofexile.com.other.example/api/trade2/search/Standard",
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
