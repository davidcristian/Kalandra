import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Host } from "../src/app/host.ts";
import { AddressError } from "../src/trade-site.ts";
import { EXTENSION_ID } from "@ipc/browser-link";
import { createHash } from "node:crypto";
import { buildFor, manifestOf } from "../manifest.ts";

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

describe("the two builds", () => {
  const { scripts } = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  /** Returns the build of a script in package.json. */
  const buildOf = (script: string) => {
    const [node, file, ...args] = scripts[script].split(" ");
    expect([node, file]).toEqual(["node", "build.ts"]);
    return buildFor(args);
  };

  it("adds only the version to the manifest of the released one", () => {
    const build = buildOf("build");
    expect(build.folder).toBe("dist");
    const built = manifestOf(build, manifest, "1.2.3");
    expect(built).toEqual({ ...manifest, version: "1.2.3" });
  });

  it("adds the test site too for development, in a folder of its own", () => {
    const build = buildOf("build:dev");
    expect(build.folder).toBe("dist-dev");
    const { content_scripts: built, ...others } = manifestOf(
      build,
      manifest,
      "1.2.3",
    );
    const { content_scripts: own, ...known } = manifest;
    expect(others).toEqual({ ...known, version: "1.2.3" });
    expect(built).toEqual([
      {
        ...own[0],
        matches: [
          "https://kalandra.ashoal.com/stash*",
          "https://dev-kalandra.ashoal.com/stash*",
        ],
      },
    ]);
  });

  it("puts the released one into the zip of a release", () => {
    const workflow = read("../.github/workflows/main.yml").replaceAll("\r", "");
    const steps = [
      ...workflow.matchAll(
        /^ {4}- run: (.+)\n {6}working-directory: \.\/(extension.*)$/gm,
      ),
    ].map(([, command, folder]) => [folder, command]);
    expect(steps).toContainEqual(["extension", "npm run build"]);
    const zip = "zip -r -X ../Kalandra-Extension.zip .";
    expect(steps).toContainEqual(["extension/dist", zip]);
    expect(workflow).not.toMatch(/build:dev|build\.ts|dist-dev/);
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
