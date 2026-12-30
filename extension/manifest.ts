/** Which of the two builds build.ts makes, and the manifest of each. */

/** The stash page of the website's test site. Only the development build runs there. */
const TEST_SITE_PAGE = "https://dev-kalandra.ashoal.com/stash*";

/** The part of manifest.json that differs between the builds. */
export interface Manifest {
  content_scripts: Array<{ matches: string[] }>;
}

export interface Build {
  /** A folder of its own, so that dist/, which a release contains, never has the development build. */
  folder: "dist" | "dist-dev";
  isDevelopment: boolean;
}

/** Returns the build that the arguments of build.ts ask for. */
export function buildFor(args: readonly string[]): Build {
  return args.includes("--dev")
    ? { folder: "dist-dev", isDevelopment: true }
    : { folder: "dist", isDevelopment: false };
}

/** Returns the manifest of a build: manifest.json with the version, and with the test site in the development build. */
export function manifestOf<M extends Manifest>(
  { isDevelopment }: Build,
  manifest: M,
  version: string,
): M & { version: string } {
  if (!isDevelopment) return { ...manifest, version };
  const scripts = manifest.content_scripts.map((script) => ({
    ...script,
    matches: [...script.matches, TEST_SITE_PAGE],
  }));
  return { ...manifest, content_scripts: scripts, version };
}
