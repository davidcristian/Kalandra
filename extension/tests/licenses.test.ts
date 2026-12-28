import { describe, expect, it } from "vitest";
import { licenseFile } from "../licenses.ts";

describe("licenseFile", () => {
  it.each(["LICENSE", "LICENSE.md", "license", "License.txt", "LICENCE"])(
    "finds %s",
    (name) => {
      expect(licenseFile(["index.js", name, "package.json"])).toBe(name);
    },
  );

  it("finds nothing in a package without a license", () => {
    expect(
      licenseFile(["index.js", "package.json", "sublicense.md"]),
    ).toBeUndefined();
  });
});
