import { describe, expect, it } from "vitest";
import { configFault, isNumber, logText } from "../src/payload-checks";

describe("logText", () => {
  it("returns a short line as it is", () => {
    expect(logText("TypeError: Failed to fetch")).toBe(
      "TypeError: Failed to fetch",
    );
  });

  it("cuts a long text, and marks the cut", () => {
    expect(logText("x".repeat(201))).toBe(`${"x".repeat(200)}...`);
    expect(logText("x".repeat(200))).toBe("x".repeat(200));
    expect(logText("x".repeat(1_000_000), 5)).toBe("xxxxx...");
  });

  it("leaves no line break or other control character, which would start a line of its own in the log", () => {
    expect(logText("one\r\n[12:00:00] info two\ttabs\u0000\u007f\u0085")).toBe(
      "one  [12:00:00] info two tabs   ",
    );
  });
});

describe("isNumber", () => {
  it("takes no NaN, no infinity and no text of a number", () => {
    expect([0, -1.5, 1e300].every((value) => isNumber(value))).toBe(true);
    for (const value of [NaN, Infinity, -Infinity, "5", null, undefined]) {
      expect(isNumber(value)).toBe(false);
    }
    expect([isNumber(5, 0, 5), isNumber(5.1, 0, 5)]).toEqual([true, false]);
  });
});

describe("configFault", () => {
  it("returns null for a JSON object with a number as its version and a list of widgets", () => {
    expect(configFault('{"configVersion":2,"widgets":[]}')).toBeNull();
    expect(configFault('{"configVersion":81,"widgets":[null]}')).toBeNull();
  });

  it.each(["", "{"])("returns that %j is not JSON", (text) => {
    expect(configFault(text)).toBe("it is not JSON");
  });

  it.each(["[]", "null", "5", '"x"'])(
    "returns that %j is no JSON object",
    (text) => {
      expect(configFault(text)).toBe("it is no JSON object");
    },
  );

  // JSON.parse() turns 1e999 into Infinity, which the next save would write as null
  it.each(["null", '""', '"81"', "true", "[81]", "{}", "1e999"])(
    "returns that the version %s is no number",
    (version) => {
      const text = `{"configVersion":${version},"widgets":[]}`;
      expect(configFault(text)).toBe("its configVersion is no number");
    },
  );

  it("returns that a config without a version has no number there", () => {
    expect(configFault('{"widgets":[]}')).toBe(
      "its configVersion is no number",
    );
  });

  it.each(["null", '""', "5", "{}"])(
    "returns that the widgets %s are no list",
    (widgets) => {
      const text = `{"configVersion":81,"widgets":${widgets}}`;
      expect(configFault(text)).toBe("its widgets are no list");
    },
  );
});
