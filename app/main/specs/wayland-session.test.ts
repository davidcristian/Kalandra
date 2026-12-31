import { describe, expect, it } from "vitest";
import { linuxDisplayBackend, waylandCompositor } from "../src/wayland/session";

describe("linuxDisplayBackend", () => {
  it.each(["win32", "darwin"] as const)(
    "returns x11 on %s regardless of flags",
    (platform) => {
      expect(linuxDisplayBackend(platform, ["--ozone-platform=wayland"])).toBe(
        "x11",
      );
    },
  );

  it("activates Wayland on Linux only when the last --ozone-platform flag is wayland", () => {
    expect(
      linuxDisplayBackend("linux", [
        "app",
        "--ozone-platform=wayland",
        "--ozone-platform=x11",
      ]),
    ).toBe("x11");
    expect(
      linuxDisplayBackend("linux", [
        "app",
        "--ozone-platform=x11",
        "--ozone-platform=wayland",
      ]),
    ).toBe("wayland");
    expect(
      linuxDisplayBackend("linux", ["app", "--ozone-platform", "wayland"]),
    ).toBe("wayland");
  });

  it("keeps X11 as the default on Linux without --ozone-platform=wayland", () => {
    expect(linuxDisplayBackend("linux", ["app"])).toBe("x11");
    expect(linuxDisplayBackend("linux", ["app", "--ozone-platform=auto"])).toBe(
      "x11",
    );
  });
});

describe("waylandCompositor", () => {
  it("recognizes KDE sessions from XDG_CURRENT_DESKTOP or KDE_FULL_SESSION", () => {
    expect(waylandCompositor({ XDG_CURRENT_DESKTOP: "KDE" })).toBe("kwin");
    expect(waylandCompositor({ XDG_CURRENT_DESKTOP: "plasma:KDE" })).toBe(
      "kwin",
    );
    expect(waylandCompositor({ KDE_FULL_SESSION: "true" })).toBe("kwin");
  });

  it("returns unknown for other desktops", () => {
    expect(waylandCompositor({ XDG_CURRENT_DESKTOP: "GNOME" })).toBe("unknown");
    expect(waylandCompositor({})).toBe("unknown");
  });
});
