/** Builds the extension into dist/, the folder that a browser loads, or with --dev the development build into dist-dev/. */

import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { build, type Plugin } from "vite";
import { alias } from "./aliases.ts";
import { licenseFile } from "./licenses.ts";
import { buildFor, type Manifest, manifestOf } from "./manifest.ts";

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, "..");
const BUILD = buildFor(process.argv.slice(2));
const DIST = path.resolve(HERE, BUILD.folder);
const DATA = path.resolve(ROOT, "app/renderer/public/data");
/** The files of the game data that the app's code loads for English. */
const DATA_FILES = [
  "item-drop.json",
  "namespaceMap.json",
  "patrons.json",
  "en/items.ndjson",
  "en/items-name.index.bin",
  "en/items-ref.index.bin",
  "en/stats.ndjson",
  "en/stats-matcher.index.bin",
  "en/stats-ref.index.bin",
];
const ICON_SIZES = [16, 32, 48, 128];
const PACKAGE = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)/;

/** The folders of the packages whose code is in the built files. */
const packages = new Set<string>();
const collectPackages: Plugin = {
  name: "collect-packages",
  generateBundle(_options, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== "chunk") continue;
      for (const id of chunk.moduleIds) {
        const folder = PACKAGE.exec(id)?.[1];
        if (folder) packages.add(folder);
      }
    }
  },
};

/** Builds one script without imports, since neither of them can load another file. */
async function buildScript(name: "background" | "page"): Promise<void> {
  await build({
    configFile: false,
    root: HERE,
    publicDir: false,
    logLevel: "warn",
    plugins: [collectPackages],
    resolve: { alias },
    define: {
      "process.env.NODE_ENV": '"production"',
      "__VUE_OPTIONS_API__": "false",
      "__VUE_PROD_DEVTOOLS__": "false",
      "__VUE_PROD_HYDRATION_MISMATCH_DETAILS__": "false",
    },
    build: {
      outDir: DIST,
      emptyOutDir: false,
      target: BUILD.isFirefox ? "firefox140" : "chrome120",
      // People load the extension from a folder, so they can read what it does
      minify: false,
      lib: {
        entry: path.resolve(HERE, `src/${name}.ts`),
        formats: [name === "page" ? "iife" : "es"],
        name,
        fileName: () => `${name}.js`,
      },
    },
  });
}

/** Returns the licenses of the packages in the built files, which their terms ask to include. */
function notices(): string {
  return [...packages]
    .sort()
    .map((folder) => {
      const license = licenseFile(readdirSync(folder));
      if (!license) throw new Error(`${folder} has no license file`);
      const { name, version } = JSON.parse(
        readFileSync(path.join(folder, "package.json"), "utf8"),
      ) as { name: string; version: string };
      const text = readFileSync(path.join(folder, license), "utf8").trim();
      return `${name} ${version}\n\n${text}\n`;
    })
    .join(`\n${"-".repeat(70)}\n\n`);
}

function copyData(): void {
  for (const file of DATA_FILES) {
    const from = path.join(DATA, file);
    if (!existsSync(from)) {
      throw new Error(
        `${from} is missing, so run "npm run make-index-files" in app/renderer/ first`,
      );
    }
    cpSync(from, path.join(DIST, "data", file));
  }
}

rmSync(DIST, { recursive: true, force: true });
await buildScript("background");
await buildScript("page");
copyData();
for (const size of ICON_SIZES) {
  const icon = `app/main/build/icons/${size}x${size}.png`;
  cpSync(path.join(ROOT, icon), path.join(DIST, `icons/${size}.png`));
}
cpSync(path.join(ROOT, "LICENSE"), path.join(DIST, "LICENSE.txt"));
cpSync(path.join(ROOT, "LICENSES/MIT.txt"), path.join(DIST, "LICENSE-MIT.txt"));
writeFileSync(path.join(DIST, "LICENSES-OF-PACKAGES.txt"), notices());

const { version } = JSON.parse(
  readFileSync(path.join(ROOT, "app/main/package.json"), "utf8"),
) as { version: string };
const manifest = JSON.parse(
  readFileSync(path.join(HERE, "manifest.json"), "utf8"),
) as Manifest;
writeFileSync(
  path.join(DIST, "manifest.json"),
  `${JSON.stringify(manifestOf(BUILD, manifest, version), null, 2)}\n`,
);
console.warn(`Built version ${version} into ${DIST}`);
