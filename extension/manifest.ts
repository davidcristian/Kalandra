/** Which builds build.ts makes, and the manifest of each. */

/** The stash page of the website's test site. Only the development builds run there. */
const TEST_SITE_PAGE = "https://dev-kalandra.ashoal.com/stash*";

/** What differs for Firefox, whose store knows the extension by `id`, which can never change. */
const FOR_FIREFOX = {
  // Chromium makes the extension's ID from the key. A field without a value is not written into the file
  key: undefined,
  minimum_chrome_version: undefined,
  // Firefox has no service worker for an extension
  background: { scripts: ["background.js"], type: "module" },
  // The policy that Firefox sets by itself turns ws: in the app's address into wss:, which the app does not have
  content_security_policy: { extension_pages: "script-src 'self'" },
  browser_specific_settings: {
    gecko: {
      id: "link@kalandra.ashoal.com",
      // The first one that shows `data_collection_permissions` when it installs an extension
      strict_min_version: "140.0",
      // The trade site's answers, which the website and the app get
      data_collection_permissions: { required: ["websiteContent"] },
    },
  },
};

/** The part of manifest.json that differs between the builds. */
export interface Manifest {
  content_scripts: Array<{ matches: string[] }>;
  [name: string]: unknown;
}

export interface Build {
  /** A folder for each build, so that the two of a release never have the test site. */
  folder: string;
  isDevelopment: boolean;
  isFirefox: boolean;
}

/** Returns the build that the arguments of build.ts ask for. */
export function buildFor(args: readonly string[]): Build {
  const isDevelopment = args.includes("--dev");
  const isFirefox = args.includes("--firefox");
  const folder = `dist${isFirefox ? "-firefox" : ""}${isDevelopment ? "-dev" : ""}`;
  return { folder, isDevelopment, isFirefox };
}

/** Returns the manifest of a build: manifest.json with the version, for its browser, and with the test site for development. */
export function manifestOf(
  { isDevelopment, isFirefox }: Build,
  manifest: Manifest,
  version: string,
): Manifest {
  const scripts = manifest.content_scripts.map((script) => ({
    ...script,
    matches: [...script.matches, TEST_SITE_PAGE],
  }));
  return {
    ...manifest,
    ...(isDevelopment && { content_scripts: scripts }),
    version,
    ...(isFirefox && FOR_FIREFOX),
  };
}
