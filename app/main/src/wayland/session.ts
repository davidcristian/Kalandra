/** Linux display server and Wayland compositor detection. */

export type LinuxDisplayBackend = "wayland" | "x11";
export type WaylandCompositor = "kwin" | "unknown";

/** Returns the last `--ozone-platform=` value in `argv`, or null when none is given. */
function ozonePlatformFlag(argv: readonly string[]): string | null {
  let platform: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--ozone-platform=")) {
      platform = arg.slice("--ozone-platform=".length).toLowerCase();
    } else if (arg === "--ozone-platform" && i + 1 < argv.length) {
      platform = argv[i + 1].toLowerCase();
      i++;
    }
  }
  return platform;
}

/**
 * Returns whether Electron runs on Wayland or X11 on Linux. Native Wayland is strictly opt-in via
 * `--ozone-platform=wayland`; X11 stays the default in every other case.
 */
export function linuxDisplayBackend(
  platform: NodeJS.Platform = process.platform,
  argv: readonly string[] = process.argv,
): LinuxDisplayBackend {
  if (platform !== "linux") return "x11";
  return ozonePlatformFlag(argv) === "wayland" ? "wayland" : "x11";
}

/** Identifies the Wayland compositor from the desktop session environment. */
export function waylandCompositor(
  env: Readonly<Record<string, string | undefined>> = process.env,
): WaylandCompositor {
  const desktops = (env.XDG_CURRENT_DESKTOP ?? "")
    .split(":")
    .map((entry) => entry.trim().toLowerCase());
  if (desktops.includes("kde") || env.KDE_FULL_SESSION === "true") {
    return "kwin";
  }
  return "unknown";
}
